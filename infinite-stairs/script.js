const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
const $ = id => document.getElementById(id);

const SW = 64;
const SH = 34;

let W, H, C = {};
let cols, dirs, step, face, stamina, state = 'ready', score, best = 0;
let camX, camY, px, py, hop, fall, vy, scene = 0, earned = 0, overAt = 0, last = 0;
let fy = 0;

try {
  best = +localStorage.getItem('stairsBest') || 0;
} catch (e) {}

$('bv').textContent = best;

function loadColors() {
  const s = getComputedStyle(document.documentElement);
  [
    'sky1', 'sky2', 'sky3', 'top', 'top2', 'side', 'side2',
    'edge', 'glow', 'me', 'me2', 'far', 'star', 'orb', 'bar', 'warn'
  ].forEach(k => C[k] = s.getPropertyValue('--' + k).trim());
}

if (window.matchMedia) {
  const media = matchMedia('(prefers-color-scheme: dark)');
  if (media.addEventListener) media.addEventListener('change', loadColors);
}

function resize() {
  const cap = (window.PERF && PERF.dprMax) || Infinity;
  const d = Math.min(devicePixelRatio || 1, cap);
  W = cv.clientWidth;
  H = cv.clientHeight;
  const nw = Math.round(W * d);
  const nh = Math.round(H * d);
  if (cv.width !== nw || cv.height !== nh) {
    cv.width = nw;
    cv.height = nh;
  }
  ctx.setTransform(d, 0, 0, d, 0, 0);
}

addEventListener('resize', resize);

function gen(n) {
  while (cols.length <= n) {
    const l = cols[cols.length - 1];
    let d = Math.random() < .5 ? -1 : 1;

    if (l >= 3 && Math.random() < .75) d = -1;
    if (l <= -3 && Math.random() < .75) d = 1;

    cols.push(l + d);
    dirs.push(d);
  }
}

function reset() {
  cols = [0];
  dirs = [0];
  step = 0;
  face = 1;
  stamina = 100;
  score = 0;
  hop = 0;
  fall = false;
  vy = 0;
  fy = 0;
  scene = Math.floor(Math.random() * 3);

  cdTimer.forEach(clearTimeout);
  cdTimer = [];

  $('cd').style.display = 'none';
  $('score').innerHTML = '0<small>段</small>';

  lblUpdate();

  camX = 0;
  camY = 0;
  px = 0;
  py = 0;

  gen(60);
  state = 'ready';
  showCard();
}

function showCard() {
  const c = $('card');
  const ov = $('ov');

  ov.style.display = 'flex';

  if (state === 'ready') {
    c.innerHTML = `
      <h1>無限階段</h1>
      <p>
        <b>D</b>：右に登って右を向く<br>
        <b>A</b>：左に登って左を向く
      </p>
      <p>
        次の段の向きに合わせて連打！<br>
        スタミナが切れる前にどこまで登れる？
      </p>
      <p>A / D キー、またはボタンでカウントダウン開始</p>
      <button class="btn" onclick="setView('lobby')">ロビーへ</button>
    `;
  } else {
    c.innerHTML = `
      <h1>${fall ? '転落…' : 'スタミナ切れ'}</h1>
      <div class="big">${score}段</div>
      <p>${score >= best && score > 0 ? '🎉 ハイスコア更新！' : 'ベスト ' + best + '段'}</p>
      <p>🪙 +${earned} コイン獲得</p>
      <p>A / D キー、Space でリトライ</p>
      <button class="btn" onclick="setView('ranking')">🏆 ランキングを見る</button>
<button class="btn" onclick="setView('lobby')">ロビーへ戻る</button>
    `;
  }
}

function end(isFall) {
  rankingSaveResult(score);

  state = 'over';
  rankingSaveResult(score);
  fall = isFall;
  overAt = performance.now();

  bgmStop();
  sfx(isFall ? 'miss' : 'tired');

  earned = score;
  save.coins += earned;
  persist();

  if (earned > 0) sfx('coin');

  if (score > best) {
    best = score;
    $('bv').textContent = best;
    sfx('record');

    try {
      localStorage.setItem('stairsBest', best);
    } catch (e) {}
  }

  showCard();
}

const STG = ['朝', '夕方', '夜', '宇宙', '銀河', 'オーロラ', 'ブラックホール', '星雲の海', '天界', '時空の狭間'];
const DR = [10, 15, 20, 26, 26];

// 段階の番号：0〜50朝 / 51〜80夕方 / 81〜120夜 / 121〜199宇宙 / 200〜銀河 / 以降は100段ごと
const stg = s => s < 200
  ? (s <= 50 ? 0 : s <= 80 ? 1 : s <= 120 ? 2 : 3)
  : 4 + Math.floor((s - 200) / 100);

const drainRate = () =>
  DR[Math.min(4, stg(score))] + (score > 120 ? Math.min(8, (score - 120) * .05) : 0);

function lblUpdate() {
  const s = stg(score);
  $('lbl').textContent =
    'スタミナ ｜ ' + STG[palIdx(s)] +
    (s ? '（消費 ×' + (DR[Math.min(4, s)] / DR[0]).toFixed(1) + '）' : '');
}

/* ===== サウンド ===== */

let actx = null;

function audioCtx() {
  if (save.mute) return null;

  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) {
    return null;
  }

  return actx;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + (delay || 0);
  const o = c.createOscillator();
  const g = c.createGain();

  o.type = type || 'square';
  o.frequency.setValueAtTime(freq, t0);

  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);

  g.gain.setValueAtTime(vol || .08, t0);
  g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);

  o.connect(g);
  g.connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + .02);
}

function noise(dur, vol, delay, cutoff) {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + (delay || 0);
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);

  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

  const src = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();

  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.value = cutoff || 1200;

  g.gain.setValueAtTime(vol || .1, t0);
  g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);

  src.connect(f);
  f.connect(g);
  g.connect(c.destination);
  src.start(t0);
}

// FM合成の1ボイス（キラッとした金属的な響きを作る）
function fmVoice(c, out, t0, o) {
  const car = c.createOscillator();
  const mod = c.createOscillator();
  const mg = c.createGain();
  const g = c.createGain();
  const end = t0 + o.dur;

  car.type = 'sine';
  mod.type = 'sine';
  car.frequency.setValueAtTime(o.f0, t0);
  car.frequency.exponentialRampToValueAtTime(o.f1, t0 + o.dur);
  mod.frequency.setValueAtTime(o.f0 * o.ratio, t0);
  mod.frequency.exponentialRampToValueAtTime(o.f1 * o.ratio, t0 + o.dur);

  // 変調の深さは時間とともに減衰 → 最初ギラッ、後半はまろやか
  mg.gain.setValueAtTime(o.idx, t0);
  mg.gain.exponentialRampToValueAtTime(Math.max(o.idx * .08, 1), end);
  mod.connect(mg);
  mg.connect(car.frequency);

  // ビブラート（ふるえ）
  if (o.vib) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.setValueAtTime(o.vib[0], t0);
    lfo.frequency.linearRampToValueAtTime(o.vib[1], end);   // だんだん速く
    lg.gain.value = o.vib[2];
    lfo.connect(lg);
    lg.connect(car.frequency);
    lfo.start(t0);
    lfo.stop(end + .05);
  }

  g.gain.setValueAtTime(.0001, t0);
  g.gain.exponentialRampToValueAtTime(o.vol, t0 + (o.att || .008));
  if (o.hold) g.gain.setValueAtTime(o.vol, t0 + o.hold);
  g.gain.exponentialRampToValueAtTime(.0001, end);

  car.connect(g);
  g.connect(out);
  car.start(t0);
  mod.start(t0);
  car.stop(end + .05);
  mod.stop(end + .05);
}


// 出力バス：コンプで音圧を出し、ディレイで余韻の広がりを足す
function makeBus(c, o) {
  const bus = c.createGain();
  const comp = c.createDynamicsCompressor();
  const dl = c.createDelay(.5);
  const fb = c.createGain();
  const wet = c.createGain();

  comp.threshold.value = o.thr;
  comp.knee.value = 6;
  comp.ratio.value = o.ratio;
  comp.attack.value = .002;
  comp.release.value = .2;
  dl.delayTime.value = o.delay;
  fb.gain.value = o.fb;
  wet.gain.value = o.wet;

  bus.connect(comp);
  bus.connect(dl);
  dl.connect(fb);
  fb.connect(dl);
  dl.connect(wet);
  wet.connect(comp);
  comp.connect(c.destination);

  // 左右に振る（キラキラを左右に飛ばす）
  const pan = p => {
    if (!c.createStereoPanner) return bus;
    const n = c.createStereoPanner();
    n.pan.value = p;
    n.connect(bus);
    return n;
  };

  const dispose = ms => setTimeout(() => {
    try { bus.disconnect(); wet.disconnect(); comp.disconnect(); } catch (e) {}
  }, ms);

  return { bus, pan, dispose };
}

// 低音のドンッ（打撃）
function thump(c, out, t, f0, f1, dur, vol) {
  const o = c.createOscillator();
  const g = c.createGain();

  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur * .6);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + dur + .05);
}

// UR確定の「ポキューン！」：脳汁全開の先バレ音
//  ドンッ＆ポッ → キュイィーン（一気に駆け上がる）→ ピロロロ（きらめく連打）
//  → ピローン（ふるえる高音）→ キラーン（決めの和音）
function pokyun() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;
  const B = makeBus(c, { thr: -17, ratio: 6, delay: .12, fb: .38, wet: .34 });
  const out = B.bus;

  // 1) 衝撃：ドンッ + ポッ + クリック
  thump(c, out, t0, 190, 46, .32, .6);
  thump(c, out, t0, 420, 110, .12, .3);
  noise(.05, .2, 0, 6000);
  fmVoice(c, out, t0, {
    f0: 480, f1: 1250, dur: .1, ratio: 1.5, idx: 1000, vol: .26, att: .003
  });

  // 2) キュイィーン：3声で一気に駆け上がる
  fmVoice(c, out, t0 + .06, {
    f0: 800, f1: 4200, dur: .2, ratio: 2.01, idx: 3400, vol: .28, att: .005
  });
  fmVoice(c, out, t0 + .06, {          // 少しずらして厚みを出す
    f0: 830, f1: 4350, dur: .2, ratio: 2.01, idx: 2600, vol: .13, att: .005
  });
  fmVoice(c, out, t0 + .06, {          // 1オクターブ上のきらめき
    f0: 1600, f1: 8400, dur: .2, ratio: 1, idx: 700, vol: .05, att: .005
  });

  // 3) ピロロロ：高音が左右にきらめきながら駆け上がる
  [3136, 3951, 4699, 5274, 6272, 7040].forEach((f, i) => {
    fmVoice(c, B.pan(i % 2 ? .65 : -.65), t0 + .3 + i * .055, {
      f0: f, f1: f * .99, dur: .2, ratio: 3.5, idx: f * .22,
      vol: .08, att: .003
    });
  });

  // 4) ピローン：ふるえる高音がゆっくり降りる
  const tl = t0 + .26;
  fmVoice(c, out, tl, {
    f0: 4200, f1: 3000, dur: 1.25, ratio: 3.01, idx: 1900, vol: .2,
    att: .01, vib: [8, 30, 110]
  });
  fmVoice(c, out, tl, {
    f0: 4260, f1: 3040, dur: 1.2, ratio: 2, idx: 1100, vol: .1,
    att: .01, vib: [10, 34, 90]
  });
  fmVoice(c, out, tl, {                // 5度下の芯
    f0: 2800, f1: 2000, dur: 1.1, ratio: 1, idx: 600, vol: .08,
    att: .01, vib: [7, 24, 50]
  });

  // 5) キラーン：決めの和音と、もう一発ドンッ
  const tf = t0 + .78;
  thump(c, out, tf, 150, 52, .26, .45);

  [[2093, .09], [3136, .08], [4186, .07], [6272, .045]].forEach(([f, v], i) => {
    fmVoice(c, B.pan(i % 2 ? .4 : -.4), tf, {
      f0: f, f1: f * .995, dur: 1.0, ratio: 3.5, idx: f * .2,
      vol: v, att: .004
    });
  });

  B.dispose(3600);
}

// MR確定の「キュインキュインキュイン〜ン」：動画の音を解析して寄せたバージョン
//  実測：1回の「キュイン」は約0.17秒。2.54kHz → 2.2kHz → 1.85kHz（いちばん低く、いちばん大きい）→ 2.5kHz のV字
//  3連の間隔は0.18秒で、1回目がいちばん強く、2・3回目は約0.77倍
//  そのあと 2.55kHz 付近の高音が「ウォンウォン」と約8Hzで強弱しながら0.3秒ほど伸びる
//  音色は基音＋強めの3倍音（奇数倍音）で、2倍音は弱い
function mrSound() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;

  // 出力バス（コンプだけ）
  const bus = c.createGain();
  const comp = c.createDynamicsCompressor();

  comp.threshold.value = -15;
  comp.knee.value = 6;
  comp.ratio.value = 5;
  comp.attack.value = .002;
  comp.release.value = .2;

  bus.connect(comp);
  comp.connect(c.destination);

  // 倍音の構成（倍率, 強さ）：動画では3倍音がはっきり、2倍音は弱い
  const HARM = [[1, 1], [2, .08], [3, .33], [5, .06]];

  // V字の音程（時間, 周波数）：動画の実測
  const V = [
    [0, 2540], [.03, 2530], [.05, 2200], [.075, 2230],
    [.09, 1860], [.115, 1830], [.125, 2250], [.14, 2400],
    [.16, 2510], [.17, 2520]
  ];

  // 音量の動き（時間, 強さ）：V字のいちばん低い所で最大、前後は約0.3
  const A = [
    [0, .0001], [.008, .32], [.03, .35], [.075, .8], [.1, 1],
    [.125, .75], [.145, .33], [.165, .22], [.178, .0001]
  ];

  const kyuin = (st, vol) => {
    const t = t0 + st;

    HARM.forEach(([m, v]) => {
      const o = c.createOscillator();
      const g = c.createGain();

      o.type = 'sine';
      o.frequency.setValueAtTime(V[0][1] * m, t);
      V.slice(1).forEach(([a, f]) => o.frequency.linearRampToValueAtTime(f * m, t + a));

      g.gain.setValueAtTime(A[0][1], t);
      A.slice(1).forEach(([a, l]) => g.gain.linearRampToValueAtTime(vol * v * l, t + a));

      o.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + .2);
    });
  };

  // 1) キュイン × 3（間隔0.18秒、1回目がいちばん強い）
  kyuin(0, .36);
  kyuin(.18, .28);
  kyuin(.36, .27);

  // 2) 「ウォンウォン」：2.55kHz付近を約8Hzで強弱させながら0.3秒伸ばす
  const ts = t0 + .565;
  const dur = .3;

  HARM.forEach(([m, v]) => {
    const o = c.createOscillator();
    const env = c.createGain();      // 全体の山なり
    const am = c.createGain();       // 約8Hzの強弱
    const lfo = c.createOscillator();
    const lg = c.createGain();

    o.type = 'sine';
    o.frequency.setValueAtTime(2540 * m, ts);
    o.frequency.linearRampToValueAtTime(2600 * m, ts + dur);

    lfo.frequency.value = 8;
    lg.gain.value = .45;
    am.gain.value = .5;
    lfo.connect(lg);
    lg.connect(am.gain);

    env.gain.setValueAtTime(.0001, ts);
    env.gain.linearRampToValueAtTime(.2 * v, ts + .03);
    env.gain.linearRampToValueAtTime(.2 * v * .75, ts + .2);
    env.gain.linearRampToValueAtTime(.0001, ts + dur);

    o.connect(am);
    am.connect(env);
    env.connect(bus);

    o.start(ts);
    lfo.start(ts);
    o.stop(ts + dur + .05);
    lfo.stop(ts + dur + .05);
  });

  setTimeout(() => {
    try { bus.disconnect(); comp.disconnect(); } catch (e) {}
  }, 1600);
}

// LR確定の音：参考音を解析して再現・強化（重低音から始まる）
//  ヒュルルル（4.7kHz→190Hzへ落ちる下降スイープ + こだま2本）
//  → ブォォン（175Hzの奇数倍音の唸りが膨らむ）→ キラッ（余韻のきらめき）
function lrSound() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;

  // 出力バス（コンプ + ディレイ）
  const bus = c.createGain();
  const comp = c.createDynamicsCompressor();
  const dl = c.createDelay(.5);
  const fb = c.createGain();
  const wet = c.createGain();

  comp.threshold.value = -14;
  comp.knee.value = 6;
  comp.ratio.value = 6;
  comp.attack.value = .002;
  comp.release.value = .25;
  dl.delayTime.value = .14;
  fb.gain.value = .3;
  wet.gain.value = .22;

  bus.connect(comp);
  bus.connect(dl);
  dl.connect(fb);
  fb.connect(dl);
  dl.connect(wet);
  wet.connect(comp);
  comp.connect(c.destination);

  // 1) 下降スイープ（カーブは実測：およそ τ=0.17s の指数減衰）
  const sweep = (st, f0, f1, dur, vol) => {
    const t = t0 + st;
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 9000;
    fl.connect(bus);

    [['sine', 1, 1], ['triangle', 1, .35], ['sine', 2, .12]].forEach(([type, mul, v]) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0 * mul, t);
      o.frequency.exponentialRampToValueAtTime(f1 * mul, t + dur);
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * v, t + .012);
      g.gain.setValueAtTime(vol * v, t + dur * .55);
      g.gain.exponentialRampToValueAtTime(.0001, t + dur + .1);
      o.connect(g);
      g.connect(fl);
      o.start(t);
      o.stop(t + dur + .15);
    });
  };

  // 出だしの重低音：ドォォン（インパクト）+ 腹に響くサブ + ゴゴゴ（ランブル）
  const boom = (f0, f1, dur, vol) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + dur * .6);
    g.gain.setValueAtTime(vol, t0);
    g.gain.setValueAtTime(vol, t0 + .06);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g);
    g.connect(bus);
    o.start(t0);
    o.stop(t0 + dur + .05);
  };
  boom(160, 42, 1.1, .85);           // 低く沈むドォン
  boom(320, 90, .35, .35);           // 小さいスピーカーでも聞こえる打撃の芯
  noise(.04, .22, 0, 3500);          // 叩きつけるクリック
  noise(1.6, .22, .02, 180);         // ゴゴゴ…と地鳴り

  // サブベース：2.9秒まで鳴り続ける（55Hz + 小型スピーカー向けに110Hzも重ねる）
  [[55, .55], [110, .22]].forEach(([f, v]) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.5, t0);
    o.frequency.exponentialRampToValueAtTime(f, t0 + .12);
    g.gain.setValueAtTime(.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + .03);
    g.gain.setValueAtTime(v, t0 + 1.7);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + 3);
    o.connect(g);
    g.connect(bus);
    o.start(t0);
    o.stop(t0 + 3.05);
  });

  sweep(.08, 4700, 190, 1.0, .26);   // 本体
  sweep(.22, 3300, 900, .85, .1);    // こだま1
  sweep(.30, 2400, 1000, .7, .06);   // こだま2

  // 2) ブォォン：175Hzの奇数倍音が膨らみ、ゆっくり消える
  const hs = c.createGain();          // 唸りの揺らぎ（AM）
  const am = c.createOscillator();
  const ag = c.createGain();
  const he = c.createGain();          // 全体のエンベロープ
  const hl = c.createBiquadFilter();

  hl.type = 'lowpass';
  hl.frequency.value = 2800;
  hs.gain.value = 1;
  am.frequency.value = 31;
  ag.gain.value = .12;
  am.connect(ag);
  ag.connect(hs.gain);

  const th = t0 + .04;
  he.gain.setValueAtTime(.0001, th);
  he.gain.exponentialRampToValueAtTime(.2, th + .12);
  he.gain.setValueAtTime(.2, th + .8);
  he.gain.exponentialRampToValueAtTime(.34, th + 1.3);   // 後半に向けて膨らむ
  he.gain.setValueAtTime(.34, th + 1.8);
  he.gain.exponentialRampToValueAtTime(.0001, th + 2.9);

  [[1, 1], [3, .35], [5, .2], [7, .2], [9, .06]].forEach(([k, v], i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = 175 * k * (i % 2 ? 1.002 : 1);
    g.gain.value = v;
    o.connect(g);
    g.connect(hs);
    o.start(th);
    o.stop(th + 3);
  });

  hs.connect(hl);
  hl.connect(he);
  he.connect(bus);
  am.start(th);
  am.stop(th + 3);

  // 3) キラッ：唸りが立ち上がる頃にきらめきを重ねる
  [[2441, 1.12, .05], [1980, 1.2, .04], [3463, 1.3, .035], [4429, 1.45, .03]].forEach(([f, st, v]) => {
    tone(f, .45, 'sine', v, f * .99, st);
  });

  setTimeout(() => {
    try { bus.disconnect(); wet.disconnect(); comp.disconnect(); } catch (e) {}
  }, 4500);
}

