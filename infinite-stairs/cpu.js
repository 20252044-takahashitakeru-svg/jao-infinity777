/* =====================================================
   cpu.js  ―  index.html で extra.js の後ろに読み込む追加ファイル
   ・ロビーの「???（近日公開）」を「CPU対戦」に変更
   ・起動直後のロビー画面にも即座に反映
   ・CPU対戦中にミスすると10段下からやり直し
   ・最凶の下に別枠の超ロングレース（500段決戦）を追加
   ・コンボ色変化（白→青→緑→赤→金→虹）＆ゾーン抽選（50,150,250,350,450で25% / 100,200,300,400で100%）
   ・ゾーン特典：スタミナ無限・ゾーン中登段数×1000コイン・10段毎継続抽選（1回目60%/2回目75%/3回目以降80%）
   ・パチンコ風「ZONE突入」カットイン＆虹色フレーム演出
   ・右上の小さなメニューボタン [Q]（ポーズ：リトライ／ロビーへ戻る）
   ===================================================== */

const CPU_LEVELS = [
  {
    id: 'easy',
    goal: 100,
    name: 'ふつう（見習いランナー）',
    desc: '100段レース／マイペースな相手。まずはここで練習！',
    interval: 270,
    jitter: 140,
    reward: 500,
    eq: { P: 'P1', T: 'T1', H: 'H0', M: 'M1' },
    body: '#4f8cff'
  },
  {
    id: 'hard',
    name: 'つよい（紅蓮の騎士）',
    goal: 100,
    desc: '100段レース／ミスなくテンポよく登ってくる強敵',
    interval: 185,
    jitter: 85,
    reward: 1200,
    eq: { P: 'P4', T: 'T4', H: 'H4', M: 'M4' },
    body: '#ff5a5a'
  },
  {
    id: 'master',
    goal: 100,
    name: '最凶（銀河王）',
    desc: '100段レース／圧倒的スピードで駆け上がる最難関CPU',
    interval: 135,
    jitter: 50,
    reward: 3000,
    eq: { P: 'P6', T: 'T6c', H: 'H6c', M: 'M6b' },
    body: 'rainbow'
  },
  {
    id: 'god',
    goal: 500,
    isSpecial: true,
    name: '🌌 神域（次元超越者・500段決戦）',
    desc: '【特別長距離】500段先取！ゾーン維持が鍵の限界バトル',
    interval: 130,
    jitter: 42,
    reward: 15000,
    eq: { P: 'P6', T: 'T6c', H: 'H6c', M: 'M6b' },
    body: 'rainbow'
  }
];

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

/* ---------- コンボ＆ゾーン用ステート ---------- */
let combo = 0;
let maxCombo = 0;
let lastStepAt = 0;
let isZoneActive = false;
let zoneCount = 0;        // そのプレイ中の何回目のゾーン突入か（1, 2, 3...）
let zoneStepsThis = 0;    // 今回のゾーン中に登った段数（10段毎継続抽選用）
let zoneStepsTotal = 0;   // プレイ全体でゾーン中に登った合計段数（×1000コイン用）
let zoneEnteredAt = 0;
let zoneEndTextAt = 0;
let zoneKeepTextAt = 0;
let afterImages = [];     // ゾーン中の残像履歴

const COMBO_TIMEOUT = 1150; // このミリ秒以内に次を登ればコンボ継続

function getGoal() {
  return (cpuCfg && cpuCfg.goal) ? cpuCfg.goal : 100;
}

function getComboColor(c, now) {
  if (c <= 20) return '#ffffff'; // 1～20：白
  if (c <= 40) return '#4db8ff'; // 21～40：青
  if (c <= 50) return '#4dff88'; // 41～50：緑
  if (c <= 70) return '#ff4d5e'; // 51～70：赤
  if (c <= 99) return '#ffd700'; // 71～99：金
  return `hsl(${(now * 0.28) % 360}, 100%, 66%)`; // 100以上：虹色
}

function getZoneKeepRate(count) {
  if (count <= 1) return 0.60; // 1回目：60%継続
  if (count === 2) return 0.75; // 2回目：75%継続
  return 0.80;                  // 3回目以降：80%継続
}

function endZoneOnly(now) {
  if (!isZoneActive) return;
  isZoneActive = false;
  zoneStepsThis = 0;
  afterImages = [];
  if (now) zoneEndTextAt = now;
}

