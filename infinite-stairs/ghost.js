/* =====================================================
   ghost.js  ―  index.html で cpu.js の後ろに読み込む追加ファイル
   ・100段／500段それぞれの自己ベスト（最速クリアタイム＆全段の通過時間・当時の衣装）を自動保存
   ・CPU対戦選択画面に「👻 自己ベストゴースト対戦（100段 / 500段）」を追加
   ・通常のCPU対戦中でも、自己ベストがあれば過去の自分が半透明ゴーストとして並走
   ・自己ベスト更新時に「🎊 NEW RECORD! ボーナス +5,000コイン」を付与
   ===================================================== */

const GHOST_STORAGE_KEY = 'infinite_stairs_ghost_v1';

// true にすると、通常のCPU対戦中にも自己ベストのゴーストが並走します（今は「ゴースト対戦」のときだけ）
const GHOST_IN_NORMAL_CPU = false;

let ghostRecords = loadGhostRecords();
let ghostModeActive = false;     // 「ゴーストと一騎打ち」選択中か
let activeGhostData = null;      // 現在再生中のゴーストデータ
let ghostRunTimes = [];          // 今回のプレイで各段に到達した経過ミリ秒
let ghostRunStartAt = 0;         // プレイ開始時刻（ポーズ時間除外用）
let ghostPausedAccum = 0;        // ポーズしていた合計時間
let ghostPauseStartedAt = 0;

let ghostStep = 0;
let ghostFace = 1;
let ghostX = 0;
let ghostY = 0;
let ghostHop = 0;
let ghostWon = false;
let ghostIsNewRecord = false;
let ghostLastFinishMs = 0;