// 効果音（ファイル不要。すべてプログラムで作っています）
function sfx(name, n) {
  if (name === 'climb') {
    const f = 523; // 登る音の高さは一定

    tone(f, .09, 'triangle', .13, f * 1.03);
    tone(f * 2, .05, 'sine', .04);
  } else if (name === 'miss') {
    tone(300, .35, 'sawtooth', .1, 60);
    noise(.25, .12, 0, 600);
  } else if (name === 'tired') {
    tone(392, .14, 'triangle', .1);
    tone(330, .14, 'triangle', .1, null, .14);
    tone(262, .32, 'triangle', .1, 130, .28);
  } else if (name === 'pokyun') {
    pokyun();
  } else if (name === 'lr') {
    lrSound();
  } else if (name === 'mr') {
    mrSound();
  } else if (name === 'click') {
    tone(900, .03, 'square', .04);
  } else if (name === 'equip') {
    tone(660, .07, 'triangle', .1);
    tone(990, .09, 'triangle', .1, null, .07);
  } else if (name === 'unequip') {
    tone(660, .07, 'triangle', .1);
    tone(440, .09, 'triangle', .1, null, .07);
  } else if (name === 'count') {
    tone(600, .15, 'sine', .12);
  } else if (name === 'go') {
    tone(880, .35, 'triangle', .14);
    tone(1320, .35, 'sine', .08);
  } else if (name === 'stage') {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, .18, 'triangle', .1, null, i * .09));
  } else if (name === 'low') {
    tone(880, .08, 'square', .05);
    tone(880, .08, 'square', .05, null, .12);
  } else if (name === 'pull') {
    tone(200, .9, 'sine', .08, 900);
    for (let i = 0; i < 8; i++) tone(600 + i * 80, .05, 'sine', .04, null, i * .11);
  } else if (name === 'reveal') {
    tone(784, .15, 'triangle', .1);
    tone(1047, .3, 'triangle', .1, null, .1);
  } else if (name === 'ssr') {
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, .25, 'triangle', .11, null, i * .08));
    tone(392, .6, 'sine', .08);
  } else if (name === 'coin') {
    tone(1319, .06, 'square', .06, null, .5);
    tone(1760, .18, 'square', .06, null, .56);
  } else if (name === 'record') {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .22, 'triangle', .1, null, .9 + i * .1));
  }
}

/* ===== BGM（プレイ中だけ流れる。段階ごとに曲調が変わる） ===== */

const BGM = [
  { root: 262, scale: [0, 2, 4, 7, 9], bpm: 132, wave: 'triangle' }, // 朝
  { root: 220, scale: [0, 3, 5, 7, 10], bpm: 112, wave: 'triangle' }, // 夕方
  { root: 196, scale: [0, 3, 5, 7, 10], bpm: 100, wave: 'sine' },     // 夜
  { root: 174, scale: [0, 2, 3, 7, 8], bpm: 92, wave: 'sine' },       // 宇宙
  { root: 147, scale: [0, 2, 4, 7, 9], bpm: 84, wave: 'sine' },       // 銀河
  { root: 165, scale: [0, 2, 4, 7, 9], bpm: 78, wave: 'sine' },       // オーロラ
  { root: 110, scale: [0, 3, 5, 6, 10], bpm: 70, wave: 'sine' },      // ブラックホール
  { root: 196, scale: [0, 2, 4, 7, 9], bpm: 96, wave: 'triangle' },   // 星雲の海
  { root: 330, scale: [0, 2, 4, 7, 9], bpm: 110, wave: 'triangle' },  // 天界
  { root: 130, scale: [0, 3, 5, 7, 10], bpm: 124, wave: 'triangle' }  // 時空の狭間
];
const BGM_PAT = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 1];

let bgmTimer = null, bgmStep = 0, bgmStage = -1, lowAcc = 0;

function bgmStop() {
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

function bgmStart() {
  bgmStop();

  if (save.mute || save.bgmOff) return;

  bgmStage = stg(score);
  bgmStep = 0;
  bgmTimer = setInterval(bgmTick, 60000 / BGM[palIdx(bgmStage)].bpm / 2);
}

function bgmTick() {
  if (state !== 'play') return;

  const st = stg(score);

  if (st !== bgmStage) {
    bgmStart();
    return;
  }

  const b = BGM[palIdx(st)];
  const i = bgmStep++ % 16;
  const d = BGM_PAT[i];
  const semi = b.scale[d % 5] + 12 * Math.floor(d / 5);

  tone(b.root * Math.pow(2, semi / 12), .22, b.wave, .035);

  if (i % 4 === 0) {
    const bass = b.scale[[0, 3, 2, 4][i / 4] % 5];
    tone(b.root / 2 * Math.pow(2, bass / 12), .5, 'sine', .05);
  }

  if (palIdx(st) >= 3 && i % 8 === 0) tone(b.root * 1.5, 1, 'sine', .02);
}

function toggleBgm() {
  save.bgmOff = !save.bgmOff;
  persist();
  render();
}

// カットインの音（自分で用意したファイルを sounds フォルダに置く）
const CUTIN_SND = {
  red: 'sounds/cutin_ur',
  gold: 'sounds/cutin_lr',
  rainbow: 'sounds/cutin_mr'
};

function playFile(base, i, fallback) {
  const ext = ['.mp3', '.ogg', '.wav'];
  i = i || 0;

  if (save.mute) return;

  // 音ファイルが見つからなかったときは、代わりの音（fallback）を鳴らす
  if (i >= ext.length) {
    if (fallback) fallback();
    return;
  }

  const a = new Audio(base + ext[i]);
  a.addEventListener('error', () => playFile(base, i + 1, fallback), { once: true });
  a.play().catch(() => {});
}

function toggleMute() {
  save.mute = !save.mute;
  persist();
  render();
}

function press(d) {
  if (view !== 'game') return;

  if (state === 'over') {
    if (performance.now() - overAt > 500) reset();
    return;
  }

  if (state === 'ready') {
    startCount();
    return;
  }

  if (state !== 'play') return;

  face = d;

  if (dirs[step + 1] === d) {
    step++;
    score = step;
    stamina = Math.min(100, stamina + 7);
    hop = 1;

    sfx('climb', step);
    if (stg(score) !== stg(score - 1)) sfx('stage');

    gen(step + 60);

    $('score').innerHTML = score + '<small>段</small>';
    lblUpdate();
  } else {
    end(true);
    vy = -180;
  }
}

addEventListener('keydown', e => {
  if (e.repeat) return;

  const k = e.key.toLowerCase();

  if (k === 'a' || k === 'arrowleft') {
    press(-1);
    e.preventDefault();
  } else if (k === 'd' || k === 'arrowright') {
    press(1);
    e.preventDefault();
  } else if (k === ' ' || k === 'enter') {
    if (state !== 'play') {
      press(face);
      e.preventDefault();
    }
  }
});

[['bl', -1], ['br', 1]].forEach(([id, d]) => {
  $(id).addEventListener('pointerdown', e => {
    e.preventDefault();
    press(d);
  });
});

let barW = '';
let barC = '';

function frame(t) {
  const dt = Math.min(.05, (t - last) / 1000 || 0);
  last = t;

  if (state === 'play') {
    stamina -= drainRate() * dt;

    if (stamina <= 0) {
      stamina = 0;
      end(false);
    }
  }

  // スタミナが少ないときの警告音
  if (state === 'play' && stamina < 25) {
    lowAcc += dt;

    if (lowAcc > .7) {
      lowAcc = 0;
      sfx('low');
    }
  } else {
    lowAcc = 0;
  }

  const k = Math.min(1, dt * 10);

  camX += (cols[step] * SW - camX) * k;
  camY += (step * SH - camY) * k;

  const tc = fall ? cols[step] + face : cols[step];

  px += (tc * SW - px) * Math.min(1, dt * 22);
  py += (step * SH - py) * Math.min(1, dt * 22);

  hop = Math.max(0, hop - dt * 7);

  draw2();
  drawPreview();
  drawRankingPreviews();
  
  function drawRankingPreviews() {
  if (view !== 'ranking') return;

  const records = sortRanking(
  onlineRankingRecords !== null
    ? [...onlineRankingRecords]
    : getRankingRecords()
);
  const canvases = scr.querySelectorAll('.ranking-character');

  canvases.forEach((c, i) => {
    const r = records[i];
    if (!r) return;

    const g = c.getContext('2d');

    g.clearRect(0, 0, 150, 190);

    g.fillStyle = 'rgba(255,255,255,.12)';
    g.beginPath();
    g.ellipse(75, 162, 40, 8, 0, 0, 7);
    g.fill();

    g.save();
    g.translate(75, 160);
    g.scale(1.9, 1.9);

    drawChar(
      g,
      0,
      0,
      1,
      (Math.sin(performance.now() / 300) + 1) * .03,
      0,
      r.skin || { eq: {}, body: null }
    );

    g.restore();
  });
}

  const b = $('bar');
  const bw = Math.round(stamina * 4) / 4 + '%';
  if (bw !== barW) { barW = bw; b.style.width = bw; }
  const bc = stamina < 25 ? C.warn : C.bar;
  if (bc !== barC) { barC = bc; b.style.background = bc; }

  requestAnimationFrame(frame);
}

const PAL = [
  {
    s: ['#4aa8ff', '#9fd6ff', '#fff1cf'],
    top: '#6a5cf0', top2: '#3a2ec0',
    side: '#2a2090', side2: '#16105a',
    edge: '#e8e4ff', glow: '#6a5cf0',
    orb: '#fff6d0', oy: .16, or: 34,
    cloud: 1, cc: '#ffffff', star: 0
  },
  {
    s: ['#2a2468', '#c9507a', '#ffb066'],
    top: '#8ff0ff', top2: '#2fb8e8',
    side: '#1b5aa8', side2: '#0d2f6a',
    edge: '#e6fcff', glow: '#2fb8e8',
    orb: '#ffd08a', oy: .52, or: 46,
    cloud: .7, cc: '#ff9aa8', star: .15
  },
  {
    s: ['#03061a', '#0e1646', '#273070'],
    top: '#b4f4ff', top2: '#43c8f2',
    side: '#3a8cf0', side2: '#1a4aa8',
    edge: '#eafcff', glow: '#43c8f2',
    orb: '#f4f1ff', oy: .17, or: 26,
    cloud: .12, cc: '#8fa0ff', star: 1
  },
  {
    s: ['#000000', '#05030f', '#150a35'],
    top: '#ffe0ff', top2: '#ee6dff',
    side: '#b060ff', side2: '#5a2aa8',
    edge: '#ffffff', glow: '#ee6dff',
    orb: '#6fd0ff', oy: .2, or: 40,
    cloud: 0, cc: '#000000', star: 1.5
  },
  {
    // 銀河（200段〜）
    s: ['#05010f', '#1a0b3d', '#4a1466'],
    top: '#b8fff4', top2: '#2fe0c8',
    side: '#14907f', side2: '#0a4a50',
    edge: '#ffffff', glow: '#2fe0c8',
    orb: '#ffd9f5', oy: .2, or: 40,
    cloud: 0, cc: '#000000', star: 1.8, gal: 1, neb: 1
  },
  {
    // 300段〜 オーロラ
    s: ['#02121a', '#07303a', '#0c4a4a'],
    top: '#ffd0f0', top2: '#ff5ac8',
    side: '#b0208a', side2: '#5a0a4a',
    edge: '#ffffff', glow: '#ff5ac8',
    orb: '#e8fff8', oy: .15, or: 22,
    cloud: 0, cc: '#000000', star: 1.4, deco: 'aurora'
  },
  {
    // 400段〜 ブラックホール
    s: ['#000000', '#0a0408', '#2a0d05'],
    top: '#e8f6ff', top2: '#7ac8ff',
    side: '#2f7ad0', side2: '#123c80',
    edge: '#ffffff', glow: '#7ac8ff',
    orb: '#000000', oy: .28, or: 1,
    cloud: 0, cc: '#000000', star: 1.2, deco: 'hole'
  },
  {
    // 500段〜 星雲の海
    s: ['#12042a', '#3a0a5a', '#0a3a5a'],
    top: '#f4ffb0', top2: '#b6f03a',
    side: '#4a8a14', side2: '#244a08',
    edge: '#ffffff', glow: '#b6f03a',
    orb: '#ffe9fa', oy: .2, or: 20,
    cloud: 0, cc: '#000000', star: 1.6, neb: 1.6, deco: 'sea'
  },
  {
    // 600段〜 天界
    s: ['#8ed8ff', '#fff2c8', '#ffd98a'],
    top: '#c060ff', top2: '#8a20d8',
    side: '#4a1296', side2: '#240a56',
    edge: '#ffffff', glow: '#a040ff',
    orb: '#fffbe8', oy: .16, or: 46,
    cloud: 1, cc: '#ffffff', star: 0, deco: 'rays'
  },
  {
    // 700段〜 時空の狭間
    s: ['#0a0220', '#1d0a4a', '#3a0a6a'],
    top: '#ffffff', top2: '#6ae0ff',
    side: '#1a8ad8', side2: '#0a3f8a',
    edge: '#ffffff', glow: '#6ae0ff',
    orb: '#c8a8ff', oy: .4, or: 30,
    cloud: 0, cc: '#000000', star: 1.2, deco: 'warp'
  }
];

// 段階の番号 → パレット番号（700段を超えたら、オーロラから順にくり返す）
const palIdx = i => i < 5 ? i : 5 + (i - 5) % 5;

function stageF(v) {
  let f =
    sm((v - 47) / 7) +
    sm((v - 77) / 7) +
    sm((v - 117) / 7) +
    sm((v - 197) / 7);

  for (let b = 300; b <= v + 10; b += 100) f += sm((v - (b - 3)) / 7);

  return f;
}

const GR = [
  { t: '#4fbf5c', h: '#8be58f', a: '#7a5230', b: '#3a2512' },
  { t: '#8fc94a', h: '#c4e86f', a: '#6e5a2a', b: '#3a2f14' },
  { t: '#b9bec6', h: '#e8ebef', a: '#6a6f78', b: '#363a42' }
];

const FL = ['#ff6b9a', '#ffffff', '#ffd93d', '#b58cff', '#ff8c42'];
const HC = ['#f6e3c4', '#d8ecf5', '#f3c9c9', '#dff0d0'];
const RC = ['#c0563b', '#4f6fa8', '#7a5a8a', '#3f8a5a'];

const rr = (k, n) => {
  const s = Math.sin(k * 127.1 + n * 311.7 + scene * 74.3) * 43758.5453;
  return s - Math.floor(s);
};

function scenery(y0) {
  if (y0 > H + 130) return;

  const L = (f, sp, fn) => {
    const o = camX * f;
    const a = Math.floor((o - W / 2 - 160) / sp);
    const b = Math.ceil((o + W / 2 + 160) / sp);

    for (let k = a; k <= b; k++) {
      fn(k, W / 2 + k * sp - o + (rr(k, 1) - .5) * sp * .5);
    }
  };

  ctx.globalAlpha = 1;

  if (scene === 0) {
    L(.35, 190, (k, x) => {
      ctx.fillStyle = rr(k, 2) > .5 ? '#8fd680' : '#76c46f';
      ctx.beginPath();
      ctx.ellipse(x, y0, 120 + rr(k, 3) * 90, 40 + rr(k, 4) * 55, 0, Math.PI, 0);
      ctx.fill();
    });

    L(1, 140, (k, x) => {
      if (rr(k, 5) < .3) return;

      const h = 26 + rr(k, 6) * 16;
      const r = 20 + rr(k, 7) * 10;

      ctx.fillStyle = '#7a4e2a';
      ctx.fillRect(x - 4, y0 - h, 8, h);

      ctx.fillStyle = '#2f9e4a';
      ctx.beginPath();
      ctx.arc(x, y0 - h - r * .6, r, 0, 7);
      ctx.fill();

      ctx.fillStyle = '#46b862';
      ctx.beginPath();
      ctx.arc(x - r * .3, y0 - h - r * .9, r * .55, 0, 7);
      ctx.fill();
    });
  } else if (scene === 1) {
    L(.3, 230, (k, x) => {
      const w = 90 + rr(k, 2) * 60;
      const h = 70 + rr(k, 3) * 60;

      ctx.fillStyle = '#8fa8c8';
      ctx.beginPath();
      ctx.moveTo(x - w, y0);
      ctx.lineTo(x, y0 - h);
      ctx.lineTo(x + w, y0);
      ctx.fill();
    });

    L(1, 22, (k, x) => {
      const h = 8 + rr(k, 2) * 20;
      const tx = x + (rr(k, 3) - .5) * 6;

      ctx.strokeStyle = '#3f9d47';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(tx, y0 - h);
      ctx.stroke();

      ctx.fillStyle = FL[Math.floor(rr(k, 4) * 5)];
      ctx.beginPath();
      ctx.arc(tx, y0 - h, 3.5, 0, 7);
      ctx.fill();
    });
  } else {
    L(.4, 70, (k, x) => {
      const h = 40 + rr(k, 2) * 60;
      const w = 36 + rr(k, 3) * 24;

      ctx.fillStyle = '#a3aec0';
      ctx.fillRect(x - w / 2, y0 - h, w, h);
    });

    L(1, 250, (k, x) => {
      const w = 96 + rr(k, 2) * 30;
      const h = 56 + rr(k, 3) * 22;

      ctx.fillStyle = HC[Math.floor(rr(k, 4) * 4)];
      ctx.fillRect(x - w / 2, y0 - h, w, h);

      ctx.fillStyle = RC[Math.floor(rr(k, 5) * 4)];
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 8, y0 - h);
      ctx.lineTo(x, y0 - h - 34);
      ctx.lineTo(x + w / 2 + 8, y0 - h);
      ctx.fill();

      ctx.fillStyle = '#bfe6ff';
      ctx.fillRect(x - w / 2 + 12, y0 - h + 14, 20, 18);
      ctx.fillRect(x + w / 2 - 32, y0 - h + 14, 20, 18);

      ctx.fillStyle = '#7a5230';
      ctx.fillRect(x - 7, y0 - 30, 14, 30);

      ctx.fillStyle = '#4a4f58';
      ctx.fillRect(x + 123, y0 - 110, 4, 110);
      ctx.fillRect(x + 111, y0 - 104, 28, 3);
    });
  }
}

const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

const mix = (a, b, t) =>
  'rgb(' + hx(a).map((v, i) =>
    Math.round(v + (hx(b)[i] - v) * t)
  ).join(',') + ')';

const nm = (a, b, t) => a + (b - a) * t;

const sm = x => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};

function stageK(v) {
  const f = stageF(v);
  const i = Math.floor(f);
  const t = f - i;
  const a = PAL[palIdx(i)];
  const b = PAL[palIdx(i + 1)];
  const K = {};

  ['top', 'top2', 'side', 'side2', 'edge', 'glow', 'orb', 'cc']
    .forEach(k => K[k] = mix(a[k], b[k], t));

  ['oy', 'or', 'cloud', 'star']
    .forEach(k => K[k] = nm(a[k], b[k], t));

  K.gal = nm(a.gal || 0, b.gal || 0, t);
  K.neb = nm(a.neb || 0, b.neb || 0, t);

  K.dec = {};
  if (a.deco) K.dec[a.deco] = (K.dec[a.deco] || 0) + (1 - t);
  if (b.deco) K.dec[b.deco] = (K.dec[b.deco] || 0) + t;

  K.s = [0, 1, 2].map(n => mix(a.s[n], b.s[n], t));

  return K;
}

/* 銀河の背景：星雲・渦巻き銀河・流れ星 */

function drawNebula(K) {
  if (K.neb < .01) return;

  [
    [.2, .25, '#ff4fd8', 170],
    [.8, .45, '#4fd8ff', 200],
    [.35, .75, '#7a4fff', 220],
    [.75, .9, '#ff8f4f', 160]
  ].forEach(([bx, by, c, r], i) => {
    const x = W * bx - camX * .02 * (i + 1);
    const y = ((H * by + camY * .08 * (i % 3 + 1)) % (H * 1.3)) - H * .15;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);

    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.globalAlpha = .32 * K.neb;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  });

  const t = performance.now() / 1000;
  const ph = t % 3.5;

  if (ph < .7) {
    const u = ph / .7;
    const x = W * (1 - u * .7);
    const y = H * .08 + u * H * .25 + (Math.floor(t / 3.5) % 3) * H * .12;

    ctx.globalAlpha = (1 - u) * K.neb;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 50, y - 25);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
}

function drawGalaxy(K, ox, oy) {
  if (K.gal < .01) return;

  const R = 70;
  const t = performance.now() / 7000;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(-.5);
  ctx.scale(1, .55);

  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  core.addColorStop(0, 'rgba(255,240,200,' + (.95 * K.gal) + ')');
  core.addColorStop(.35, 'rgba(255,150,230,' + (.45 * K.gal) + ')');
  core.addColorStop(1, 'rgba(120,60,255,0)');

  ctx.globalAlpha = 1;
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, 7);
  ctx.fill();

  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 70; i++) {
      const th = i * .2 + arm * Math.PI + t;
      const rad = 4 + i * .9;

      ctx.globalAlpha = K.gal * (1 - i / 80);
      ctx.fillStyle = i % 3 ? '#ffffff' : '#ffb3f0';
      ctx.beginPath();
      ctx.arc(Math.cos(th) * rad, Math.sin(th) * rad, 1.2 + (i % 4 === 0 ? .8 : 0), 0, 7);
      ctx.fill();
    }
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