function resetComboState() {
  combo = 0;
  lastStepAt = 0;
  isZoneActive = false;
  zoneStepsThis = 0;
  afterImages = [];
}

function enterZone(now) {
  isZoneActive = true;
  zoneCount++;
  zoneStepsThis = 0;
  zoneEnteredAt = now;
  stamina = 100;
  sfx('ssr');
}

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
        <b>⚔️ CPU対戦（レースバトル）</b>
        <span>ライバルと競争！ミスしても10段下から続行</span>
      `;
      disBtn.onclick = () => {
        setView('cpu_select');
      };
    }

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
      <div class="coin">🪙 ${save.coins}　ZONE中：スタミナ無限＆1段ごとに🪙+1000！</div>

      <div class="section-label">対戦相手を選ぶ（100段レース）</div>

      ${CPU_LEVELS.filter(lv => !lv.isSpecial).map(lv => {
        const idx = CPU_LEVELS.indexOf(lv);
        return `
          <button class="mode" style="background:linear-gradient(135deg, rgba(80,140,255,.45), rgba(140,70,240,.45))"
                  onclick="startCpuMatch(${idx})">
            <b>${lv.name}</b>
            <span>${lv.desc} ／ 報酬 🪙+${lv.reward}</span>
          </button>
        `;
      }).join('')}

      <div class="section-label" style="margin-top:8px;color:#ffd86b">★ EXロングステージ（500段レース）</div>

      ${CPU_LEVELS.filter(lv => lv.isSpecial).map(lv => {
        const idx = CPU_LEVELS.indexOf(lv);
        return `
          <button class="mode" style="background:linear-gradient(135deg, rgba(255,120,50,.55), rgba(190,40,255,.55));border:1px solid rgba(255,220,100,.75)"
                  onclick="startCpuMatch(${idx})">
            <b>${lv.name}</b>
            <span>${lv.desc} ／ 報酬 🪙+${lv.reward}</span>
          </button>
        `;
      }).join('')}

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

  maxCombo = 0;
  zoneCount = 0;
  zoneStepsTotal = 0;
  zoneEnteredAt = 0;
  zoneEndTextAt = 0;
  zoneKeepTextAt = 0;
  resetComboState();
};

const _showCardCpuBase = window.showCard;
window.showCard = function () {
  if (gameMode !== 'cpu') {
    _showCardCpuBase();
    return;
  }

  const goal = getGoal();
  const c = $('card');
  const ov = $('ov');
  ov.style.display = 'flex';

  if (state === 'ready') {
    c.innerHTML = `
      <h1>⚔️ CPU対戦</h1>
      <p>対戦相手：<b>${cpuCfg.name}</b></p>
      <p>先に <b>${goal}段</b> に到達した方が勝利！<br>
         ZONE中は <b>スタミナ無限＆登った段数×🪙1000</b><br>
         勝利報酬：<b>🪙 +${cpuCfg.reward} コイン</b></p>
      <p>A / D キーでスタート（<b>Qキー</b>でメニュー）</p>
      <button class="btn" onclick="setView('cpu_select')">相手を選び直す</button>
    `;
  } else {
    const isWin = !fall && !cpuWon && score >= goal;
    const reason = isWin
      ? '🏆 勝利！！'
      : cpuWon
        ? '💀 敗北（CPUが先にゴール）'
        : '💀 敗北（スタミナ切れ）';
    const zoneBonus = zoneStepsTotal * 1000;

    c.innerHTML = `
      <h1>${reason}</h1>
      <div class="big">${score}段 vs ${cpuStep}段</div>
      <p>最大コンボ：<b>${maxCombo} COMBO</b> ／ ZONE登段：<b>${zoneStepsTotal}段</b></p>
      <p>🪙 +${earned} コイン獲得${zoneBonus > 0 ? `（ZONE報酬 🪙+${zoneBonus}含む）` : ''}</p>
      <p>A / D キー、Space で再戦</p>
      <button class="btn" onclick="setView('lobby')">ロビーへ戻る</button>
    `;
  }
};

const _endCpuBase = window.end;
window.end = function (isFall) {
  const zoneBonus = zoneStepsTotal * 1000;

  if (gameMode !== 'cpu') {
    _endCpuBase(isFall);
    // 通常モードでもゾーン中に登った階段×1000コインを加算
    if (zoneBonus > 0) {
      earned += zoneBonus;
      save.coins += zoneBonus;
      persist();
      const cardEl = $('card');
      if (cardEl) {
        const p = document.createElement('p');
        p.innerHTML = `🌈 ZONEボーナス：<b>${zoneStepsTotal}段 × 1000 = 🪙 +${zoneBonus} コイン</b>`;
        cardEl.insertBefore(p, cardEl.querySelector('button'));
      }
    }
    return;
  }

  const goal = getGoal();
  state = 'over';
  fall = isFall;
  overAt = performance.now();
  bgmStop();

  const isWin = !isFall && !cpuWon && score >= goal;
  sfx(isWin ? 'ssr' : isFall ? 'miss' : 'tired');

  const baseEarned = isWin ? cpuCfg.reward + score : Math.floor(score / 2);
  earned = baseEarned + zoneBonus;
  save.coins += earned;
  persist();
  if (earned > 0) sfx('coin');

  showCard();
};

function handleComboOnStep(now) {
  if (lastStepAt && (now - lastStepAt) <= COMBO_TIMEOUT) {
    combo++;
  } else {
    combo = 1;
    resetComboState();
    combo = 1;
  }
  lastStepAt = now;
  if (combo > maxCombo) maxCombo = combo;

  // ゾーン中の処理：登段カウント＆10段ごとの継続抽選
  if (isZoneActive) {
    zoneStepsThis++;
    zoneStepsTotal++;
    stamina = 100; // ゾーン中はスタミナ無限

    afterImages.push({
      x: px,
      y: py,
      face: face,
      at: now,
      hue: (combo * 18) % 360
    });
    if (afterImages.length > 8) afterImages.shift();

    // 10段登るごとにゾーン継続抽選（1回目60% / 2回目75% / 3回目以降80%）
    if (zoneStepsThis % 10 === 0) {
      const keepRate = getZoneKeepRate(zoneCount);
      if (Math.random() < keepRate) {
        zoneKeepTextAt = now;
        sfx('stage');
      } else {
        endZoneOnly(now);
      }
    }
  }

  // ゾーン突入抽選（すでにゾーン中でなければ判定）
  if (!isZoneActive) {
    const is25Chance = (combo === 50 || combo === 150 || combo === 250 || combo === 350 || combo === 450);
    const is100Chance = (combo === 100 || combo === 200 || combo === 300 || combo === 400);

    if (is25Chance && Math.random() < 0.25) {
      enterZone(now);
    } else if (is100Chance) {
      enterZone(now);
    }
  }
}

const _pressCpuBase = window.press;
window.press = function (d) {
  if (isPaused) return;
  const now = performance.now();

  // CPU対戦のプレイ中：踏み外しても10段下から続行
  if (view === 'game' && gameMode === 'cpu' && state === 'play') {
    const goal = getGoal();
    face = d;

    if (dirs[step + 1] === d) {
      step++;
      score = step;
      handleComboOnStep(now);

      stamina = isZoneActive ? 100 : Math.min(100, stamina + 7);
      hop = 1;

      sfx('climb', step);
      if (stg(score) !== stg(score - 1)) sfx('stage');

      gen(step + 60);
      $('score').innerHTML = score + '<small>段</small>';
      lblUpdate();

      if (score >= goal) {
        cpuWon = false;
        end(false);
      }
    } else {
      // ミス：コンボ＆ゾーンリセットして10段下へ
      resetComboState();
      step = Math.max(0, step - 10);
      score = step;
      hop = 1;
      penaltyTextAt = now;

      sfx('miss');
      $('score').innerHTML = score + '<small>段</small>';
      lblUpdate();
    }
    return;
  }

  // 通常モードでも成功時にコンボ＆ゾーンをカウント
  if (view === 'game' && gameMode === 'normal' && state === 'play') {
    if (dirs[step + 1] === d) {
      handleComboOnStep(now);
    } else {
      resetComboState();
    }
  }

  _pressCpuBase(d);

  // ゾーン中は通常モードでもスタミナ無限を維持
  if (view === 'game' && state === 'play' && isZoneActive) {
    stamina = 100;
  }
};

/* ---------- 3. パチンコ風カットイン＆虹色フレーム・コンボ描画 ---------- */
function drawRainbowFrame(g, now) {
  const hue = (now * 0.25) % 360;
  const border = 10;

  g.save();

  // 外周の虹色グラデーション枠（四辺を囲む極太レインボーフレーム）
  const grad = g.createLinearGradient(0, 0, W, H);
  for (let i = 0; i <= 6; i++) {
    grad.addColorStop(i / 6, `hsl(${(hue + i * 60) % 360}, 100%, 58%)`);
  }

  g.strokeStyle = grad;
  g.lineWidth = border * 2;
  g.strokeRect(0, 0, W, H);

  // 内側への虹色発光グロー
  const innerGrad = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.72);
  innerGrad.addColorStop(0, 'rgba(0,0,0,0)');
  innerGrad.addColorStop(1, `hsla(${(hue + 120) % 360}, 100%, 55%, 0.24)`);
  g.fillStyle = innerGrad;
  g.fillRect(0, 0, W, H);

  // スピード線（画面左右端）
  g.strokeStyle = `hsla(${(hue + 60) % 360}, 100%, 78%, 0.38)`;
  g.lineWidth = 2.2;
  for (let i = 0; i < 12; i++) {
    const lx = (i % 2 === 0) ? (14 + (i * 7) % 34) : (W - 14 - (i * 7) % 34);
    const ly = ((now * 1.05 + i * 97) % (H + 120)) - 60;
    g.beginPath();
    g.moveTo(lx, ly);
    g.lineTo(lx, ly + 52);
    g.stroke();
  }

  g.restore();
}

function drawPachinkoCutIn(g, now, elapsed) {
  const DURATION = 1100;
  const t = elapsed / DURATION;
  const hue = (now * 0.6) % 360;

  let alpha = 1;
  let scale = 1;
  if (t < 0.14) {
    const p = t / 0.14;
    alpha = p;
    scale = 2.1 - 1.1 * (1 - Math.pow(1 - p, 3));
  } else if (t > 0.78) {
    alpha = Math.max(0, 1 - (t - 0.78) / 0.22);
    scale = 1 + (t - 0.78) * 0.35;
  }

  g.save();
  g.globalAlpha = alpha;

  // 1. 突入直後の白〜虹フラッシュ
  if (t < 0.18) {
    g.fillStyle = `hsla(${hue}, 100%, 88%, ${(1 - t / 0.18) * 0.65})`;
    g.fillRect(0, 0, W, H);
  }

  const cy = H * 0.36;

  // 2. 回転する集中線サンバースト
  g.save();
  g.translate(W / 2, cy);
  g.rotate(now * 0.004);
  const rays = 24;
  for (let i = 0; i < rays; i++) {
    const a1 = (i / rays) * Math.PI * 2;
    const a2 = a1 + (Math.PI / rays) * 0.55;
    g.fillStyle = i % 2 === 0
      ? `hsla(${(hue + i * 15) % 360}, 100%, 62%, 0.28)`
      : 'rgba(255, 235, 110, 0.22)';
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, Math.max(W, H) * 0.85, a1, a2);
    g.closePath();
    g.fill();
  }
  g.restore();

  // 3. 斜めに切り裂くパチンコ風カットイン帯
  g.save();
  g.translate(W / 2, cy);
  g.rotate(-0.07);

  const bandH = 92;
  const bandW = W * 1.3;

  const bgGrad = g.createLinearGradient(-bandW / 2, -bandH / 2, bandW / 2, bandH / 2);
  bgGrad.addColorStop(0, 'rgba(10, 8, 28, 0.94)');
  bgGrad.addColorStop(0.5, 'rgba(28, 12, 52, 0.96)');
  bgGrad.addColorStop(1, 'rgba(10, 8, 28, 0.94)');
  g.fillStyle = bgGrad;
  g.fillRect(-bandW / 2, -bandH / 2, bandW, bandH);

  const lineGrad = g.createLinearGradient(-W / 2, 0, W / 2, 0);
  for (let i = 0; i <= 6; i++) {
    lineGrad.addColorStop(i / 6, `hsl(${(hue + i * 60) % 360}, 100%, 60%)`);
  }
  g.fillStyle = lineGrad;
  g.fillRect(-bandW / 2, -bandH / 2 - 5, bandW, 6);
  g.fillRect(-bandW / 2, bandH / 2 - 1, bandW, 6);

  // 帯の中を走る光のフラッシュ（シマー）
  const shimmerX = -W * 0.7 + t * W * 1.6;
  const shimGrad = g.createLinearGradient(shimmerX - 40, 0, shimmerX + 40, 0);
  shimGrad.addColorStop(0, 'rgba(255,255,255,0)');
  shimGrad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  shimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = shimGrad;
  g.fillRect(-bandW / 2, -bandH / 2, bandW, bandH);

  // 4. 極太「ZONE突入」メインロゴ
  g.scale(scale, scale);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const keepPct = Math.round(getZoneKeepRate(zoneCount) * 100);
  g.font = '900 13px system-ui, sans-serif';
  g.fillStyle = '#7cf3ff';
  g.fillText(`★ ${zoneCount}回目突入（継続率 ${keepPct}%）★`, 0, -28);

  g.font = '900 42px system-ui, sans-serif';

  g.lineWidth = 10;
  g.strokeStyle = '#090414';
  g.strokeText('ZONE突入', 0, 6);

  g.lineWidth = 5;
  g.strokeStyle = lineGrad;
  g.strokeText('ZONE突入', 0, 6);

  const textGrad = g.createLinearGradient(0, -18, 0, 26);
  textGrad.addColorStop(0, '#ffffff');
  textGrad.addColorStop(0.45, '#ffe84d');
  textGrad.addColorStop(1, '#ff7b00');
  g.fillStyle = textGrad;
  g.fillText('ZONE突入', 0, 6);

  g.restore();
  g.restore();
}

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

  g.save();
  g.font = '800 11px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,0.65)';
  g.beginPath();
  g.roundRect(x - 26, y - 66, 52, 16, 8);
  g.fill();
  g.fillStyle = '#7cf3ff';
  g.fillText('CPU ' + cpuStep + '段', x, y - 54);
  g.restore();
}

const _draw2CpuBase = window.draw2;
window.draw2 = function () {
  const now = performance.now();
  const goal = getGoal();

  // 一定時間入力が止まったらコンボ＆ゾーン切れ
  if (state === 'play' && combo > 0 && lastStepAt && (now - lastStepAt) > COMBO_TIMEOUT) {
    resetComboState();
  }

  // ゾーン中は毎フレームスタミナを100%に固定（スタミナ無限）
  if (state === 'play' && isZoneActive) {
    stamina = 100;
  }

  if (gameMode === 'cpu' && state === 'play') {
    if (!cpuNextAt) {
      cpuNextAt = now + cpuCfg.interval;
    }
    if (now >= cpuNextAt) {
      gen(cpuStep + 60);
      cpuStep++;
      cpuFace = dirs[cpuStep] || 1;
      cpuHop = 1;

      if (cpuStep >= goal) {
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

  const inZone = state === 'play' && isZoneActive;

  // --- ゾーン中の虹色フレーム＆残像演出 ---
  if (inZone) {
    drawRainbowFrame(ctx, now);

    // プレイヤーの虹色残像を描画
    afterImages = afterImages.filter(img => now - img.at < 260);
    for (const img of afterImages) {
      const age = (now - img.at) / 260;
      const ax = W / 2 + img.x - camX;
      const ay = H * 0.62 - (img.y - camY);
      ctx.save();
      ctx.globalAlpha = (1 - age) * 0.45;
      ctx.filter = `hue-rotate(${img.hue}deg) brightness(1.4)`;
      drawChar(ctx, ax, ay, img.face, 0, 0);
      ctx.restore();
    }
  }

  // --- コンボカウンター＆ゾーン報酬表示 ---
  if (view === 'game' && state === 'play' && combo >= 1) {
    const scale = 1 + Math.max(0, 1 - (now - lastStepAt) / 180) * 0.22;
    const comboColor = getComboColor(combo, now);

    ctx.save();
    ctx.translate(22, 132);
    ctx.scale(scale, scale);
    ctx.textAlign = 'left';

    ctx.font = '900 24px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.78)';
    ctx.lineWidth = 4;
    const comboLabel = `${combo} COMBO!`;
    ctx.strokeText(comboLabel, 0, 0);
    ctx.fillStyle = comboColor;
    ctx.fillText(comboLabel, 0, 0);

    if (inZone) {
      const keepPct = Math.round(getZoneKeepRate(zoneCount) * 100);
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.strokeText(`🌈 ZONE中（継続${keepPct}%・スタミナ∞）`, 0, 18);
      ctx.fillStyle = `hsl(${(now * 0.35) % 360}, 100%, 72%)`;
      ctx.fillText(`🌈 ZONE中（継続${keepPct}%・スタミナ∞）`, 0, 18);

      ctx.strokeText(`🪙 +${zoneStepsTotal * 1000} コイン加算中`, 0, 35);
      ctx.fillStyle = '#ffe866';
      ctx.fillText(`🪙 +${zoneStepsTotal * 1000} コイン加算中`, 0, 35);
    }
    ctx.restore();
  }

  // --- 10段ごとのゾーン継続成功ポップアップ ---
  if (zoneKeepTextAt && (now - zoneKeepTextAt) < 850) {
    const t = (now - zoneKeepTextAt) / 850;
    const pxScreen = W / 2 + px - camX;
    const pyScreen = H * 0.62 - (py - camY) - 68 - t * 26;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0a0824';
    ctx.lineWidth = 4;
    ctx.strokeText('🔥 ZONE 継続！！', pxScreen, pyScreen);
    ctx.fillStyle = '#ffea54';
    ctx.fillText('🔥 ZONE 継続！！', pxScreen, pyScreen);
    ctx.restore();
  }

  // --- ゾーン終了ポップアップ ---
  if (zoneEndTextAt && (now - zoneEndTextAt) < 950) {
    const t = (now - zoneEndTextAt) / 950;
    const pxScreen = W / 2 + px - camX;
    const pyScreen = H * 0.62 - (py - camY) - 68 - t * 26;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 4;
    ctx.strokeText('ZONE 終了', pxScreen, pyScreen);
    ctx.fillStyle = '#cfd8dc';
    ctx.fillText('ZONE 終了', pxScreen, pyScreen);
    ctx.restore();
  }

  // --- パチンコ風「ZONE突入」カットイン ---
  if (zoneEnteredAt && (now - zoneEnteredAt) < 1100) {
    drawPachinkoCutIn(ctx, now, now - zoneEnteredAt);
  }

  // --- CPU対戦キャラ＆進捗ゲージ ---
  if (gameMode === 'cpu') {
    const cx = W / 2 + cpuX - camX;
    const cy = H * 0.62 - (cpuY - camY) - (cpuHop * 14);

    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.62 - (cpuY - camY) + 2, 12, 3.5, 0, 0, 7);
    ctx.fill();

    drawCpuChar(ctx, cx, cy);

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

    // 画面上部にレース進捗ゲージ（自分 vs CPU）
    const bw = Math.min(W - 32, 320);
    const bx = (W - bw) / 2;
    const by = 86;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 10, 5);
    ctx.fill();

    const pRatio = Math.min(1, score / goal);
    const cRatio = Math.min(1, cpuStep / goal);

    ctx.fillStyle = inZone ? '#ffea54' : '#ff9838';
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

/* ---------- 4. 右上の小さなポーズメニュー（リトライ / ロビーへ戻る） ---------- */
let isPaused = false;
let pausedPrevState = 'play';
let pauseBtn = null;
let pauseModal = null;

function keyBadge(label) {
  return `<span style="
    display:inline-block;
    margin-left:6px;
    padding:1px 6px;
    font-size:11px;
    font-weight:900;
    letter-spacing:0;
    border-radius:5px;
    background:rgba(255,255,255,.22);
    border:1px solid rgba(255,255,255,.45);
    vertical-align:middle;
  ">${label}</span>`;
}

