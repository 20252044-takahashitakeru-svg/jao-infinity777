/* =====================================================
   perf.js  ―  index.html で一番最後（ghost.js の後ろ）に読み込む
   【低スペックPC向け 軽量化レイヤー】
   ・左上に FPS 表示（タップで画質切替：自動 → 高 → 標準 → 軽量 → 最軽量 → 極限）
   ・自動モード：ゲーム中に FPS が落ち続けたら 1段階ずつ自動で軽くする
   ・段（階段）を1枚のスプライトにして使い回す（見た目はそのまま・描画が激減）
   ・画質に応じて 解像度(DPR)／影／フィルタ／背景の飾り／ぼかしCSS を削減
   ・メニュー画面の裏のゲーム描画は間引く
   ・ゲーム性（段の位置・判定・スタミナ・タイミング）は一切変えません
   ===================================================== */

(function () {
  const LV = [
    // fps30 : ゲーム中も描画を30fpsに制限 / menuGap : メニュー画面裏の描画間隔(ms)
    { name: '高',     dprMax: 2,    shadow: 1,  noFilter: false, noBlur: false, noGal: false, noDeco: false, lite: false, fps30: false, menuGap: 0  },
    { name: '標準',   dprMax: 1.5,  shadow: 1,  noFilter: true,  noBlur: true,  noGal: false, noDeco: false, lite: false, fps30: false, menuGap: 33 },
    { name: '軽量',   dprMax: 1.25, shadow: .5, noFilter: true,  noBlur: true,  noGal: true,  noDeco: false, lite: true,  fps30: false, menuGap: 66 },
    { name: '最軽量', dprMax: 1,    shadow: 0,  noFilter: true,  noBlur: true,  noGal: true,  noDeco: true,  lite: true,  fps30: false, menuGap: 66 },
    { name: '極限',   dprMax: .75,  shadow: 0,  noFilter: true,  noBlur: true,  noGal: true,  noDeco: true,  lite: true,  fps30: true,  menuGap: 100 }
  ];
  const MAXLV = LV.length - 1;

  const K_MODE = 'stairsPerfMode';     // 'auto' または 0〜4
  const K_LEVEL = 'stairsPerfLevel';   // 自動モードで最後に落ち着いた画質

  let mode = 'auto';
  let level = 0;

  // 画質設定を共有する（script.js / extra.js からも参照される）
  window.PERF = window.PERF || {
    level: 0,
    dprMax: 2,
    shadow: 1,
    noFilter: false
  };

  const clampLv = v => Math.max(0, Math.min(MAXLV, +v || 0));

  try {
    const m = localStorage.getItem(K_MODE);
    if (m !== null) mode = m === 'auto' ? 'auto' : clampLv(m);

    const saved = localStorage.getItem(K_LEVEL);
    if (mode === 'auto') {
      if (saved !== null) {
        level = clampLv(saved);
      } else {
        // 初回起動：非力そうなPC（コア数4以下・メモリ4GB以下）は「標準」から始める
        const weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
                     (navigator.deviceMemory && navigator.deviceMemory <= 4);
        level = weak ? 1 : 0;
      }
    } else {
      level = mode;
    }
  } catch (e) {}

  /* ---- ctx の shadowBlur / shadowColor / filter を画質に合わせて弱める ---- */
  const proto = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;

  ['shadowBlur', 'shadowColor', 'filter'].forEach(p => {
    const d = proto && Object.getOwnPropertyDescriptor(proto, p);
    if (!d || !d.set) return;

    Object.defineProperty(proto, p, {
      configurable: true,
      get() { return d.get.call(this); },
      set(v) {
        if (p === 'shadowBlur') {
          d.set.call(this, v * PERF.shadow);
        } else if (p === 'shadowColor') {
          // 影なしの画質では、ぼかし0でも影が描かれてしまうので透明にして完全に省く
          d.set.call(this, PERF.shadow === 0 ? 'rgba(0,0,0,0)' : v);
        } else {
          d.set.call(this, PERF.noFilter ? 'none' : v);
        }
      }
    });
  });

  /* ---- 背景の飾りは画質に応じて省く ---- */
  [['drawNebula', 'noGal'], ['drawGalaxy', 'noGal'], ['drawDeco', 'noDeco']].forEach(([n, flag]) => {
    const f = window[n];
    if (typeof f !== 'function') return;
    window[n] = function () {
      if (LV[PERF.level][flag]) return;
      return f.apply(this, arguments);
    };
  });

  /* ---- 段のスプライト（script.js の段描画から呼ばれる） ----
     元の描画（外ふち→影つき本体→内ふち→光る天面→ハイライト）を
     1枚の小さなキャンバスに描いておき、全ての段で使い回す。 */
  window.getStairSprite = (function () {
    let key = '';
    let spr = null;

    return function (K, w, sh, th) {
      const d = ctx.getTransform ? ctx.getTransform().a : (devicePixelRatio || 1);
      const k = [K.side, K.side2, K.top, K.top2, K.glow, K.edge, w, sh, th, d, PERF.shadow].join('|');
      if (k === key && spr) return spr;

      const pad = 26;
      const c = (spr && spr.cv) || document.createElement('canvas');
      c.width = Math.ceil((w + pad * 2) * d);
      c.height = Math.ceil((sh + pad * 2) * d);

      const g = c.getContext('2d');
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, c.width, c.height);

      const x = pad, y = pad;

      g.strokeStyle = 'rgba(255,255,255,.6)';
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(x, y, w, sh, 5);
      g.stroke();

      const gs = g.createLinearGradient(0, y, 0, y + sh);
      gs.addColorStop(0, K.side);
      gs.addColorStop(1, K.side2);

      g.save();
      g.shadowColor = 'rgba(0,0,0,.55)';
      g.shadowBlur = 10;
      g.shadowOffsetY = 4;
      g.fillStyle = gs;
      g.beginPath();
      g.roundRect(x, y, w, sh, 5);
      g.fill();
      g.restore();

      g.strokeStyle = 'rgba(6,6,24,.9)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.roundRect(x, y, w, sh, 5);
      g.stroke();

      g.save();
      g.shadowColor = K.glow;
      g.shadowBlur = 12;

      const gt = g.createLinearGradient(0, y, 0, y + th);
      gt.addColorStop(0, K.top);
      gt.addColorStop(1, K.top2);

      g.fillStyle = gt;
      g.beginPath();
      g.roundRect(x, y, w, th, [5, 5, 2, 2]);
      g.fill();
      g.restore();

      g.fillStyle = K.edge;
      g.fillRect(x + 4, y + 2, w - 8, 2);

      key = k;
      spr = { cv: c, pad: pad, w: c.width / d, h: c.height / d };
      return spr;
    };
  })();

  /* ---- メニュー画面の裏で動いているゲーム描画を間引く ----
     （メニューは暗い半透明パネルで覆われているので見た目はほぼ変わらない）
     ゲーム中は描画の中でCPU・コンボ等の処理も動くため、間引くのは「極限」のみ。 */
  (function () {
    const base = window.draw2;
    if (typeof base !== 'function') return;

    let lastDraw = 0;

    window.draw2 = function () {
      const L = LV[PERF.level];
      let gap = 0;

      if (typeof view !== 'undefined' && view !== 'game') {
        gap = L.menuGap;
      } else if (L.fps30 && !(typeof state !== 'undefined' && state === 'over')) {
        gap = 33;
      }

      if (gap) {
        const now = performance.now();
        if (now - lastDraw < gap - 5) return;
        lastDraw = now;
      }
      return base.apply(this, arguments);
    };
  })();

  /* ---- CSS：ぼかし・影・飾りを画質に合わせて切る ---- */
  const st = document.createElement('style');
  st.textContent = `
    body.noblur #ctl button,
    body.noblur #best,
    body.noblur #card,
    body.noblur #scr,
    body.noblur .custom-footer,
    body.noblur #rankingScreen {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    body.noblur #scr { background: rgba(10,10,38,.84); }
    body.noblur .custom-footer { background: rgba(10,10,38,.98); }
    body.noblur #card { background: rgba(255,252,245,.94); color: #2a2540; }

    body.lite #score,
    body.lite #best,
    body.lite #lbl,
    body.lite #scr h1,
    body.lite .cdn { text-shadow: none !important; }
    body.lite #ctl button,
    body.lite #barwrap,
    body.lite #bar,
    body.lite #card,
    body.lite .btn,
    body.lite .mode,
    body.lite .two button { box-shadow: none !important; }
    body.lite #bar::after { display: none; }
    body.lite .band canvas.pati { filter: none !important; }

    #fpsBox {
      position: absolute;
      left: 4px;
      top: env(safe-area-inset-top, 0px);
      z-index: 9999;
      padding: 1px 7px;
      border-radius: 7px;
      font: 700 11px/1.4 ui-monospace, Menlo, Consolas, monospace;
      color: #7dff9a;
      background: rgba(0,0,0,.5);
      text-shadow: 0 1px 2px #000;
      cursor: pointer;
      pointer-events: auto;
      white-space: nowrap;
    }
  `;
  document.head.appendChild(st);

  /* ---- 画質の適用 ---- */
  function apply(lv) {
    level = lv;
    const L = LV[lv];

    PERF.level = lv;
    PERF.dprMax = L.dprMax;
    PERF.shadow = L.shadow;
    PERF.noFilter = L.noFilter;

    document.body.classList.toggle('noblur', L.noBlur);
    document.body.classList.toggle('lite', L.lite);

    resize();   // 解像度（DPR）を反映（段スプライトは設定が変わると自動で作り直し）
  }

  apply(level);

  /* ---- 左上の FPS 表示 ---- */
  const box = document.createElement('div');
  box.id = 'fpsBox';
  box.title = 'タップで画質切り替え';
  (document.getElementById('app') || document.body).appendChild(box);

  function paint(fps) {
    const col = fps >= 55 ? '#7dff9a' : fps >= 40 ? '#ffe066' : '#ff6b6b';
    box.style.color = col;
    box.textContent = 'FPS ' + Math.round(fps) + ' ｜ ' + LV[level].name + (mode === 'auto' ? '(自動)' : '');
  }

  let frames = 0;
  let t0 = performance.now();
  let low = 0;                 // FPS が低かった連続回数
  let cool = 0;                // 画質を変えた直後は様子を見る
  let shown = 60;

  box.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();

    // 自動 → 高 → 標準 → 軽量 → 最軽量 → 極限 → 自動
    if (mode === 'auto') mode = 0;
    else if (mode >= MAXLV) mode = 'auto';
    else mode++;

    try { localStorage.setItem(K_MODE, mode); } catch (er) {}

    if (mode === 'auto') {
      let saved = 0;
      try { saved = clampLv(localStorage.getItem(K_LEVEL)); } catch (er) {}
      apply(saved);
    } else {
      apply(mode);
    }

    low = 0;
    cool = performance.now() + 2500;
    paint(shown);
  });

  /* ---- FPS 計測と自動調整 ---- */
  function tick(now) {
    frames++;

    const dt = now - t0;

    if (dt >= 500) {
      const fps = frames * 1000 / dt;
      frames = 0;
      t0 = now;

      // タブが裏に回っていた等の異常値は無視
      if (dt < 1500) {
        shown = shown * .4 + fps * .6;
        paint(shown);

        const playing = typeof view !== 'undefined' && view === 'game' &&
                        typeof state !== 'undefined' && state === 'play';

        if (mode === 'auto' && playing && now > cool) {
          // 「極限」は30fps制限なので、その基準も下げて判定する
          const need = LV[level].fps30 ? 25 : 45;
          if (fps < need) low++;
          else low = 0;

          // 約1.5秒ずっと基準を下回っていたら、1段階軽くする
          if (low >= 3 && level < MAXLV) {
            low = 0;
            cool = now + 3000;
            apply(level + 1);

            try { localStorage.setItem(K_LEVEL, level); } catch (er) {}
          }
        } else if (!playing) {
          low = 0;
        }
      } else {
        low = 0;
      }
    }

    requestAnimationFrame(tick);
  }

  paint(60);
  requestAnimationFrame(tick);
})();
