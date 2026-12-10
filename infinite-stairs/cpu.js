/* =====================================================
   cpu.js  ―  index.html で extra.js の後ろに読み込む追加ファイル
   ・ロビーの「???（近日公開）」を「CPU対戦（100段レース）」に変更
   ・起動直後のロビー画面にも即座に反映
   ・CPU対戦中にミスすると10段下からやり直し
   ===================================================== */

const CPU_LEVELS = [
  {
    id: 'easy',
    name: 'ふつう（見習いランナー）',
    desc: 'マイペースな相手。まずはここで練習！',
    interval: 270, // 基本の1段あたりのミリ秒
    jitter: 140,   // 迷いのゆらぎ
    reward: 500,
    eq: { P: 'P1', T: 'T1', H: 'H0', M: 'M1' },
    body: '#4f8cff'
  },
  {
    id: 'hard',
    name: 'つよい（紅蓮の騎士）',
    desc: 'ミスなくテンポよく登ってくる強敵',
    interval: 185,
    jitter: 85,
    reward: 1200,
    eq: { P: 'P4', T: 'T4', H: 'H4', M: 'M4' },
    body: '#ff5a5a'
  },
  {
    id: 'master',
    name: '最凶（銀河王）',
    desc: '圧倒的スピードで駆け上がる最難関CPU',
    interval: 135,
    jitter: 50,
    reward: 3000,
    eq: { P: 'P6', T: 'T6c', H: 'H6c', M: 'M6b' },
    body: 'rainbow'
  }
];

const CPU_GOAL = 100; // 先に100段登った方が勝ち

let gameMode = 'normal'; // 'normal' | 'cpu'
let cpuCfg = null;
let cpuStep = 0;
let cpuFace = 1;
let cpuX = 0;
let cpuY = 0;
let cpuHop = 0;
let cpuNextAt = 0;
let cpuWon = false;
let penaltyTextAt = 0;

/* ---------- 1. ロビー＆CPU選択画面の追加 ---------- */
const _renderCpuBase = window.render;

window.render = function (res) {
  _renderCpuBase(res);

  if (view === 'lobby') {
    const disBtn = scr.querySelector('.mode.dis');
    if (disBtn) {
      disBtn.classList.remove('dis');
      disBtn.disabled = false;
      disBtn.style.background = 'linear-gradient(135deg, rgba(70,150,255,.6), rgba(160,80,255,.5))';
      disBtn.innerHTML = `
        <b>⚔️ CPU対戦（100段レース）</b>
        <span>ライバルと競争！ミスしても10段下から続行</span>
      `;
      disBtn.onclick = () => {
        setView('cpu_select');
      };
    }

    // 通常の「無限階段」ボタン押下時はノーマルモードに戻す
    const normalBtn = scr.querySelector('.mode:not(.dis)');
    if (normalBtn) {
      normalBtn.onclick = () => {
        gameMode = 'normal';
        setView('game');
      };
    }
  } else if (view === 'cpu_select') {
    scr.classList.remove('custom-screen');
    scr.innerHTML = `
      <h2>⚔️ CPU対戦</h2>
      <div class="coin">🪙 ${save.coins}　ルール：先に${CPU_GOAL}段登った方が勝ち（ミスは-10段）</div>

      <div class="section-label">対戦相手を選ぶ</div>

      ${CPU_LEVELS.map((lv, idx) => `
        <button class="mode" style="background:linear-gradient(135deg, rgba(80,140,255,.45), rgba(140,70,240,.45))"
                onclick="startCpuMatch(${idx})">
          <b>${lv.name}</b>
          <span>${lv.desc} ／ 勝利報酬 🪙+${lv.reward}</span>
        </button>
      `).join('')}

      <button class="btn" onclick="setView('lobby')">◀ ロビーへ</button>
    `;
  }
};

function startCpuMatch(idx) {
  gameMode = 'cpu';
  cpuCfg = CPU_LEVELS[idx];
  setView('game');
}

/* ---------- 2. リセット・勝敗・カードの拡張 ---------- */
const _resetCpuBase = window.reset;
window.reset = function () {
  _resetCpuBase();
  cpuStep = 0;
  cpuFace = 1;
  cpuX = 0;
  cpuY = 0;
  cpuHop = 0;
  cpuNextAt = 0;
  cpuWon = false;
  penaltyTextAt = 0;
};

const _showCardCpuBase = window.showCard;
window.showCard = function () {
  if (gameMode !== 'cpu') {
    _showCardCpuBase();
    return;
  }

  const c = $('card');
  const ov = $('ov');
  ov.style.display = 'flex';

  if (state === 'ready') {
    c.innerHTML = `
      <h1>⚔️ CPU対戦</h1>
      <p>対戦相手：<b>${cpuCfg.name}</b></p>
      <p>先に <b>${CPU_GOAL}段</b> に到達した方が勝利！<br>
         ミスすると <b>10段下</b> からやり直し<br>
         勝利報酬：<b>🪙 +${cpuCfg.reward} コイン</b></p>
      <p>A / D キー、またはボタンでスタート</p>
      <button class="btn" onclick="setView('cpu_select')">相手を選び直す</button>
    `;
  } else {
    const isWin = !fall && !cpuWon && score >= CPU_GOAL;
    const reason = isWin
      ? '🏆 勝利！！'
      : cpuWon
        ? '💀 敗北'
        : '💀 敗北（スタミナ切れ）';

    c.innerHTML = `
      <h1>${reason}</h1>
      <div class="big">${score}段 vs ${cpuStep}段</div>
      <p>🪙 +${earned} コイン獲得</p>
      <p>A / D キー、Space で再戦</p>
      <button class="btn" onclick="setView('lobby')">ロビーへ戻る</button>
    `;
  }
};

