/* =====================================================
   extra.js  ―  既存の script.js はそのまま、後ろに読み込むだけで動く追加ファイル
   1) カスタマイズ画面：レアリティごとにまとめて表示＋並び替え
   2) ガチャ：MRが2枚以上のとき、虹色の炎の枠を表示
   ===================================================== */

/* ---------- 1) 並び替え ---------- */
// save.sort = 'hi'(高レア順・初期) / 'lo'(低レア順)
// save.ownFirst = 各レアリティの中で所持品を先頭に

function sortedIds(slot) {
  const dir = save.sort === 'lo' ? 1 : -1;

  return IDS[slot]
    .map((id, i) => ({ id, i }))
    .sort((a, b) => {
      const ra = +a.id[1], rb = +b.id[1];
      if (ra !== rb) return (ra - rb) * dir;

      if (save.ownFirst) {
        const d = !!save.inv[b.id] - !!save.inv[a.id];
        if (d) return d;
      }

      return a.i - b.i;
    })
    .map(o => o.id);
}

function setSort(m) {
  save.sort = m;
  persist();
  sfx('click');
  render();
}

function toggleOwn() {
  save.ownFirst = !save.ownFirst;
  persist();
  render();
}

function customGridHTML(slot) {
  let last = -1, out = '';

  sortedIds(slot).forEach(id => {
    const r = +id[1];
    const R = RAR[r];
    const on = save.eq[slot] === id;

    if (r !== last) {
      last = r;
      const all = IDS[slot].filter(q => +q[1] === r);
      const own = all.filter(q => save.inv[q]).length;

      out += `
        <div style="grid-column:1/-1;margin:10px 0 2px;padding:4px 10px;
                    border-left:4px solid ${R.c};font-weight:800;color:${R.c}">
          ${R.k}　${R.n}　<small>${own}/${all.length}</small>
        </div>`;
    }

    if (save.inv[id]) {
      out += `
        <div class="it ${on ? 'on' : ''}" style="border-color:${R.c}"
             onclick="equip('${id}')">
          <i style="color:${R.c}">${R.k}</i>
          ${itemOf(id).name}${on ? ' ✔' : ''}
        </div>`;
    } else {
      out += `
        <div class="it lock" style="border-color:#777">
          <i>${R.k}</i>？？？
        </div>`;
    }
  });

  return out;
}

// render() を包んで、描画後に一覧とガチャ結果を並べ替える
const _origRender = window.render;

window.render = function (res) {
  _origRender(res);

  if (view === 'custom' && tab !== 'C') {
    const grid = scr.querySelector('.custom-grid');

    if (grid) {
      grid.innerHTML = customGridHTML(tab);
      grid.insertAdjacentHTML('beforebegin', `
        <div class="tabs" style="margin:6px 0">
          <button class="btn ${save.sort !== 'lo' ? 'sel' : ''}" onclick="setSort('hi')">高レア順</button>
          <button class="btn ${save.sort === 'lo' ? 'sel' : ''}" onclick="setSort('lo')">低レア順</button>
          <button class="btn ${save.ownFirst ? 'sel' : ''}" onclick="toggleOwn()">所持を先頭</button>
        </div>`);
    }
  }

  // ガチャ結果：高レア順に並べる
  if (view === 'gacha' && res) {
    const g = scr.querySelector('.result-grid');

    if (g) {
      const rk = el => {
        const t = (el.querySelector('i') || {}).textContent;
        return RAR.findIndex(R => R.k === t);
      };

      Array.from(g.children)
        .map((el, i) => ({ el, i, r: rk(el) }))
        .sort((a, b) => b.r - a.r || a.i - b.i)
        .forEach(o => g.appendChild(o.el));
    }
  }
};

/* ---------- 2) MR2枚以上：虹色の炎の枠 ---------- */

(function () {
  const st = document.createElement('style');

  st.textContent = `
    .flame { z-index: 1; pointer-events: none; animation: flameIn .6s ease-out both; }
    @keyframes flameIn { from { opacity: 0 } to { opacity: 1 } }
    .band { z-index: 2; }   /* position は元のまま（上書きすると位置がずれる） */
    .cutsub { z-index: 3; }
  `;

  document.head.appendChild(st);
})();

// ゲーム画面（canvas#c）と同じ位置・大きさの矩形を返す
function gameRect() {
  const e = document.getElementById('c');
  const r = e ? e.getBoundingClientRect() : null;

  if (!r || r.width < 10) return { left: 0, top: 0, width: innerWidth, height: innerHeight };
  return r;
}

