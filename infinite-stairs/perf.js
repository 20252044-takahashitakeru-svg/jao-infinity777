/* =====================================================
   perf.js  ―  index.html で一番最後（ghost.js の後ろ）に読み込む
   ・左上に FPS を表示（タップで画質を切り替え：自動 → 高 → 標準 → 軽量 → 最軽量）
   ・自動モード：ゲーム中に FPS が落ち続けたら、自動で1段階ずつ軽くする
   ・ゲーム性（段の位置・判定・スタミナ・タイミング）は一切変えません
   ===================================================== */

(function () {
  const LV = [
    { name: '高',     dprMax: 2,    shadow: 1,   noFilter: false, noBlur: false, noDeco: false },
    { name: '標準',   dprMax: 1.5,  shadow: 1,   noFilter: true,  noBlur: true,  noDeco: false },
    { name: '軽量',   dprMax: 1.25, shadow: .5,  noFilter: true,  noBlur: true,  noDeco: false },
    { name: '最軽量', dprMax: 1,    shadow: 0,   noFilter: true,  noBlur: true,  noDeco: true  }
  ];

  const K_MODE = 'stairsPerfMode';     // 'auto' または 0〜3
  const K_LEVEL = 'stairsPerfLevel';   // 自動モードで最後に落ち着いた画質

  let mode = 'auto';
  let level = 0;
  // 画質設定を共有する
window.PERF = window.PERF || {
  level: 0,
  dprMax: 2,
  shadow: 1,
  noFilter: false
};

  try {
    const m = localStorage.getItem(K_MODE);
    if (m !== null) mode = m === 'auto' ? 'auto' : Math.max(0, Math.min(3, +m || 0));

    level = mode === 'auto'
      ? Math.max(0, Math.min(3, +localStorage.getItem(K_LEVEL) || 0))
      : mode;
  } catch (e) {}

  /* ---- ctx の shadowBlur / filter を画質に合わせて自動で弱める ---- */
  const proto = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;

  ['shadowBlur', 'filter'].forEach(p => {
    const d = proto && Object.getOwnPropertyDescriptor(proto, p);
    if (!d || !d.set) return;

    Object.defineProperty(proto, p, {
      configurable: true,
      get() { return d.get.call(
        this); },
      set(v) {
        if (p === 'shadowBlur') d.set.call(this, v * PERF.shadow);
        else d.set.call(this, PERF.noFilter ? 'none' : v);
      }
    });
  });

  /* ---- 背景の飾り（星雲・銀河・装飾）は最軽量では省く ---- */
  ['drawNebula', 'drawGalaxy', 'drawDeco'].forEach(n => {
    const f = window[n];
    if (typeof f !== 'function') return;
    window[n] = function () {
      if (PERF.level >= 3) return;
      return f.apply(this, arguments);
    };
  });

  /* ---- 画質に合わせて半透明ぼかし（backdrop-filter）を切る ---- */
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

    resize();          // 解像度（DPR）を反映
    stepKey = '';      // 段のスプライトを作り直す
  }

  apply(level);

  /* ---- 左上の FPS 表示 ---- */
  const box = document.createElement('div');
  box.id = 'fpsBox';
  box.title = 'タップで画質切り替え';
  (document.getElementById('app') || document.body).appendChild(box);

  const modeLabel = () =>
    mode === 'auto' ? '自動' : '固定';

  function paint(fps) {
    const col = fps >= 55 ? '#7dff9a' : fps >= 40 ? '#ffe066' : '#ff6b6b';
    box.style.color = col;
    box.textContent = 'FPS ' + Math.round(fps) + ' ｜ ' + LV[level].name + (mode === 'auto' ? '(自動)' : '');
  }

  box.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();

    // 自動 → 高 → 標準 → 軽量 → 最軽量 → 自動
    if (mode === 'auto') mode = 0;
    else if (mode >= 3) mode = 'auto';
    else mode++;

    try { localStorage.setItem(K_MODE, mode); } catch (er) {}

    if (mode === 'auto') apply(0);
    else apply(mode);

    low = 0;
    cool = performance.now() + 2500;
  });

  /* ---- FPS 計測と自動調整 ---- */
  let frames = 0;
  let t0 = performance.now();
  let low = 0;                 // FPS が低かった連続回数
  let cool = 0;                // 画質を変えた直後は様子を見る
  let shown = 60;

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
          if (fps < 45) low++;
          else low = 0;

          // 約1.5秒ずっと 45FPS を下回っていたら、1段階軽くする
          if (low >= 3 && level < 3) {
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