const _endCpuBase = window.end;
window.end = function (isFall) {
  if (gameMode !== 'cpu') {
    _endCpuBase(isFall);
    return;
  }

  state = 'over';
  fall = isFall;
  overAt = performance.now();
  bgmStop();

  const isWin = !isFall && !cpuWon && score >= CPU_GOAL;
  sfx(isWin ? 'ssr' : isFall ? 'miss' : 'tired');

  earned = isWin ? cpuCfg.reward + score : Math.floor(score / 2);
  save.coins += earned;
  persist();
  if (earned > 0) sfx('coin');

  showCard();
};

const _pressCpuBase = window.press;
window.press = function (d) {
  // CPU対戦のプレイ中だけは、踏み外しても即ゲームオーバーにせず10段下へ戻す
  if (view === 'game' && gameMode === 'cpu' && state === 'play') {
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

      if (score >= CPU_GOAL) {
        cpuWon = false;
        end(false);
      }
    } else {
      // ミス：10段下（最低0段）に落として続行
      step = Math.max(0, step - 10);
      score = step;
      hop = 1;
      penaltyTextAt = performance.now();

      sfx('miss');
      $('score').innerHTML = score + '<small>段</small>';
      lblUpdate();
    }
    return;
  }

  _pressCpuBase(d);
};

/* ---------- 3. CPUの進行処理＆描画 ---------- */
function drawCpuChar(g, x, y) {
  if (gameMode !== 'cpu' || !cpuCfg) return;

  const origEq = save.eq;
  const origBody = save.body;

  save.eq = cpuCfg.eq;
  save.body = cpuCfg.body;

  g.save();
  g.globalAlpha = 0.78;
  drawChar(g, x, y, cpuFace, cpuHop, 0);
  g.restore();

  save.eq = origEq;
  save.body = origBody;

  // 頭上に「CPU」ラベルと現在の段数を表示
  g.save();
  g.font = '800 11px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,0.65)';
  g.beginPath();
  g.roundRect(x - 24, y - 66, 48, 16, 8);
  g.fill();
  g.fillStyle = '#7cf3ff';
  g.fillText('CPU ' + cpuStep + '段', x, y - 54);
  g.restore();
}

const _draw2CpuBase = window.draw2;
window.draw2 = function () {
  const now = performance.now();

  if (gameMode === 'cpu' && state === 'play') {
    if (!cpuNextAt) {
      cpuNextAt = now + cpuCfg.interval;
    }
    if (now >= cpuNextAt) {
      gen(cpuStep + 60);
      cpuStep++;
      cpuFace = dirs[cpuStep] || 1;
      cpuHop = 1;

      if (cpuStep >= CPU_GOAL) {
        cpuWon = true;
        end(false);
      } else {
        const delay = cpuCfg.interval + (Math.random() - 0.35) * cpuCfg.jitter;
        cpuNextAt = now + Math.max(85, delay);
      }
    }
  }

  if (gameMode === 'cpu') {
    cpuX += (cols[cpuStep] * SW - cpuX) * 0.28;
    cpuY += (cpuStep * SH - cpuY) * 0.28;
    cpuHop = Math.max(0, cpuHop - 0.12);
  }

  _draw2CpuBase();

  if (gameMode === 'cpu') {
    const cx = W / 2 + cpuX - camX;
    const cy = H * 0.62 - (cpuY - camY) - (cpuHop * 14);

    // 影
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.62 - (cpuY - camY) + 2, 12, 3.5, 0, 0, 7);
    ctx.fill();

    drawCpuChar(ctx, cx, cy);

    // ミス時の「-10段！」ポップアップ演出
    if (penaltyTextAt && now - penaltyTextAt < 900) {
      const t = (now - penaltyTextAt) / 900;
      const pxScreen = W / 2 + px - camX;
      const pyScreen = H * 0.62 - (py - camY) - 65 - t * 28;

      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#1a0810';
      ctx.lineWidth = 4;
      ctx.strokeText('ミス！ -10段', pxScreen, pyScreen);
      ctx.fillStyle = '#ff5a6a';
      ctx.fillText('ミス！ -10段', pxScreen, pyScreen);
      ctx.restore();
    }

    // 画面上部にレース進捗ゲージ（自分 vs CPU）を描画
    const bw = Math.min(W - 32, 320);
    const bx = (W - bw) / 2;
    const by = 86;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 10, 5);
    ctx.fill();

    const pRatio = Math.min(1, score / CPU_GOAL);
    const cRatio = Math.min(1, cpuStep / CPU_GOAL);

    ctx.fillStyle = '#ff9838';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw * pRatio, 10, 5);
    ctx.fill();

    ctx.fillStyle = '#5ce1ff';
    ctx.strokeStyle = '#081028';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx + bw * cRatio, by + 5, 6, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
};

// 起動直後のロビー画面にも即座にCPU対戦ボタンを反映させる
if (view === 'lobby') render();