const DECO = {
  aurora(a) {
    const t = performance.now();

    ['#3dffb0', '#4ac8ff', '#b06bff'].forEach((c, j) => {
      const base = H * (.16 + .13 * j);
      const h = H * .38;
      const g = ctx.createLinearGradient(0, base - 30, 0, base + h);

      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(.25, c);
      g.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = .5 * a;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, base + h);

      for (let x = 0; x <= W + 12; x += 12) {
        ctx.lineTo(x, base + Math.sin(x * .012 + t * .0007 * (j + 1) + j * 2) * 28);
      }

      ctx.lineTo(W, base + h);
      ctx.closePath();
      ctx.fill();
    });
  },

  hole(a) {
    const R = 26;

    ctx.save();
    ctx.translate(W * .7, H * .28);
    ctx.globalAlpha = a;

    ctx.save();
    ctx.rotate(-.3);
    ctx.scale(1, .35);

    const g = ctx.createRadialGradient(0, 0, R * .9, 0, 0, R * 2.8);
    g.addColorStop(0, 'rgba(255,230,160,1)');
    g.addColorStop(.35, 'rgba(255,140,40,.85)');
    g.addColorStop(1, 'rgba(255,80,0,0)');

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R * 2.8, 0, 7);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, 7);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,200,120,.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, R + 1, 0, 7);
    ctx.stroke();
    ctx.restore();
  },

  sea(a) {
    const t = performance.now();

    ['#ff4fd8', '#4fd8ff', '#7a4fff', '#ffb04f'].forEach((c, j) => {
      const base = H * (.5 + .1 * j);

      ctx.globalAlpha = .28 * a;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, H);

      for (let x = 0; x <= W + 12; x += 12) {
        ctx.lineTo(x, base + Math.sin(x * .02 + t * .001 * (j + 1) + j) * 14);
      }

      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    });
  },

  rays(a) {
    const t = performance.now() / 1000;

    ctx.fillStyle = '#fff8d2';

    for (let j = 0; j < 6; j++) {
      const ang = -.9 + j * .36 + Math.sin(t * .4 + j) * .04;
      const L = H * 1.3;
      const w = .09;

      ctx.globalAlpha = .17 * a;
      ctx.beginPath();
      ctx.moveTo(W * .7, -20);
      ctx.lineTo(W * .7 + Math.sin(ang - w) * L, -20 + Math.cos(ang - w) * L);
      ctx.lineTo(W * .7 + Math.sin(ang + w) * L, -20 + Math.cos(ang + w) * L);
      ctx.closePath();
      ctx.fill();
    }
  },

  warp(a) {
    const t = performance.now();
    const cx = W / 2;
    const cy = H * .4;
    const mr = Math.max(W, H);

    ctx.strokeStyle = '#d8c8ff';
    ctx.lineWidth = 1.5;

    for (let k = 0; k < 60; k++) {
      const ang = k * (Math.PI * 2 / 60) + (k % 3) * .02;
      const u = (t / 1400 + k * .137) % 1;
      const r0 = u * u * mr * .7;
      const r1 = r0 + 8 + u * 70;

      ctx.globalAlpha = Math.min(1, u * 1.2) * .7 * a;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    ctx.globalAlpha = .5 * a;
    ctx.strokeStyle = '#9a6bff';
    ctx.lineWidth = 2;

    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 40 + k * 26, 14 + k * 9, t / 3000 * (k % 2 ? -1 : 1), 0, 7);
      ctx.stroke();
    }
  }
};

function drawDeco(K) {
  Object.keys(K.dec).forEach(k => {
    if (K.dec[k] > .01) DECO[k](K.dec[k]);
  });

  ctx.globalAlpha = 1;
}

function draw2() {
  const K = stageK(camY / SH);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, K.s[0]);
  g.addColorStop(.55, K.s[1]);
  g.addColorStop(1, K.s[2]);

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  drawNebula(K);

  const ox = W * .74;
  const oy = H * K.oy;

  ctx.fillStyle = K.orb;

  [
    [K.or * 2.8, .1],
    [K.or * 1.8, .18],
    [K.or, 1]
  ].forEach(([r, a]) => {
    ctx.globalAlpha = a * (1 - K.gal);
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, 7);
    ctx.fill();
  });

  drawGalaxy(K, ox, oy);
  drawDeco(K);

  ctx.fillStyle = K.cc;

  for (let j = 0; j < 6; j++) {
    let cx = (((j * 173) % 100) / 100 * W * 1.4 - camX * .12) % (W * 1.4);
    if (cx < 0) cx += W * 1.4;

    const cy = (((j * 91) % 100) / 100 * H * 1.3 + camY * .18) % (H * 1.3);

    ctx.globalAlpha = .7 * K.cloud;
    ctx.beginPath();
    ctx.ellipse(cx - W * .2, cy - H * .1, 90 + j * 17, 16 + j * 3, 0, 0, 7);
    ctx.fill();
  }

  ctx.fillStyle = C.star;

  for (let i = 0; i < 46; i++) {
    const d = .1 + (i % 4) * .09;

    let sx0 = ((i * 97) % 100) / 100 * W - camX * d * .3;
    sx0 = ((sx0 % W) + W) % W;

    const sy0 = (((i * 53) % 100) / 100 * H * 1.2 + camY * d) % (H * 1.2);

    ctx.globalAlpha = Math.min(1, (.25 + d * 1.4) * K.star);
    ctx.beginPath();
    ctx.arc(sx0, sy0, 1 + (i % 3) * .6, 0, 7);
    ctx.fill();
  }

  const sx = c => W / 2 + c * SW - camX;
  const sy = r => H * .62 - (r * SH - camY);

  const from = Math.max(0, step - 8);
  const to = step + Math.ceil(H / SH) + 2;
  const w = SW * .94;
  const th = SH * .46;
  const sh = SH * .98;
  const gy0 = sy(0);

  scenery(gy0);

  if (gy0 < H) {
    const G = GR[scene];
    const gg = ctx.createLinearGradient(0, gy0, 0, H);

    gg.addColorStop(0, G.a);
    gg.addColorStop(1, G.b);

    ctx.fillStyle = gg;
    ctx.fillRect(0, gy0, W, H - gy0);

    ctx.fillStyle = 'rgba(0,0,0,.2)';

    for (let k = 0; k < 30; k++) {
      let gx = (((k * 71) % 100) / 100 * W * 1.5 - camX) % (W * 1.5);
      if (gx < 0) gx += W * 1.5;

      if (scene < 2) {
        ctx.fillRect(
          gx - W * .25,
          gy0 + 16 + ((k * 37) % 100) / 100 * (H - gy0),
          10,
          4
        );
      }
    }

    if (scene === 2) {
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      const o = ((camX % 60) + 60) % 60;

      for (let x = -o; x < W; x += 60) {
        ctx.fillRect(x, gy0 + (H - gy0) * .4, 28, 4);
      }
    }

    ctx.fillStyle = G.t;
    ctx.fillRect(0, gy0, W, 10);

    ctx.fillStyle = G.h;
    ctx.fillRect(0, gy0, W, 3);

    ctx.fillStyle = 'rgba(8,8,30,.45)';
    ctx.fillRect(0, gy0 + 10, W, 2);
  }

  const spr = (typeof getStairSprite === 'function') ? getStairSprite(K, w, sh, th) : null;

  for (let i = Math.max(1, from); i <= to; i++) {
    const x = sx(cols[i]) - w / 2;
    const y = sy(i);

    // 画面外の段は描かない
    if (y > H + 40 || y + sh < -40) continue;

    ctx.globalAlpha = Math.max(.88, 1 - Math.max(0, i - step) * .01);

    // 軽量化：段の見た目を1枚の絵にしておき、使い回す（見た目は同じ）
    if (spr) {
      ctx.drawImage(spr.cv, x - spr.pad, y - spr.pad, spr.w, spr.h);
      continue;
    }

    // 外側の明るいふち（暗い背景でも段の形が浮かぶ）
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, sh, 5);
    ctx.stroke();

    const gs = ctx.createLinearGradient(0, y, 0, y + sh);
    gs.addColorStop(0, K.side);
    gs.addColorStop(1, K.side2);

    // 影（段が背景から浮き上がって見える）
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = gs;
    ctx.beginPath();
    ctx.roundRect(x, y, w, sh, 5);
    ctx.fill();
    ctx.restore();

    // 内側の暗いふち（明るい背景でも形がはっきりする）
    ctx.strokeStyle = 'rgba(6,6,24,.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(x, y, w, sh, 5);
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = K.glow;
    ctx.shadowBlur = 12;

    const gt = ctx.createLinearGradient(0, y, 0, y + th);
    gt.addColorStop(0, K.top);
    gt.addColorStop(1, K.top2);

    ctx.fillStyle = gt;
    ctx.beginPath();
    ctx.roundRect(x, y, w, th, [5, 5, 2, 2]);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = K.edge;
    ctx.fillRect(x + 4, y + 2, w - 8, 2);
  }

  ctx.globalAlpha = 1;

  if (state === 'over' && fall) {
    fy += vy * (1 / 60);
    vy += 30;
  } else {
    fy = 0;
  }

  const x = W / 2 + px - camX;
  const gy = H * .62 - (py - camY) - (hop * 14) + fy;

  if (!fall) {
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath();
    ctx.ellipse(x, H * .62 - (py - camY) + 2, 13, 4, 0, 0, 7);
    ctx.fill();
  }

  drawChar(ctx, x, gy, face, hop, fall ? face * Math.min(1.5, fy / 120) : 0);
}

/* セーブデータ */

const save = {
  coins: 500,
  inv: {},
  eq: {},
  pity: 0,
  mute: false
};

try {
  const s = JSON.parse(localStorage.getItem('stairsSave') || '{}');
  if (s.coins != null) Object.assign(save, s);
} catch (e) {}

// ↓ 動作確認用のコイン付与
save.coins = 500;
persist();

function persist() {
  try {
    localStorage.setItem('stairsSave', JSON.stringify(save));
  } catch (e) {}
}

/* 画面管理 */

let view = 'lobby';
let tab = 'P';



const scr = $('scr');

/* ===== ランキング機能 ===== */

const RANKING_KEY = 'infiniteStairsRanking_v1';

let rankingStartedAt = null;
let rankingResultSaved = false;
let rankingCurrentSkin = null;
let onlineRankingRecords = null;

function getRankingRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RANKING_KEY) || '[]');
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function sortRanking(records) {
  return records.sort((a, b) =>
    (Number(b.steps) - Number(a.steps)) ||
    (Number(a.timeMs) - Number(b.timeMs))
  );
}

function formatRankingTime(ms) {
  const totalMs = Math.max(0, Number(ms) || 0);

  // 0.01秒単位にする
  const totalCentiseconds = Math.floor(totalMs / 10);

  const min = Math.floor(totalCentiseconds / 6000);
  const sec = ((totalCentiseconds % 6000) / 100).toFixed(2);

  return min > 0
    ? `${min}分${sec.padStart(5, '0')}秒`
    : `${sec}秒`;
}

function rankingStart() {
  rankingStartedAt = performance.now();
  rankingResultSaved = false;

  rankingCurrentSkin = {
    eq: { ...(save.eq || {}) },
    body: save.body || null
  };
}

function rankingSaveResult(steps) {
  if (rankingStartedAt === null || rankingResultSaved) return;

  const timeMs = Math.floor(performance.now() - rankingStartedAt);
  const finalSteps = Math.max(0, Math.floor(Number(steps) || 0));
  const skin = rankingCurrentSkin || { eq: {}, body: null };

  const records = getRankingRecords();

  records.push({
    steps: finalSteps,
    timeMs,
    date: new Date().toISOString(),
    skin
  });

  try {
    localStorage.setItem(RANKING_KEY, JSON.stringify(records));

    rankingResultSaved = true;
    rankingStartedAt = null;

  } catch (e) {
    console.error('ランキングを保存できませんでした', e);
    return;
  }

  fetch(RANKING_API + 'ranking_save.php', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      score: finalSteps,
      play_time: timeMs,
      skin: JSON.stringify(skin)
    })
  })
  .then(response => {
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }
    return response.json();
  })
  .then(data => {
    if (!data.success) {
      throw new Error(data.message || '保存失敗');
    }

    console.log('オンラインランキング保存成功');
  })
  .catch(error => {
    console.error('オンラインランキング保存失敗:', error);
  });
}

// 排出確率（確認用の設定のまま）
const RAR = [
  { k: 'N',   p: 40,   s: '40.0', c: '#b8c0cc', n: 'ノーマル' },
  { k: 'R',   p: 30,   s: '30.0', c: '#5aa0ff', n: 'レア' },
  { k: 'SR',  p: 18,   s: '18.0', c: '#b06bff', n: 'スーパーレア' },
  { k: 'SSR', p: 9,    s: '9.0',  c: '#ffc233', n: 'ダブルスーパーレア' },
  { k: 'UR',  p: 2.5,  s: '2.5',  c: '#ff5a6a', n: 'ウルトラレア' },
  { k: 'LR',  p: .45,  s: '0.45', c: '#2ee6c8', n: 'レジェンドレア' },
  { k: 'MR',  p: .05,  s: '0.05', c: '#ff7bf0', n: 'ミシックレア' }
];
const REF = [5, 10, 20, 50, 100, 300, 1000];
// ダブリでもらえる💎結晶（N〜SSR=0 / UR=5 / LR=10 / MR=20）
const CRYSTAL_DUP = [0, 0, 0, 0, 5, 10, 20];

const SL = [
  ['P', 'ズボン'],
  ['T', '服'],
  ['H', '頭'],
  ['M', '背中']
];

const SLN = {
  P: 'ズボン',
  T: '服',
  H: '帽子',
  M: 'マント'
};

const NM = {
  P: [
    'ベージュのズボン',
    'ブルーデニムパンツ',
    'オリーブカーゴパンツ',
    '金ラインの黒ズボン',
    'ネオンピンクレギンス',
    '深緑の竜鱗ズボン',
    '星紫の銀河パンツ'
  ],
  T: [
    '白いTシャツ',
    'グレーパーカー',
    'ベージュトレンチコート',
    'ロングコート【蒼】',
    'ロングコート【紅蓮】',
    'ロングコート【黄金】',
    'ロングコート【星空】'
  ],
  H: [
    '赤いキャップ',
    '緑のニット帽',
    '黒いシルクハット',
    '紫のウィザードハット',
    '黄金の王冠',
    '銀灰の竜のかぶと',
    '星の光輪'
  ],
  M: [
    '茶色のボロマント',
    '赤いマント',
    '紫のロイヤルマント',
    '漆黒のマント',
    '炎のマント',
    '光翼のマント',
    '銀河のマント'
  ]
};

// MRの追加アイテム（id の2文字目の「6」がMR）
const EXN = {
  T6b: '漆黒の剣士コート',
  T6c: '閃光の騎士服',
  T6d: '金木犀の騎士鎧',
  T6e: '青薔薇の剣士服',
  T6f: '蒼銀の騎士ドレス',
  T6g: '白黒のスポーツジャケット',
  P6b: '色落ちブルージーンズ',

  // UR：パーカー
  T4d: 'ブラック×ブルーのパーカー',

  // LR：セーラー服（上と下で別アイテム）
  T5d: '白セーラー服【上】',
  T5e: '黒セーラー服【上】',
  P5d: '白セーラー服のスカート',
  P5e: '黒セーラー服のスカート',

  // MR：コーデ（上と下で別アイテム）
  T6h: 'ワインレッドのジャンパースカート',
  P6d: '黒タイツとロングブーツ',
  T6i: '黒のロングコート【緑シャツ】',
  P6e: '黒ハイウエストパンツと厚底ブーツ',

  // 追加の帽子（10種）
  H0c: 'ヘッドバンド',
  H1c: 'ヘッドホン',
  H2c: 'サンタ帽',
  H2d: 'コック帽',
  H3c: '海賊帽',
  H3d: 'パイロットゴーグル帽',
  H4d: 'うさ耳カチューシャ',
  H4e: 'ユニコーンのツノ',
  H5d: '太陽の冠',
  H6c: '銀河の王冠',

  // 追加の背中（10種）
  M0c: 'リュックサック',
  M1c: 'ゆうしゃの盾',
  M1d: 'ハートの風船',
  M2c: '冒険者の剣',
  M2d: 'トンボの羽',
  M3c: 'ジェットパック',
  M3d: '大きなリボン',
  M4e: 'ステンドグラスの翼',
  M5e: '雷光の翼',
  M6d: '星環の天輪',

  // ズボン
  P0b: 'ショートパンツ',
  P1b: 'チェックのミニスカート',
  P2b: '黒のスキニーパンツ',
  P3b: '白銀の騎士ズボン',
  P4b: 'ハートのフリルスカート',
  P4c: '氷結のスリムパンツ',
  P5b: '星屑のチュチュ',
  P5c: '雷鳴の黒革パンツ',
  P6c: '銀河のプリーツスカート',

  // 服
  T0b: 'ボーダーシャツ',
  T1b: 'デニムジャケット',
  T2b: 'ライダースジャケット',
  T3b: '白衣のロングコート',
  T4b: 'ハートのメイド服',
  T4c: '黒騎士の鎧',
  T5b: '天使のワンピース',
  T5c: '竜騎士のロングコート',

  // 頭
  H0b: '麦わら帽子',
  H1b: 'ねこ耳カチューシャ',
  H2b: 'ベレー帽',
  H3b: '騎士の兜',
  H4b: 'ハートの光輪',
  H4c: '雷の光輪',
  H5b: '天使の輪',
  H5c: '堕天の黒輪',
  H6b: '虹の光輪',

  // 背中（マント・翼）
  M0b: 'ずきんマント',
  M1b: 'ちいさな天使の羽',
  M2b: 'こうもりの羽',
  M3b: '白鳥の翼',
  M4b: '天使の翼',
  M4c: '悪魔の翼',
  M4d: 'ちょうの羽',
  M5b: '不死鳥の翼',
  M5c: '氷晶の翼',
  M5d: 'オーロラのマント',
  M6b: '虹の六枚翼',
  M6c: '星夜の翼'
};

// 専用の絵を持つ服
const SPECIAL = ['T6c', 'T6d', 'T6e', 'T6f', 'T6g', 'T4b', 'T4c', 'T5b', 'T5c',
  'T4d', 'T5d', 'T5e', 'T6h', 'T6i'];

const IDS = {};

SL.forEach(([s]) => {
  IDS[s] = [0, 1, 2, 3, 4, 5, 6].map(r => s + r);
});

IDS.P.push('P5d', 'P5e', 'P6d', 'P6e', 'P6b', 'P0b', 'P1b', 'P2b', 'P3b', 'P4b', 'P4c', 'P5b', 'P5c', 'P6c');
IDS.T.push('T4d', 'T5d', 'T5e', 'T6h', 'T6i', 'T6b', 'T6c', 'T6d', 'T6e', 'T6f', 'T6g', 'T0b', 'T1b', 'T2b', 'T3b', 'T4b', 'T4c', 'T5b', 'T5c');
IDS.H.push('H0c', 'H1c', 'H2c', 'H2d', 'H3c', 'H3d', 'H4d', 'H4e', 'H5d', 'H6c', 'H0b', 'H1b', 'H2b', 'H3b', 'H4b', 'H4c', 'H5b', 'H5c', 'H6b');
IDS.M.push('M0c', 'M1c', 'M1d', 'M2c', 'M2d', 'M3c', 'M3d', 'M4e', 'M5e', 'M6d', 'M0b', 'M1b', 'M2b', 'M3b', 'M4b', 'M4c', 'M4d', 'M5b', 'M5c', 'M5d', 'M6b', 'M6c');

// 一覧はレアリティ順に並べる
Object.keys(IDS).forEach(k => IDS[k].sort((a, b) => a[1] - b[1]));

const itemOf = id => ({
  id,
  slot: id[0],
  r: +id[1],
  name: EXN[id] || NM[id[0]][+id[1]],
  long: id[0] === 'T' && +id[1] >= 2
});

function col(r, m) {
  if (r === 6) {
    return 'hsl(' + ((performance.now() / 8) % 360) + ',85%,' +
      [62, 35, 82][m] + '%)';
  }

  const c = RAR[r].c;

  return m === 0
    ? c
    : m === 1
      ? mix(c, '#000000', .45)
      : mix(c, '#ffffff', .55);
}

const ITC = {
  P0: ['#b9a47e', '#ead9b5'],
  P1: ['#245b9e', '#8fc7ff'],
  P2: ['#596b2d', '#b0c96a'],
  P3: ['#20202a', '#ffd447'],
  P4: ['#21152f', '#ff35c8'],
  P5: ['#174b35', '#78d99b'],
  P6: ['#17123f', '#a58bff'],
  P6b: ['#2f5a94', '#86aee0'],

  T0: ['#f5f5f2', '#ffffff'],
  T1: ['#626b78', '#b9c2cf'],
  T2: ['#ad8656', '#ead2a6'],
  T3: ['#174fc2', '#8bcaff'],
  T4: ['#a90f2b', '#ff786f'],
  T5: ['#bd8610', '#ffe27a'],
  T6: ['#101b50', '#91baff'],

  H0: ['#c62828', '#ff8a80'],
  H1: ['#267b4b', '#a8edc2'],
  H2: ['#111116', '#d9d9e2'],
  H3: ['#54218c', '#c69aff'],
  H4: ['#d6a900', '#fff0a0'],
  H5: ['#59616d', '#d9e0e8'],
  H6: ['#ffe27a', '#ffffff'],

  M0: ['#76502f', '#c49a68'],
  M1: ['#b5122b', '#ff8a9a'],
  M2: ['#542080', '#d5a5ff'],
  M3: ['#101014', '#555568'],
  M4: ['#e04412', '#ffd23d'],
  M5: ['#eaf5ff', '#8edcff'],
  M6: ['#11143f', '#a77aff']
};