function fitToGame(el) {
  const r = gameRect();
  el.style.position = 'fixed';
  el.style.left = r.left + 'px';
  el.style.top = r.top + 'px';
  el.style.width = r.width + 'px';
  el.style.height = r.height + 'px';
  el.style.right = el.style.bottom = 'auto';
  return r;
}

// 復活専用の枠：金と白の二重の線＋ふちを周回する虹色の光＋四隅のきらめき
function drawReviveFrame(g, w, h, t) {
  g.clearRect(0, 0, w, h);
  g.lineJoin = 'round';

  const pulse = 1 + Math.sin(t / 260) * .15;

  // 金色の太い外枠
  const gold = g.createLinearGradient(0, 0, w, h);
  ['#fff3b0', '#ffc933', '#fff8d8', '#e0a010', '#fff3b0'].forEach((c, i, a) => gold.addColorStop(i / (a.length - 1), c));

  g.save();
  g.shadowColor = '#ffd75a';
  g.shadowBlur = 30 * pulse * PERF.shadow;
  g.strokeStyle = gold;
  g.lineWidth = 9;
  g.strokeRect(5, 5, w - 10, h - 10);
  g.restore();

  // 内側の白い細線（二重枠）
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.lineWidth = 2;
  g.strokeRect(16, 16, w - 32, h - 32);

  // ふちを周回する虹色の光（しっぽつき）
  const P = 2 * (w + h);
  const pos = s => {
    s = ((s % P) + P) % P;
    if (s < w) return [s, 0];
    s -= w;
    if (s < h) return [w, s];
    s -= h;
    if (s < w) return [w - s, h];
    s -= w;
    return [0, h - s];
  };

  for (let k = 0; k < 2; k++) {
    const head = (t * .45 + k * P / 2) % P;

    for (let i = 0; i < 26; i++) {
      const [x, y] = pos(head - i * 9);
      const a = 1 - i / 26;

      g.fillStyle = 'hsla(' + ((t * .1 + i * 6 + k * 180) % 360) + ',100%,68%,' + a * .9 + ')';
      g.beginPath();
      g.arc(x, y, 7 * a + 1.5, 0, 7);
      g.fill();
    }
  }

  // 四隅のきらめき
  [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]].forEach(([x, y], i) => {
    const k = .5 + .5 * Math.sin(t / 220 + i * 1.6);
    const r = 10 + 14 * k;

    g.fillStyle = 'rgba(255,255,235,' + (.6 + .4 * k) + ')';
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r * .5, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r * .5, y);
    g.quadraticCurveTo(x, y, x, y - r);
    g.fill();
  });
}

// シンプルな虹色の枠（ゲーム画面のふちに沿ってゆっくり色が流れる）
function startFlame(cv, style) {
  const cut = cv.closest('#cut');
  const r = fitToGame(cv);
  const w = cv.width = Math.ceil(r.width);
  const h = cv.height = Math.ceil(r.height);
  const g = cv.getContext('2d');
  const t0 = performance.now();

  const loop = () => {
    if (!cv.isConnected || cut.style.display === 'none') return;

    const t = performance.now() - t0;

    if (style === 'revive') {
      drawReviveFrame(g, w, h, t);
      requestAnimationFrame(loop);
      return;
    }

    const pulse = 1 + Math.sin(t / 350) * .12;

    const gr = g.createLinearGradient(0, 0, w, h);
    for (let i = 0; i <= 6; i++) {
      gr.addColorStop(i / 6, 'hsl(' + ((t * .06 + i * 60) % 360) + ',100%,60%)');
    }

    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    g.strokeStyle = gr;

    // 外側のやわらかい光
    g.save();
    g.globalAlpha = .45;
    g.shadowColor = '#ffffff';
    g.shadowBlur = 26 * PERF.shadow;
    g.lineWidth = 18 * pulse;
    g.strokeRect(9, 9, w - 18, h - 18);
    g.restore();

    // 本体の線
    g.lineWidth = 7;
    g.strokeRect(4, 4, w - 8, h - 8);

    requestAnimationFrame(loop);
  };

  loop();
}

/* ---------- 3) 復活演出：MRゼロのとき 1/2000 でブラックアウト → MRに昇格 ---------- */

// 確率（テストしたいときは 1 にすると毎回起きます）
window.REVIVE_P = 1 /200;

