(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const startOverlay = document.getElementById('startOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const hud = document.getElementById('hud');
  const startBtn = document.getElementById('startBtn');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');

  const stageDisplay = document.getElementById('stageDisplay');
  const scoreDisplay = document.getElementById('scoreDisplay');
  const coinDisplay = document.getElementById('coinDisplay');
  const finalStats = document.getElementById('finalStats');
  const powerupBarContainer = document.getElementById('powerupBarContainer');
  const powerupLabel = document.getElementById('powerupLabel');
  const powerupFill = document.getElementById('powerupFill');

  const W = canvas.width;
  const H = canvas.height;
  const FLOOR_Y = 398;
  const CEIL_Y = 66;

  // Audio synthesizer (Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  function playTone(freq, type = 'sine', dur = 0.12, vol = 0.12, slideTo = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  // Stage themes (shifting canal/tunnel environments)
  const STAGES = [
    { name: 'Cervical Canal', bgTop: '#241322', bgBot: '#462135', wall: '#5e2c45', wallLight: '#7c3f5b', arch: 'rgba(255,190,210,0.06)' },
    { name: 'Uterine Passage', bgTop: '#2b101e', bgBot: '#591f31', wall: '#70273e', wallLight: '#963b57', arch: 'rgba(255,150,180,0.07)' },
    { name: 'Deep Tunnel', bgTop: '#161124', bgBot: '#321c3e', wall: '#462557', wallLight: '#63377a', arch: 'rgba(200,160,255,0.07)' }
  ];

  // Game state
  let running = false;
  let frame = 0;
  let speed = 5.6;
  let score = 0;
  let coins = 0;
  let stageIndex = 0;
  let screenShake = 0;

  // Player (white cell with procedural sine-wave tail + squash/stretch)
  const player = {
    x: 170,
    y: FLOOR_Y - 30,
    vy: 0,
    gravity: 0.58,
    jumpForce: -11.4,
    jumps: 0,
    maxJumps: 2,
    baseRadius: 15,
    scale: 1,
    targetScale: 1,
    squashX: 1,
    squashY: 1,
    powerup: null, // 'giant' | 'tiny' | 'ghost'
    powerTimer: 0,
    powerMaxTimer: 0
  };

  let obstacles = [];
  let coinsList = [];
  let mysteryBlocks = [];
  let particles = [];
  let burstPopups = [];
  let spawnTimer = 0;
  let coinTimer = 0;
  let blockTimer = 0;

  function resetGame() {
    frame = 0;
    speed = 5.6;
    score = 0;
    coins = 0;
    stageIndex = 0;
    screenShake = 0;

    player.y = FLOOR_Y - 30;
    player.vy = 0;
    player.jumps = 0;
    player.scale = 1;
    player.targetScale = 1;
    player.squashX = 1;
    player.squashY = 1;
    player.powerup = null;
    player.powerTimer = 0;
    player.powerMaxTimer = 0;

    obstacles = [];
    coinsList = [];
    mysteryBlocks = [];
    particles = [];
    burstPopups = [];
    spawnTimer = 55;
    coinTimer = 35;
    blockTimer = 140;

    updateHUD();
  }

  function updateHUD() {
    stageDisplay.textContent = stageIndex + 1;
    scoreDisplay.textContent = Math.floor(score);
    coinDisplay.textContent = coins;

    if (player.powerup && player.powerTimer > 0) {
      powerupBarContainer.classList.remove('hidden');
      const pct = Math.max(0, (player.powerTimer / player.powerMaxTimer) * 100);
      powerupFill.style.width = `${pct}%`;
      if (player.powerup === 'giant') {
        powerupLabel.textContent = 'RED MUSHROOM • GIANT';
        powerupLabel.style.color = '#ff6b6b';
        powerupFill.style.background = '#ff5252';
      } else if (player.powerup === 'tiny') {
        powerupLabel.textContent = 'BLUE MUSHROOM • TINY';
        powerupLabel.style.color = '#64b5f6';
        powerupFill.style.background = '#42a5f5';
      } else if (player.powerup === 'ghost') {
        powerupLabel.textContent = 'GOLDEN STAR • GHOST';
        powerupLabel.style.color = '#ffd54f';
        powerupFill.style.background = '#ffca28';
      }
    } else {
      powerupBarContainer.classList.add('hidden');
    }
  }

  function jump() {
    if (!running) return;
    if (player.jumps < player.maxJumps) {
      player.vy = player.jumpForce * (player.powerup === 'tiny' ? 0.92 : 1);
      player.jumps++;
      player.squashX = 0.82;
      player.squashY = 1.24;
      playTone(player.jumps === 1 ? 300 : 440, 'triangle', 0.14, 0.1, player.jumps === 1 ? 520 : 680);
      spawnBurst(player.x - 10, player.y + 10 * player.scale, '#ffffff', 6);
    }
  }

  function spawnBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4.5;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 3.5,
        color,
        life: 24 + Math.random() * 18,
        maxLife: 42
      });
    }
  }

  function activatePowerup(type) {
    player.powerup = type;
    if (type === 'giant') {
      player.powerMaxTimer = 420; // ~7s at 60fps
      player.targetScale = 2.05;
      burstPopups.push({ x: player.x + 20, y: player.y - 30, text: 'GIANT MODE!', color: '#ff6b6b', life: 60 });
      playTone(220, 'sawtooth', 0.25, 0.12, 660);
    } else if (type === 'tiny') {
      player.powerMaxTimer = 420;
      player.targetScale = 0.52;
      burstPopups.push({ x: player.x + 20, y: player.y - 20, text: 'TINY MODE!', color: '#64b5f6', life: 60 });
      playTone(640, 'sine', 0.22, 0.12, 260);
    } else if (type === 'ghost') {
      player.powerMaxTimer = 390;
      player.targetScale = 1.05;
      burstPopups.push({ x: player.x + 20, y: player.y - 25, text: 'GHOST INVINCIBLE!', color: '#ffd54f', life: 60 });
      playTone(520, 'triangle', 0.18, 0.14, 880);
    }
    player.powerTimer = player.powerMaxTimer;
  }

  function triggerGameOver() {
    running = false;
    playTone(180, 'sawtooth', 0.35, 0.15, 65);
    hud.classList.add('hidden');
    finalStats.textContent = `Score: ${Math.floor(score)}  |  Orbs: ${coins}  |  Stage: ${stageIndex + 1}`;
    gameOverOverlay.classList.remove('hidden');
  }

  function spawnObstacle() {
    const isPipe = Math.random() > 0.45;
    if (isPipe) {
      const h = 58 + Math.random() * 68;
      obstacles.push({
        kind: 'pipe',
        x: W + 40,
        y: FLOOR_Y - h,
        w: 48,
        h,
        destroyed: false
      });
    } else {
      obstacles.push({
        kind: 'goomba',
        x: W + 40,
        y: FLOOR_Y - 34,
        w: 36,
        h: 34,
        phase: Math.random() * Math.PI * 2,
        destroyed: false
      });
    }
  }

  function spawnMysteryBlock() {
    const types = ['giant', 'tiny', 'ghost'];
    const reward = types[Math.floor(Math.random() * types.length)];
    mysteryBlocks.push({
      x: W + 40,
      y: FLOOR_Y - 38,
      w: 38,
      h: 38,
      reward,
      hit: false
    });
  }

  function spawnCoinArc() {
    const baseY = FLOOR_Y - 75 - Math.random() * 95;
    const count = 4;
    for (let i = 0; i < count; i++) {
      coinsList.push({
        x: W + 40 + i * 38,
        y: baseY - Math.sin((i / (count - 1)) * Math.PI) * 32,
        r: 9,
        collected: false
      });
    }
  }

  function rectCircleCollide(rx, ry, rw, rh, cx, cy, cr) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function update() {
    frame++;
    speed = Math.min(10.5, 5.6 + score * 0.0022);
    score += speed * 0.08;

    const newStage = Math.floor(score / 450) % STAGES.length;
    if (newStage !== stageIndex) stageIndex = newStage;

    // Power-up timer & smooth scaling
    if (player.powerTimer > 0) {
      player.powerTimer--;
      if (player.powerTimer === 0) {
        player.powerup = null;
        player.targetScale = 1;
      }
    }
    player.scale += (player.targetScale - player.scale) * 0.14;
    player.squashX += (1 - player.squashX) * 0.18;
    player.squashY += (1 - player.squashY) * 0.18;

    // Physics
    player.vy += player.gravity;
    player.y += player.vy;
    const effR = player.baseRadius * player.scale;

    if (player.y + effR >= FLOOR_Y) {
      if (player.vy > 3) {
        player.squashX = 1.22;
        player.squashY = 0.8;
      }
      player.y = FLOOR_Y - effR;
      player.vy = 0;
      player.jumps = 0;
    }
    if (player.y - effR < CEIL_Y) {
      player.y = CEIL_Y + effR;
      player.vy = Math.max(0, player.vy);
    }

    // Subtle secondary trail particles
    if (frame % 3 === 0) {
      particles.push({
        x: player.x - effR * 2.2,
        y: player.y + (Math.random() - 0.5) * 10 * player.scale,
        vx: -speed * 0.45,
        vy: (Math.random() - 0.5) * 0.8,
        r: 2 + Math.random() * 2.2 * player.scale,
        color: player.powerup === 'ghost' ? 'rgba(255,213,79,0.55)' : 'rgba(255,255,255,0.35)',
        life: 18,
        maxLife: 18
      });
    }

    // Spawners
    if (--spawnTimer <= 0) {
      spawnObstacle();
      spawnTimer = Math.max(52, 105 - speed * 4) + Math.random() * 35;
    }
    if (--coinTimer <= 0) {
      spawnCoinArc();
      coinTimer = 95 + Math.random() * 60;
    }
    if (--blockTimer <= 0) {
      spawnMysteryBlock();
      blockTimer = 260 + Math.random() * 140;
    }

    // Obstacles
    for (const o of obstacles) {
      o.x -= speed;
      if (o.destroyed) continue;
      if (rectCircleCollide(o.x, o.y, o.w, o.h, player.x, player.y, effR * 0.88)) {
        if (player.powerup === 'giant') {
          o.destroyed = true;
          screenShake = 10;
          score += 35;
          spawnBurst(o.x + o.w / 2, o.y + o.h / 2, o.kind === 'pipe' ? '#66bb6a' : '#ff8a65', 16);
          burstPopups.push({ x: o.x, y: o.y, text: 'SMASH +35', color: '#ff6b6b', life: 36 });
          playTone(130, 'square', 0.14, 0.12, 55);
        } else if (player.powerup === 'ghost') {
          // Pass straight through
        } else {
          triggerGameOver();
          return;
        }
      }
    }
    obstacles = obstacles.filter(o => o.x + o.w > -40 && !o.destroyed);

    // Mystery Blocks on the floor
    for (const b of mysteryBlocks) {
      b.x -= speed;
      if (!b.hit && rectCircleCollide(b.x, b.y, b.w, b.h, player.x, player.y, effR + 2)) {
        b.hit = true;
        spawnBurst(
          b.x + b.w / 2,
          b.y + b.h / 2,
          b.reward === 'giant' ? '#ff5252' : b.reward === 'tiny' ? '#42a5f5' : '#ffd54f',
          18
        );
        activatePowerup(b.reward);
      }
    }
    mysteryBlocks = mysteryBlocks.filter(b => b.x + b.w > -40 && !b.hit);

    // Coins / Orbs
    for (const c of coinsList) {
      c.x -= speed;
      const dx = player.x - c.x;
      const dy = player.y - c.y;
      if (!c.collected && dx * dx + dy * dy < (effR + c.r) * (effR + c.r)) {
        c.collected = true;
        coins++;
        score += 15;
        playTone(740, 'sine', 0.09, 0.08, 1080);
        spawnBurst(c.x, c.y, '#ffe082', 6);
      }
    }
    coinsList = coinsList.filter(c => c.x > -30 && !c.collected);

    // Particles
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.life--;
    }
    particles = particles.filter(p => p.life > 0);

    // Popups
    for (const pop of burstPopups) {
      pop.y -= 1.1;
      pop.life--;
    }
    burstPopups = burstPopups.filter(pop => pop.life > 0);

    if (screenShake > 0) screenShake *= 0.85;
    updateHUD();
  }

  function drawBackground() {
    const theme = STAGES[stageIndex];
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Parallax organic tunnel arches for depth
    const archSpacing = 140;
    const offset = (frame * speed * 0.45) % archSpacing;
    ctx.fillStyle = theme.arch;
    for (let x = -offset; x < W + archSpacing; x += archSpacing) {
      ctx.beginPath();
      ctx.ellipse(x, CEIL_Y, 46, 260, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ceiling & floor biological tunnel walls
    ctx.fillStyle = theme.wall;
    ctx.fillRect(0, 0, W, CEIL_Y);
    ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);

    ctx.fillStyle = theme.wallLight;
    ctx.fillRect(0, CEIL_Y - 10, W, 10);
    ctx.fillRect(0, FLOOR_Y, W, 10);
  }

  function drawSperm() {
    const s = player.scale;
    const r = player.baseRadius * s;
    const isGhost = player.powerup === 'ghost';

    ctx.save();
    ctx.translate(player.x, player.y);
    if (isGhost) ctx.globalAlpha = 0.6 + Math.sin(frame * 0.25) * 0.2;

    // Procedural sine-wave tail whip
    const segments = 14;
    const tailLen = 58 * s;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, 0);
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const tx = -r * 0.8 - t * tailLen;
      const amp = (4 + t * 11) * s;
      const ty = Math.sin(frame * 0.34 - t * 6.5) * amp;
      ctx.lineTo(tx, ty);
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, 5.2 * s);
    ctx.strokeStyle = isGhost ? '#ffe082' : '#ffffff';
    ctx.shadowColor = isGhost ? '#ffca28' : 'rgba(255,255,255,0.65)';
    ctx.shadowBlur = 12;
    ctx.stroke();

    // Head with squash & stretch
    ctx.scale(player.squashX, player.squashY);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.18, r * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = isGhost ? '#fff8e1' : '#ffffff';
    ctx.fill();

    // Subtle sheen
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(r * 0.28, -r * 0.26, r * 0.38, r * 0.2, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();

    ctx.restore();
  }

  function drawObstacles() {
    for (const o of obstacles) {
      if (o.kind === 'pipe') {
        ctx.fillStyle = '#2e7d32';
        ctx.fillRect(o.x, o.y + 14, o.w, o.h - 14);
        ctx.fillStyle = '#43a047';
        ctx.fillRect(o.x - 4, o.y, o.w + 8, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(o.x + 6, o.y + 16, 8, o.h - 16);
      } else {
        const bounce = Math.abs(Math.sin(frame * 0.16 + o.phase)) * 4;
        ctx.save();
        ctx.translate(o.x + o.w / 2, o.y + o.h / 2 - bounce);
        ctx.fillStyle = '#8d4b32';
        ctx.beginPath();
        ctx.arc(0, 0, 17, Math.PI, 0);
        ctx.lineTo(15, 14);
        ctx.lineTo(-15, 14);
        ctx.closePath();
        ctx.fill();
        // Eyes
        ctx.fillStyle = '#fff';
        ctx.fillRect(-8, -4, 5, 7);
        ctx.fillRect(3, -4, 5, 7);
        ctx.fillStyle = '#111';
        ctx.fillRect(-6, -2, 3, 4);
        ctx.fillRect(5, -2, 3, 4);
        ctx.restore();
      }
    }
  }

  function drawMysteryBlocks() {
    for (const b of mysteryBlocks) {
      const pulse = Math.sin(frame * 0.14) * 2;
      ctx.save();
      ctx.translate(b.x, b.y + pulse);
      ctx.fillStyle = '#f5b041';
      ctx.strokeStyle = '#7e5109';
      ctx.lineWidth = 3;
      ctx.fillRect(0, 0, b.w, b.h);
      ctx.strokeRect(0, 0, b.w, b.h);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', b.w / 2, b.h / 2 + 1);
      ctx.restore();
    }
  }

  function drawCoins() {
    for (const c of coinsList) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd54f';
      ctx.shadowColor = '#ffb300';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const pop of burstPopups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life / 20);
      ctx.fillStyle = pop.color;
      ctx.font = 'bold 14px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    if (screenShake > 0.5) {
      ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }
    drawBackground();
    drawCoins();
    drawMysteryBlocks();
    drawObstacles();
    drawParticles();
    drawSperm();
    ctx.restore();
  }

  function loop() {
    if (running) update();
    render();
    requestAnimationFrame(loop);
  }

  startBtn.addEventListener('click', () => {
    ensureAudio();
    resetGame();
    running = true;
    startOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
  });

  restartBtn.addEventListener('click', () => {
    ensureAudio();
    resetGame();
    running = true;
    gameOverOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
  });

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      jump();
    }
  });

  canvas.addEventListener('pointerdown', () => jump());

  // Initial idle render
  loop();
})();