Object.assign(ITC, {
  P0b: ['#6b7a90', '#b8c4d6'],
  P1b: ['#b8283a', '#ffd6dc'],
  P2b: ['#1a1a20', '#6a6a7c'],
  P3b: ['#f2f2f6', '#e2b93a'],
  P4b: ['#ff8fbf', '#ffffff'],
  P4c: ['#7fd3f2', '#e6faff'],
  P5b: ['#c7a8ff', '#ffffff'],
  P5c: ['#15151b', '#ffe34a'],
  P6c: ['#241a5a', '#c3a8ff'],
  P6b: ['#2f5a94', '#86aee0'],

  T0b: ['#f5f5f2', '#2a4a8a'],
  T1b: ['#3b6fb5', '#a8c8f0'],
  T2b: ['#1a1a20', '#c0c0d0'],
  T3b: ['#f4f6fa', '#9fb2d0'],

  H0b: ['#e8c56a', '#c0392b'],
  H1b: ['#ffb3c8', '#ff6f9f'],
  H2b: ['#c0392b', '#7a1e16'],
  H3b: ['#9aa2b0', '#d03a2a'],
  H4b: ['#ff7eb6', '#ffd6ea'],
  H4c: ['#ffe34a', '#6fe7ff'],
  H5b: ['#ffe27a', '#ffffff'],
  H5c: ['#1a1a22', '#e0243a'],
  H6b: ['#ffffff', '#ffffff'],

  M0b: ['#c46a8a', '#ffd0e0'],
  M5d: ['#1e9d8a', '#b6fff0'],

  T4d: ['#16161c', '#8fd3f2'],
  T5d: ['#f4f6fa', '#2a3a6a'],
  T5e: ['#161b33', '#f4f4f8'],
  P5d: ['#1c2547', '#8896c4'],
  P5e: ['#141a33', '#e8e8f0'],
  T6h: ['#8a1c2b', '#ff8a9a'],
  T6i: ['#14141a', '#2f7a55'],
  P6d: ['#15151b', '#c8ccd8'],
  P6e: ['#15151a', '#9aa0b0'],

  H0c: ['#e8483a', '#ffffff'],
  H1c: ['#2b2f3a', '#ff5a8a'],
  H2c: ['#d62a2a', '#ffffff'],
  H2d: ['#fafafa', '#c9c9d4'],
  H3c: ['#15151a', '#ffd23d'],
  H3d: ['#8a5a2e', '#6fd6ff'],
  H4d: ['#ffffff', '#ff9ac4'],
  H4e: ['#fff4fb', '#ffd23d'],
  H5d: ['#ffd23d', '#fff3a0'],
  H6c: ['#1b1448', '#c3a8ff']
});

/* ===== 追加ファッション：各レアリティにズボン10種・服10種 =====
   既存のID体系・ガチャ確率・セーブ形式は変更せず、既存の着せ替えに追加します。
*/
const NEW_FASHION_NAMES = {
  P: [
  [
    "ミルクティー・チノパン",
    "キャンバスショートパンツ",
    "サンドベージュ・ワイド",
    "フォレストカーゴ",
    "クラシックデニム",
    "ストリートジョガー",
    "ネイビースラックス",
    "リラックスリネンパンツ",
    "アッシュグレーパンツ",
    "カフェモカハーフパンツ"
  ],
  [
    "ブルーノイズ・デニム",
    "チェッカーボードパンツ",
    "ワインレッドスキニー",
    "ミントラインジャージ",
    "レトロトラックパンツ",
    "ブラックカーゴ・ベルト付き",
    "ラベンダープリーツ",
    "サイドラインワイドパンツ",
    "コーラルショートパンツ",
    "スモークグレースラックス"
  ],
  [
    "ミッドナイト・テーパード",
    "シルバーラインパンツ",
    "ローズチェック・キュロット",
    "アーバンカーゴパンツ",
    "アイスブルー・ワイドデニム",
    "モスグリーン乗馬パンツ",
    "パープルベルボトム",
    "クラシックプリーツ",
    "レザールックパンツ",
    "星刺繍ジョガー"
  ],
  [
    "蒼炎のブレイズパンツ",
    "ルビークロス・スラックス",
    "白銀の騎士キュロット",
    "深海のスケイルパンツ",
    "ネオンシティ・ジョガー",
    "黒曜石のカーゴ",
    "月光サテンパンツ",
    "紅蓮のフレアパンツ",
    "蒼天のプリーツ",
    "エメラルド・ガードパンツ"
  ],
  [
    "クリムゾン・アーマードパンツ",
    "星屑のベルベットパンツ",
    "氷晶のワイドパンツ",
    "雷紋ハイウエスト",
    "白夜のプリーツスカート",
    "深紅のロングブーツパンツ",
    "蒼銀のスーツパンツ",
    "幻影のグラデーションパンツ",
    "金糸の貴族キュロット",
    "ネオンフェニックスパンツ"
  ],
  [
    "天穹のセレスティアルパンツ",
    "深淵のノワールパンツ",
    "翠玉竜の鱗鎧パンツ",
    "白銀月のロングスカート",
    "星詠みの魔導パンツ",
    "焔帝のバトルパンツ",
    "氷華のフリルキュロット",
    "暁光の騎士パンツ",
    "夜桜のシルクパンツ",
    "極光のプリズムパンツ"
  ],
  [
    "MR・銀河皇帝のレガリア",
    "MR・星屑のプリンセスドレスパンツ",
    "MR・天使猫のふわもこボトム",
    "MR・黒薔薇のヴァンパイアパンツ",
    "MR・虹晶竜のアーマーレギンス",
    "MR・月兎のミルキーブルマ",
    "MR・時空王のクロノパンツ",
    "MR・花冠の妖精フリルパンツ",
    "MR・蒼穹フェニックスの羽衣",
    "MR・夢色ユニコーンのスカート"
  ]
],
  T: [
  [
    "オフホワイト・ロンT",
    "ネイビーのボーダーシャツ",
    "サンセット半袖シャツ",
    "ミントグリーンパーカー",
    "ココア色のニット",
    "ライトデニムシャツ",
    "シンプル黒タートル",
    "クリーム色のカーディガン",
    "レトロスポーツT",
    "チェック柄ネルシャツ"
  ],
  [
    "スカイブルー・スタジャン",
    "ローズピンクパーカー",
    "オリーブミリタリージャケット",
    "モノクロ・ラグランT",
    "ラベンダーニット",
    "ストリートフーディー",
    "レッドラインジャケット",
    "アイボリーのベスト",
    "ネイビーブレザー",
    "サクラ色のカーディガン"
  ],
  [
    "ミッドナイト・ライダース",
    "銀糸のショートコート",
    "ローズゴールド・ジャケット",
    "アクアマリンパーカー",
    "クラシック燕尾ベスト",
    "黒猫フードパーカー",
    "エメラルドのロングカーデ",
    "星柄ナイトシャツ",
    "白銀のテーラード",
    "紫紺のマジシャンコート"
  ],
  [
    "蒼炎のバトルジャケット",
    "紅蓮のロングコート",
    "白銀騎士の胸当て",
    "深海のマリンコート",
    "ネオンシティ・ブルゾン",
    "黒曜石のアサシン服",
    "月光のローブ",
    "エメラルド竜騎士服",
    "暁のスカイジャケット",
    "雷鳴のストライカー服"
  ],
  [
    "天使のシフォンブラウス",
    "漆黒の貴族ジャケット",
    "氷晶のプリンセスコート",
    "紅玉の将校服",
    "星屑のセーラーブラウス",
    "蒼銀のロイヤルコート",
    "フェニックスの舞踏服",
    "深淵のフードマント服",
    "金糸刺繍の礼装",
    "ネオン・ステージ衣装"
  ],
  [
    "天穹のセラフィムローブ",
    "深淵のダークメイジ服",
    "翠玉竜の皇騎士鎧",
    "白銀月のプリンセスコート",
    "星詠みの魔導礼装",
    "焔帝のバトルドレス",
    "氷華のフリルワンピース",
    "暁光の聖騎士服",
    "夜桜のシルク着物",
    "極光のプリズムジャケット"
  ],
  [
    "MR・銀河皇帝の正装",
    "MR・星屑のプリンセスドレス",
    "MR・天使猫のふわもこパーカー",
    "MR・黒薔薇のヴァンパイア礼装",
    "MR・虹晶竜の神装鎧",
    "MR・月兎のミルキーワンピース",
    "MR・時空王のクロノマント",
    "MR・花冠の妖精ドレス",
    "MR・蒼穹フェニックスの羽衣",
    "MR・夢色ユニコーンのフリルドレス"
  ]
]
};
const NEW_FASHION_PALETTES = [
  [
    [
      "#c7b99e",
      "#f3e7d0"
    ],
    [
      "#456b8a",
      "#b8d8ed"
    ],
    [
      "#b28b61",
      "#e6c99d"
    ],
    [
      "#557b59",
      "#b4d0a0"
    ],
    [
      "#36577b",
      "#9fc6e8"
    ],
    [
      "#66717f",
      "#c6d0da"
    ],
    [
      "#293a56",
      "#9db7d8"
    ],
    [
      "#a4a18d",
      "#e5ddc8"
    ],
    [
      "#62646f",
      "#bfc2ca"
    ],
    [
      "#a47755",
      "#e3bd91"
    ]
  ],
  [
    [
      "#2467a0",
      "#8dc7f2"
    ],
    [
      "#bd5574",
      "#ffd0df"
    ],
    [
      "#536b3b",
      "#b6ce83"
    ],
    [
      "#454c5e",
      "#d4d9e4"
    ],
    [
      "#8266a5",
      "#d7c3f2"
    ],
    [
      "#242b42",
      "#6f91c9"
    ],
    [
      "#9d3045",
      "#f08b9a"
    ],
    [
      "#e4e2d8",
      "#ffffff"
    ],
    [
      "#263e68",
      "#93b7e8"
    ],
    [
      "#d987a7",
      "#ffd5e5"
    ]
  ],
  [
    [
      "#222b48",
      "#7189b8"
    ],
    [
      "#7b879b",
      "#e1e8f2"
    ],
    [
      "#9e5279",
      "#f0b8d3"
    ],
    [
      "#278b9c",
      "#a5edf0"
    ],
    [
      "#34384c",
      "#b9b5c9"
    ],
    [
      "#292b3b",
      "#7d83a8"
    ],
    [
      "#386e58",
      "#a9d8b9"
    ],
    [
      "#34315f",
      "#a99de5"
    ],
    [
      "#b3b9c7",
      "#f4f5fb"
    ],
    [
      "#59457f",
      "#c5a9ed"
    ]
  ],
  [
    [
      "#173d76",
      "#4db6ff"
    ],
    [
      "#791d35",
      "#f05a70"
    ],
    [
      "#b6c4d7",
      "#ffffff"
    ],
    [
      "#155c75",
      "#63d4e5"
    ],
    [
      "#202b52",
      "#38d9ff"
    ],
    [
      "#171923",
      "#6e7187"
    ],
    [
      "#59428b",
      "#c6a5ff"
    ],
    [
      "#15584c",
      "#79d9b4"
    ],
    [
      "#b4d9f4",
      "#ffffff"
    ],
    [
      "#5b2c86",
      "#d58aff"
    ]
  ],
  [
    [
      "#8e243f",
      "#ff9eaa"
    ],
    [
      "#29263e",
      "#b7a5d7"
    ],
    [
      "#75cce5",
      "#eaffff"
    ],
    [
      "#9b4a27",
      "#f3bb66"
    ],
    [
      "#344d82",
      "#c3d7ff"
    ],
    [
      "#34445e",
      "#d5e5f7"
    ],
    [
      "#a43f55",
      "#ffd2a9"
    ],
    [
      "#27223e",
      "#8b83c8"
    ],
    [
      "#a67a2c",
      "#f7df8c"
    ],
    [
      "#612b70",
      "#ef8bd9"
    ]
  ],
  [
    [
      "#d5c4ff",
      "#fff4ff"
    ],
    [
      "#15182e",
      "#7583b8"
    ],
    [
      "#1b5e53",
      "#9ce8c7"
    ],
    [
      "#dcecff",
      "#ffffff"
    ],
    [
      "#51408d",
      "#c4b2ff"
    ],
    [
      "#7d251d",
      "#ff9b66"
    ],
    [
      "#f1d6ef",
      "#ffffff"
    ],
    [
      "#9b7a32",
      "#ffe6a0"
    ],
    [
      "#5b2548",
      "#e9a9d0"
    ],
    [
      "#39a9b4",
      "#d6ffff"
    ]
  ],
  [
    [
      "#fff0b8",
      "#ff9c48"
    ],
    [
      "#f6d7ff",
      "#fff5ff"
    ],
    [
      "#f5d8ee",
      "#ffffff"
    ],
    [
      "#21172f",
      "#b64b82"
    ],
    [
      "#a8f6ff",
      "#eaffff"
    ],
    [
      "#ffe8b8",
      "#fff8e6"
    ],
    [
      "#a7c7ff",
      "#e7f3ff"
    ],
    [
      "#ffd3ec",
      "#fff8ff"
    ],
    [
      "#9deaff",
      "#fff3d0"
    ],
    [
      "#f3c9ff",
      "#fff2ff"
    ]
  ]
];
const NEW_PANTS_STYLE = {};
const NEW_TOP_STYLE = {};
const NEW_FASHION_IDS = { P: [], T: [] };
const NEW_STYLE_ACCENTS = ['#ffffff', '#ffd76b', '#9be7ff', '#ff9acb', '#b7a2ff', '#9ff0cf', '#ffb18a', '#e5e9f5', '#ffe58a', '#a7f0ff'];

for (let rarity = 0; rarity <= 6; rarity++) {
  for (let i = 0; i < 10; i++) {
    const suffix = String.fromCharCode(106 + i); // j〜s：既存IDと重ならない
    for (const slot of ['P', 'T']) {
      const id = slot + rarity + suffix;
      EXN[id] = NEW_FASHION_NAMES[slot][rarity][i];
      IDS[slot].push(id);
      NEW_FASHION_IDS[slot].push(id);
      ITC[id] = NEW_FASHION_PALETTES[rarity][i];
      if (slot === 'P') NEW_PANTS_STYLE[id] = i;
      else NEW_TOP_STYLE[id] = i;
    }
  }
}
SPECIAL.push(...NEW_FASHION_IDS.T);

function ic(it, m) {
  const c = ITC[it.id];

  if (!c) return col(it.r, m);

  return m === 0
    ? c[0]
    : m === 1
      ? mix(c[0], '#000000', .45)
      : c[1];
}

/* ===== 服の絵 ===== */

// 多角形を塗る/縁取りする小さな道具
function poly(g, pts, fill, stroke, lw) {
  g.beginPath();
  pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();

  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }

  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw || 1;
    g.stroke();
  }
}

// すその白いギザギザ
function hem(g, x0, x1, y, n, color) {
  const w = (x1 - x0) / n;

  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x0, y);

  for (let i = 0; i < n; i++) {
    g.lineTo(x0 + i * w + w / 2, y - 3);
    g.lineTo(x0 + (i + 1) * w, y);
  }

  g.closePath();
  g.fill();
}

// 漆黒の剣士コート
function blackCoat(g) {
  g.fillStyle = '#13131a';
  g.beginPath();
  g.roundRect(-13, -36, 26, 33, [7, 7, 2, 2]);
  g.fill();

  g.beginPath();
  g.moveTo(-13, -8);
  g.lineTo(-17, -1);
  g.lineTo(17, -1);
  g.lineTo(13, -8);
  g.closePath();
  g.fill();

  g.fillRect(-13, -40, 6, 6);
  g.fillRect(7, -40, 6, 6);

  g.strokeStyle = '#f4f4f8';
  g.lineWidth = 1.2;

  g.beginPath();
  g.roundRect(-12.4, -35.4, 24.8, 32, [7, 7, 2, 2]);
  g.stroke();

  g.beginPath();
  g.moveTo(-3, -32);
  g.lineTo(-3, -1.5);
  g.moveTo(3, -32);
  g.lineTo(3, -1.5);
  g.moveTo(-12, -32);
  g.lineTo(11, -17);
  g.moveTo(-13, -40);
  g.lineTo(-13, -34);
  g.moveTo(13, -40);
  g.lineTo(13, -34);
  g.stroke();

  g.strokeRect(-13, -21, 26, 4);

  g.fillStyle = '#8a8e9a';
  g.beginPath();

  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    g.lineTo(-8 + Math.cos(a) * 4.2, -28 + Math.sin(a) * 4.2);
  }

  g.closePath();
  g.fill();

  g.strokeStyle = '#3a3d48';
  g.lineWidth = .8;
  g.stroke();
}

// MRの専用衣装（5種類）
function specialCoat2(g, id) {
  if (id === 'T4b') {
    // ハートのメイド服：黒いワンピース、白いエプロン、ピンクのリボン
    poly(g, [[-12, -16], [12, -16], [19, 0], [-19, 0]], '#1b1b24');
    hem(g, -19, 19, 0, 7, '#ffffff');
    poly(g, [[-8, -16], [8, -16], [11, -2], [-11, -2]], '#ffffff');
    poly(g, [[-12, -36], [12, -36], [12, -16], [-12, -16]], '#1b1b24');
    poly(g, [[-6, -34], [6, -34], [8, -16], [-8, -16]], '#ffffff', '#f3b6cf', 1);
    heart(g, 0, -26, 3.2, '#ff6fa8');
    g.fillStyle = '#ffffff';
    g.fillRect(-8, -37, 16, 3);
    g.beginPath();
    g.arc(-15, -30, 4, 0, 7);
    g.arc(15, -30, 4, 0, 7);
    g.fill();
    poly(g, [[0, -35], [-6, -39], [-6, -32]], '#ff6fa8');
    poly(g, [[0, -35], [6, -39], [6, -32]], '#ff6fa8');

  } else if (id === 'T4c') {
    // 黒騎士の鎧：黒い装甲に赤いライン、とげ付きの肩当て
    poly(g, [[-13, -36], [13, -36], [12, -8], [-12, -8]], '#3a3a48', '#15151c', 1);
    poly(g, [[-12, -15], [12, -15], [15, -1], [-15, -1]], '#454555', '#e0243a', 1);

    g.strokeStyle = '#e0243a';
    g.lineWidth = 1;
    g.beginPath();
    [-6, 0, 6].forEach(x => {
      g.moveTo(x, -15);
      g.lineTo(x * 1.2, -1);
    });
    g.stroke();

    poly(g, [[-10, -35], [10, -35], [9, -20], [0, -16], [-9, -20]], '#55556a', '#e0243a', 1.2);
    g.fillStyle = '#e0243a';
    g.fillRect(-1, -33, 2, 14);
    g.fillRect(-13, -18, 26, 3);

    [-1, 1].forEach(sx => {
      poly(g, [[sx * 11, -37], [sx * 21, -35], [sx * 20, -26], [sx * 11, -28]], '#454555', '#e0243a', 1);
      poly(g, [[sx * 16, -36], [sx * 19, -44], [sx * 13, -37]], '#e0243a');
    });

  } else if (id === 'T5b') {
    // 天使のワンピース：白い裾広がり、金の縁、水色のリボン
    poly(g, [[-12, -36], [12, -36], [12, -18], [20, 0], [-20, 0], [-12, -18]], '#fffaf0', '#e8d9a8', 1);
    g.fillStyle = '#ffd23d';
    g.fillRect(-20, -1.5, 40, 1.5);
    g.fillRect(-7, -37, 14, 3);
    g.fillStyle = '#8fd3ff';
    g.fillRect(-12, -21, 24, 3);
    poly(g, [[0, -20], [-5, -24], [-5, -17]], '#8fd3ff');
    poly(g, [[0, -20], [5, -24], [5, -17]], '#8fd3ff');
    spark(g, -7, -9, 2.5, '#ffd23d');
    spark(g, 8, -6, 2.5, '#ffd23d');
    spark(g, 0, -12, 2, '#ffd23d');
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.arc(-15, -31, 4.5, 0, 7);
    g.arc(15, -31, 4.5, 0, 7);
    g.fill();

  } else if (id === 'T5c') {
    // 竜騎士のロングコート：深い緑に金のボタンと縁取り
    poly(g, [[-13, -36], [13, -36], [14, -10], [18, 0], [-18, 0], [-14, -10]], '#0f3b3a', '#f2c230', 1.2);

    g.strokeStyle = '#f2c230';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -34);
    g.lineTo(0, -1);
    g.stroke();

    g.fillStyle = '#f2c230';
    [-30, -24, -18, -12, -6].forEach(y => {
      g.beginPath();
      g.arc(-3, y, 1.2, 0, 7);
      g.arc(3, y, 1.2, 0, 7);
      g.fill();
    });
    g.fillRect(-13, -37, 26, 3);
    [-1, 1].forEach(sx => g.fillRect(sx > 0 ? 11 : -17, -36, 6, 4));

    g.fillStyle = '#16524f';
    g.fillRect(-13, -21, 26, 4);
    g.fillStyle = '#f2c230';
    g.fillRect(-3, -22, 6, 6);
  }
}