// 動画の音を解析して再現（ノイズなし・サイン波の重ね合わせ）
//  実測：0.6秒でいきなり鳴り出し、約1.7秒続いて最後の0.15秒で消える
//  高音から一気に落ちる何本もの下降音が並行して走り、だんだん低い所に落ち着く
//  → 倍音の列（基音 n×g(t)）が一斉に落ちていく音として作る
//     g(t) ≈ 290 + 1000·e^(-t/0.38) + 800·e^(-t/0.06)  [Hz]
function reviveSound() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;
  const D = 1.7;            // 全体の長さ
  const N = 260;            // 周波数カーブの分割数
  const g = t => 290 + 1000 * Math.exp(-t / .38) + 800 * Math.exp(-t / .06);

  const bus = c.createGain();
  const lp = c.createBiquadFilter();
  const comp = c.createDynamicsCompressor();

  lp.type = 'lowpass';
  lp.frequency.value = 9000;
  comp.threshold.value = -16;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = .002;
  comp.release.value = .2;

  bus.connect(lp);
  lp.connect(comp);
  comp.connect(c.destination);

  const voice = (n, vol, det) => {
    const o = c.createOscillator();
    const gn = c.createGain();
    const curve = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      curve[i] = Math.min(20000, n * det * g(i / (N - 1) * D));
    }

    o.type = 'sine';
    o.frequency.setValueCurveAtTime(curve, t0, D);

    gn.gain.setValueAtTime(.0001, t0);
    gn.gain.linearRampToValueAtTime(vol, t0 + .004);   // いきなり鳴り出す
    gn.gain.setValueAtTime(vol, t0 + D * .89);
    gn.gain.linearRampToValueAtTime(.0001, t0 + D);    // 最後にすっと消える

    o.connect(gn);
    gn.connect(bus);
    o.start(t0);
    o.stop(t0 + D + .05);
  };

  // 高音まで何本も並ぶ（動画は8kHz付近まで細かい筋が続いている）
  for (let n = 1; n <= 30; n++) {
    voice(n, .015 / Math.pow(n, .4), 1 + (Math.random() - .5) * .012);
  }

  // いちばん下の太い線（100〜200Hz付近）
  voice(.5, .015, 1);

  setTimeout(() => {
    try { bus.disconnect(); lp.disconnect(); comp.disconnect(); } catch (e) {}
  }, 2500);
}

(function () {
  const st = document.createElement('style');
  st.textContent = `.blk { background: #000; z-index: 5; }`;
  document.head.appendChild(st);

  const _sfx = window.sfx;
  window.sfx = function (name, n) {
    if (name === 'revive') return reviveSound();
    return _sfx(name, n);
  };
})();