function setupPauseUI() {
  if (pauseBtn) return;

  pauseBtn = document.createElement('button');
  pauseBtn.id = 'pauseBtn';
  pauseBtn.innerHTML = `⏸ メニュー ${keyBadge('Q')}`;
  pauseBtn.style.cssText = `
    position: absolute;
    top: 94px;
    right: 16px;
    z-index: 9;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 800;
    color: #fff;
    background: rgba(0,0,0,.42);
    border: 1px solid rgba(255,255,255,.5);
    border-radius: 999px;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0,0,0,.28);
  `;
  pauseBtn.onclick = () => {
    if (isPaused) resumeGame();
    else openPauseMenu();
  };

  pauseModal = document.createElement('div');
  pauseModal.id = 'pauseModal';
  pauseModal.style.cssText = `
    position: absolute;
    inset: 0;
    z-index: 15;
    display: none;
    align-items: center;
    justify-content: center;
    padding-bottom: 60px;
    background: rgba(10,10,32,.6);
    backdrop-filter: blur(5px);
    -webkit-backdrop-filter: blur(5px);
  `;
  pauseModal.innerHTML = `
    <div style="
      width: min(84%, 310px);
      padding: 24px 22px;
      text-align: center;
      background: var(--panel);
      color: var(--fg);
      border: 1px solid rgba(255,255,255,.55);
      border-radius: 22px;
      box-shadow: 0 8px 28px rgba(0,0,0,.38);
      display: flex;
      flex-direction: column;
      gap: 10px;
    ">
      <h2 style="margin:0 0 2px;font-size:22px;letter-spacing:.1em">一時停止</h2>
      <div style="font-size:12px;opacity:.8;margin-bottom:2px">キーボード操作でも選択できます</div>
      <button id="pmResume" class="btn" style="background:rgba(70,180,110,.35);color:var(--fg)">
        ▶ ゲームに戻る ${keyBadge('Q')}
      </button>
      <button id="pmRetry" class="btn" style="background:rgba(255,160,60,.35);color:var(--fg)">
        🔄 最初からリトライ ${keyBadge('R')}
      </button>
      <button id="pmLobby" class="btn" style="background:rgba(128,128,128,.25);color:var(--fg)">
        🏠 ロビーへ戻る ${keyBadge('Enter')}
      </button>
    </div>
  `;

  const app = document.getElementById('app');
  app.appendChild(pauseBtn);
  app.appendChild(pauseModal);

  document.getElementById('pmResume').onclick = () => resumeGame();
  document.getElementById('pmRetry').onclick = () => {
    closePauseMenu();
    reset();
  };
  document.getElementById('pmLobby').onclick = () => {
    closePauseMenu();
    setView('lobby');
  };
}