// UR・LR・MR追加分の服（参考画像に寄せたデザイン）
function specialCoat3(g, id) {
  const NAVY = '#1c2547', WHITE = '#f6f7fb';

  // 白いセーラー襟（2本線）と V字の前立て
  const sailorCollar = (base, line) => {
    poly(g, [[-12, -37], [12, -37], [13, -31], [0, -17], [-13, -31]], base);
    g.strokeStyle = line;
    g.lineWidth = .9;
    g.beginPath();
    g.moveTo(-12, -35.2);
    g.lineTo(0, -19.5);
    g.lineTo(12, -35.2);
    g.moveTo(-12.4, -32.6);
    g.lineTo(0, -17.8);
    g.lineTo(12.4, -32.6);
    g.stroke();
  };

  if (id === 'T4d') {
    // ブラック×ブルーのパーカー：黒地・左袖と裾が水色・フード・Xマーク
    poly(g, [[-13, -36], [13, -36], [14, -9], [-14, -5]], '#16161c');
    poly(g, [[-13, -15], [-2, -8.5], [-13.6, -6]], '#8fd3f2');   // 裾の水色
    // 左袖（水色）と右袖（黒）
    g.fillStyle = '#8fd3f2';
    g.beginPath();
    g.roundRect(-19, -34, 7, 20, 3);
    g.fill();
    g.fillStyle = '#16161c';
    g.beginPath();
    g.roundRect(12, -34, 7, 20, 3);
    g.fill();
    g.fillStyle = '#8fd3f2';                                   // 右袖の文字っぽい線
    g.fillRect(16, -30, 1, 12);
    // フード（水色）
    poly(g, [[-9, -38], [9, -38], [8, -31], [0, -28], [-8, -31]], '#8fd3f2');
    poly(g, [[-5, -37], [5, -37], [0, -31]], '#16161c');
    // ひも
    g.strokeStyle = '#e8eef4';
    g.lineWidth = .8;
    g.beginPath();
    g.moveTo(-3, -30);
    g.lineTo(-3.5, -19);
    g.moveTo(3, -30);
    g.lineTo(3.5, -19);
    g.stroke();
    // Xマーク
    g.strokeStyle = '#8fd3f2';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(5, -27);
    g.lineTo(9, -22);
    g.moveTo(9, -27);
    g.lineTo(5, -22);
    g.stroke();
    // 裾のタグ
    g.fillStyle = '#f2f2f2';
    g.fillRect(7, -12, 4, 3);

  } else if (id === 'T5d') {
    // 白セーラー服（半袖）：白い上着・紺の襟と紺のスカーフ
    g.fillStyle = WHITE;
    g.beginPath();
    g.arc(-15, -30, 4.5, 0, 7);
    g.arc(15, -30, 4.5, 0, 7);
    g.fill();
    poly(g, [[-12, -36], [12, -36], [12, -15], [-12, -15]], WHITE, '#d6dae6', .8);
    sailorCollar(NAVY, '#ffffff');
    // スカーフ（結び目と垂れ）
    poly(g, [[0, -27], [-4.5, -16], [0, -13], [4.5, -16]], '#2d3a72');
    g.fillStyle = '#e8ecf6';
    g.beginPath();
    g.arc(0, -26.5, 2, 0, 7);
    g.fill();

  } else if (id === 'T5e') {
    // 黒セーラー服（長袖）：紺黒の上着・白3本線の襟・白いスカーフ
    g.fillStyle = '#161b33';
    g.fillRect(-19, -33, 7, 20);
    g.fillRect(12, -33, 7, 20);
    g.fillStyle = WHITE;                                        // 袖口の白線
    [-17, -15].forEach(y => {
      g.fillRect(-19, y, 7, 1);
      g.fillRect(12, y, 7, 1);
    });
    poly(g, [[-12, -36], [12, -36], [12, -15], [-12, -15]], '#161b33');
    g.strokeStyle = '#2a3158';                                  // 胸ポケット
    g.lineWidth = .8;
    g.strokeRect(3, -26, 6, 6);
    sailorCollar('#161b33', WHITE);
    g.strokeStyle = WHITE;                                      // 3本目の線
    g.lineWidth = .8;
    g.beginPath();
    g.moveTo(-12.8, -30);
    g.lineTo(0, -16.2);
    g.lineTo(12.8, -30);
    g.stroke();
    // 白いスカーフ（リボン結び＋垂れ）
    poly(g, [[0, -27], [-5, -15], [0, -12], [5, -15]], '#f4f1ea', '#d9d4c8', .8);
    poly(g, [[0, -27], [-6, -30], [-6, -24]], '#f4f1ea');
    poly(g, [[0, -27], [6, -30], [6, -24]], '#f4f1ea');
    g.fillStyle = '#161b33';
    g.fillRect(-1.6, -29, 3.2, 4);

  } else if (id === 'T6h') {
    // ワインレッドのジャンパースカート＋黒のタートルネック
    g.fillStyle = '#17171f';
    g.fillRect(-19, -33, 7, 20);                                // 黒い長袖
    g.fillRect(12, -33, 7, 20);
    poly(g, [[-12, -37], [12, -37], [12, -13], [-12, -13]], '#17171f');
    g.fillStyle = '#23232d';
    g.fillRect(-6, -39, 12, 4);                                 // タートルの首
    poly(g, [[-11, -33], [11, -33], [13, -18], [18, -4], [-18, -4], [-13, -18]], '#8a1c2b');
    poly(g, [[-11, -33], [-7, -33], [-8, -24], [-11, -24]], '#8a1c2b');
    g.fillStyle = '#17171f';
    g.fillRect(-9, -33, 2, 5);                                  // 肩ひも
    g.fillRect(7, -33, 2, 5);
    g.fillStyle = '#d9a43b';                                    // 金ボタン
    [-29, -25, -21].forEach(y => {
      g.beginPath();
      g.arc(0, y, 1.1, 0, 7);
      g.fill();
    });
    g.strokeStyle = '#5e1019';                                  // ひだ
    g.lineWidth = .8;
    g.beginPath();
    [-9, -4, 4, 9].forEach(x => {
      g.moveTo(x * .7, -17);
      g.lineTo(x * 1.8, -4);
    });
    g.stroke();

  } else if (id === 'T6i') {
    // 黒のロングコート＋深緑のシャツ＋ベルト
    poly(g, [[-5, -37], [5, -37], [5, -15], [-5, -15]], '#1f5a3e');
    poly(g, [[-5, -37], [0, -30], [5, -37]], '#173f2c');        // シャツの襟
    poly(g, [[-13, -36], [-4, -36], [-5, -4], [-19, -4], [-14, -12]], '#14141a', '#3a3a46', .8);
    poly(g, [[13, -36], [4, -36], [5, -4], [19, -4], [14, -12]], '#14141a', '#3a3a46', .8);
    g.fillStyle = '#14141a';                                    // 長い袖
    g.fillRect(-19, -33, 7, 22);
    g.fillRect(12, -33, 7, 22);
    g.fillStyle = '#2a2a33';                                    // コートの裏地
    g.fillRect(-5, -14, 1.2, 10);
    g.fillRect(3.8, -14, 1.2, 10);
    g.fillStyle = '#2b2018';                                    // ベルト
    g.fillRect(-12, -19, 24, 3);
    g.fillStyle = '#c8ccd8';
    g.fillRect(-2, -19.6, 4, 4);
    g.fillStyle = '#14141a';
    g.fillRect(-1, -18.6, 2, 2);
    // 風になびく帯（コートのひも）
    g.strokeStyle = '#4a4a56';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(-13, -19);
    g.lineTo(-19, -9);
    g.moveTo(13, -19);
    g.lineTo(19, -9);
    g.stroke();
  }
}

function drawNewTop(g, id) {
  const item = itemOf(id);
  const style = NEW_TOP_STYLE[id];
  const base = ic(item,0), shade = ic(item,1), accent = ic(item,2);
  const dark = mix(base, '#101322', .38);
  g.save();
  g.lineJoin = 'round';
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(8,8,30,.78)';

  const body = (pts, fill=base) => poly(g,pts,fill,'rgba(8,8,30,.78)',1);
  const sleeves = (fill=base) => {
    g.fillStyle=fill; g.beginPath();
    g.roundRect(-19,-34,7,21,3); g.roundRect(12,-34,7,21,3); g.fill();
    g.strokeStyle='rgba(8,8,30,.55)'; g.stroke();
  };
  if (style === 0) { // フーディー
    sleeves(); body([[-13,-36],[13,-36],[14,-8],[-14,-8]]);
    body([[-10,-38],[-7,-44],[7,-44],[10,-38],[6,-30],[0,-27],[-6,-30]],shade);
    g.strokeStyle=accent; g.beginPath(); g.moveTo(-3,-29); g.lineTo(-4,-18); g.moveTo(3,-29); g.lineTo(4,-18); g.stroke();
    g.fillStyle=dark; g.fillRect(-8,-16,16,5);
  } else if (style === 1) { // ジャケット
    sleeves(); body([[-13,-36],[13,-36],[14,-7],[-14,-7]]);
    body([[-5,-35],[0,-26],[5,-35],[2,-7],[-2,-7]],shade);
    g.fillStyle=accent; [-29,-23,-17,-11].forEach(y=>{g.beginPath();g.arc(0,y,1.2,0,7);g.fill();});
    g.strokeStyle=accent; g.beginPath();g.moveTo(-13,-13);g.lineTo(-5,-13);g.moveTo(5,-13);g.lineTo(13,-13);g.stroke();
  } else if (style === 2) { // ローブ
    sleeves(); body([[-12,-37],[12,-37],[13,-13],[20,0],[-20,0],[-13,-13]],base);
    body([[-4,-36],[0,-24],[4,-36],[7,0],[-7,0]],shade);
    g.strokeStyle=accent;g.lineWidth=1.5;g.beginPath();g.moveTo(-12,-8);g.lineTo(12,-8);g.moveTo(0,-25);g.lineTo(0,-2);g.stroke();
    spark(g,0,-16,3,accent);
  } else if (style === 3) { // 鎧
    sleeves(dark); body([[-13,-36],[13,-36],[14,-8],[-14,-8]],shade);
    body([[-10,-34],[10,-34],[8,-19],[0,-14],[-8,-19]],base);
    body([[-12,-35],[-20,-32],[-17,-23],[-10,-25]],accent);
    body([[12,-35],[20,-32],[17,-23],[10,-25]],accent);
    g.fillStyle=accent;g.fillRect(-12,-12,24,3);spark(g,0,-25,3,'#fff5bd');
  } else if (style === 4) { // ブラウス
    sleeves(); body([[-12,-36],[12,-36],[13,-8],[-13,-8]]);
    body([[-6,-36],[0,-27],[6,-36],[2,-18],[-2,-18]],shade);
    poly(g,[[0,-22],[-5,-16],[0,-11],[5,-16]],accent,'rgba(8,8,30,.3)',.6);
    g.fillStyle=accent;g.fillRect(-12,-10,24,2);
  } else if (style === 5) { // ロングコート
    sleeves(dark); body([[-13,-37],[13,-37],[15,0],[-15,0]]);
    body([[-5,-34],[0,-22],[5,-34],[3,0],[-3,0]],shade);
    g.strokeStyle=accent;g.lineWidth=1.4;g.beginPath();g.moveTo(-11,-34);g.lineTo(-8,-2);g.moveTo(11,-34);g.lineTo(8,-2);g.stroke();
    g.fillStyle=accent;[-27,-19,-11].forEach(y=>{g.beginPath();g.arc(0,y,1.3,0,7);g.fill();});
  } else if (style === 6) { // ケープ付き
    sleeves(); body([[-13,-36],[13,-36],[13,-8],[-13,-8]]);
    body([[-15,-32],[15,-32],[19,-2],[0,3],[-19,-2]],shade);
    g.strokeStyle=accent;g.lineWidth=1.4;g.beginPath();g.moveTo(-15,-30);g.lineTo(0,-21);g.lineTo(15,-30);g.stroke();
    spark(g,0,-18,3,accent);
  } else if (style === 7) { // 和装
    sleeves(); body([[-13,-36],[13,-36],[15,0],[-15,0]]);
    body([[-13,-35],[0,-24],[13,-35],[7,-3],[-7,-3]],shade);
    g.strokeStyle=accent;g.lineWidth=2;g.beginPath();g.moveTo(-12,-8);g.lineTo(12,-30);g.stroke();
    poly(g,[[0,-22],[-5,-17],[0,-12],[5,-17]],accent);
  } else if (style === 8) { // ワンピース
    sleeves(); body([[-12,-37],[12,-37],[13,-17],[19,0],[-19,0],[-13,-17]]);
    g.fillStyle=shade;g.fillRect(-12,-18,24,3);
    g.strokeStyle=accent;g.lineWidth=1.1;g.beginPath();g.moveTo(-10,-15);g.lineTo(-15,-1);g.moveTo(-5,-15);g.lineTo(-7,-1);g.moveTo(5,-15);g.lineTo(7,-1);g.moveTo(10,-15);g.lineTo(15,-1);g.stroke();
    heart(g,0,-25,3,accent); hem(g,-19,19,0,8,'#fff5fb');
  } else { // ステージ衣装
    sleeves(); body([[-13,-36],[13,-36],[14,-8],[-14,-8]]);
    body([[-13,-8],[13,-8],[18,0],[-18,0]],shade);
    g.strokeStyle=accent;g.lineWidth=1.5;g.beginPath();g.moveTo(-11,-33);g.lineTo(0,-23);g.lineTo(11,-33);g.moveTo(0,-23);g.lineTo(0,-3);g.stroke();
    spark(g,-7,-13,2.5,accent);spark(g,7,-13,2.5,accent);
    g.fillStyle=accent;g.fillRect(-14,-7,28,2);
  }

  if (item.r >= 3) {
    g.save(); g.shadowColor=accent; g.shadowBlur=item.r===6?13:5;
    g.strokeStyle=accent;g.lineWidth=1.2;g.strokeRect(-13,-36,26,27);
    g.restore();
  }
  if (item.r === 6) {
    g.save();g.shadowColor=accent;g.shadowBlur=12;
    spark(g,-16,-29,3,'#ffffff');spark(g,16,-20,3,accent);spark(g,0,-43,3,'#fff4bd');
    g.restore();
  }
  g.restore();
}

function specialCoat(g, id) {
  if (NEW_TOP_STYLE[id] != null) return drawNewTop(g, id);
  if (['T4d', 'T5d', 'T5e', 'T6h', 'T6i'].includes(id)) return specialCoat3(g, id);
  if (['T4b', 'T4c', 'T5b', 'T5c'].includes(id)) return specialCoat2(g, id);

  if (id === 'T6c') {
    // 白い胴着・銀の胸当て・赤いスカート・白い袖
    g.fillStyle = '#f6f4ee';
    g.fillRect(-18, -33, 6, 15);
    g.fillRect(12, -33, 6, 15);

    g.fillStyle = '#b51f36';
    g.fillRect(-18, -33, 6, 2);
    g.fillRect(12, -33, 6, 2);
    g.fillRect(-18, -20, 6, 2);
    g.fillRect(12, -20, 6, 2);

    poly(g, [[-12, -36], [12, -36], [12, -14], [-12, -14]], '#f6f4ee');
    poly(g, [[-10, -35], [10, -35], [11, -24], [0, -19], [-11, -24]], '#c9d0da', '#8e98a8', 1);

    g.strokeStyle = '#b51f36';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-12, -14);
    g.lineTo(-12, -35);
    g.moveTo(12, -14);
    g.lineTo(12, -35);
    g.stroke();

    g.fillStyle = '#ffffff';
    g.fillRect(-12, -16, 24, 3);

    poly(g, [[-12, -14], [12, -14], [18, 0], [-18, 0]], '#b51f36');

    g.strokeStyle = '#8c1226';
    g.lineWidth = 1;
    g.beginPath();
    [-8, -3, 3, 8].forEach(x => {
      g.moveTo(x * .7, -14);
      g.lineTo(x * 1.9, 0);
    });
    g.stroke();

    hem(g, -18, 18, 0, 6, '#ffffff');

    g.fillStyle = '#b51f36';
    g.fillRect(-6, -37, 12, 3);

  } else if (id === 'T6d') {
    // 青い長衣・金の鎧・白いプリーツ・紫の帯
    poly(g, [[-13, -36], [13, -36], [14, -14], [19, 0], [-19, 0], [-14, -14]], '#1d3a8c');
    poly(g, [[-8, -16], [8, -16], [13, 0], [-13, 0]], '#f2f4fa');

    g.strokeStyle = '#c4cbe0';
    g.lineWidth = .8;
    g.beginPath();
    [-6, -3, 0, 3, 6].forEach(x => {
      g.moveTo(x * .7, -16);
      g.lineTo(x * 2, 0);
    });
    g.stroke();

    g.strokeStyle = '#1d3a8c';
    g.lineWidth = .8;
    g.beginPath();
    g.arc(0, -8, 3, 0, 7);
    g.moveTo(0, -12);
    g.lineTo(0, -4);
    g.moveTo(-4, -8);
    g.lineTo(4, -8);
    g.stroke();

    g.fillStyle = '#5b3aa0';
    g.fillRect(-13, -19, 26, 4);

    poly(g, [[-11, -36], [11, -36], [12, -22], [0, -17], [-12, -22]], '#e9b52c', '#a67a10', 1);

    g.fillStyle = '#1d3a8c';
    g.fillRect(-1, -33, 2, 8);
    g.fillRect(-4, -30, 8, 2);

    poly(g, [[-11, -37], [-20, -33], [-19, -24], [-11, -26]], '#f0c23a', '#a67a10', 1);
    poly(g, [[11, -37], [20, -33], [19, -24], [11, -26]], '#f0c23a', '#a67a10', 1);

    g.fillStyle = '#e9b52c';
    g.fillRect(-19, -1.5, 38, 1.5);

  } else if (id === 'T6e') {
    // 青い上着・白いパイピング・白いベルト
    g.fillStyle = '#2a7ac0';
    g.fillRect(-18, -34, 5, 10);
    g.fillRect(13, -34, 5, 10);

    g.fillStyle = '#e6f0ff';
    g.fillRect(-18, -24, 5, 6);
    g.fillRect(13, -24, 5, 6);

    poly(
      g,
      [[-13, -36], [13, -36], [14, -12], [16, -3], [8, -1], [0, -6], [-8, -1], [-16, -3], [-14, -12]],
      '#2a7ac0'
    );

    g.strokeStyle = '#dceeff';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, -34);
    g.lineTo(0, -6);
    g.moveTo(-12, -34);
    g.lineTo(-13, -12);
    g.moveTo(12, -34);
    g.lineTo(13, -12);
    g.stroke();

    g.fillStyle = '#1f5f9c';
    g.fillRect(-7, -38, 14, 4);
    g.strokeRect(-7, -38, 14, 4);

    g.fillStyle = '#f4f8ff';
    g.fillRect(-13, -20, 26, 4);

    g.fillStyle = '#9fb0c8';
    g.fillRect(-3, -21, 6, 6);

  } else if (id === 'T6f') {
    // 青いドレス・銀の胸当てとスカート鎧・黒いベルト
    poly(g, [[-12, -18], [12, -18], [18, 0], [-18, 0]], '#1f3f93');
    poly(g, [[-12, -18], [-6, -18], [-8, 0], [-18, 0]], '#d4dae4', '#8e98a8', .8);
    poly(g, [[12, -18], [6, -18], [8, 0], [18, 0]], '#d4dae4', '#8e98a8', .8);

    hem(g, -18, 18, 0, 8, '#ffffff');

    poly(g, [[-12, -36], [12, -36], [12, -18], [-12, -18]], '#1f3f93');
    poly(g, [[-9, -35], [9, -35], [10, -24], [0, -19], [-10, -24]], '#d9dee8', '#8e98a8', 1);

    g.strokeStyle = '#1f3f93';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -33);
    g.lineTo(0, -23);
    g.moveTo(-4, -30);
    g.lineTo(4, -30);
    g.stroke();

    g.fillStyle = '#17171d';
    g.fillRect(-12, -19, 24, 3);

    poly(g, [[11, -37], [19, -33], [18, -24], [11, -27]], '#d9dee8', '#8e98a8', 1);

    g.fillStyle = '#1f3f93';
    g.beginPath();
    g.arc(-14, -31, 5, 0, 7);
    g.fill();

  } else if (id === 'T6g') {
    // 白い身頃・黒いラグラン袖・グレーのえり/すそ/袖口
    poly(g, [[-13, -36], [13, -36], [13, -11], [-13, -11]], '#f2f2f0');

    poly(g, [[-13, -36], [-20, -31], [-20, -15], [-15, -15], [-13, -25]], '#2a2a30');
    poly(g, [[13, -36], [20, -31], [20, -15], [15, -15], [13, -25]], '#2a2a30');
    poly(g, [[-13, -36], [-7, -36], [-13, -24]], '#2a2a30');
    poly(g, [[13, -36], [7, -36], [13, -24]], '#2a2a30');

    g.fillStyle = '#9aa0a8';
    g.fillRect(-20, -17, 5, 3);
    g.fillRect(15, -17, 5, 3);
    g.fillRect(-13, -13, 26, 3);
    g.fillRect(-7, -39, 14, 4);

    poly(g, [[-4, -36], [4, -36], [0, -30]], '#2b3040');

    g.strokeStyle = '#9aa0a8';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -30);
    g.lineTo(0, -11);
    g.stroke();
  }
}

/* ===== 小物（ハート・きらめき・光輪） ===== */

function heart(g, x, y, s, c) {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x, y + s * .7);
  g.bezierCurveTo(x - s * 1.3, y - s * .1, x - s * .5, y - s, x, y - s * .3);
  g.bezierCurveTo(x + s * .5, y - s, x + s * 1.3, y - s * .1, x, y + s * .7);
  g.fill();
}

function spark(g, x, y, s, c) {
  g.fillStyle = c;
  g.fillRect(x - s, y - .5, s * 2, 1);
  g.fillRect(x - .5, y - s, 1, s * 2);
}

function ring(g, y, rx, ry, lw, color) {
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.beginPath();
  g.ellipse(0, y, rx, ry, 0, 0, 7);
  g.stroke();
}

/* ===== ズボン／スカート ===== */

const PSP = {
  P0b: { t: 'short' },
  P1b: { t: 'skirt', d: 'check' },
  P2b: { t: 'pants' },
  P3b: { t: 'pants', d: 'stripe' },
  P4b: { t: 'skirt', d: 'heart', frill: 1 },
  P4c: { t: 'pants', d: 'stripe' },
  P5b: { t: 'skirt', d: 'star', frill: 1 },
  P5c: { t: 'pants', d: 'bolt' },
  P6c: { t: 'skirt', d: 'star' },
  P6b: { t: 'pants' },
  P5d: { t: 'sailor' },                       // 紺のプリーツ＋紺ソックス＋ローファー
  P5e: { t: 'sailor', pleat: '#0c1022' },
  P6d: { t: 'tights' },                       // 黒タイツ＋ロングブーツ
  P6e: { t: 'pants', boots: 'platform' }      // 黒ハイウエストパンツ＋厚底ブーツ
};

