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

  if (view === 'gacha') enhanceGacha(res);
  if (view === 'lobby') enhanceLobby();
  if (view === 'shop') renderShop();

  // ガチャ結果：高レア順に並べる（上の強化表示が使えなかったときの保険）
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
  if (!old.isNew) save.crystal = Math.max(0, (save.crystal || 0) - old.ref);

  // MRを引き直す
  const s = SL[Math.floor(Math.random() * 4)][0];
  const cand = IDS[s].filter(q => +q[1] === 6);
  const id = cand[Math.floor(Math.random() * cand.length)];
  const isNew = !save.inv[id];

  save.inv[id] = (save.inv[id] || 0) + 1;

  let ref = 0;
  if (!isNew) {
    ref = CRYSTAL_DUP[6];
    save.crystal = (save.crystal || 0) + ref;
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

/* ---------- 6) ガチャ画面の視認性アップ ----------
   ・結果：レア度ごとの色つきカード（NEW・ダブリ・復活・天井のバッジ）＋レア度ごとの集計
   ・天井：進み具合がひと目でわかるゲージ
   ・ボタン：大きく、10連は目立つ色に
   ・排出確率：色つきのバーで見やすく
*/

(function () {
  const st = document.createElement('style');

  st.textContent = `
    .gx-coin { font-size: 20px; padding: 8px 20px; }

    .gx-pull {
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 16px 6px; font-size: 20px; font-weight: 900; line-height: 1.2;
    }
    .gx-pull small { font-size: 12px; font-weight: 700; opacity: .9; }
    .gx-pull10 {
      background: linear-gradient(135deg, rgba(255,190,60,.75), rgba(255,90,120,.7));
      border-color: rgba(255,240,180,.95);
      box-shadow: 0 0 16px rgba(255,190,60,.45), 0 4px 14px rgba(0,0,0,.3);
    }

    .gx-pity { width: 100%; text-align: center; font-size: 13px; }
    .gx-pity b { font-size: 18px; color: #ffd84a; }
    .gx-pbar {
      height: 12px; margin: 6px 0 4px; border-radius: 8px; overflow: hidden;
      background: rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.35);
    }
    .gx-pbar i {
      display: block; height: 100%; border-radius: 8px;
      background: linear-gradient(90deg, #5ac8ff, #b06bff, #ff7bf0);
    }
    .gx-pity small { opacity: .8; }

    .gx-sum { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
    .gx-chip {
      padding: 2px 12px; border: 2px solid; border-radius: 999px;
      font-weight: 900; font-size: 15px; background: rgba(0,0,0,.45);
    }
    .gx-sub { width: 100%; text-align: center; font-size: 12px; opacity: .85; margin-top: 4px; }

    .gx-grid {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 8px; width: 100%; padding-top: 6px;
    }
    .gx-grid.one { grid-template-columns: 1fr; }

    .gx-card {
      position: relative; display: flex; align-items: center; gap: 8px;
      min-height: 62px; padding: 8px; border: 2px solid var(--c);
      border-radius: 14px; background: rgba(0,0,0,.5);
      animation: gxIn .35s ease-out both; animation-delay: var(--d);
    }
    .gx-grid.one .gx-card { min-height: 86px; padding: 12px; }
    .gx-grid.one .gx-name { font-size: 16px; }

    .gx-rar {
      flex: none; width: 42px; height: 42px; border-radius: 10px;
      display: flex; align-items: center; justify-content: center;
      font-weight: 900; font-size: 15px; color: #101018; background: var(--c);
    }
    .gx-grid.one .gx-rar { width: 54px; height: 54px; font-size: 19px; }

    .gx-name { font-size: 13px; font-weight: 800; line-height: 1.3; overflow-wrap: anywhere; }
    .gx-slot { font-size: 11px; opacity: .85; margin-top: 2px; }

    .gx-tag {
      position: absolute; top: -9px; right: -3px; padding: 1px 8px;
      border-radius: 8px; font-size: 11px; font-weight: 900; color: #fff;
      background: #ff3b4e; box-shadow: 0 2px 6px rgba(0,0,0,.5);
    }
    .gx-tag.t2 { right: auto; left: -3px; background: #7a4cff; }

    .gx-card.r3 { box-shadow: 0 0 10px var(--c); }
    .gx-card.r4 { box-shadow: 0 0 14px var(--c), inset 0 0 12px rgba(255,90,106,.25); }
    .gx-card.r5 { box-shadow: 0 0 18px var(--c), inset 0 0 14px rgba(46,230,200,.3); }
    .gx-card.r6 {
      border-color: transparent;
      background:
        linear-gradient(rgba(20,10,40,.92), rgba(20,10,40,.92)) padding-box,
        linear-gradient(90deg, #ff3b3b, #ffb13b, #fff23b, #3bff6a, #3bd0ff, #7a3bff, #ff3bd0, #ff3b3b) border-box;
      background-size: 100% 100%, 200% 100%;
      box-shadow: 0 0 20px rgba(255,123,240,.7);
      animation: gxIn .35s ease-out both, gxRb 2s linear infinite;
      animation-delay: var(--d), 0s;
    }
    @keyframes gxIn { from { opacity: 0; transform: translateY(8px) scale(.95); } to { opacity: 1; transform: none; } }
    @keyframes gxRb { to { background-position: 0 0, 200% 0; } }

    .gx-rates { width: 100%; font-size: 13px; }
    .gx-rt { font-weight: 800; margin-bottom: 6px; }
    .gx-rt small { font-weight: 500; opacity: .8; }
    .gx-rr { display: flex; align-items: center; gap: 8px; margin: 4px 0; }
    .gx-rr b {
      flex: none; width: 38px; text-align: center; border-radius: 7px;
      padding: 1px 0; color: #101018; font-weight: 900;
    }
    .gx-rr .n { flex: none; width: 112px; font-size: 12px; }
    .gx-rr .bar { flex: 1; height: 8px; border-radius: 6px; background: rgba(255,255,255,.12); overflow: hidden; }
    .gx-rr .bar i { display: block; height: 100%; border-radius: 6px; }
    .gx-rr .p { flex: none; width: 52px; text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; }
  `;

  document.head.appendChild(st);
})();

const GX_ICON = { P: '👖', T: '👕', H: '🎩', M: '🦋' };

function gxResultsHTML(res) {
  const list = res
    .map((o, i) => ({ o, i }))
    .sort((a, b) => (+b.o.id[1]) - (+a.o.id[1]) || a.i - b.i)
    .map(x => x.o);

  const cnt = {};
  list.forEach(o => { cnt[+o.id[1]] = (cnt[+o.id[1]] || 0) + 1; });

  const chips = Object.keys(cnt).sort((a, b) => b - a).map(r =>
    `<span class="gx-chip" style="color:${RAR[r].c};border-color:${RAR[r].c}">${RAR[r].k} ×${cnt[r]}</span>`
  ).join('');

  const news = list.filter(o => o.isNew).length;
  const coins = list.reduce((a, o) => a + (o.isNew ? 0 : o.ref), 0);

  const cards = list.map((o, i) => {
    const it = itemOf(o.id);
    const R = RAR[it.r];
    const tag2 = o.revive ? '復活' : o.pity ? '天井' : '';

    return `
      <div class="gx-card r${it.r}" style="--c:${R.c};--d:${Math.min(i, 10) * 60}ms">
        ${o.isNew ? '<span class="gx-tag">NEW</span>' : ''}
        ${tag2 ? '<span class="gx-tag t2">' + tag2 + '</span>' : ''}
        <div class="gx-rar">${R.k}</div>
        <div>
          <div class="gx-name">${it.name}</div>
          <div class="gx-slot">${GX_ICON[it.slot]} ${SLN[it.slot]}${o.isNew ? '' : ' ・ ダブリ' + (o.ref ? ' +💎' + o.ref : '')}</div>
        </div>
      </div>`;
  }).join('');

  return `
    <div class="gx-sum">${chips}</div>
    <div class="gx-sub">NEW ${news}個${coins ? ' ／ ダブリ 💎+' + coins : ''}</div>
    <div class="gx-grid ${list.length === 1 ? 'one' : ''}">${cards}</div>`;
}

function gxRatesHTML() {
  const mx = Math.max(...RAR.map(R => R.p));

  const rows = RAR.slice().reverse().map(R => `
    <div class="gx-rr">
      <b style="background:${R.c}">${R.k}</b>
      <span class="n">${R.n}</span>
      <span class="bar"><i style="width:${Math.max(3, R.p / mx * 100)}%;background:${R.c}"></i></span>
      <span class="p" style="color:${R.c}">${R.s}%</span>
    </div>`).join('');

  return `
    <div class="gx-rates">
      <div class="gx-rt">排出確率 <small>（ズボン・服・帽子・マントは均等）</small></div>
      ${rows}
    </div>`;
}

function enhanceGacha(res) {
  const coin = scr.querySelector('.coin');
  if (coin) coin.classList.add('gx-coin');

  const row = scr.querySelector('.row2');
  if (row) {
    const bs = row.querySelectorAll('button');

    if (bs.length >= 2) {
      bs[0].classList.add('gx-pull');
      bs[0].innerHTML = '1回<small>🪙 100</small>';
      bs[1].classList.add('gx-pull', 'gx-pull10');
      bs[1].innerHTML = '10回<small>🪙 1,000 ｜ SSR以上1枚確定</small>';
    }
  }

  const info = scr.querySelector('.info-text');
  if (info) {
    const p = Math.min(200, save.pity || 0);

    info.outerHTML = `
      <div class="gx-pity">
        天井まで あと <b>${200 - p}</b> 回（MR確定）
        <div class="gx-pbar"><i style="width:${p / 2}%"></i></div>
        <small>${p} / 200</small>
      </div>`;
  }

  const grid = scr.querySelector('.result-grid');
  if (grid && res) grid.outerHTML = gxResultsHTML(res);

  const t = scr.querySelector('table.rates');
  if (t) t.outerHTML = gxRatesHTML();

  // ソシャゲ風：上部ナビ＋バナー、プルボタンの下に「交換所」ボタン
  const h2 = scr.querySelector('h2');
  if (h2) h2.insertAdjacentHTML('beforebegin', gxNav('gacha'));
  else scr.insertAdjacentHTML('afterbegin', gxNav('gacha'));

  const c0 = scr.querySelector('.coin');
  if (c0) c0.remove();

  const row2 = scr.querySelector('.row2');
  if (row2 && !scr.querySelector('.gx-exbtn')) {
    const cr = save.crystal || 0;
    row2.insertAdjacentHTML('afterend', `
      <button class="btn gx-exbtn ${cr >= 5 ? 'glow' : ''}" onclick="goShop('gacha')">
        <span class="ic">💎</span>
        <span class="tx"><b>交換所へ行く</b><small>ダブリの結晶で、ほしい衣装と交換できる</small></span>
        <span class="am"><i>持っている結晶</i>💎 ${cr} ▶</span>
      </button>`);
  }
}

/* ---------- 7) 交換所（ダブリの結晶 → 衣装と交換） ----------
   ・ダブリでもらえる結晶：N〜SSR 0 / UR5 / LR10 / MR20（script.js の CRYSTAL_DUP）
   ・交換の値段：N5 / R10 / SR20 / SSR40 / UR100 / LR200 / MR400（script.js の EX_COST）
*/

// レアリティ別の交換価格
const EX_COST = [5, 10, 20, 40, 100, 200, 400];
let shopTab = 'P';
let shopHideOwned = true;
let shopArm = null, shopArmT = 0;
let shopMsg = '';
let shopScroll = 0;
let shopFrom = 'lobby';
let shopOnlyCan = false;

(function () {
  const st = document.createElement('style');

  st.textContent = `
    .sh-tabs { display: flex; gap: 6px; width: 100%; }
    .sh-tabs .btn { flex: 1; min-width: 0; padding: 10px 2px; font-size: 14px; }
    .sh-tabs .sel {
      background: rgba(255,255,255,.42); border-color: rgba(255,255,255,.9);
      box-shadow: 0 0 12px rgba(255,255,255,.2);
    }

    .sh-head {
      width: 100%; margin-top: 8px; padding: 4px 10px;
      border-left: 4px solid var(--c); font-weight: 800; color: var(--c);
      display: flex; justify-content: space-between; align-items: baseline;
    }
    .sh-head small { color: #fff; opacity: .8; font-weight: 600; }

    .sh-list { width: 100%; display: flex; flex-direction: column; gap: 8px; }
    .sh-list .gx-card { animation: none; min-height: 56px; }
    .sh-list .gx-card.own { opacity: .5; }
    .sh-list .gx-card .gx-info { flex: 1; min-width: 0; }

    .sh-buy {
      flex: none; padding: 8px 12px; border-radius: 12px; font: inherit;
      font-weight: 900; font-size: 14px; color: #fff; cursor: pointer;
      border: 1px solid rgba(255,255,255,.6);
      background: linear-gradient(135deg, rgba(90,200,255,.7), rgba(150,90,255,.7));
    }
    .sh-buy.arm {
      background: linear-gradient(135deg, #ffb13b, #ff5a6a);
      box-shadow: 0 0 14px rgba(255,170,60,.7);
    }
    .sh-buy[disabled] { opacity: .45; cursor: default; background: rgba(255,255,255,.12); }
    .sh-msg { width: 100%; text-align: center; font-weight: 800; color: #ffd84a; min-height: 18px; }
  `;

  document.head.appendChild(st);
})();

function setShopTab(t) {
  shopTab = t;
  shopArm = null;
  shopMsg = '';
  shopScroll = 0;
  sfx('click');
  render();
}

function toggleShopOwned() {
  shopHideOwned = !shopHideOwned;
  sfx('click');
  shopScroll = scr.scrollTop;
  render();
}

function shopBuy(id) {
  if (save.inv[id]) return;

  const cost = EX_COST[+id[1]];
  shopScroll = scr.scrollTop;

  if ((save.crystal || 0) < cost) return;

  // 1回目のタップで「確認」、2回目で交換（まちがい防止）
  if (shopArm !== id) {
    shopArm = id;
    shopMsg = '';
    sfx('click');

    clearTimeout(shopArmT);
    shopArmT = setTimeout(() => {
      shopArm = null;
      if (view === 'shop') { shopScroll = scr.scrollTop; render(); }
    }, 3000);

    render();
    return;
  }

  clearTimeout(shopArmT);
  save.crystal -= cost;
  save.inv[id] = 1;
  shopArm = null;
  shopMsg = '✨ 「' + itemOf(id).name + '」と交換しました！';
  persist();
  sfx('equip');
  sfx('coin');
  render();
}

function goShop(from) {
  shopFrom = from || 'lobby';
  shopScroll = 0;
  shopArm = null;
  shopMsg = '';
  setView('shop');
}

function toggleShopCan() {
  shopOnlyCan = !shopOnlyCan;
  sfx('click');
  shopScroll = scr.scrollTop;
  render();
}

function renderShop() {
  const crystal = save.crystal || 0;

  // タブ：交換できるものがあれば赤いバッジ
  const tabs = SL.map(([s, n]) => {
    const can = IDS[s].filter(id => !save.inv[id] && crystal >= EX_COST[+id[1]]).length;
    return `
      <button class="btn sh-tab ${s === shopTab ? 'sel' : ''}" onclick="setShopTab('${s}')">
        ${can ? `<span class="sh-badge">${can}</span>` : ''}
        <span class="ic">${GX_ICON[s]}</span>
        <span class="lb">${n}</span>
      </button>`;
  }).join('');

  // 高レア順
  const ids = IDS[shopTab]
    .map((id, i) => ({ id, i }))
    .sort((a, b) => (+b.id[1]) - (+a.id[1]) || a.i - b.i)
    .map(o => o.id);

  let last = -1, body = '';

  ids.forEach(id => {
    const r = +id[1];
    const R = RAR[r];
    const own = !!save.inv[id];
    const cost = EX_COST[r];
    const can = crystal >= cost;

    if (shopHideOwned && own) return;
    if (shopOnlyCan && (own || !can)) return;

    if (r !== last) {
      last = r;
      const all = IDS[shopTab].filter(q => +q[1] === r);
      const left = all.filter(q => !save.inv[q]).length;

      body += `
        <div class="sh-head" style="--c:${R.c}">
          <span><b class="sh-rk">${R.k}</b>${R.n}</span>
          <small>交換 <em>💎${cost}</em> ／ 未所持 ${left}/${all.length}</small>
        </div>`;
    }

    const arm = shopArm === id;
    let btn;
    if (own) btn = '<button class="sh-buy own" disabled>✔ 所持済み</button>';
    else if (!can) btn = `<button class="sh-buy" disabled><small>あと</small>💎${cost - crystal}</button>`;
    else if (arm) btn = `<button class="btn sh-buy arm" onclick="shopBuy('${id}')">もう一度タップで<br>交換！</button>`;
    else btn = `<button class="btn sh-buy ok" onclick="shopBuy('${id}')"><small>交換</small>💎${cost}</button>`;

    body += `
      <div class="gx-card sh-item r${r} ${own ? 'own' : ''} ${can && !own ? 'can' : ''}" style="--c:${R.c}">
        <div class="gx-rar sh-ic">
  <canvas class="sh-preview" data-id="${id}"
          width="140" height="100"></canvas>
  <i>${R.k}</i>
</div>
        <div class="gx-info">
          <div class="gx-name">${itemOf(id).name}</div>
          <div class="gx-slot">${SLN[itemOf(id).slot]}</div>
        </div>
        ${btn}
      </div>`;
  });

  if (!body) {
    body = `<div class="sh-empty">${shopOnlyCan
      ? '今ある結晶で交換できる衣装はありません<br><small>ガチャのダブリで結晶をためよう</small>'
      : 'このカテゴリは全部そろっています 🎉'}</div>`;
  }

  const back = `<button class="btn gx-back" onclick="setView('gacha')">◀ ガチャへもどる</button>`;

  scr.innerHTML = `
    ${gxNav('shop')}

    <h2>💎 交換所</h2>

    <div class="info-text" style="text-align:center">
      ガチャのダブリでたまる結晶で、持っていない衣装と交換できます<br>
      <small>結晶がもらえるダブリ：UR 5 ／ LR 10 ／ MR 20</small>
    </div>

    <div class="sh-msg">${shopMsg}</div>

    <div class="sh-tabs">${tabs}</div>

    <div class="sh-filters">
      <button class="btn sh-chip ${shopOnlyCan ? 'sel' : ''}" onclick="toggleShopCan()">${shopOnlyCan ? '☑' : '☐'} 交換できるものだけ</button>
      <button class="btn sh-chip ${shopHideOwned ? 'sel' : ''}" onclick="toggleShopOwned()">${shopHideOwned ? '☑' : '☐'} 所持済みをかくす</button>
    </div>

    <div class="sh-list">${body}</div>

    ${back}
  `;

  scr.scrollTop = shopScroll;
  drawShopPreviews();
}

function drawShopPreviews() {
  if (view !== 'shop') return;

  scr.querySelectorAll('.sh-preview').forEach(c => {
    const id = c.dataset.id;
    const item = itemOf(id);
    if (!item) return;

    const eq = { ...(save.eq || {}) };
    eq[item.slot] = id;

    const g = c.getContext('2d');
    g.clearRect(0, 0, 140, 100);

    g.save();
    g.translate(70, 104);
    g.scale(1.5, 1.5);

    drawChar(g, 0, 0, 1, 0, 0, {
      eq,
      body: save.body
    });

    g.restore();
  });
}

function enhanceLobby() {
  const coin = scr.querySelector('.coin');
  if (coin) coin.innerHTML += '　💎 ' + (save.crystal || 0);

  // 音量（10段階）：サウンド／BGMのON/OFFボタンの行を、効果音とBGMの音量パネルに置き換える
  const row = scr.querySelector('.row2');
  if (row && !scr.querySelector('.vol-box')) row.outerHTML = volumeHTML('se') + volumeHTML('bgm');
}


/* ---------- 8) ソシャゲ風UI（ガチャ・交換所の共通パーツ） ----------
   ・上部：所持コイン／結晶チップ ＋ ガチャ・交換所・ロビーの切り替えナビ（固定表示）
   ・バナー、きらっと光るボタン、レア度フレームのカード
*/

function gxNav() {
  return `
    <div class="gx-top">
      <div class="gx-cur">
        <span class="gx-cu c1"><i>🪙</i><b>${save.coins}</b></span>
        <span class="gx-cu c2"><i>💎</i><b>${save.crystal || 0}</b></span>
      </div>
    </div>`;
}

(function () {
  const st = document.createElement('style');

  st.textContent = `
    /* 上部固定バー */
    .gx-top {
      position: sticky; top: 0; z-index: 20; width: 100%; box-sizing: border-box;
      padding: 8px 6px; margin: 0 0 8px;
      background: rgba(14,10,34,.82); backdrop-filter: blur(6px);
      border-bottom: 2px solid rgba(255,255,255,.18);
      border-radius: 0 0 16px 16px; color: #fff;
    }
    .gx-cur { display: flex; gap: 8px; justify-content: center; }
    .gx-cu {
      display: flex; align-items: center; gap: 6px; min-width: 112px;
      padding: 3px 14px 3px 6px; border-radius: 999px; font-size: 18px; font-weight: 900;
      background: rgba(0,0,0,.55); border: 2px solid rgba(255,255,255,.35);
      justify-content: space-between; font-variant-numeric: tabular-nums;
    }
    .gx-cu i {
      font-style: normal; width: 28px; height: 28px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center; font-size: 16px;
    }
    .gx-cu.c1 { border-color: #ffd84a; } .gx-cu.c1 i { background: rgba(255,216,74,.3); }
    .gx-cu.c2 { border-color: #5ac8ff; } .gx-cu.c2 i { background: rgba(90,200,255,.3); }

    .gx-nav { display: flex; gap: 6px; }
    .gx-tab.btn {
      flex: 1; min-width: 0; padding: 10px 2px; font-size: 14px; font-weight: 900;
      border-radius: 12px; color: #fff; background: rgba(255,255,255,.1);
      border: 2px solid rgba(255,255,255,.25);
    }
    .gx-tab.on {
      background: linear-gradient(180deg, #ffd84a, #ff9a3b); color: #3a1c00;
      border-color: #fff3b0; box-shadow: 0 0 14px rgba(255,200,70,.7); cursor: default;
    }

    /* バナー */
    .gx-banner {
      position: relative; overflow: hidden; width: 100%; box-sizing: border-box;
      padding: 16px 12px 14px; text-align: center; color: #fff; border-radius: 18px;
      border: 3px solid #ffe38a;
      background: linear-gradient(135deg, #5b2bd6, #c23bd9 55%, #ff7a5a);
      box-shadow: 0 0 22px rgba(194,59,217,.6), inset 0 0 24px rgba(255,255,255,.2);
    }
    .gx-banner::after {
      content: ''; position: absolute; top: 0; bottom: 0; width: 40%; left: -60%;
      background: linear-gradient(100deg, transparent, rgba(255,255,255,.45), transparent);
      transform: skewX(-20deg); animation: gxShine 3.4s ease-in-out infinite;
    }
    .gx-bn-sp { font-size: 22px; letter-spacing: 8px; }
    .gx-bn-t { font-size: 30px; font-weight: 900; text-shadow: 0 3px 0 rgba(0,0,0,.35), 0 0 14px rgba(255,255,255,.6); }
    .gx-bn-s { font-size: 12px; font-weight: 700; opacity: .95; margin-top: 2px; }
    .sh-banner { background: linear-gradient(135deg, #0f6fd6, #3b8bff 50%, #7a4cff); border-color: #bfe6ff; box-shadow: 0 0 22px rgba(90,200,255,.55), inset 0 0 24px rgba(255,255,255,.2); }
    .sh-rate { display: inline-block; margin-top: 8px; padding: 2px 12px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(0,0,0,.4); }
    @keyframes gxShine { 0% { left: -60%; } 55%, 100% { left: 130%; } }

    /* ガチャ：引くボタンを大きく・光らせる */
    .gx-pull { position: relative; overflow: hidden; border-radius: 16px; border-width: 3px; }
    .gx-pull::after {
      content: ''; position: absolute; top: 0; bottom: 0; width: 35%; left: -60%;
      background: linear-gradient(100deg, transparent, rgba(255,255,255,.55), transparent);
      transform: skewX(-20deg); animation: gxShine 2.6s ease-in-out infinite; pointer-events: none;
    }
    .gx-pull:not(.gx-pull10) { background: linear-gradient(180deg, rgba(90,200,255,.85), rgba(60,110,230,.85)); border-color: #d6f1ff; }
    .gx-pull[disabled] { filter: grayscale(.8) brightness(.7); }
    .gx-pull[disabled]::after { display: none; }

    /* 交換所へ行くボタン */
    .gx-exbtn.btn {
      display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box;
      padding: 12px 12px; text-align: left; border-radius: 16px; color: #fff;
      border: 3px solid #bfe6ff;
      background: linear-gradient(135deg, rgba(15,111,214,.95), rgba(122,76,255,.95));
    }
    .gx-exbtn.glow { animation: gxPulse 1.6s ease-in-out infinite; }
    @keyframes gxPulse {
      0%, 100% { box-shadow: 0 0 8px rgba(90,200,255,.5); }
      50% { box-shadow: 0 0 22px 4px rgba(120,220,255,.95); }
    }
    .gx-exbtn .ic { font-size: 30px; }
    .gx-exbtn .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .gx-exbtn .tx b { font-size: 17px; }
    .gx-exbtn .tx small { font-size: 11px; opacity: .9; }
    .gx-exbtn .am {
      flex: none; text-align: center; font-weight: 900; font-size: 15px; line-height: 1.2;
      padding: 4px 10px; border-radius: 12px; background: rgba(0,0,0,.4);
    }
    .gx-exbtn .am i { display: block; font-style: normal; font-size: 9px; opacity: .85; }

    /* 結果カードの見た目アップ */
    .gx-card {
      background: linear-gradient(135deg, rgba(0,0,0,.6), rgba(0,0,0,.35));
      border-width: 3px; overflow: visible;
    }
    .gx-rar {
      background: linear-gradient(160deg, #ffffff88, var(--c) 45%, var(--c));
      box-shadow: inset 0 0 0 2px rgba(255,255,255,.55), 0 2px 6px rgba(0,0,0,.45);
      text-shadow: 0 1px 0 rgba(255,255,255,.5);
    }
    .gx-card.r3::before, .gx-card.r4::before, .gx-card.r5::before {
      content: ''; position: absolute; inset: 0; border-radius: 11px; pointer-events: none;
      background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.28) 50%, transparent 70%);
      background-size: 250% 100%; animation: gxSweep 2.6s linear infinite;
    }
    @keyframes gxSweep { from { background-position: 150% 0; } to { background-position: -100% 0; } }
    .gx-chip { font-size: 17px; padding: 3px 14px; }

    /* 交換所 */
    .sh-preview {
  width: 70px;
  height: 60px;
  display: block;
  object-fit: contain;
}

    .sh-msg { width: 100%; text-align: center; min-height: 22px; font-size: 15px; }
    .sh-tabs { display: flex; gap: 8px; width: 100%; }
    .sh-tab.btn {
      position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center;
      gap: 0; padding: 8px 2px 6px; border-radius: 14px; border-width: 2px;
    }
    .sh-tab .ic { font-size: 26px; line-height: 1.1; }
    .sh-tab .lb { font-size: 12px; font-weight: 900; }
    .sh-tab.sel { background: linear-gradient(180deg, #ffd84a, #ff9a3b); color: #3a1c00; border-color: #fff3b0; box-shadow: 0 0 14px rgba(255,200,70,.7); }
    .sh-badge {
      position: absolute; top: -7px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px;
      box-sizing: border-box; border-radius: 10px; background: #ff3b4e; color: #fff;
      font-size: 12px; font-weight: 900; line-height: 20px; text-align: center;
      border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.5);
    }
    .sh-filters { display: flex; gap: 8px; width: 100%; }
    .sh-chip.btn { flex: 1; padding: 8px 4px; font-size: 12px; font-weight: 800; border-radius: 999px; }
    .sh-chip.sel { background: rgba(90,200,255,.45); border-color: #bfe6ff; }

    .sh-head { margin-top: 12px; padding: 5px 12px; border-left: 0; border-radius: 10px;
      background: linear-gradient(90deg, var(--c), transparent); color: #fff; }
    .sh-head span { font-weight: 900; text-shadow: 0 1px 4px rgba(0,0,0,.7); }
    .sh-rk { display: inline-block; margin-right: 8px; padding: 0 8px; border-radius: 6px; background: #101018; color: var(--c); }
    .sh-head small { color: #fff; opacity: 1; }
    .sh-head em { font-style: normal; font-weight: 900; color: #bfe6ff; }

    .sh-item { padding: 8px 8px 8px 8px; gap: 10px; }
    .sh-item.can { box-shadow: 0 0 12px var(--c); }
    .sh-ic { position: relative; width: 52px; height: 52px; flex: none; flex-direction: column; gap: 0; }
    .sh-ic span { font-size: 26px; line-height: 1; }
    .sh-ic i { font-style: normal; font-size: 11px; font-weight: 900; line-height: 1; }
    .sh-item .gx-name { font-size: 14px; }
    .sh-item .gx-slot { font-size: 11px; }
    .sh-buy {
      flex: none; min-width: 78px; padding: 8px 8px; border-radius: 14px; font: inherit;
      font-weight: 900; font-size: 16px; line-height: 1.15; text-align: center; color: #fff;
      border: 2px solid rgba(255,255,255,.35); background: rgba(255,255,255,.1);
    }
    .sh-buy small { display: block; font-size: 10px; font-weight: 800; opacity: .9; }
    .sh-buy.ok { border-color: #d6f1ff; background: linear-gradient(180deg, #5ac8ff, #3b6bff); box-shadow: 0 0 12px rgba(90,200,255,.7); }
    .sh-buy.arm { font-size: 12px; border-color: #fff3b0; background: linear-gradient(180deg, #ffb13b, #ff4a5a); box-shadow: 0 0 16px rgba(255,150,60,.9); animation: gxPulse 1s ease-in-out infinite; }
    .sh-buy.own { opacity: .9; font-size: 12px; background: rgba(60,200,120,.35); border-color: rgba(120,255,180,.6); }
    .sh-buy[disabled] { cursor: default; }
    .sh-empty { width: 100%; padding: 26px 10px; text-align: center; font-weight: 800; line-height: 1.7; border-radius: 14px; background: rgba(0,0,0,.4); }
    .sh-empty small { font-weight: 600; opacity: .85; }
    .sh-list .gx-card.own { opacity: .55; }

    .gx-back.btn { width: 100%; padding: 12px; font-size: 15px; font-weight: 900; border-radius: 14px; }
  `;

  document.head.appendChild(st);
})();


/* ---------- 9) 音量（効果音・BGM それぞれ 0〜10 の10段階） ----------
   ・10 = いままでの大きさ（初期値）、0 = 消音。なので ON/OFF ボタンは不要
   ・効果音 = save.vol ／ BGM = save.bgmVol
   ・効果音には、カットイン音・sounds フォルダの音ファイルも含まれる
   ・以前の「サウンドOFF」「BGM OFF」のセーブは、音量0に引き継ぐ
*/

// 古いセーブの ON/OFF を音量0に変換（ボタンを消したので、OFFのままだと戻せなくなるため）
(function () {
  let ch = false;
  if (save.mute) { save.mute = false; save.vol = 0; save.bgmVol = 0; ch = true; }
  if (save.bgmOff) { save.bgmOff = false; save.bgmVol = 0; ch = true; }
  if (ch) persist();
})();

function getVol(kind) {
  const v = kind === 'bgm' ? save.bgmVol : save.vol;
  return v == null ? 10 : Math.max(0, Math.min(10, Math.round(v)));
}

// 段階 → 実際の音の大きさ（二乗カーブで、段ごとの聞こえ方が均等になるように）
function volGain(kind) {
  return Math.pow(getVol(kind) / 10, 2);
}

let _bgmMode = false;   // BGMの音を出している最中だけ true（出力先をBGM用に切り替えるため）

// AudioContext の出力を「効果音用」「BGM用」の2つの音量ノードに通す
(function () {
  const _audioCtx = audioCtx;

  audioCtx = function () {
    const c = _audioCtx();

    if (c && !c._se) {
      try {
        const real = c.destination;
        const se = c.createGain();
        const bg = c.createGain();
        se.gain.value = volGain('se');
        bg.gain.value = volGain('bgm');
        se.connect(real);
        bg.connect(real);
        Object.defineProperty(c, 'destination', { get: () => (_bgmMode ? bg : se), configurable: true });
        c._se = se;
        c._bg = bg;
      } catch (e) {}
    }

    return c;
  };

  // BGM（bgmTick が鳴らす音）だけ BGM 用のノードに流す
  const _bgmTick = bgmTick;

  bgmTick = function () {
    _bgmMode = true;
    try { _bgmTick(); } finally { _bgmMode = false; }
  };

  // 音ファイル（sounds フォルダ）の再生にも効果音の音量を反映
  playFile = function (base, i, fallback) {
    const ext = ['.mp3', '.ogg', '.wav'];
    i = i || 0;

    if (save.mute) return;

    if (i >= ext.length) {
      if (fallback) fallback();
      return;
    }

    const a = new Audio(base + ext[i]);
    a.volume = volGain('se');
    a.addEventListener('error', () => playFile(base, i + 1, fallback), { once: true });
    a.play().catch(() => {});
  };

  const st = document.createElement('style');

  st.textContent = `
    .vol-box {
      width: 100%; box-sizing: border-box; padding: 8px 10px 10px; border-radius: 14px;
      background: rgba(0,0,0,.35); border: 2px solid rgba(255,255,255,.25); color: #fff;
    }
    .vol-box + .vol-box { margin-top: 8px; }
    .vol-t { display: flex; justify-content: space-between; align-items: baseline; font-weight: 900; font-size: 14px; margin-bottom: 6px; }
    .vol-t b { font-size: 20px; color: #ffd84a; font-variant-numeric: tabular-nums; }
    .vol-t small { font-weight: 700; opacity: .8; font-size: 11px; }
    .vol-row { display: flex; align-items: flex-end; gap: 8px; }
    .vol-pm.btn {
      flex: none; width: 46px; height: 46px; padding: 0; border-radius: 12px;
      font-size: 24px; font-weight: 900; line-height: 1;
    }
    .vol-bars { flex: 1; display: flex; align-items: flex-end; gap: 4px; height: 46px; }
    .vol-seg {
      flex: 1; border-radius: 4px; cursor: pointer; box-sizing: border-box;
      background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.25);
    }
    .vol-seg.on { background: linear-gradient(180deg, #ffe66b, #ff9a3b); border-color: #fff3b0; box-shadow: 0 0 6px rgba(255,200,70,.7); }
    .vol-box.zero .vol-t b { color: #ff7a8a; }
  `;

  document.head.appendChild(st);
})();

function setVolume(kind, v) {
  v = Math.max(0, Math.min(10, Math.round(v)));
  if (kind === 'bgm') save.bgmVol = v; else save.vol = v;
  persist();

  // いま鳴っている音にも反映
  const c = audioCtx();
  if (c && c._se) {
    c._se.gain.setTargetAtTime(volGain('se'), c.currentTime, .015);
    c._bg.gain.setTargetAtTime(volGain('bgm'), c.currentTime, .015);
  }

  render();

  // 確認用の音（0のときは鳴らない）。BGMはBGM用の音量で、短い2音を鳴らす
  if (v > 0) {
    if (kind === 'bgm') {
      _bgmMode = true;
      try {
        tone(523, .18, 'triangle', .06);
        tone(659, .22, 'triangle', .06, 0, .12);
      } finally { _bgmMode = false; }
    } else {
      tone(880, .09, 'square', .09);
    }
  }
}

function volumeHTML(kind) {
  const v = getVol(kind);
  const title = kind === 'bgm' ? '🎵 BGM' : '🔊 効果音';

  const segs = Array.from({ length: 10 }, (_, i) =>
    `<div class="vol-seg ${i < v ? 'on' : ''}" style="height:${12 + i * 3.4}px" onclick="setVolume('${kind}',${i + 1})"></div>`
  ).join('');

  return `
    <div class="vol-box ${v === 0 ? 'zero' : ''}">
      <div class="vol-t">
        <span>${title}</span>
        <b>${v === 0 ? 'OFF' : v}<small> / 10</small></b>
      </div>
      <div class="vol-row">
        <button class="btn vol-pm" onclick="setVolume('${kind}',${v - 1})" ${v <= 0 ? 'disabled' : ''}>−</button>
        <div class="vol-bars">${segs}</div>
        <button class="btn vol-pm" onclick="setVolume('${kind}',${v + 1})" ${v >= 10 ? 'disabled' : ''}>＋</button>
      </div>
    </div>`;
}