function loadGhostRecords() {
  try {
    const raw = localStorage.getItem(GHOST_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveGhostRecords() {
  try {
    localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(ghostRecords));
  } catch (e) {}
}

// 自己ベスト更新ボーナス（100段=5,000 / 500段=15,000）
function ghostRecordBonus(goal) {
  return goal >= 500 ? 15000 : 5000;
}

function formatSec(ms) {
  return (ms / 1000).toFixed(2) + '秒';
}

function getGhostElapsed(now) {
  if (!ghostRunStartAt) return 0;
  const pausedNow = (typeof isPaused !== 'undefined' && isPaused && ghostPauseStartedAt)
    ? (now - ghostPauseStartedAt)
    : 0;
  return Math.max(0, now - ghostRunStartAt - ghostPausedAccum - pausedNow);
}

/* ---------- 1. CPU対戦選択画面にゴースト対戦モードを追加 ---------- */
const _renderGhostBase = window.render;
window.render = function (res) {
  _renderGhostBase(res);

  if (view === 'cpu_select') {
    const rec100 = ghostRecords['100'];
    const rec500 = ghostRecords['500'];

    const info100 = rec100
      ? `自己ベスト：<b>${formatSec(rec100.timeMs)}</b>（最大${rec100.maxCombo || 0}コンボ）`
      : '記録なし（100段レースを1回クリアするとゴースト生成！）';
    const info500 = rec500
      ? `自己ベスト：<b>${formatSec(rec500.timeMs)}</b>（最大${rec500.maxCombo || 0}コンボ）`
      : '記録なし（500段決戦を1回クリアするとゴースト生成！）';

    const sectionHtml = `
      <div class="section-label" style="margin-top:8px;color:#8be9fd">👻 自己ベスト・ゴースト対戦（タイムアタック）</div>

      <button class="mode" style="background:linear-gradient(135deg, rgba(60,210,255,.45), rgba(110,90,255,.45));border:1px solid rgba(139,233,253,.7)"
              onclick="startGhostMatch(100)">
        <b>👻 自己ベストゴースト（100段）</b>
        <span>${info100} ／ 更新報酬 🪙+5,000</span>
      </button>

      <button class="mode" style="background:linear-gradient(135deg, rgba(130,90,255,.5), rgba(230,80,210,.5));border:1px solid rgba(220,160,255,.75)"
              onclick="startGhostMatch(500)">
        <b>👻 自己ベストゴースト（500段）</b>
        <span>${info500} ／ 更新報酬 🪙+15,000</span>
      </button>
    `;

    const backBtn = scr.querySelector('button.btn');
    if (backBtn) {
      backBtn.insertAdjacentHTML('beforebegin', sectionHtml);
    } else {
      scr.insertAdjacentHTML('beforeend', sectionHtml);
    }
  }
};

function startGhostMatch(goalSteps) {
  const rec = ghostRecords[String(goalSteps)];
  ghostModeActive = true;
  gameMode = 'cpu';

  // ゴースト専用対戦用の仮想CPU設定（実際の進行はゴースト記録が担当）
  cpuCfg = {
    id: 'ghost_' + goalSteps,
    goal: goalSteps,
    isGhostOnly: true,
    name: `👻 過去の自分（${goalSteps}段ベスト）`,
    desc: rec ? `最速記録 ${formatSec(rec.timeMs)} に挑戦！` : 'まずはゴールして最初のゴーストを記録しよう！',
    interval: 99999999,
    jitter: 0,
    reward: 0,                                 // cpu.js の勝利報酬は無効化（周回稼ぎ防止）
    ghostReward: ghostRecordBonus(goalSteps),  // 記録更新したときだけ付与
    eq: (rec && rec.eq) ? rec.eq : save.eq,
    body: (rec && rec.body) ? rec.body : save.body
  };

  setView('game');
}

// 通常のCPU選択ボタンを押した時はゴースト単独モードを解除
const _startCpuMatchGhostBase = window.startCpuMatch;
window.startCpuMatch = function (idx) {
  ghostModeActive = false;
  _startCpuMatchGhostBase(idx);
};

/* ---------- 2. リセット・タイム記録・自己ベスト更新 ---------- */
const _resetGhostBase = window.reset;
window.reset = function () {
  _resetGhostBase();

  const goal = (typeof getGoal === 'function') ? getGoal() : 100;
  activeGhostData = (ghostModeActive || GHOST_IN_NORMAL_CPU) ? (ghostRecords[String(goal)] || null) : null;

  ghostRunTimes = [0];
  ghostRunStartAt = 0;
  ghostPausedAccum = 0;
  ghostPauseStartedAt = 0;

  ghostStep = 0;
  ghostFace = 1;
  ghostX = 0;
  ghostY = 0;
  ghostHop = 0;
  ghostWon = false;
  ghostIsNewRecord = false;
  ghostLastFinishMs = 0;
};

// ポーズ・再開時の時間ズレ補正
const _openPauseGhostBase = window.openPauseMenu;
window.openPauseMenu = function () {
  if (typeof isPaused !== 'undefined' && !isPaused && view === 'game') {
    ghostPauseStartedAt = performance.now();
  }
  _openPauseGhostBase();
};

const _resumeGhostBase = window.resumeGame;
window.resumeGame = function () {
  if (typeof isPaused !== 'undefined' && isPaused && ghostPauseStartedAt) {
    ghostPausedAccum += (performance.now() - ghostPauseStartedAt);
    ghostPauseStartedAt = 0;
  }
  _resumeGhostBase();
};

const _pressGhostBase = window.press;
window.press = function (d) {
  if (typeof isPaused !== 'undefined' && isPaused) return;
  const now = performance.now();

  if (view === 'game' && state === 'play' && !ghostRunStartAt) {
    ghostRunStartAt = now;
  }

  const prevStep = step;
  _pressGhostBase(d);

  // 段数が進んだら到達タイムを記録（ミスで下がった場合は該当段の記録を最新に更新）
  if (view === 'game' && (state === 'play' || state === 'over') && step !== prevStep) {
    if (!ghostRunStartAt) ghostRunStartAt = now;
    const elapsed = getGhostElapsed(now);
    if (step > prevStep) {
      ghostRunTimes[step] = elapsed;
    } else {
      // ミスして後退した場合、戻った段以降のタイムをクリアして再記録できるようにする
      ghostRunTimes.length = step + 1;
      ghostRunTimes[step] = elapsed;
    }
  }
};

const _endGhostBase = window.end;
window.end = function (isFall) {
  const now = performance.now();
  const goal = (typeof getGoal === 'function') ? getGoal() : 100;
  const isGoalReached = (gameMode === 'cpu' && !isFall && !cpuWon && !ghostWon && score >= goal);

  if (isGoalReached && ghostRunStartAt) {
    const finishMs = getGhostElapsed(now);
    ghostLastFinishMs = finishMs;
    const key = String(goal);
    const prevBest = ghostRecords[key];

    // 記録がない、または最速タイムを更新したらゴースト保存
    if (!prevBest || finishMs < prevBest.timeMs) {
      ghostIsNewRecord = true;
      ghostRecords[key] = {
        timeMs: finishMs,
        times: ghostRunTimes.slice(0, goal + 1),
        maxCombo: (typeof maxCombo !== 'undefined') ? maxCombo : 0,
        eq: JSON.parse(JSON.stringify(save.eq)),
        body: save.body,
        savedAt: Date.now()
      };
      saveGhostRecords();
    }
  }

  _endGhostBase(isFall);

  // ゴースト一騎打ちモード or 自己ベスト更新時の追加報酬＆表示反映
  if (gameMode === 'cpu' && isGoalReached) {
    let extraBonus = 0;
    if (ghostIsNewRecord) {
      extraBonus = ghostRecordBonus(goal); // 自己ベスト更新時のみ（100段5,000 / 500段15,000）
    }
    if (extraBonus > 0) {
      earned += extraBonus;
      save.coins += extraBonus;
      persist();
    }
    showCard();
  }
};

const _showCardGhostBase = window.showCard;
window.showCard = function () {
  _showCardGhostBase();

  if (gameMode !== 'cpu' || !cpuCfg) return;
  const goal = getGoal();
  const c = $('card');
  if (!c) return;

  if (state === 'ready' && ghostModeActive) {
    const recText = activeGhostData
      ? `ターゲットタイム：<b>${formatSec(activeGhostData.timeMs)}</b>`
      : 'まだ記録がありません（完走するとゴーストが保存されます）';
    c.innerHTML = `
      <h1>👻 ゴースト対戦</h1>
      <p>コース：<b>${goal}段 タイムアタック</b></p>
      <p>${recText}<br>
         記録更新で <b>🪙 +${cpuCfg.ghostReward} コイン</b>！</p>
      <p>A / D キーでスタート（<b>Qキー</b>でメニュー）</p>
      <button class="btn" onclick="setView('cpu_select')">相手を選び直す</button>
    `;
  } else if (state === 'over') {
    const isWin = !fall && !cpuWon && !ghostWon && score >= goal;
    if (ghostModeActive && !isWin) {
      const reason = ghostWon ? '👻 敗北（過去の自分に負けた…）' : '💀 敗北（スタミナ切れ）';
      c.querySelector('h1').textContent = reason;
    }

    if (ghostLastFinishMs > 0) {
      const badge = ghostIsNewRecord
        ? `<span style="color:#ffd700;font-weight:900">🎊 NEW RECORD!</span>`
        : (ghostRecords[String(goal)] ? `（自己ベスト ${formatSec(ghostRecords[String(goal)].timeMs)}）` : '');
      const p = document.createElement('p');
      p.innerHTML = `⏱ クリアタイム：<b>${formatSec(ghostLastFinishMs)}</b> ${badge}`;
      const btn = c.querySelector('button');
      if (btn) c.insertBefore(p, btn);
      else c.appendChild(p);
    }
  }
};

/* ---------- 3. ゴーストキャラ描画＆進捗バー表示 ---------- */
function drawGhostRunner(g, x, y) {
  if (!activeGhostData) return;

  const origEq = save.eq;
  const origBody = save.body;
  save.eq = activeGhostData.eq || origEq;
  save.body = activeGhostData.body || origBody;

  g.save();
  g.globalAlpha = 0.48;
  g.filter = 'hue-rotate(175deg) brightness(1.35) saturate(1.4)';
  drawChar(g, x, y, ghostFace, ghostHop, 0);
  g.restore();

  save.eq = origEq;
  save.body = origBody;

  // 頭上に「GHOST」バッジ
  g.save();
  g.font = '900 10px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(10, 20, 48, 0.72)';
  g.beginPath();
  g.roundRect(x - 30, y - 66, 60, 15, 7);
  g.fill();
  g.fillStyle = '#a6f0ff';
  g.fillText(`GHOST ${ghostStep}段`, x, y - 55);
  g.restore();
}

const _draw2GhostBase = window.draw2;
window.draw2 = function () {
  const now = performance.now();
  const goal = (typeof getGoal === 'function') ? getGoal() : 100;

  // プレイ開始タイミングの同期
  if (view === 'game' && state === 'play' && !ghostRunStartAt) {
    ghostRunStartAt = now;
  }

  // ゴースト位置の更新
  if (gameMode === 'cpu' && activeGhostData && activeGhostData.times && state === 'play') {
    const elapsed = getGhostElapsed(now);
    const times = activeGhostData.times;

    while (ghostStep + 1 < times.length && times[ghostStep + 1] !== undefined && elapsed >= times[ghostStep + 1]) {
      ghostStep++;
      gen(ghostStep + 60);
      ghostFace = dirs[ghostStep] || 1;
      ghostHop = 1;
    }

    // ゴースト一騎打ちモードでゴーストが先にゴールしたら敗北
    if (ghostModeActive && ghostStep >= goal && score < goal) {
      ghostWon = true;
      end(false);
    }
  }

  if (gameMode === 'cpu' && activeGhostData) {
    ghostX += (cols[ghostStep] * SW - ghostX) * 0.28;
    ghostY += (ghostStep * SH - ghostY) * 0.28;
    ghostHop = Math.max(0, ghostHop - 0.12);
  }

  // ゴースト単独モードの時はダミーCPUを画面外に隠す
  if (ghostModeActive && gameMode === 'cpu') {
    cpuStep = 0;
    cpuX = -99999;
    cpuY = -99999;
  }

  _draw2GhostBase();

  // ゴーストの描画＆進捗ゲージ上の紫マーカー
  if (view === 'game' && gameMode === 'cpu' && activeGhostData) {
    const gx = W / 2 + ghostX - camX;
    const gy = H * 0.62 - (ghostY - camY) - (ghostHop * 14);

    ctx.fillStyle = 'rgba(100, 220, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(gx, H * 0.62 - (ghostY - camY) + 2, 12, 3.5, 0, 0, 7);
    ctx.fill();

    drawGhostRunner(ctx, gx, gy);

    // 上部レースゲージにゴースト位置マーカー（紫）を追加描画
    const bw = Math.min(W - 32, 320);
    const bx = (W - bw) / 2;
    const by = 86;
    const gRatio = Math.min(1, ghostStep / goal);

    ctx.save();
    ctx.fillStyle = '#c58aff';
    ctx.strokeStyle = '#120828';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx + bw * gRatio, by + 5, 5.5, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 右下に経過タイムを小さく表示（CPU対戦中）
  if (view === 'game' && gameMode === 'cpu' && (state === 'play' || state === 'paused')) {
    const elapsed = getGhostElapsed(now);
    ctx.save();
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 3;
    const timeLabel = `⏱ ${formatSec(elapsed)}`;
    ctx.strokeText(timeLabel, W - 18, 148);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(timeLabel, W - 18, 148);
    ctx.restore();
  }
};