function drawNewPants(g, P) {
  const style = NEW_PANTS_STYLE[P.id];
  const base = ic(P, 0), shade = ic(P, 1), accent = ic(P, 2);
  const dark = mix(base, '#101322', .34);
  const outline = 'rgba(8,8,30,.72)';
  g.save();
  g.lineWidth = 1;
  g.strokeStyle = outline;
  g.fillStyle = base;

  if (style === 0) { // テーパード
    poly(g, [[-11,-18],[11,-18],[9,-1],[2,-1],[0,-9],[-2,-1],[-10,-1]], base, outline, 1);
    g.fillStyle = shade; g.fillRect(-1,-17,2,15);
    g.fillStyle = accent; g.fillRect(-10,-17,3,2);
  } else if (style === 1) { // ジョガー
    poly(g, [[-11,-18],[11,-18],[10,-4],[8,-1],[-8,-1],[-10,-4]], base, outline, 1);
    g.fillStyle = dark; g.fillRect(-10,-4,8,3); g.fillRect(2,-4,8,3);
    g.fillStyle = accent; g.fillRect(-11,-17,22,2);
  } else if (style === 2) { // ショート
    poly(g, [[-11,-18],[11,-18],[12,-5],[1,-5],[0,-10],[-1,-5],[-12,-5]], base, outline, 1);
    g.fillStyle = accent; g.fillRect(-10,-7,20,1.5);
  } else if (style === 3) { // カーゴ
    poly(g, [[-11,-18],[11,-18],[9,-1],[2,-1],[0,-9],[-2,-1],[-10,-1]], base, outline, 1);
    g.fillStyle = shade; g.fillRect(-13,-13,5,7); g.fillRect(8,-13,5,7);
    g.strokeRect(-13,-13,5,7); g.strokeRect(8,-13,5,7);
    g.fillStyle = accent; g.fillRect(-12,-12,3,1); g.fillRect(9,-12,3,1);
  } else if (style === 4) { // ワイド
    poly(g, [[-11,-18],[11,-18],[13,0],[2,0],[0,-9],[-2,0],[-13,0]], base, outline, 1);
    g.fillStyle = accent; g.fillRect(-10,-17,2,15); g.fillRect(8,-17,2,15);
  } else if (style === 5) { // プリーツ
    poly(g, [[-11,-18],[11,-18],[17,-1],[-17,-1]], base, outline, 1);
    g.strokeStyle = shade; g.lineWidth = 1.2;
    [-9,-5,-1,3,7].forEach(x => { g.beginPath(); g.moveTo(x,-17); g.lineTo(x*1.7,-2); g.stroke(); });
    g.fillStyle = accent; g.fillRect(-11,-18,22,2);
  } else if (style === 6) { // アーマー
    poly(g, [[-11,-18],[11,-18],[9,-1],[2,-1],[0,-9],[-2,-1],[-10,-1]], base, outline, 1.3);
    poly(g, [[-12,-15],[0,-17],[12,-15],[10,-8],[0,-6],[-10,-8]], shade, accent, .8);
    g.fillStyle = accent; g.fillRect(-2,-16,4,3);
    g.strokeStyle = accent; g.beginPath(); g.moveTo(-8,-5); g.lineTo(-5,-2); g.moveTo(8,-5); g.lineTo(5,-2); g.stroke();
  } else if (style === 7) { // レギンス
    poly(g, [[-10,-18],[10,-18],[8,0],[1,0],[0,-9],[-1,0],[-8,0]], base, outline, 1);
    g.strokeStyle = accent; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(-7,-16); g.lineTo(-5,-3); g.moveTo(7,-16); g.lineTo(5,-3); g.stroke();
  } else if (style === 8) { // フリル
    poly(g, [[-11,-18],[11,-18],[17,-1],[-17,-1]], base, outline, 1);
    hem(g,-17,17,-1,8,accent);
    g.fillStyle = shade; g.fillRect(-1,-17,2,14);
    heart(g,-7,-9,2.2,accent); heart(g,7,-9,2.2,accent);
  } else { // デザインパンツ
    poly(g, [[-11,-18],[11,-18],[9,-1],[2,-1],[0,-9],[-2,-1],[-10,-1]], base, outline, 1);
    g.fillStyle = shade; g.fillRect(-11,-17,22,3);
    g.strokeStyle = accent; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-8,-11); g.lineTo(-2,-5); g.lineTo(4,-12); g.lineTo(9,-6); g.stroke();
    spark(g,0,-14,2.5,accent);
  }

  if (P.r >= 3) {
    g.fillStyle = accent; g.fillRect(-11,-19,22,2);
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(-9,-16,1.2,10); g.fillRect(8,-16,1.2,10);
  }
  if (P.r === 6) {
    g.save(); g.shadowColor = accent; g.shadowBlur = 8;
    spark(g,-10,-10,3,accent); spark(g,10,-7,3,'#ffffff'); spark(g,0,-17,3,'#fff2b8');
    g.restore();
  }
  g.restore();
}

function drawPants(g, P, grd) {
  if (NEW_PANTS_STYLE[P.id] != null) {
    drawNewPants(g, P);
    return;
  }
  const sp = PSP[P.id] || { t: 'pants', d: P.r >= 3 ? 'stripe' : '' };
  const c0 = ic(P, 0), c1 = ic(P, 1), ac = ic(P, 2);

  g.fillStyle = grd(-18, 0, c0, c1);

  if (sp.t === 'sailor') {
    // 膝上のプリーツスカート（すそは短め）
    poly(g, [[-11, -18], [11, -18], [17, -8], [-17, -8]], g.fillStyle);
    g.strokeStyle = sp.pleat || 'rgba(0,0,0,.35)';
    g.lineWidth = 1;
    g.beginPath();
    [-8, -5, -2, 2, 5, 8].forEach(x => {
      g.moveTo(x * .8, -18);
      g.lineTo(x * 2.1, -8);
    });
    g.stroke();
    // 紺のハイソックスと黒いローファー
    g.fillStyle = '#1b2244';
    g.fillRect(-8, -9, 6, 7);
    g.fillRect(2, -9, 6, 7);
    g.fillStyle = '#0f0f14';
    g.beginPath();
    g.roundRect(-10, -2.6, 9, 3.2, 1.5);
    g.roundRect(1, -2.6, 9, 3.2, 1.5);
    g.fill();
  } else if (sp.t === 'tights') {
    // 黒タイツ（腰まわり）とロングブーツ
    g.fillStyle = '#15151b';
    g.beginPath();
    g.roundRect(-11, -18, 22, 12, [2, 2, 3, 3]);
    g.fill();
    g.fillRect(-8, -9, 6, 8);
    g.fillRect(2, -9, 6, 8);
    g.fillStyle = '#0d0d12';                                    // ブーツ
    g.beginPath();
    g.roundRect(-9.5, -9, 8.5, 9.5, [1.5, 1.5, 2, 2]);
    g.roundRect(1, -9, 8.5, 9.5, [1.5, 1.5, 2, 2]);
    g.fill();
    g.fillStyle = '#9aa0b0';                                    // バックル
    g.fillRect(-9.5, -6, 8.5, 1.2);
    g.fillRect(1, -6, 8.5, 1.2);
  } else if (sp.t === 'skirt') {
    poly(g, [[-11, -18], [11, -18], [17, -1], [-17, -1]], g.fillStyle);
    g.strokeStyle = 'rgba(0,0,0,.18)';
    g.lineWidth = 1;
    g.beginPath();
    [-6, -2, 2, 6].forEach(x => {
      g.moveTo(x * .8, -18);
      g.lineTo(x * 2.4, -1);
    });
    g.stroke();
  } else if (sp.t === 'short') {
    g.beginPath();
    g.roundRect(-11, -18, 22, 11, [2, 2, 3, 3]);
    g.fill();
  } else {
    g.beginPath();
    g.roundRect(-11, -18, 22, 18, [2, 2, 3, 3]);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(-1, -9, 2, 9);
  }

  if (sp.d === 'stripe') {
    g.fillStyle = ac;
    g.fillRect(-11, -17, 2, 16);
    g.fillRect(9, -17, 2, 16);
  } else if (sp.d === 'check') {
    g.save();
    g.globalAlpha = .6;
    g.strokeStyle = ac;
    g.lineWidth = 1;
    g.beginPath();
    [-1, -.5, 0, .5, 1].forEach(u => {
      g.moveTo(u * 11, -18);
      g.lineTo(u * 17, -1);
    });
    [[-13, 12.8], [-8, 14.5], [-4, 15.7]].forEach(([y, hw]) => {
      g.moveTo(-hw, y);
      g.lineTo(hw, y);
    });
    g.stroke();
    g.restore();
  } else if (sp.d === 'heart') {
    [[-7, -12], [6, -9], [-2, -5], [11, -4], [-12, -4]].forEach(([x, y]) => heart(g, x, y, 2.2, ac));
  } else if (sp.d === 'star') {
    [[-7, -12], [6, -9], [-2, -5], [11, -4], [-12, -4]].forEach(([x, y]) => spark(g, x, y, 2.4, ac));
  } else if (sp.d === 'bolt') {
    g.strokeStyle = ac;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(5, -17);
    g.lineTo(8, -12);
    g.lineTo(5, -10);
    g.lineTo(8, -4);
    g.lineTo(6, -1);
    g.stroke();
  }

  if (sp.frill) hem(g, -17, 17, -1, 6, '#ffffff');

  if (sp.boots === 'platform') {
    // 厚底ブーツ：黒い靴の下に厚いソール
    g.fillStyle = '#0d0d12';
    g.beginPath();
    g.roundRect(-10, -7, 9, 6, [2, 2, 1, 1]);
    g.roundRect(1, -7, 9, 6, [2, 2, 1, 1]);
    g.fill();
    g.fillStyle = '#26262e';
    g.fillRect(-10.5, -2, 10, 2.6);
    g.fillRect(.5, -2, 10, 2.6);
    g.fillStyle = '#5a5a66';
    g.fillRect(-9, -5, 7, .8);
    g.fillRect(2, -5, 7, .8);
  }
}

/* ===== 帽子・光輪（専用の絵） ===== */

const HAT = {
  H0b(g, a, b) {
    g.fillStyle = a;
    g.beginPath();
    g.ellipse(0, -49, 17, 4.5, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.arc(0, -49, 9.5, Math.PI, 0);
    g.fill();
    g.fillStyle = b;
    g.fillRect(-9.5, -53, 19, 2.5);
  },
  H1b(g, a, b) {
    poly(g, [[-10, -49], [-13, -62], [-2, -52]], a);
    poly(g, [[10, -49], [13, -62], [2, -52]], a);
    poly(g, [[-9, -50], [-11, -58], [-4, -52]], b);
    poly(g, [[9, -50], [11, -58], [4, -52]], b);
    g.strokeStyle = b;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, -41, 11.5, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
  },
  H2b(g, a, b, c2, face) {
    g.fillStyle = a;
    g.beginPath();
    g.ellipse(face * 3, -50, 14, 6, 0, 0, 7);
    g.fill();
    g.fillStyle = b;
    g.fillRect(face * 3 - 1.2, -58, 2.4, 4);
  },
  H3b(g, a, b, c2) {
    poly(g, [[-3, -55], [3, -55], [9, -70], [-9, -63]], c2);
    g.fillStyle = a;
    g.beginPath();
    g.arc(0, -44, 12, Math.PI, 0);
    g.fill();
    g.fillStyle = b;
    g.fillRect(-12, -46, 24, 3);
  },
  H4b(g, a, b, c2) {
    ring(g, -60, 13, 4.5, 3, a);
    heart(g, -15, -60, 2.6, c2);
    heart(g, 0, -67, 2.6, c2);
    heart(g, 15, -60, 2.6, c2);
  },
  H4c(g, a, b, c2) {
    ring(g, -60, 13, 4.5, 3, a);
    ring(g, -60, 9, 3, 1.5, c2);
    spark(g, -17, -66, 3, a);
    spark(g, 17, -66, 3, a);
  },
  H5b(g, a, b, c2) {
    g.save();
    g.shadowColor = '#ffd23d';
    g.shadowBlur = 12;
    ring(g, -62, 14, 5, 3.5, a);
    g.restore();
    ring(g, -62, 10, 3.4, 1.5, c2);
  },
  H5c(g, a, b, c2) {
    poly(g, [[-9, -50], [-14, -62], [-4, -52]], c2);
    poly(g, [[9, -50], [14, -62], [4, -52]], c2);
    ring(g, -61, 13, 4.5, 3.5, a);
    ring(g, -61, 13, 4.5, 1.2, c2);
  },
  H0c(g, a, b, c2, face) {
    g.fillStyle = a;
    g.fillRect(-11.5, -48, 23, 4);
    g.fillStyle = c2;
    g.fillRect(-11.5, -46.2, 23, 1.2);
    g.save();
    g.scale(face, 1);
    poly(g, [[-11, -46], [-19, -50], [-17, -43]], a);
    poly(g, [[-11, -46], [-19, -41], [-16, -47]], b);
    g.restore();
  },
  H1c(g, a, b, c2) {
    g.strokeStyle = a;
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(0, -41, 12.5, Math.PI * 1.02, Math.PI * 1.98);
    g.stroke();
    [-1, 1].forEach(sx => {
      g.fillStyle = b;
      g.beginPath();
      g.roundRect(sx * 12.5 - 3.2, -45, 6.4, 10, 3);
      g.fill();
      g.fillStyle = c2;
      g.fillRect(sx * 12.5 - 1.2, -42, 2.4, 4);
    });
  },
  H2c(g, a, b, c2, face) {
    g.save();
    g.scale(face, 1);
    poly(g, [[-11, -48], [11, -48], [13, -55], [3, -63]], a);
    g.fillStyle = c2;
    g.fillRect(-12, -50.5, 24, 4.5);
    g.beginPath();
    g.arc(4, -62, 3.4, 0, 7);
    g.fill();
    g.restore();
  },
  H2d(g, a, b, c2) {
    g.fillStyle = a;
    [[-7, -57, 6], [0, -60, 7], [7, -57, 6]].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    });
    g.fillRect(-10, -57, 20, 10);
    g.fillStyle = c2;
    g.fillRect(-10, -50, 20, 2.2);
    g.fillRect(-3.5, -56, 1, 6);
    g.fillRect(2.5, -56, 1, 6);
  },
  H3c(g, a, b, c2) {
    poly(g, [[-18, -47], [-9, -58], [9, -58], [18, -47], [0, -43]], a, c2, 1.4);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, -52, 2.6, 0, 7);
    g.fill();
    g.fillStyle = a;
    g.fillRect(-1.5, -53, 1, 1);
    g.fillRect(.5, -53, 1, 1);
    g.strokeStyle = '#ffffff';
    g.lineWidth = .9;
    g.beginPath();
    g.moveTo(-3.5, -48.5);
    g.lineTo(3.5, -46.5);
    g.moveTo(3.5, -48.5);
    g.lineTo(-3.5, -46.5);
    g.stroke();
  },
  H3d(g, a, b, c2) {
    g.fillStyle = a;
    g.beginPath();
    g.arc(0, -43, 12, Math.PI, 0);
    g.fill();
    g.beginPath();
    g.roundRect(-13, -44, 4, 10, 2);
    g.roundRect(9, -44, 4, 10, 2);
    g.fill();
    g.fillStyle = b;
    g.fillRect(-12, -49, 24, 2.6);
    [-5.2, 5.2].forEach(x => {
      g.fillStyle = '#2b2b33';
      g.beginPath();
      g.arc(x, -50, 3.9, 0, 7);
      g.fill();
      g.fillStyle = c2;
      g.beginPath();
      g.arc(x, -50, 2.7, 0, 7);
      g.fill();
    });
  },
  H4d(g, a, b, c2, face, t) {
    const sway = Math.sin(t / 300) * .08;
    [-1, 1].forEach(sx => {
      g.save();
      g.translate(sx * 6, -50);
      g.rotate(sx * .18 + sway);
      g.fillStyle = a;
      g.beginPath();
      g.ellipse(0, -11, 3.8, 11.5, 0, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(8,8,30,.3)';
      g.lineWidth = .8;
      g.stroke();
      g.fillStyle = c2;
      g.beginPath();
      g.ellipse(0, -11, 1.9, 8.5, 0, 0, 7);
      g.fill();
      g.restore();
    });
    g.strokeStyle = c2;
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(0, -41, 11.8, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
  },
  H4e(g, a, b, c2, face, t) {
    poly(g, [[-9, -49], [-11, -58], [-4, -52]], a, 'rgba(8,8,30,.3)', .8);
    poly(g, [[9, -49], [11, -58], [4, -52]], a, 'rgba(8,8,30,.3)', .8);
    poly(g, [[-3.2, -51], [3.2, -51], [0, -74]], a, c2, 1);
    g.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) {
      const y = -54 - k * 5;
      const w = 3.2 * (1 - (-51 - y) / 23);
      g.strokeStyle = 'hsl(' + ((t / 10 + k * 70) % 360) + ',90%,62%)';
      g.beginPath();
      g.moveTo(-w, y);
      g.lineTo(w, y + 2);
      g.stroke();
    }
    g.fillStyle = c2;
    g.beginPath();
    g.arc(-5, -50, 1.6, 0, 7);
    g.arc(5, -50, 1.6, 0, 7);
    g.fill();
  },
  H5d(g, a, b, c2, face, t) {
    g.save();
    g.shadowColor = '#ffd23d';
    g.shadowBlur = 12;
    g.strokeStyle = a;
    g.lineWidth = 2.4;
    for (let i = 0; i < 10; i++) {
      const an = i / 10 * Math.PI * 2 + t / 1200;
      g.beginPath();
      g.moveTo(Math.cos(an) * 8, -63 + Math.sin(an) * 8);
      g.lineTo(Math.cos(an) * 14, -63 + Math.sin(an) * 14);
      g.stroke();
    }
    g.fillStyle = a;
    g.beginPath();
    g.arc(0, -63, 7, 0, 7);
    g.fill();
    g.restore();
    g.fillStyle = c2;
    g.beginPath();
    g.arc(0, -63, 4.4, 0, 7);
    g.fill();
    g.fillStyle = a;
    g.fillRect(-1.5, -56, 3, 5);
    g.fillRect(-9, -52, 18, 3);
  },
  H6c(g, a, b, c2, face, t) {
    poly(g, [[-11, -48], [-11, -60], [-5.5, -53], [0, -64], [5.5, -53], [11, -60], [11, -48]], a, c2, 1.4);
    g.fillStyle = c2;
    g.fillRect(-11, -50, 22, 2);
    [[-11, -60], [0, -64], [11, -60]].forEach(([x, y], i) => {
      g.fillStyle = 'hsl(' + ((t / 8 + i * 90) % 360) + ',95%,70%)';
      g.beginPath();
      g.arc(x, y, 1.9, 0, 7);
      g.fill();
    });
    for (let i = 0; i < 4; i++) {
      const ph = t / 500 + i * Math.PI / 2;
      spark(g, Math.cos(ph) * 17, -58 + Math.sin(ph) * 5, 2.6, 'hsl(' + ((t / 8 + i * 60) % 360) + ',95%,75%)');
    }
  },
  H6b(g, a, b, c2, face, t) {
    for (let k = 0; k < 3; k++) {
      ring(g, -61, 13 - k * 2.2, 4.6 - k * .7, 2.2, 'hsl(' + ((t / 8 + k * 50) % 360) + ',90%,60%)');
    }
  }
};

/* ===== 背中の翼 ===== */

const WS = {
  M1b: { k: 'fan', n: 4, c: ['#ffffff', '#dbe8ff'] },
  M2b: { k: 'bat', c: ['#5b3a96', '#d6b0ff'] },
  M3b: { k: 'fan', n: 5, c: ['#ffffff', '#e6ecf5'] },
  M4b: { k: 'fan', n: 6, c: ['#ffffff', '#fff0b8'], glow: '#ffe9a0' },
  M4c: { k: 'bat', c: ['#1a1a22', '#e0243a'], spike: 1 },
  M4d: { k: 'bfly', c: ['#ff9ad5', '#7ad7ff'] },
  M5b: { k: 'fire', c: ['#ff5a1f', '#ffb02e'] },
  M5c: { k: 'crys', c: ['#8fe9ff', '#ffffff'] },
  M6b: { k: 'rainbow' },
  M6c: { k: 'fan', n: 6, c: ['#2b1f78', '#6a4fd8'], glow: '#a58bff', stars: 1 },

  // 追加分（solo：左右対称ではなく中央に1つ描くもの）
  M0c: { k: 'pack', solo: 1, back: 9, c: ['#b5472f', '#e8a24a'] },
  M1c: { k: 'shield', solo: 1, back: 10, c: ['#5aa0ff', '#ffffff'] },
  M1d: { k: 'balloon', solo: 1, c: ['#ff6f9f', '#ffffff'] },
  M2c: { k: 'sword', solo: 1, c: ['#d6dde8', '#e0b43a'] },
  M2d: { k: 'dragonfly', c: ['rgba(160,230,255,.6)', '#ffffff'] },
  M3c: { k: 'jet', solo: 1, back: 9, c: ['#8a93a3', '#ff7a1f'] },
  M3d: { k: 'ribbon', solo: 1, c: ['#ff7bb0', '#ffffff'] },
  M4e: { k: 'glass', glow: '#ffffff' },
  M5e: { k: 'bolt', c: ['#ffe34a', '#ffffff'], glow: '#ffe34a' },
  M6d: { k: 'halo', solo: 1 }
};

function fan(g, n, a0, da, len, wid, c0, c1, fl) {
  for (let i = n - 1; i >= 0; i--) {
    const L = len - i * 1.2 + (fl ? fl * (i % 2 ? 1 : -1) : 0);

    g.save();
    g.rotate(a0 + i * da);
    g.beginPath();
    g.ellipse(L * .5 + 3, 0, L * .5 + 1, wid, 0, 0, 7);
    g.fillStyle = i % 2 ? c1 : c0;
    g.fill();
    g.strokeStyle = 'rgba(8,8,30,.45)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();
  }
}