/* ---------- 4) MR確定の音（動画を解析して再現） ----------
   実測：1.8秒にいきなり最大音量で鳴り出し、約3.3秒かけて消えていく
   ・44Hz の重低音が約1.1秒つづいてから消える（腹に響く芯）
   ・その奇数倍音（132 / 220 / 308 / 396 / 484 / 572Hz）がうなる
   ・出だしに高音（約8kHz）から約1kHzへ落ちる下降音
   ・2253 / 2811 / 3857 / 6145 / 7191 / 8922Hz のきらめき（約2秒つづいて消える）
   ・全体にひろがるざあっという余韻（だんだん小さくなる）
*/
function mrSound2() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;
  const K = .9;                       // 全体の音量

  const bus = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 8;
  comp.ratio.value = 5;
  comp.attack.value = .002;
  comp.release.value = .25;
  bus.gain.value = K;
  bus.connect(comp);
  comp.connect(c.destination);

  // 音量の動き：[[時刻, 強さ], ...]（先頭は 0 から立ち上がる）
  const env = (pts, vol) => {
    const g = c.createGain();
    g.gain.setValueAtTime(.0001, t0);
    pts.forEach(([t, v]) => g.gain.linearRampToValueAtTime(Math.max(.0001, v * vol), t0 + t));
    return g;
  };

  const tone = (f, vol, pts, f1) => {
    const o = c.createOscillator();
    const g = env(pts, vol);
    const end = pts[pts.length - 1][0];

    o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + Math.min(end, .45));
    o.connect(g);
    g.connect(bus);
    o.start(t0);
    o.stop(t0 + end + .05);
  };

  // 1) 重低音 44Hz：1.1秒ほどつづき、そのあと消える
  tone(44, .085, [[.004, 1], [.15, .8], [1.1, .7], [1.4, .25], [1.7, .03], [2.2, 0]]);
  tone(88, .02, [[.004, 1], [1.0, .6], [1.5, 0]]);          // 小さなスピーカー向けの芯

  // 2) 奇数倍音のうなり（44Hz × 3,5,7,9,11,13）
  [[132, .05], [220, .032], [308, .028], [396, .02], [484, .014], [572, .012]].forEach(([f, v]) => {
    tone(f * (1 + (Math.random() - .5) * .002), v,
      [[.004, 1], [.25, .55], [1.1, .4], [2.0, .2], [3.0, .05], [3.4, 0]]);
  });

  // 3) 出だしの下降音（高音から約1kHzへ）
  [[8200, 1050, .03], [6200, 900, .02], [4300, 830, .02]].forEach(([a, b, v], i) => {
    tone(a, v, [[.004 + i * .02, 1], [.35, .5], [.6, 0]], b);
  });

  // 4) きらめき（ずっと同じ高さで鳴りつづけ、約2秒でゆっくり消える）
  [[2811, .02], [3857, .017], [2253, .011], [6145, .009], [7191, .008], [8922, .007]].forEach(([f, v], i) => {
    tone(f, v, [[.01, 1], [1.0, .85], [1.9, .6], [2.6, .25], [3.3, 0]]);
  });

  // 5) 全体にひろがるざあっという余韻（ゆっくり小さくなる）
  {
    const len = Math.floor(c.sampleRate * 3.6);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const n = c.createBufferSource();
    const hp = c.createBiquadFilter();
    const lp = c.createBiquadFilter();
    const g = env([[.004, 1], [.12, .75], [.6, .6], [1.2, .5], [2.1, .3], [2.8, .13], [3.4, .02], [3.6, 0]], .06);

    n.buffer = buf;
    hp.type = 'highpass';
    hp.frequency.value = 150;
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(7000, t0);
    lp.frequency.exponentialRampToValueAtTime(2500, t0 + 3.4);

    n.connect(hp);
    hp.connect(lp);
    lp.connect(g);
    g.connect(bus);
    n.start(t0);
  }

  // 6) 出だしの衝撃
  {
    const len = Math.floor(c.sampleRate * .06);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const n = c.createBufferSource();
    const lp = c.createBiquadFilter();
    const g = c.createGain();

    n.buffer = buf;
    lp.type = 'lowpass';
    lp.frequency.value = 3500;
    g.gain.setValueAtTime(.18, t0);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + .06);
    n.connect(lp);
    lp.connect(g);
    g.connect(bus);
    n.start(t0);
  }

  setTimeout(() => {
    try { bus.disconnect(); comp.disconnect(); } catch (e) {}
  }, 4500);
}

// sfx('mr') を新しい音に差し替え
(function () {
  const _sfx2 = window.sfx;
  window.sfx = function (name, n) {
    if (name === 'mr') return mrSound2();
    return _sfx2(name, n);
  };
})();