function openPauseMenu() {
  if (view !== 'game' || isPaused) return;
  setupPauseUI();
  isPaused = true;
  pausedPrevState = state;

  if (state === 'play' || state === 'count') {
    cdTimer.forEach(clearTimeout);
    cdTimer = [];
    $('cd').style.display = 'none';
    state = 'paused';
    bgmStop();
  }
  pauseModal.style.display = 'flex';
}

function resumeGame() {
  if (!isPaused) return;
  isPaused = false;
  pauseModal.style.display = 'none';

  if (state === 'paused') {
    if (pausedPrevState === 'count') {
      startCount();
    } else {
      state = 'play';
      cpuNextAt = 0;
      lastStepAt = performance.now();
      bgmStart();
    }
  }
}

function closePauseMenu() {
  isPaused = false;
  if (pauseModal) pauseModal.style.display = 'none';
}

function updatePauseBtnVisibility() {
  setupPauseUI();
  pauseBtn.style.display = view === 'game' ? 'block' : 'none';
  pauseBtn.style.top = (gameMode === 'cpu') ? '104px' : '94px';
}

const _setViewPauseBase = window.setView;
window.setView = function (v) {
  closePauseMenu();
  _setViewPauseBase(v);
  updatePauseBtnVisibility();
};

const _resetPauseBase = window.reset;
window.reset = function () {
  closePauseMenu();
  _resetPauseBase();
  updatePauseBtnVisibility();
};

addEventListener('keydown', e => {
  if (e.repeat) return;
  if (view !== 'game') return;

  const k = e.key.toLowerCase();

  if (e.key === 'Escape' || k === 'q') {
    e.preventDefault();
    sfx('click');
    if (isPaused) resumeGame();
    else openPauseMenu();
    return;
  }

  if (isPaused) {
    if (k === 'r') {
      e.preventDefault();
      sfx('click');
      closePauseMenu();
      reset();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      sfx('click');
      closePauseMenu();
      setView('lobby');
    }
  }
});

// 起動直後のロビー画面にも即座にCPU対戦ボタンを反映させる
updatePauseBtnVisibility();
if (view === 'lobby') render();