function wing(g, s, t) {
  const c0 = s.c && s.c[0], c1 = s.c && s.c[1];

  if (s.k === 'fan') {
    fan(g, s.n, -1.25, 1.35 / (s.n - 1), 26, 5, c0, c1, 0);

    if (s.stars) {
      for (let i = 0; i < 3; i++) {
        spark(g, 10 + i * 7, -8 - i * 3 + Math.sin(t / 300 + i) * 1.5, 2, '#ffffff');
      }
    }
  } else if (s.k === 'bat') {
    g.beginPath();
    g.moveTo(2, 0);
    g.lineTo(8, -20);
    g.lineTo(30, -26);
    g.lineTo(26, -12);
    g.quadraticCurveTo(22, -8, 17, -12);
    g.quadraticCurveTo(13, -4, 8, -7);
    g.quadraticCurveTo(5, -1, 2, 6);
    g.closePath();
    g.fillStyle = c0;
    g.fill();
    g.strokeStyle = 'rgba(8,8,30,.5)';
    g.lineWidth = 1.4;
    g.stroke();

    g.strokeStyle = c1;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(2, 0); g.lineTo(30, -26);
    g.moveTo(2, 0); g.lineTo(26, -12);
    g.moveTo(2, 0); g.lineTo(17, -12);
    g.stroke();

    if (s.spike) poly(g, [[28, -25], [34, -34], [31, -23]], c1);
  } else if (s.k === 'bfly') {
    g.save();
    g.rotate(-.55);
    g.beginPath();
    g.ellipse(14, 0, 15, 9, 0, 0, 7);
    g.fillStyle = c0;
    g.fill();
    g.strokeStyle = 'rgba(8,8,30,.45)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();

    g.save();
    g.rotate(.55);
    g.beginPath();
    g.ellipse(11, 0, 10, 6, 0, 0, 7);
    g.fillStyle = c1;
    g.fill();
    g.stroke();
    g.restore();

    g.fillStyle = '#ffffff';
    [[20, -12], [25, -7], [14, 8]].forEach(([x, y]) => {
      g.beginPath();
      g.arc(x, y, 1.8, 0, 7);
      g.fill();
    });
  } else if (s.k === 'fire') {
    fan(g, 6, -1.25, .27, 26, 4.5, c0, c1, Math.sin(t / 90) * 2);
    spark(g, 24 + Math.sin(t / 120) * 3, -20, 2, '#ffe9a0');
    spark(g, 14, -26 + Math.sin(t / 150) * 3, 2, '#ffb02e');
  } else if (s.k === 'crys') {
    for (let i = 4; i >= 0; i--) {
      const a = -1.2 + i * .3, L = 30 - i * 2;

      poly(g, [
        [0, 0],
        [Math.cos(a - .14) * L * .6, Math.sin(a - .14) * L * .6],
        [Math.cos(a) * L, Math.sin(a) * L],
        [Math.cos(a + .14) * L * .6, Math.sin(a + .14) * L * .6]
      ], i % 2 ? 'rgba(200,245,255,.9)' : 'rgba(110,220,250,.9)', c1, 1);
    }
  } else if (s.k === 'dragonfly') {
    [[-.75, 17, 3.8], [-.3, 15, 3.4], [.15, 12, 3]].forEach(([a, L, w]) => {
      g.save();
      g.rotate(a);
      g.beginPath();
      g.ellipse(L * .55 + 2, 0, L * .55, w, 0, 0, 7);
      g.fillStyle = c0;
      g.fill();
      g.strokeStyle = c1;
      g.lineWidth = .7;
      g.stroke();
      g.beginPath();
      g.moveTo(2, 0);
      g.lineTo(L * 1.1 + 2, 0);
      g.stroke();
      g.restore();
    });
  } else if (s.k === 'glass') {
    const pal = ['#ff5a6a', '#ffc233', '#5ee08a', '#4fb8ff', '#b06bff'];
    for (let i = 4; i >= 0; i--) {
      g.save();
      g.rotate(-1.25 + i * .33);
      g.beginPath();
      g.ellipse(16, 0, 15, 5.2, 0, 0, 7);
      g.fillStyle = pal[i];
      g.globalAlpha = .88;
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(15,15,30,.85)';
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
    }
  } else if (s.k === 'bolt') {
    g.globalAlpha = .75 + Math.sin(t / 70) * .25;
    poly(g, [[2, 2], [10, -6], [7, -9], [18, -18], [15, -21], [30, -33], [24, -17], [27, -16], [17, -5], [20, -4], [9, 8]], c0, c1, 1.2);
    poly(g, [[2, 4], [8, 8], [6, 10], [16, 14], [13, 16], [24, 24], [19, 12], [21, 11], [13, 6]], c0, c1, 1);
    g.globalAlpha = 1;
  } else if (s.k === 'pack') {
    g.fillStyle = c0;
    g.beginPath();
    g.roundRect(-13.5, -1, 27, 24, 6);
    g.fill();
    g.strokeStyle = 'rgba(8,8,30,.5)';
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = c1;
    g.beginPath();
    g.roundRect(-13.5, -1, 27, 9, [6, 6, 2, 2]);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.fillRect(-8, 12, 16, 8);
  } else if (s.k === 'shield') {
    poly(g, [[-12, -2], [12, -2], [12, 12], [0, 26], [-12, 12]], c0, '#1b2a55', 1.6);
    g.fillStyle = c1;
    g.fillRect(-1.6, 1, 3.2, 20);
    g.fillRect(-8, 6, 16, 3.2);
  } else if (s.k === 'balloon') {
    [[-17, -30, 0], [0, -42, 1.3], [17, -30, 2.4]].forEach(([x, y, ph], i) => {
      const yy = y + Math.sin(t / 400 + ph) * 2.5;
      g.strokeStyle = 'rgba(255,255,255,.7)';
      g.lineWidth = .8;
      g.beginPath();
      g.moveTo(0, 2);
      g.quadraticCurveTo(x * .4, yy * .5, x, yy + 5);
      g.stroke();
      heart(g, x, yy, 6, i === 1 ? c1 : c0);
    });
  } else if (s.k === 'sword') {
    g.save();
    g.translate(0, 9);
    g.rotate(.7);
    g.fillStyle = c0;
    g.fillRect(-2.2, -34, 4.4, 36);
    poly(g, [[-2.2, -34], [2.2, -34], [0, -39]], c0);
    g.strokeStyle = 'rgba(8,8,30,.5)';
    g.lineWidth = 1;
    g.strokeRect(-2.2, -34, 4.4, 36);
    g.fillStyle = c1;
    g.fillRect(-6.5, 2, 13, 3);
    g.fillStyle = '#4a2a1a';
    g.fillRect(-1.6, 5, 3.2, 9);
    g.fillStyle = c1;
    g.beginPath();
    g.arc(0, 15.5, 2.2, 0, 7);
    g.fill();
    g.restore();
  } else if (s.k === 'jet') {
    [-1, 1].forEach(sx => {
      g.fillStyle = c0;
      g.beginPath();
      g.roundRect(sx * 6.5 - 4.5, -1, 9, 20, 3);
      g.fill();
      g.strokeStyle = 'rgba(8,8,30,.5)';
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = '#555c6a';
      g.fillRect(sx * 6.5 - 4.5, 4, 9, 2.5);
      const L = 9 + Math.sin(t / 55 + sx) * 3;
      poly(g, [[sx * 6.5 - 3.5, 19], [sx * 6.5 + 3.5, 19], [sx * 6.5, 19 + L]], c1);
      poly(g, [[sx * 6.5 - 1.8, 19], [sx * 6.5 + 1.8, 19], [sx * 6.5, 19 + L * .6]], '#fff2a0');
    });
  } else if (s.k === 'ribbon') {
    poly(g, [[0, 6], [-20, -3], [-20, 15]], c0, 'rgba(8,8,30,.4)', 1);
    poly(g, [[0, 6], [20, -3], [20, 15]], c0, 'rgba(8,8,30,.4)', 1);
    poly(g, [[-3, 8], [-9, 26], [-4, 22], [0, 28]], c0);
    poly(g, [[3, 8], [9, 26], [4, 22], [0, 28]], c0);
    g.fillStyle = c1;
    g.beginPath();
    g.arc(0, 6, 4, 0, 7);
    g.fill();
  } else if (s.k === 'halo') {
    [-1, 1].forEach(sx => {
      g.save();
      g.translate(sx * 5, 0);
      g.scale(sx, 1);
      g.rotate(-.08);
      fan(g, 5, -1.25, .3, 26, 4.4, '#2b1f78', '#a58bff', 0);
      g.restore();
    });
    for (let k = 0; k < 2; k++) {
      g.save();
      g.translate(0, 6);
      g.rotate((k ? -.5 : .5) + Math.sin(t / 900 + k) * .1);
      g.strokeStyle = 'hsl(' + ((t / 8 + k * 120) % 360) + ',90%,68%)';
      g.lineWidth = 2.4;
      g.shadowColor = g.strokeStyle;
      g.shadowBlur = 10;
      g.beginPath();
      g.ellipse(0, 0, 30, 9, 0, 0, 7);
      g.stroke();
      g.restore();
    }
    for (let i = 0; i < 6; i++) {
      const ph = t / 600 + i * Math.PI / 3;
      spark(g, Math.cos(ph) * 28, 6 + Math.sin(ph) * 9, 2.4, '#ffffff');
    }
  } else if (s.k === 'rainbow') {
    for (let k = 0; k < 3; k++) {
      fan(
        g, 4, -1.3 + k * .5, .2, 24 - k * 2, 4.2,
        'hsl(' + ((t / 8 + k * 70) % 360) + ',90%,62%)',
        'hsl(' + ((t / 8 + k * 70 + 40) % 360) + ',90%,72%)',
        0
      );
    }
  }
}

function drawWings(g, id, t, hop, face) {
  const s = WS[id];
  const ang = Math.sin(t / 260) * .1 + hop * .3;

  // 中央に1つだけ描くもの（リュック・盾・剣・ジェットなど）
  if (s.solo) {
    g.save();
    g.translate(-(face || 1) * (s.back || 0), -30);   // 背中側にずらして見えるように
    wing(g, s, t);
    g.restore();
    return;
  }

  [-1, 1].forEach(sx => {
    g.save();
    g.translate(sx * 5, -30);
    g.scale(sx, 1);
    g.rotate(-ang);

    if (s.glow) {
      g.shadowColor = s.glow;
      g.shadowBlur = 10;
    }

    wing(g, s, t);
    g.restore();
  });
}

function drawChar(g, x, y, face, hop, rot, skin = null) {
  const t = performance.now();
  const appearance = skin || save;
  const eq = appearance.eq || {};

  // キャラの体の色（カスタマイズで変更）
  let ME = C.me, ME2 = C.me2;
  if (appearance.body === 'rainbow') {
    const hue = (t / 12) % 360;
    ME = 'hsl(' + hue + ',80%,62%)';
    ME2 = 'hsl(' + hue + ',80%,42%)';
  } else if (appearance.body) {
    ME = appearance.body;
    ME2 = mix(appearance.body, '#000000', .3);
  }

  const it = s => eq[s] ? itemOf(eq[s]) : null;

  const P = it('P');
  const T = it('T');
  const H = it('H');
  const M = it('M');

  const mr = Math.max(
    -1,
    ...[P, T, H, M].map(o => o ? o.r : -1)
  );

  const grd = (a, b, c0, c1) => {
    const q = g.createLinearGradient(0, a, 0, b);
    q.addColorStop(0, c0);
    q.addColorStop(1, c1);
    return q;
  };

  g.save();
  g.translate(x, y);

  if (rot) g.rotate(rot);

  g.scale(1 - hop * .06, 1 + hop * .1);

  // レアリティのオーラ：服の色が染まらないよう、キャラの後ろに1回だけ描く
  if (mr >= 4) {
    const aura = g.createRadialGradient(0, -28, 6, 0, -28, 46);
    aura.addColorStop(0, col(mr, 0));
    aura.addColorStop(1, 'rgba(0,0,0,0)');

    g.save();
    g.globalAlpha = .28 + (mr - 4) * .08;
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, -28, 46, 0, 7);
    g.fill();
    g.restore();
  }

  if (M && WS[M.id]) {
    drawWings(g, M.id, t, hop, face);
  } else if (M) {
    // 大きく広がるマント（動くと裾がなびく）
    const tr = -face;                       // なびく向き（進行方向の反対）
    const fl = Math.sin(t / 200) * 3 + hop * 8;
    const bx = tr * (32 + fl);              // 裾の先端
    const by = 5 - hop * 5;

    g.beginPath();
    g.moveTo(tr * -9, -35);
    g.lineTo(tr * 9, -35);
    g.quadraticCurveTo(tr * (25 + fl), -22, bx, by);
    g.quadraticCurveTo(tr * 20, by + 6, tr * 7, by + 3);
    g.quadraticCurveTo(tr * -5, by + 7, tr * -15, by);
    g.quadraticCurveTo(tr * -17, -20, tr * -9, -35);
    g.closePath();

    g.fillStyle = grd(-35, 6, ic(M, 0), ic(M, 1));
    g.fill();

    // 背景に埋もれないよう、まず暗い輪郭、そのうえに明るいふち
    g.strokeStyle = 'rgba(8,8,30,.6)';
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = ic(M, 2);
    g.lineWidth = 1.4;
    g.stroke();

    // 裏地（内側の明るい面）
    g.save();
    g.globalAlpha = .45;
    g.fillStyle = ic(M, 2);
    g.beginPath();
    g.moveTo(tr * 9, -34);
    g.quadraticCurveTo(tr * (22 + fl), -20, tr * (28 + fl), by - 2);
    g.lineTo(tr * 13, by - 3);
    g.quadraticCurveTo(tr * 14, -18, tr * 9, -34);
    g.fill();
    g.restore();
  }

  g.fillStyle = ME;
  g.fillRect(-8, -9, 6, 8);
  g.fillRect(2, -9, 6, 8);
  g.strokeStyle = 'rgba(8,8,30,.7)';
  g.lineWidth = 1.4;
  g.strokeRect(-8, -9, 6, 8);
  g.strokeRect(2, -9, 6, 8);

  g.fillStyle = grd(-36, -8, ME2, ME);
  g.beginPath();
  g.roundRect(-11, -34, 22, 26, 8);
  g.fill();
  g.strokeStyle = 'rgba(8,8,30,.7)';
  g.lineWidth = 1.5;
  g.stroke();

  if (P) drawPants(g, P, grd);

  if (T && T.id === 'T6b') {
    blackCoat(g);
  } else if (T && SPECIAL.includes(T.id)) {
    specialCoat(g, T.id);
  } else if (T) {
    const L = T.long;
    const h = L ? 33 : 23;

    g.fillStyle = grd(-36, -36 + h, ic(T, 0), ic(T, 1));
    g.beginPath();
    g.roundRect(-13, -36, 26, h, L ? [7, 7, 3, 3] : 7);
    g.fill();

    if (T.id === 'T0b') {
      g.fillStyle = '#2a4a8a';
      for (let yy = -32; yy < -14; yy += 6) g.fillRect(-13, yy, 26, 2.5);
    }

    g.fillStyle = 'rgba(0,0,0,.3)';
    g.fillRect(-.7, -34, 1.4, h - 3);

    if (T.r >= 1) {
      g.fillStyle = ic(T, 2);
      g.fillRect(-6, -36, 12, 3);
    }

    if (L) {
      g.fillStyle = ic(T, 2);
      g.fillRect(-13, -20, 26, 2.5);
    }

    if (T.r >= 3) {
      g.fillStyle = ic(T, 2);
      g.fillRect(-13, -36, 3, h);
      g.fillRect(10, -36, 3, h);
    }
  }

  if (M && !WS[M.id]) {
    // 肩のえり留め
    g.fillStyle = ic(M, 1);
    g.fillRect(-12, -37, 24, 4);
    g.fillStyle = ic(M, 2);
    g.fillRect(-12, -37, 24, 1.5);
    g.fillStyle = '#ffd23d';
    g.beginPath();
    g.arc(-9, -34.5, 2.4, 0, 7);
    g.arc(9, -34.5, 2.4, 0, 7);
    g.fill();
  }

  g.fillStyle = grd(-52, -30, ME2, ME);
  g.beginPath();
  g.arc(0, -41, 11, 0, 7);
  g.fill();
  g.strokeStyle = 'rgba(8,8,30,.7)';
  g.lineWidth = 1.5;
  g.stroke();

  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(face * 5, -42, 4.2, 0, 7);
  g.fill();

  g.fillStyle = '#1d1a33';
  g.beginPath();
  g.arc(face * 6.5, -42, 2.1, 0, 7);
  g.fill();

  if (H) {
    const r = H.r;
    const a = ic(H, 0);
    const b = ic(H, 1);
    const c2 = ic(H, 2);

    g.fillStyle = a;

    if (HAT[H.id]) {
      HAT[H.id](g, a, b, c2, face, t);
    } else if (r === 0) {
      g.beginPath();
      g.arc(0, -43, 11.5, Math.PI, 0);
      g.fill();

      g.fillStyle = b;
      g.fillRect(face > 0 ? 2 : -16, -45, 14, 3);
    } else if (r === 1) {
      g.beginPath();
      g.arc(0, -44, 11.5, Math.PI, 0);
      g.fill();

      g.fillStyle = b;
      g.fillRect(-11.5, -46, 23, 4);

      g.fillStyle = c2;
      g.beginPath();
      g.arc(0, -56, 3.5, 0, 7);
      g.fill();
    } else if (r === 2) {
      g.fillRect(-14, -49, 28, 3);
      g.fillRect(-8, -66, 16, 18);

      g.fillStyle = c2;
      g.fillRect(-8, -53, 16, 3);
    } else if (r === 3) {
      g.beginPath();
      g.moveTo(-15, -49);
      g.lineTo(0, -80);
      g.lineTo(15, -49);
      g.closePath();
      g.fill();

      g.fillStyle = b;
      g.fillRect(-18, -50, 36, 3);

      g.fillStyle = c2;
      g.beginPath();
      g.arc(0, -62, 2.5, 0, 7);
      g.fill();
    } else if (r === 4) {
      g.beginPath();
      g.moveTo(-10, -45);
      g.lineTo(-10, -63);
      g.lineTo(-5, -56);
      g.lineTo(0, -65);
      g.lineTo(5, -56);
      g.lineTo(10, -63);
      g.lineTo(10, -45);
      g.closePath();
      g.fill();

      g.fillStyle = c2;
      g.fillRect(-10, -48, 20, 2.5);
    } else if (r === 5) {
      g.beginPath();
      g.arc(0, -44, 12, Math.PI, 0);
      g.fill();

      g.fillStyle = c2;
      g.beginPath();
      g.moveTo(-10, -50);
      g.lineTo(-18, -67);
      g.lineTo(-5, -54);
      g.fill();

      g.beginPath();
      g.moveTo(10, -50);
      g.lineTo(18, -67);
      g.lineTo(5, -54);
      g.fill();

      g.fillStyle = b;
      g.fillRect(-12, -46, 24, 3);
    } else {
      g.strokeStyle = a;
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(0, -59, 12, 4, 0, 0, 7);
      g.stroke();
    }
  }

  if (mr >= 5) {
    g.fillStyle = col(mr, 2);

    for (let i = 0; i < 4; i++) {
      const q = t / 500 + i * 1.57;

      g.fillRect(
        Math.cos(q) * 24 - 1.5,
        -26 + Math.sin(q * 1.3) * 28 - 1.5,
        3,
        3
      );
    }
  }

  g.restore();
}

function drawPreview() {
  const c = $('pv');
  if (!c) return;

  const g = c.getContext('2d');

  g.clearRect(0, 0, 150, 190);

  g.fillStyle = 'rgba(255,255,255,.12)';
  g.beginPath();
  g.ellipse(75, 162, 40, 8, 0, 0, 7);
  g.fill();

  g.save();
  g.translate(75, 160);
  g.scale(1.9, 1.9);

  drawChar(
    g,
    0,
    0,
    1,
    (Math.sin(performance.now() / 300) + 1) * .03,
    0
  );

  g.restore();
}

/* 画面切り替え */

function setView(v) {
  view = v;
  bgmStop();

  if (v === 'ranking') {
    loadOnlineRanking().then(records => {
      if (records !== null && view === 'ranking') {
        onlineRankingRecords = records;
        render();
      }
    });
  }


  const ig = v === 'game';

  cdTimer.forEach(clearTimeout);
  cdTimer = [];

  $('cd').style.display = 'none';

  $('hud').style.display = ig ? '' : 'none';
  $('ctl').style.display = ig ? '' : 'none';

  scr.style.display = ig ? 'none' : 'flex';

  if (ig) {
    reset();
  } else {
    $('ov').style.display = 'none';
    render();
  }
}

/* ガチャ */

function roll() {
  const x = Math.random() * 100;
  let a = 0;

  for (let r = 0; r < 7; r++) {
    a += RAR[r].p;
    if (x < a) return r;
  }

  return 6;
}

// 指定したレアリティ以上だけで抽選（10連の保証用）
function rollAtLeast(min) {
  let tot = 0;

  for (let r = min; r <= 6; r++) tot += RAR[r].p;

  let x = Math.random() * tot;

  for (let r = min; r <= 6; r++) {
    x -= RAR[r].p;
    if (x < 0) return r;
  }

  return 6;
}

function pull(n) {
  if (save.coins < n * 100) return;

  save.coins -= n * 100;
  save.pity = save.pity || 0;

  const rs = [];

  for (let i = 0; i < n; i++) {
    save.pity++;

    let r = roll();
    let pity = false;

    // 天井：200回目でMR確定
    if (save.pity >= 200) {
      r = 6;
      pity = true;
    }

    if (r === 6) save.pity = 0;

    rs.push({ r, pity });
  }

  // 10回ガチャ：SSR以上が1つもなければ最後の1つをSSR以上に差し替え
  if (n === 10 && !rs.some(o => o.r >= 3)) {
    rs[9].r = rollAtLeast(3);
    if (rs[9].r === 6) save.pity = 0;
  }

  const out = [];

  rs.forEach(({ r, pity }) => {
    const s = SL[Math.floor(Math.random() * 4)][0];
    const c = IDS[s].filter(q => +q[1] === r);
    const id = c[Math.floor(Math.random() * c.length)];

    const isNew = !save.inv[id];

    save.inv[id] = (save.inv[id] || 0) + 1;

    let ref = 0;

    if (!isNew) {
      ref = CRYSTAL_DUP[r];
      save.crystal = (save.crystal || 0) + ref;
    }

    out.push({ id, isNew, ref, pity });
  });

  persist();
  sfx('pull');
  playGacha(out);
}