/* ---------- 5) MR確定の音：京楽 Pフラッシュ風（動画を解析して再現） ----------
   実測（動画の 0.15〜1.70 秒）
   ・約2.6kHzの澄んだ音（ほぼサイン波＋3倍音が1割ちょい、5倍音が少し）
   ① 0.15〜0.34  ピッ…：2.6kHz を約7.5Hzでふるわせた短い音
   ② 0.34〜0.72  無音
   ③ 0.72〜1.31  キュイン×3：2.55kHz → 1.95kHz → 2.6kHz のV字を0.18秒ごとに3回
                 （V字の底では音が小さく、頂点では大きい）。そのまま少し伸ばす
   ④ 1.33〜1.69  音量が半分以下になり、2.6kHzを約8Hzでふるわせたまま、ぷつっと切れる
*/
function mrSound3() {
  const c = audioCtx();
  if (!c) return;

  const t0 = c.currentTime + .02;
  const GAIN = 16;                    // 動画の振幅(0.0123)→ゲーム用の音量(約0.2)

  const bus = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 4;
  comp.attack.value = .002;
  comp.release.value = .15;
  bus.connect(comp);
  comp.connect(c.destination);

  const TAU = Math.PI * 2;
  const lerp = (pts, x) => {            // [[x, y], ...] を折れ線で補間
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        const [xa, ya] = pts[i - 1], [xb, yb] = pts[i];
        return ya + (yb - ya) * (x - xa) / (xb - xa);
      }
    }
    return pts[pts.length - 1][1];
  };

  // V字の1周期（0.18秒）：[経過, 周波数]
  const V = [[0, 2548], [.03, 2540], [.08, 1951], [.16, 2595], [.18, 2548]];
  const ampOfF = f => 6.4 + (12.3 - 6.4) * (f - 1951) / (2595 - 1951);

  // 各ブロックは (経過時間 u) → [周波数, 振幅(動画の単位)]
  const blockA = u => [2610 - 68 * Math.cos(TAU * 7.5 * (u - .02)), 5];

  const blockB = u => {
    if (u < .54) {
      const f = lerp(V, u % .18);
      return [f, u < .03 ? 10.7 : ampOfF(f)];
    }
    if (u < .595) return [2595 - (u - .54) * 90, 12.5];                  // V字のあとに少し伸ばす
    return [2610 + 70 * Math.sin(TAU * 8 * (u - .61) + .2), 5];          // 音量ダウン＋ふるえ
  };

  // 1つのブロックを、基音＋倍音で鳴らす
  const play = (start, dur, fn) => {
    const steps = Math.round(dur / .005);

    [[1, 1], [2, .005], [3, .15], [5, .04]].forEach(([k, hv]) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';

      for (let i = 0; i <= steps; i++) {
        const u = i * dur / steps;
        const [f, a] = fn(u);
        const t = t0 + start + u;

        if (i === 0) {
          o.frequency.setValueAtTime(f * k, t);
          g.gain.setValueAtTime(.0001, t);
          g.gain.linearRampToValueAtTime(a * GAIN / 1000 * hv, t + .003);
        } else {
          o.frequency.linearRampToValueAtTime(f * k, t);
          g.gain.linearRampToValueAtTime(a * GAIN / 1000 * hv, t);
        }
      }

      g.gain.linearRampToValueAtTime(.0001, t0 + start + dur + .004);   // ぷつっと切る

      o.connect(g);
      g.connect(bus);
      o.start(t0 + start);
      o.stop(t0 + start + dur + .02);
    });
  };
  play(.02, .97, blockB);     // ③④ キュイン×3 → ふるえ

  setTimeout(() => {
    try { bus.disconnect(); comp.disconnect(); } catch (e) {}
  }, 2600);
}

// sfx('mr') を Pフラッシュ風の音に差し替え
(function () {
  const _sfx3 = window.sfx;
  window.sfx = function (name, n) {
    if (name === 'mr') return mrSound3();
    return _sfx3(name, n);
  };
})();

// MRが1つも出ていなければ、確率でいちばんレアな1枚をMRに差し替える
function tryRevive(out) {
  if (out.some(o => +o.id[1] === 6)) return false;
  if (Math.random() >= window.REVIVE_P) return false;

  // 差し替える対象（いちばんレアな1枚）
  let k = 0;
  out.forEach((o, i) => { if (+o.id[1] > +out[k].id[1]) k = i; });

  const old = out[k];

  // 元のアイテムの入手を取り消す
  save.inv[old.id] = (save.inv[old.id] || 1) - 1;
  if (save.inv[old.id] <= 0) delete save.inv[old.id];
  if (!old.isNew) save.coins -= old.ref;

  // MRを引き直す
  const s = SL[Math.floor(Math.random() * 4)][0];
  const cand = IDS[s].filter(q => +q[1] === 6);
  const id = cand[Math.floor(Math.random() * cand.length)];
  const isNew = !save.inv[id];

  save.inv[id] = (save.inv[id] || 0) + 1;

  let ref = 0;
  if (!isNew) {
    ref = REF[6];
    save.coins += ref;
  }

  save.pity = 0;
  out[k] = { id, isNew, ref, pity: false, revive: true };
  persist();
  return true;
}

// playGacha を差し替え（炎の枠＋復活演出）
window.playGacha = function (out) {
  const mx0 = Math.max(...out.map(o => +o.id[1]));   // 差し替え前の最高レア
  const revive = tryRevive(out);
  const mx = revive ? 6 : mx0;

  const kindOf = m =>
    m >= 6 ? 'rainbow' :
    m >= 5 ? 'gold' :
    m >= 4 ? 'red' : '';

  const flame = revive || out.filter(o => +o.id[1] === 6).length >= 2;
  const kind = kindOf(revive ? mx0 : mx);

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

  const showMR = (withFlame, fstyle) => {
    cut.innerHTML = `
      <div class="flash"></div>
      ${withFlame ? '<canvas class="flame"></canvas>' : ''}
      <div class="band rainbow">
        <canvas class="pati" width="1000" height="320"></canvas>
      </div>
      <div class="cutsub">${RAR[6].n}</div>
    `;

    if (withFlame) startFlame(cut.querySelector('canvas.flame'), fstyle);
    startPati(cut.querySelector('canvas.pati'), RAR[6].k + '!!!', 'rainbow');
  };

  // ブラックアウト：画面が横線に潰れて、光る点になって消える（テレビの電源オフ風）→ 音 → MR
  const blackout = () => {
    const r = gameRect();

    // いまの画面の中身をゲーム枠の中に包んで、縦につぶす
    const wrap = document.createElement('div');
    fitToGame(wrap);
    wrap.style.zIndex = 5;
    wrap.style.overflow = 'hidden';
    while (cut.firstChild) wrap.appendChild(cut.firstChild);

    const blk = document.createElement('div');
    blk.className = 'blk';
    fitToGame(blk);
    blk.style.zIndex = 4;

    const line = document.createElement('div');
    line.style.cssText =
      'position:fixed;z-index:6;height:3px;pointer-events:none;' +
      'background:linear-gradient(90deg,transparent,#6f9bff 18%,#ffffff 50%,#6f9bff 82%,transparent);' +
      'box-shadow:0 0 14px 4px #3a6bff,0 0 50px 12px rgba(70,110,255,.55);' +
      'left:' + r.left + 'px;width:' + r.width + 'px;top:' + (r.top + r.height / 2 - 1.5) + 'px;opacity:0';

    cut.appendChild(blk);
    cut.appendChild(wrap);
    cut.appendChild(line);

    blk.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'forwards' });

    wrap.animate([
      { transform: 'scale(1,1)', filter: 'brightness(1)', opacity: 1 },
      { transform: 'scale(1,.012)', filter: 'brightness(2.6)', opacity: 1, offset: .85 },
      { transform: 'scale(1,.012)', filter: 'brightness(2.6)', opacity: 0 }
    ], { duration: 200, easing: 'ease-in', fill: 'forwards' });

    line.animate([
      { transform: 'scaleX(1)', opacity: 1 },
      { transform: 'scaleX(.85)', opacity: 1, offset: .2 },
      { transform: 'scaleX(.06)', opacity: 1, offset: .75 },
      { transform: 'scaleX(0)', opacity: 0 }
    ], { duration: 330, delay: 150, easing: 'ease-in', fill: 'both' });

    sfx('revive');

    // 音が鳴り終わって少し間をおいてから、MRの演出
    later(() => {
      showMR(true, 'revive');
      later(() => sfx('mr'), 450);
      later(done, 3000);
    }, 1950);
  };

  cut.style.display = 'flex';
  cut.onclick = done;

  cut.innerHTML = `
    <div class="orb"></div>
    <div class="cutsub">タップでスキップ</div>
  `;

  later(() => {
    if (!kind) {
      sfx(mx0 >= 3 ? 'ssr' : 'reveal');
      cut.innerHTML = '<div class="flash"></div>';
      later(revive ? blackout : done, revive ? 700 : 350);
      return;
    }

    if (revive) {
      // 最初は元のレアリティの演出 → 途中でブラックアウト
      cut.innerHTML = `
        <div class="flash"></div>
        <div class="band ${kind}">
          <canvas class="pati" width="1000" height="320"></canvas>
        </div>
        <div class="cutsub">${RAR[mx0].n}</div>
      `;

      startPati(
        cut.querySelector('canvas.pati'),
        RAR[mx0].k + (mx0 >= 6 ? '!!!' : '!!'),
        kind
      );

      sfx(kind === 'gold' ? 'lr' : kind === 'red' ? 'pokyun' : '');
      later(blackout, 1500);
      return;
    }

    showMR_or_normal();

    function showMR_or_normal() {
      cut.innerHTML = `
        <div class="flash"></div>
        ${flame ? '<canvas class="flame"></canvas>' : ''}
        <div class="band ${kind}">
          <canvas class="pati" width="1000" height="320"></canvas>
        </div>
        <div class="cutsub">${RAR[mx].n}</div>
      `;

      if (flame) startFlame(cut.querySelector('canvas.flame'));

      startPati(
        cut.querySelector('canvas.pati'),
        RAR[mx].k + (mx >= 6 ? '!!!' : '!!'),
        kind
      );

      sfx(kind === 'gold' ? 'lr' : kind === 'rainbow' ? 'mr' : 'pokyun');
      later(done, mx >= 6 ? (flame ? 3000 : 2600) : 2100);
    }
  }, 1100 + (mx0 >= 4 ? 400 : 0));
};