/* ===== カットインの「パチ文字」 =====
   黒い太ふち → 白い虹色のふち → 厚みのある立体感、ツヤのある塗り（レアリティ色）
   ※ kind の 'red'＝UR（赤）、'gold'＝LR（エメラルド）、'rainbow'＝MR（虹）。色は PATI を書き換えれば変えられます */

const PATI = {
  red: {
    glow: '#ff2a3d',
    fill: ['#fff0f2', '#ff8a9a', '#ff1f40', '#9a0020', '#ff3a5c', '#ffc0a0']
  },
  gold: {
    glow: '#2ee6c8',
    fill: ['#eafffb', '#8af8e6', '#12d4b4', '#06705f', '#2ee6c8', '#d8fff4']
  },
  rainbow: {
    glow: '#ff7bf0',
    fill: null
  }
};

let patiBuf = null;

function drawPati(cv, text, kind, t) {
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const P = PATI[kind];

  if (!patiBuf) patiBuf = document.createElement('canvas');
  patiBuf.width = W;
  patiBuf.height = H;

  const b = patiBuf.getContext('2d');
  const fam = '"Arial Black","Impact","Hiragino Sans","Noto Sans JP","Roboto",sans-serif';
  const cx = W / 2, cy = H * .47;

  // 文字の大きさ（はみ出さないよう自動で縮める）
  let fs = H * .66;
  g.font = '900 ' + fs + 'px ' + fam;

  const mw = g.measureText(text).width;
  if (mw > W * .76) fs *= W * .76 / mw;

  // 文字を右に傾ける（イタリック風）
  const setup = c => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.translate(cx, cy);
    c.transform(1, 0, -.2, 1, 0, 0);
    c.font = '900 ' + fs + 'px ' + fam;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineCap = 'round';
  };

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  setup(g);

  const rimW = fs * .30, whW = fs * .215, blW = fs * .15;

  // 白い虹色のふち（ゆっくり色が流れる）
  const sh = (t || 0) * .00025;
  const rim = g.createLinearGradient(-W * .4, -fs * .5, W * .4, fs * .5);
  ['#ffffff', '#b8f4ff', '#fff6b8', '#ffcff0', '#c8ffe8', '#ffffff'].forEach((c, i, a) => {
    rim.addColorStop(Math.min(1, Math.max(0, (i / (a.length - 1) + sh) % 1.0001)), c);
  });

  // a. 光のにじみ
  g.save();
  g.shadowColor = kind === 'rainbow' ? 'hsl(' + ((t || 0) / 8 % 360) + ',100%,65%)' : P.glow;
  g.shadowBlur = fs * .3;
  g.strokeStyle = '#ffffff';
  g.lineWidth = rimW;
  g.strokeText(text, fs * .02, fs * .05);
  g.restore();

  // b. 厚み（右下にずらして重ねる）
  for (let i = 9; i >= 1; i--) {
    g.strokeStyle = i % 2 ? '#a8dcf2' : '#d2f0fb';
    g.lineWidth = rimW;
    g.strokeText(text, i * fs * .0045, i * fs * .011);
  }

  // c. 虹色のふち → d. 白 → e. 黒
  g.strokeStyle = rim;
  g.lineWidth = rimW;
  g.strokeText(text, 0, 0);

  g.strokeStyle = '#ffffff';
  g.lineWidth = whW;
  g.strokeText(text, 0, 0);

  g.strokeStyle = '#08080c';
  g.lineWidth = blW;
  g.strokeText(text, 0, 0);

  // f. 黒ふちのツヤ（チューブのような反射）
  const bk = g.createLinearGradient(0, -fs * .5, 0, fs * .3);
  bk.addColorStop(0, '#7a7a88');
  bk.addColorStop(.5, '#14141a');
  bk.addColorStop(1, '#08080c');
  g.strokeStyle = bk;
  g.lineWidth = blW * .45;
  g.strokeText(text, 0, -fs * .012);

  // g. ツヤのある塗り（別のキャンバスで作ってから重ねる）
  setup(b);

  const fg = b.createLinearGradient(0, -fs * .5, 0, fs * .5);
  const stops = [0, .2, .45, .62, .82, 1];

  if (P.fill) {
    P.fill.forEach((c, i) => fg.addColorStop(stops[i], c));
  } else {
    const h = (t || 0) / 10;
    [
      'hsl(' + (h % 360) + ',100%,94%)',
      'hsl(' + ((h + 40) % 360) + ',95%,70%)',
      'hsl(' + ((h + 100) % 360) + ',95%,55%)',
      'hsl(' + ((h + 190) % 360) + ',90%,40%)',
      'hsl(' + ((h + 260) % 360) + ',95%,60%)',
      'hsl(' + ((h + 320) % 360) + ',100%,85%)'
    ].forEach((c, i) => fg.addColorStop(stops[i], c));
  }

  b.fillStyle = fg;
  b.fillText(text, 0, 0);

  b.globalCompositeOperation = 'source-atop';

  const gl = b.createLinearGradient(0, -fs * .5, 0, 0);
  gl.addColorStop(0, 'rgba(255,255,255,.85)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  b.fillStyle = gl;
  b.fillRect(-W, -H, W * 2, H * 2);

  const dk = b.createLinearGradient(0, fs * .12, 0, fs * .5);
  dk.addColorStop(0, 'rgba(0,0,0,0)');
  dk.addColorStop(1, 'rgba(0,0,0,.4)');
  b.fillStyle = dk;
  b.fillRect(-W, -H, W * 2, H * 2);

  // ななめに走る光の筋
  const sx = ((t || 0) / 900 % 1) * fs * 7 - fs * 3.5;
  b.fillStyle = 'rgba(255,255,255,.5)';
  b.beginPath();
  b.moveTo(sx, -fs);
  b.lineTo(sx + fs * .28, -fs);
  b.lineTo(sx - fs * .1, fs);
  b.lineTo(sx - fs * .38, fs);
  b.closePath();
  b.fill();

  b.globalCompositeOperation = 'source-over';

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(patiBuf, 0, 0);

  // h. 文字の縁の細い白線（ふちどりの立体感）
  setup(g);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = fs * .014;
  g.strokeText(text, 0, 0);

  // i. きらめき
  g.setTransform(1, 0, 0, 1, 0, 0);

  [[.13, .22], [.86, .3], [.5, .08], [.76, .8], [.24, .78]].forEach(([u, v], i) => {
    const k = .5 + .5 * Math.sin((t || 0) / 180 + i * 2.1);
    const r = fs * (.07 + .09 * k);
    const x = W * u, y = H * v;

    g.fillStyle = 'rgba(255,255,255,' + (.55 + .45 * k) + ')';
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r * .6, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r * .6, y);
    g.quadraticCurveTo(x, y, x, y - r);
    g.fill();
  });
}

// カットインが表示されている間、文字を動かし続ける
function startPati(cv, text, kind) {
  const t0 = performance.now();

  const loop = () => {
    if (!cv || !cv.isConnected) return;

    drawPati(cv, text, kind, performance.now() - t0);
    requestAnimationFrame(loop);
  };

  loop();
}

// カットイン用のスタイル（style.css を触らなくてもいいようにここで追加）
(function () {
  const st = document.createElement('style');

  st.textContent = `
    .band { height: 200px; margin-top: -100px; }
    .band b { display: none; }

    .band canvas.pati {
      width: min(94%, 600px);
      height: auto;
      filter: drop-shadow(0 6px 10px rgba(0,0,0,.6));
      animation: pop .5s ease-out .2s both;
    }

    .band.red {
      background: linear-gradient(90deg, #10000a 0%, #650520 22%, #c2102e 50%, #650520 78%, #10000a 100%);
      box-shadow: 0 0 60px #ff2a3d;
    }

    .band.gold {
      background: linear-gradient(90deg, #001412 0%, #04473f 22%, #0a9a86 50%, #04473f 78%, #001412 100%);
      box-shadow: 0 0 60px #2ee6c8;
    }

    .band.rainbow {
      background:
        linear-gradient(rgba(10,0,30,.55), rgba(10,0,30,.55)),
        linear-gradient(90deg, #ff3b3b, #ffb13b, #fff23b, #3bff6a, #3bd0ff, #7a3bff, #ff3bd0, #ff3b3b);
      background-size: 100% 100%, 200% 100%;
      animation: slid .35s ease-out, rb2 1.2s linear infinite;
      box-shadow: 0 0 60px #fff;
    }

    @keyframes rb2 {
      to { background-position: 0 0, 200% 0; }
    }

    .cutsub { top: calc(50% + 118px); }
  `;

  document.head.appendChild(st);
})();

function playGacha(out) {
  const mx = Math.max(...out.map(o => +o.id[1]));

  const kind =
    mx >= 6 ? 'rainbow' :
    mx >= 5 ? 'gold' :
    mx >= 4 ? 'red' : '';

  const cut = $('cut');
  let tm = [];

  const done = () => {
    tm.forEach(clearTimeout);
    tm = [];

    cut.style.display = 'none';
    cut.onclick = null;

    render(out);
  };

  const later = (f, ms) => tm.push(setTimeout(f, ms));

  cut.style.display = 'flex';
  cut.onclick = done;

  cut.innerHTML = `
    <div class="orb"></div>
    <div class="cutsub">タップでスキップ</div>
  `;

  later(() => {
    if (!kind) {
      sfx(mx >= 3 ? 'ssr' : 'reveal');
      cut.innerHTML = '<div class="flash"></div>';
      later(done, 350);
      return;
    }

    cut.innerHTML = `
      <div class="flash"></div>
      <div class="band ${kind}">
        <canvas class="pati" width="1000" height="320"></canvas>
      </div>
      <div class="cutsub">${RAR[mx].n}</div>
    `;

    startPati(
      cut.querySelector('canvas.pati'),
      RAR[mx].k + (mx >= 6 ? '!!!' : '!!'),
      kind
    );

    // 確定演出の音はすべてプログラムで作った音：UR＝ポキューン／LR＝重低音／MR＝キュインキュイン
    sfx(kind === 'gold' ? 'lr' : kind === 'rainbow' ? 'mr' : 'pokyun');
    later(done, mx >= 6 ? 2800 : 2100);
  }, 1100 + (mx >= 4 ? 400 : 0));
}

/* カウントダウン */

let cdTimer = [];

function startCount() {
  state = 'count';
  $('ov').style.display = 'none';

  const cd = $('cd');
  cd.style.display = 'flex';

  ['3', '2', '1', 'GO!'].forEach((t, i) => {
    cdTimer.push(setTimeout(() => {
      if (state !== 'count') return;

      sfx(i === 3 ? 'go' : 'count');

      cd.innerHTML =
        '<b class="cdn' + (i === 3 ? ' go' : '') + '">' + t + '</b>';

      if (i === 3) {
        state = 'play';
        rankingStart();
        bgmStart();
      }
    }, i * 800));
  });

  cdTimer.push(setTimeout(() => {
    cd.style.display = 'none';
    cd.innerHTML = '';
  }, 3 * 800 + 700));
}

/* 装備 */

// 体の色の候補（null＝元の色）
const BODY_COLORS = [
  ['元の色', null], ['赤', '#ff5a5a'], ['オレンジ', '#ff9d3d'], ['黄', '#ffd93d'],
  ['黄緑', '#9be04a'], ['緑', '#3fcf7a'], ['水色', '#4fd8e0'], ['青', '#4f8cff'],
  ['紺', '#3a4bb8'], ['紫', '#a066ff'], ['ピンク', '#ff7bc0'], ['肌色', '#f3c9a5'],
  ['茶', '#8a5a3b'], ['白', '#f4f4f8'], ['灰', '#9aa0ac'], ['黒', '#2a2a33'],
  ['レインボー', 'rainbow']
];

function setBody(c) {
  if (c == null) delete save.body;
  else save.body = c;

  persist();
  sfx('equip');
  render();
}

function colorPanel() {
  const cur = save.body || null;
  const hex = /^#[0-9a-f]{6}$/i.test(cur || '') ? cur : '#4f8cff';

  const sw = BODY_COLORS.map(([n, c]) => {
    const bg = c === 'rainbow'
      ? 'linear-gradient(90deg,#ff5a5a,#ffd93d,#3fcf7a,#4f8cff,#a066ff)'
      : (c || 'var(--me)');
    const on = cur === c;

    return `
      <button
        class="btn"
        style="background:${bg};color:#111;font-weight:700;text-shadow:0 0 3px #fff;
               padding:12px 2px;border:3px solid ${on ? '#fff' : 'transparent'}"
        onclick="setBody(${c == null ? 'null' : "'" + c + "'"})"
      >${n}${on ? ' ✔' : ''}</button>
    `;
  }).join('');

  return `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0">
      ${sw}
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin:8px 0 12px">
      <span>じゆうに選ぶ</span>
      <input
        type="color"
        value="${hex}"
        style="width:64px;height:38px;border:none;background:none"
        oninput="save.body=this.value;persist()"
      >
    </div>
  `;
}

function equip(id) {
  const s = id[0];

  if (save.eq[s] === id) {
    delete save.eq[s];
    sfx('unequip');
  } else {
    save.eq[s] = id;
    sfx('equip');
  }

  persist();
  render();
}

function itemHTML(id, ex) {
  const it = itemOf(id);
  const R = RAR[it.r];

  return `
    <div
      class="it"
      style="border-color:${R.c};box-shadow:0 0 ${4 + it.r * 4}px ${R.c}"
    >
      <i style="color:${R.c}">${R.k}</i>
      ${SLN[it.slot]}｜${it.name}${ex || ''}
    </div>
  `;
}

const RANKING_API =
  'https://jaoquiz.fujielab.com/infinite-stairs/';

async function loadOnlineRanking() {
  try {
    const response = await fetch(RANKING_API + 'ranking_get.php');

    if (!response.ok) {
      throw new Error('ランキング取得エラー');
    }

    const data = await response.json();

    if (!data.success || !Array.isArray(data.rankings)) {
      throw new Error('ランキングデータが不正です');
    }

    return data.rankings.map(r => {
      let skin = { eq: {}, body: null };

      try {
        const parsed = JSON.parse(r.skin || '{}');

        if (parsed && typeof parsed === 'object') {
          skin = parsed;
        }
      } catch (e) {}

      return {
        steps: Number(r.score) || 0,
        timeMs: Number(r.play_time) || 0,
        date: r.played_at,
        skin
      };
    });

  } catch (e) {
    console.error('オンラインランキング取得失敗:', e);
    return null;
  }
}


/* 画面描画 */

function render(res) {
  scr.classList.toggle('custom-screen', view === 'custom');

  let h = '';

  if (view === 'lobby') {
    h = `
      <h1>🪜 ロビー</h1>

      <div class="coin">
        🪙 ${save.coins}　ベスト ${best}段
      </div>

      <div class="section-label">モード選択</div>

      <button class="mode" onclick="setView('game')">
        <b>無限階段</b>
        <span>どこまで登れる？ハイスコアを目指せ</span>
      </button>

      <button class="mode dis" disabled>
        <b>???</b>
        <span>近日公開</span>
      </button>

      <div class="two">
        <button onclick="setView('gacha')">🎰 ガチャ</button>
        <button onclick="setView('custom')">👕 カスタマイズ</button>
        <button class="mode" onclick="setView('ranking')">
  <b>🏆 ランキング</b>
  <span>プレイ記録・上位10件を確認</span>
</button>
      </div>

      <div class="info-text">
        登った段数ぶんコインがもらえます
      </div>

      <div class="row2">
        <button class="btn" onclick="toggleMute()">
          ${save.mute ? '🔇 サウンド OFF' : '🔊 サウンド ON'}
        </button>

        <button class="btn" onclick="toggleBgm()">
          ${save.bgmOff ? '🎵 BGM OFF' : '🎵 BGM ON'}
        </button>
      </div>
    `;
  } 
 else if (view === 'ranking') {
  const records = sortRanking(
  onlineRankingRecords !== null
    ? [...onlineRankingRecords]
    : getRankingRecords()
);

  h = `
    <div style="width:100%;max-width:520px;margin:0 auto;padding:20px 14px;box-sizing:border-box;text-align:center;">

      <h2>🏆 ランキング</h2>

      <div style="display:grid;grid-template-columns:.7fr 1.25fr 1.1fr;gap:6px;padding:12px 8px;border-radius:12px;background:rgba(42,37,64,.12);font-weight:800;">
        <span>順位</span>
        <span>上った段数</span>
        <span>プレイ時間</span>
      </div>

      ${
        records.length
          ? records.slice(0, 10).map((r, i) => `
            <div style="display:grid;grid-template-columns:.7fr 1.25fr 1.1fr;align-items:center;gap:6px;margin-top:8px;padding:13px 8px;border-radius:12px;background:${i === 0 ? '#fff1c9' : 'rgba(255,255,255,.82)'};color:#2a2540;${i === 0 ? 'outline:2px solid #e6ad38;' : ''}">

              <span>${i + 1}位</span>

              <strong>${Math.max(0, Number(r.steps) || 0)}段</strong>

              <span>${formatRankingTime(r.timeMs)}</span>

              <small style="grid-column:1/-1;color:#777;">
  プレイ日時：
  ${
    r.date && !isNaN(new Date(r.date).getTime())
      ? new Date(r.date).toLocaleString('ja-JP')
      : '不明'
  }
</small>


<div style="grid-column:1/-1;display:flex;justify-content:center;">
  <canvas
    class="ranking-character"
    width="150"
    height="190"
    style="width:100px;height:127px;"
  ></canvas>
</div>

            </div>
          `).join('')
          : `
            <div style="margin-top:10px;padding:28px 16px;border-radius:14px;background:rgba(255,255,255,.82);line-height:1.8;color:#2a2540;">
              まだプレイ記録がありません。<br>
              無限階段に挑戦してみよう！
            </div>
          `
      }

      <button class="btn" style="margin-top:18px;" onclick="setView('lobby')">
        ◀ ロビーに戻る
      </button>

    </div>
  `;}
  else if (view === 'gacha') {
    h = `
      <h2>🎰 ガチャ</h2>

      <div class="coin">🪙 ${save.coins}</div>

      <div class="row2">
        <button
          class="btn"
          onclick="pull(1)"
          ${save.coins < 100 ? 'disabled' : ''}
        >1回 🪙100</button>

        <button
          class="btn"
          onclick="pull(10)"
          ${save.coins < 1000 ? 'disabled' : ''}
        >10回 🪙1000</button>
      </div>

      <div class="info-text">
        天井まであと ${200 - (save.pity || 0)} 回（MR確定）<br>
        10回ガチャはSSR以上が1つ確定
      </div>

      ${
        res
          ? '<div class="grid result-grid">' +
            res.map(o =>
              itemHTML(
                o.id,
                (o.isNew
                  ? '<span class="new">NEW</span>'
                  : '<small> ダブリ' + (o.ref ? ' +💎' + o.ref : '') + '</small>') +
                (o.pity ? ' <span class="new">天井</span>' : '')
              )
            ).join('') +
            '</div>'
          : ''
      }

      <table class="rates">
        <tr>
          <td colspan="3">
            <b>排出確率</b>（ズボン・服・帽子・マントは均等）
          </td>
        </tr>

        ${RAR.map(R => `
          <tr>
            <td style="color:${R.c};font-weight:800">${R.k}</td>
            <td>${R.s}%</td>
            <td>${R.n}</td>
          </tr>
        `).join('')}
      </table>

      <button class="btn" onclick="setView('lobby')">
        ◀ ロビーへ
      </button>
    `;
  } else if (view === 'custom') {
    h = `
      <h2>👕 キャラカスタマイズ</h2>

      <div class="preview-area">
        <canvas id="pv" width="150" height="190"></canvas>
      </div>

      <div class="tabs">
        ${SL.map(([s, n]) => `
          <button
            class="btn ${s === tab ? 'sel' : ''}"
            onclick="tab='${s}';render()"
          >${n}</button>
        `).join('')}
        <button
          class="btn ${tab === 'C' ? 'sel' : ''}"
          onclick="tab='C';render()"
        >色</button>
      </div>

      ${tab === 'C' ? colorPanel() : `
      <div class="grid custom-grid">
        ${IDS[tab].map(id => {
          const R = RAR[+id[1]];
          const on = save.eq[tab] === id;

          if (save.inv[id]) {
            return `
              <div
                class="it ${on ? 'on' : ''}"
                style="border-color:${R.c}"
                onclick="equip('${id}')"
              >
                <i style="color:${R.c}">${R.k}</i>
                ${itemOf(id).name}${on ? ' ✔' : ''}
              </div>
            `;
          }

          return `
            <div class="it lock" style="border-color:#777">
              <i>${R.k}</i>？？？
            </div>
          `;
        }).join('')}
      </div>
      `}

      <div class="custom-footer">
        ${tab === 'C' ? `
          <button
            class="btn"
            onclick="setBody(null)"
          >元の色に戻す</button>
        ` : `
          <button
            class="btn"
            onclick="delete save.eq[tab];persist();render()"
          >${SLN[tab]}をはずす</button>
        `}

        <button
          class="btn"
          onclick="setView('lobby')"
        >◀ ロビーへ</button>
      </div>
    `;
  }

  scr.innerHTML = h;
}

/* ボタンのクリック音（ゲーム用の A / D ボタンは除く） */

document.addEventListener('pointerdown', e => {
  if (e.target.closest('.btn, .mode, .two button, .it:not(.lock)')) sfx('click');
});

/* 初期化 */

loadColors();
resize();
reset();
setView('lobby');
requestAnimationFrame(frame);

