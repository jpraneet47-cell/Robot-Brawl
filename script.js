(() => {
  "use strict";

  const canvas = document.querySelector("#gameCanvas");
  const ctx = canvas.getContext("2d");
  const muteButton = document.querySelector("#mute-button");
  const muteLabel = document.querySelector("#mute-label");
  const volumeSlider = document.querySelector("#volume-slider");
  const W = canvas.width;
  const H = canvas.height;
  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rand = (min, max) => min + Math.random() * (max - min);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const COLORS = {
    cyan: "#59e5df", blue: "#63a9ff", orange: "#ff9d59",
    red: "#ff5d70", yellow: "#ffd166", green: "#5de6a0",
    muted: "#7890a9", white: "#eaf3ff"
  };
  const HIGH_SCORE_KEY = "robot-brawl-best-score";
  const AUDIO_PREF_KEY = "robot-brawl-muted";
  const VOLUME_PREF_KEY = "robot-brawl-volume";
  function readBestScore() {
    try {
      const score = Number(window.localStorage.getItem(HIGH_SCORE_KEY));
      return Number.isSafeInteger(score) && score > 0 ? score : 0;
    } catch (error) {
      console.warn("Unable to read the saved high score.", error);
      return 0;
    }
  }
  function readMutedPreference() {
    try {
      return window.localStorage.getItem(AUDIO_PREF_KEY) === "true";
    } catch (error) {
      console.warn("Unable to read the sound preference.", error);
      return false;
    }
  }
  function readVolumePreference() {
    try {
      const saved = window.localStorage.getItem(VOLUME_PREF_KEY);
      if (saved === null) return .7;
      const volume = Number(saved);
      return Number.isFinite(volume) ? clamp(volume, 0, 1) : .7;
    } catch (error) {
      console.warn("Unable to read the volume preference.", error);
      return .7;
    }
  }
  const LEVELS = [
    { name: "THE PROVING GROUND", subtitle: "TRAINING SECTOR // 01", time: 90, accent: COLORS.cyan, kind: "training", waves: [{ drone: 3 }, { drone: 4 }] },
    { name: "HYDRAULIC FOUNDRY", subtitle: "INDUSTRIAL SECTOR // 02", time: 60, accent: COLORS.orange, kind: "foundry", waves: [{ drone: 3, brawler: 2 }, { drone: 2, brawler: 3 }] },
    { name: "TESLA CORE", subtitle: "POWER SECTOR // 03", time: 95, accent: COLORS.yellow, kind: "tesla", waves: [{ swarm: 6, drone: 2 }, { swarm: 7, brawler: 2 }] },
    { name: "GRAVITY WELL", subtitle: "ANOMALY SECTOR // 04", time: 100, accent: "#b28bff", kind: "gravity", waves: [{ sniper: 2, rush: 4 }, { sniper: 3, rush: 5 }] },
    { name: "OVERDRIVE NEXUS", subtitle: "APEX PROTOCOL // 05", time: 150, accent: COLORS.red, kind: "boss", waves: [{ boss: 1 }] }
  ];
  const LEVEL_CARD_WIDTH = 126;
  const LEVEL_CARD_GAP = 10;
  const LEVEL_CARD_HEIGHT = 88;
  const LEVEL_CARD_START = (W - (LEVELS.length * LEVEL_CARD_WIDTH + (LEVELS.length - 1) * LEVEL_CARD_GAP)) / 2;
  const state = {
    mode: "MENU", level: 0, selectedLevel: 0, wave: 0, time: 0, cause: "",
    player: null, enemies: [], bullets: [], enemyBullets: [], obstacles: [],
    hazards: [], particles: [], afterimages: [], floaters: [], empRings: [], pickups: [], portal: null,
    mouse: { x: W / 2 + 100, y: H / 2, down: false, inside: false },
    touch: { moveId: null, fireId: null, originX: 0, originY: 0, x: 0, y: 0, fireX: 0, fireY: 0, fireDown: false },
    gamepad: { moveX: 0, moveY: 0, aimX: 0, aimY: 0, fire: false },
    gamepadButtons: new Set(),
    keys: new Set(), shake: 0, flash: 0, banner: 0, bannerTitle: "", bannerSub: "",
    gravityPhase: 0, muted: readMutedPreference(), volume: readVolumePreference(), audio: null, lastFrame: 0, elapsed: 0, score: 0,
    highScore: readBestScore(), combo: 0, comboTimer: 0
  };

  function updateMuteButton() {
    muteLabel.textContent = state.muted ? "OFF" : "ON";
    muteButton.setAttribute("aria-label", state.muted ? "Enable sound" : "Mute sound");
  }

  updateMuteButton();
  volumeSlider.value = String(Math.round(state.volume * 100));

  function saveHighScore() {
    if (state.score <= state.highScore) return;
    state.highScore = state.score;
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, String(state.highScore));
    } catch (error) {
      console.warn("Unable to save the high score.", error);
    }
  }

  function makePlayer() {
    return {
      x: W / 2, y: H / 2, vx: 0, vy: 0, r: 14, angle: 0,
      hp: 100, maxHp: 100, fireCd: 0, dashCd: 0, dashTime: 0,
      empCd: 0, shieldCd: 0, shieldTime: 0, invuln: 0, recoil: 0,
      dashHits: new Set()
    };
  }

  function makeObstacles(level) {
    const pillars = [
      { x: 130, y: 120, w: 58, h: 58 }, { x: 772, y: 120, w: 58, h: 58 },
      { x: 130, y: 422, w: 58, h: 58 }, { x: 772, y: 422, w: 58, h: 58 }
    ];
    if (level === 0) return pillars;
    if (level === 1) return [
      ...pillars,
      { x: 335, y: 112, w: 26, h: 135, slideAxis: "x", minOffset: -22, maxOffset: 22, speed: 1.15, phase: 0 },
      { x: 599, y: 353, w: 26, h: 135, slideAxis: "x", minOffset: -22, maxOffset: 22, speed: 1.15, phase: Math.PI }
    ];
    if (level === 2) return [
      { x: 202, y: 135, w: 72, h: 28 }, { x: 686, y: 135, w: 72, h: 28 },
      { x: 202, y: 437, w: 72, h: 28 }, { x: 686, y: 437, w: 72, h: 28 },
      { x: 130, y: 285, w: 50, h: 30 }, { x: 780, y: 285, w: 50, h: 30 }
    ];
    if (level === 3) return [
      ...pillars,
      { x: 300, y: 276, w: 50, h: 48 }, { x: 610, y: 276, w: 50, h: 48 },
      { x: 455, y: 145, w: 50, h: 35 }, { x: 455, y: 420, w: 50, h: 35 }
    ];
    return [
      { x: 145, y: 110, w: 48, h: 130 }, { x: 767, y: 360, w: 48, h: 130 },
      { x: 320, y: 126, w: 32, h: 92, slideAxis: "y", minOffset: -14, maxOffset: 14, speed: 1.3, phase: 0 },
      { x: 608, y: 382, w: 32, h: 92, slideAxis: "y", minOffset: -14, maxOffset: 14, speed: 1.3, phase: 2 }
    ];
  }

  function makeHazards(level) {
    if (level !== 2) return [];
    return [
      { x: 315, y: 175, endY: 425, r: 35, phase: 0, state: "IDLE", timer: 2.2 },
      { x: 645, y: 175, endY: 425, r: 35, phase: 2, state: "IDLE", timer: 3.2 }
    ];
  }

  function loadLevel(index, showBanner = true) {
    state.level = index;
    state.wave = 0;
    state.player = makePlayer();
    state.enemies = [];
    state.bullets = [];
    state.enemyBullets = [];
    state.particles = [];
    state.afterimages = [];
    state.floaters = [];
    state.empRings = [];
    state.pickups = [];
    state.obstacles = makeObstacles(index);
    state.hazards = makeHazards(index);
    state.portal = null;
    state.time = LEVELS[index].time;
    state.gravityPhase = 0;
    state.banner = showBanner ? 2.25 : 0;
    state.bannerTitle = `SECTOR ${String(index + 1).padStart(2, "0")}`;
    state.bannerSub = LEVELS[index].name;
    if (showBanner) state.mode = "LEVEL_CLEAR";
    if (index === 4) state.mode = "LEVEL_CLEAR";
    if (!showBanner) state.mode = "PLAYING";
    spawnWave();
  }

  function spawnWave() {
    const spec = LEVELS[state.level].waves[state.wave];
    if (!spec) return;
    const spawnPositions = [
      [75, 85], [W - 75, 85], [75, H - 85], [W - 75, H - 85],
      [W / 2, 82], [W / 2, H - 82], [95, H / 2], [W - 95, H / 2]
    ];
    let slot = 0;
    for (const [type, count] of Object.entries(spec)) {
      for (let i = 0; i < count; i++) {
        const [x, y] = spawnPositions[slot % spawnPositions.length];
        slot++;
        const stagger = (i - (count - 1) / 2) * 30;
        state.enemies.push(makeEnemy(type, x + (x < W / 2 ? stagger : -stagger), y + (y < H / 2 ? stagger * .5 : -stagger * .5)));
      }
    }
  }

  function makeEnemy(type, x, y) {
    const data = {
      drone: { r: 13, hp: 32, speed: 75, color: COLORS.orange, score: 100 },
      brawler: { r: 18, hp: 82, speed: 58, color: COLORS.red, score: 250 },
      swarm: { r: 9, hp: 18, speed: 128, color: COLORS.yellow, score: 80 },
      sniper: { r: 15, hp: 48, speed: 42, color: "#b28bff", score: 300 },
      rush: { r: 12, hp: 30, speed: 105, color: COLORS.green, score: 120 },
      boss: { r: 42, hp: 780, speed: 47, color: COLORS.red, score: 5000 }
    }[type];
    return {
      type, x: clamp(x, 52, W - 52), y: clamp(y, 72, H - 52), vx: 0, vy: 0,
      r: data.r, hp: data.hp, maxHp: data.hp, speed: data.speed, color: data.color,
      score: data.score, hit: 0, stun: 0, spawnTimer: .65, shotCd: rand(1.1, 2.5), attackCd: 2.5,
      phase: rand(0, TAU), angle: 0, dead: false, targetTimer: 0, aiming: false,
      overdriveStarted: false, shieldBroken: 0, lungeState: "idle", lungeTimer: 0,
      knockbackTimer: 0, hazardBonusUsed: false, laserState: "idle",
      laserTimer: 3.2, laserAngle: 0, laserDirection: 1,
      shieldTime: 0, shieldCooldown: 5
    };
  }

  function startGame(levelIndex = 0) {
    state.score = 0;
    state.combo = 0;
    state.comboTimer = 0;
    loadLevel(levelIndex, false);
    state.banner = 2;
    state.bannerTitle = `SECTOR ${String(levelIndex + 1).padStart(2, "0")}`;
    state.bannerSub = LEVELS[levelIndex].name;
  }

  function restartCurrentSector() {
    const levelIndex = state.level;
    const score = state.score;
    loadLevel(levelIndex, false);
    state.score = score;
    state.combo = 0;
    state.comboTimer = 0;
    state.banner = 1.5;
    state.bannerTitle = "SECTOR RESTARTED";
    state.bannerSub = LEVELS[levelIndex].name;
  }

  function circleRect(cx, cy, r, rect) {
    const nx = clamp(cx, rect.x, rect.x + rect.w);
    const ny = clamp(cy, rect.y, rect.y + rect.h);
    const dx = cx - nx;
    const dy = cy - ny;
    const d = Math.hypot(dx, dy);
    if (d >= r) return false;
    if (d > 0) {
      const push = r - d;
      return { x: dx / d * push, y: dy / d * push };
    }
    const sides = [
      { x: -(cx - rect.x + r), y: 0 },
      { x: rect.x + rect.w - cx + r, y: 0 },
      { x: 0, y: -(cy - rect.y + r) },
      { x: 0, y: rect.y + rect.h - cy + r }
    ];
    return sides.reduce((a, b) => Math.hypot(a.x, a.y) < Math.hypot(b.x, b.y) ? a : b);
  }

  function resolveEntity(entity, keepInside = true) {
    if (keepInside) {
      entity.x = clamp(entity.x, 40 + entity.r, W - 40 - entity.r);
      entity.y = clamp(entity.y, 48 + entity.r, H - 28 - entity.r);
    }
    for (const rect of state.obstacles) {
      const push = circleRect(entity.x, entity.y, entity.r, rect);
      if (push) {
        entity.x += push.x;
        entity.y += push.y;
        const normal = Math.hypot(push.x, push.y) || 1;
        const nx = push.x / normal;
        const ny = push.y / normal;
        const into = entity.vx * nx + entity.vy * ny;
        if (into < 0) { entity.vx -= nx * into; entity.vy -= ny * into; }
      }
    }
  }

  function firePlayer() {
    const p = state.player;
    if (p.fireCd > 0 || state.mode !== "PLAYING") return;
    p.fireCd = .17;
    p.recoil = .08;
    const a = p.angle;
    state.bullets.push({ x: p.x + Math.cos(a) * 19, y: p.y + Math.sin(a) * 19, vx: Math.cos(a) * 570, vy: Math.sin(a) * 570, life: 1.2, r: 3, damage: 16 });
    sound("shot");
  }

  function useDash() {
    const p = state.player;
    if (p.dashCd > 0 || state.mode !== "PLAYING") return;
    let dx = Number(state.keys.has("d") || state.keys.has("arrowright")) - Number(state.keys.has("a") || state.keys.has("arrowleft"));
    let dy = Number(state.keys.has("s") || state.keys.has("arrowdown")) - Number(state.keys.has("w") || state.keys.has("arrowup"));
    dx += state.gamepad.moveX;
    dy += state.gamepad.moveY;
    if (!dx && !dy) { dx = Math.cos(p.angle); dy = Math.sin(p.angle); }
    const len = Math.hypot(dx, dy) || 1;
    p.vx = dx / len * 560;
    p.vy = dy / len * 560;
    p.dashTime = .18;
    p.dashCd = 2.5;
    p.invuln = .34;
    p.dashHits.clear();
    burst(p.x, p.y, COLORS.cyan, 12, 150);
    sound("dash");
  }

  function useEmp() {
    const p = state.player;
    if (p.empCd > 0 || state.mode !== "PLAYING") return;
    p.empCd = 5;
    const radius = 145;
    state.empRings.push({ x: p.x, y: p.y, radius, life: .42, maxLife: .42 });
    burst(p.x, p.y, COLORS.blue, 26, 210);
    for (const enemy of state.enemies) {
      const d = distance(p, enemy);
      if (d < radius + enemy.r) {
        const angle = Math.atan2(enemy.y - p.y, enemy.x - p.x);
        const strength = 1 - d / (radius + enemy.r);
        enemy.vx += Math.cos(angle) * (260 + 180 * strength);
        enemy.vy += Math.sin(angle) * (260 + 180 * strength);
        enemy.stun = Math.max(enemy.stun, 1.1);
        enemy.knockbackTimer = 1.5;
        if (enemy.type === "brawler") enemy.shieldBroken = 5;
        if (enemy.type === "boss") {
          enemy.shieldTime = 0;
          enemy.shieldCooldown = Math.max(enemy.shieldCooldown, 2);
        }
        hurtEnemy(enemy, enemy.type === "boss" ? 22 : 34, COLORS.blue);
      }
    }
    for (const bullet of state.enemyBullets) if (distance(p, bullet) < radius) bullet.dead = true;
    sound("emp");
  }

  function useShield() {
    const p = state.player;
    if (p.shieldCd > 0 || state.mode !== "PLAYING") return;
    p.shieldTime = 2;
    p.shieldCd = 6;
    sound("shield");
  }

  function hurtEnemy(enemy, damage, color = COLORS.white) {
    if (enemy.dead) return;
    if (enemy.type === "boss" && enemy.shieldTime > 0 && color !== COLORS.blue) damage *= .25;
    enemy.hp -= damage;
    enemy.hit = .12;
    burst(enemy.x, enemy.y, color, 3, 70);
    if (enemy.hp <= 0) {
      enemy.dead = true;
      state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
      state.comboTimer = 3.5;
      const multiplier = Math.min(5, 1 + Math.floor((state.combo - 1) / 2));
      const points = enemy.score * multiplier;
      state.score += points;
      saveHighScore();
      state.floaters.push({ x: enemy.x, y: enemy.y - 10, text: `+${points}${multiplier > 1 ? ` x${multiplier}` : ""}`, life: 1, color: COLORS.yellow });
      if (enemy.type === "boss" || Math.random() < .28) {
        state.pickups.push({ x: enemy.x, y: enemy.y, r: 9, heal: 20, life: 12, phase: rand(0, TAU) });
      }
      burst(enemy.x, enemy.y, enemy.color, enemy.type === "boss" ? 44 : 15, enemy.type === "boss" ? 260 : 135);
      state.shake = Math.max(state.shake, enemy.type === "boss" ? 13 : 4);
      sound("explode");
    }
  }

  function hurtPlayer(damage, sourceX, sourceY) {
    const p = state.player;
    if (p.invuln > 0 || state.mode !== "PLAYING") return;
    p.hp -= damage;
    p.invuln = .7;
    const a = Math.atan2(p.y - sourceY, p.x - sourceX);
    p.vx += Math.cos(a) * 175;
    p.vy += Math.sin(a) * 175;
    state.flash = .2;
    state.shake = Math.max(state.shake, 6);
    sound("hit");
    if (p.hp <= 0) {
      p.hp = 0;
      gameOver("HULL INTEGRITY DEPLETED");
    }
  }

  function gameOver(cause) {
    state.mode = "GAMEOVER";
    state.cause = cause;
    sound("alarm");
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const s = rand(speed * .25, speed);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.2, .65), max: .65, color, size: rand(1, 3.5) });
    }
  }

  function sound(kind) {
    if (state.muted || state.volume === 0) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (!state.audio) state.audio = new AudioContext();
      if (state.audio.state === "suspended") state.audio.resume();
      const audio = state.audio;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      const settings = {
        shot: [520, 160, .07, "square", .035], dash: [180, 90, .15, "sawtooth", .05],
        emp: [110, 42, .38, "sine", .09], shield: [740, 330, .16, "triangle", .045],
        pickup: [880, 1320, .12, "sine", .04],
        hit: [140, 70, .12, "sawtooth", .055], explode: [100, 35, .22, "triangle", .065],
        alarm: [430, 250, .55, "square", .055]
      }[kind];
      const now = audio.currentTime;
      osc.type = settings[3];
      osc.frequency.setValueAtTime(settings[0], now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(settings[1], 1), now + settings[2]);
      gain.gain.setValueAtTime(settings[4] * state.volume, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + settings[2]);
      osc.connect(gain); gain.connect(audio.destination);
      osc.start(now); osc.stop(now + settings[2]);
    } catch (error) {
      console.warn("Audio playback unavailable.", error);
    }
  }

  function update(dt) {
    state.elapsed += dt;
    state.shake = Math.max(0, state.shake - dt * 22);
    state.flash = Math.max(0, state.flash - dt);
    state.banner = Math.max(0, state.banner - dt);
    updateEffects(dt);
    if (state.mode !== "PLAYING") return;
    state.comboTimer = Math.max(0, state.comboTimer - dt);
    if (state.comboTimer === 0) state.combo = 0;
    state.time -= dt;
    if (state.time <= 0) {
      state.time = 0;
      gameOver("TIME EXPIRED");
      return;
    }
    updateObstacles(dt);
    updateHazards(dt);
    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updateEnemyBullets(dt);
    updateGravity(dt);
    updatePickups(dt);
    updatePortal(dt);
    state.enemies = state.enemies.filter(e => !e.dead);
    if (!state.portal && state.enemies.length === 0) {
      state.wave++;
      if (state.wave < LEVELS[state.level].waves.length) {
        spawnWave();
        state.bannerTitle = "WAVE CLEAR";
        state.bannerSub = "NEXT WAVE INCOMING";
        state.banner = 1.5;
      } else {
        if (state.level === LEVELS.length - 1) {
          state.mode = "VICTORY";
          state.banner = 0;
        } else {
          state.portal = { x: W - 92, y: H / 2, r: 27, phase: 0 };
          state.bannerTitle = "SECTOR CLEAR";
          state.bannerSub = "ENTER THE EXIT PORTAL";
          state.banner = 2.2;
        }
      }
    }
  }

  function updatePortal(dt) {
    if (!state.portal) return;
    state.portal.phase += dt;
    if (distance(state.player, state.portal) < state.portal.r + state.player.r) {
      loadLevel(state.level + 1, false);
      state.banner = 2;
      state.bannerTitle = `SECTOR ${String(state.level + 1).padStart(2, "0")}`;
      state.bannerSub = LEVELS[state.level].name;
    }
  }

  function updateEffects(dt) {
    for (const p of state.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(.08, dt); p.vy *= Math.pow(.08, dt);
    }
    state.particles = state.particles.filter(p => p.life > 0);
    for (const ring of state.empRings) ring.life -= dt;
    state.empRings = state.empRings.filter(ring => ring.life > 0);
    for (const p of state.afterimages) p.life -= dt;
    state.afterimages = state.afterimages.filter(p => p.life > 0);
    for (const f of state.floaters) { f.life -= dt; f.y -= dt * 24; }
    state.floaters = state.floaters.filter(f => f.life > 0);
  }

  function updatePickups(dt) {
    for (const pickup of state.pickups) {
      pickup.life -= dt;
      pickup.phase += dt * 3;
      if (pickup.life <= 0 || state.player.hp >= state.player.maxHp) continue;
      if (distance(pickup, state.player) < pickup.r + state.player.r) {
        const restored = Math.min(pickup.heal, state.player.maxHp - state.player.hp);
        state.player.hp += restored;
        pickup.life = 0;
        burst(pickup.x, pickup.y, COLORS.green, 12, 100);
        state.floaters.push({ x: state.player.x, y: state.player.y - 22, text: `+${Math.ceil(restored)} HULL`, life: 1, color: COLORS.green });
        sound("pickup");
      }
    }
    state.pickups = state.pickups.filter(pickup => pickup.life > 0);
  }

  function updateObstacles(dt) {
    let shiftMultiplier = 1;
    if (LEVELS[state.level].kind === "boss") {
      const boss = state.enemies.find(enemy => enemy.type === "boss" && !enemy.dead);
      if (boss) {
        const integrity = boss.hp / boss.maxHp;
        if (integrity < .32) shiftMultiplier = 2.1;
        else if (integrity < .66) shiftMultiplier = 1.5;
      }
    }
    for (const obstacle of state.obstacles) {
      if (!obstacle.slideAxis) continue;
      obstacle.phase += dt * obstacle.speed * shiftMultiplier;
      const offset = obstacle.minOffset + (Math.sin(obstacle.phase) + 1) / 2 * (obstacle.maxOffset - obstacle.minOffset);
      obstacle.x = obstacle.baseX === undefined ? (obstacle.baseX = obstacle.x, obstacle.x) : obstacle.baseX;
      obstacle.y = obstacle.baseY === undefined ? (obstacle.baseY = obstacle.y, obstacle.y) : obstacle.baseY;
      if (obstacle.slideAxis === "x") obstacle.x = obstacle.baseX + offset;
      else obstacle.y = obstacle.baseY + offset;
    }
    resolveEntity(state.player);
    for (const enemy of state.enemies) resolveEntity(enemy);
  }

  function updateHazards(dt) {
    for (const hazard of state.hazards) {
      hazard.timer -= dt;
      if (hazard.timer <= 0) {
        if (hazard.state === "IDLE") { hazard.state = "WARNING"; hazard.timer = 1.5; }
        else if (hazard.state === "WARNING") { hazard.state = "ACTIVE"; hazard.timer = 2; }
        else { hazard.state = "IDLE"; hazard.timer = 2.5 + hazard.phase % 1.5; }
      }
      if (hazard.state === "ACTIVE") {
        for (const entity of [state.player, ...state.enemies]) {
          if (entity !== state.player && (entity.dead || entity.spawnTimer > 0)) continue;
          const nearestY = clamp(entity.y, hazard.y, hazard.endY);
          const beamDistance = Math.hypot(entity.x - hazard.x, entity.y - nearestY);
          if (beamDistance < entity.r + 6 && (entity === state.player || !entity.dead)) {
            if (entity === state.player) hurtPlayer(12 * dt, hazard.x, hazard.y);
            else {
              hurtEnemy(entity, 14 * dt, COLORS.yellow);
              if (entity.knockbackTimer > 0 && !entity.hazardBonusUsed) {
                entity.hazardBonusUsed = true;
                hurtEnemy(entity, 24, COLORS.cyan);
                state.score += 75;
                saveHighScore();
                state.floaters.push({ x: entity.x, y: entity.y - 20, text: "+75 ARC BONUS", life: 1.1, color: COLORS.cyan });
              }
            }
          }
        }
      }
    }
  }

  function updatePlayer(dt) {
    const p = state.player;
    pollGamepad(p);
    p.fireCd = Math.max(0, p.fireCd - dt); p.dashCd = Math.max(0, p.dashCd - dt);
    p.empCd = Math.max(0, p.empCd - dt); p.shieldCd = Math.max(0, p.shieldCd - dt);
    p.shieldTime = Math.max(0, p.shieldTime - dt); p.invuln = Math.max(0, p.invuln - dt);
    p.recoil = Math.max(0, p.recoil - dt);
    if (state.touch.fireDown) {
      p.angle = Math.atan2(state.touch.fireY - p.y, state.touch.fireX - p.x);
    } else if (Math.hypot(state.gamepad.aimX, state.gamepad.aimY) > .2) {
      p.angle = Math.atan2(state.gamepad.aimY, state.gamepad.aimX);
    } else {
      p.angle = Math.atan2(state.mouse.y - p.y, state.mouse.x - p.x);
    }
    if (state.mouse.down || state.keys.has(" ") || state.touch.fireDown || state.gamepad.fire) firePlayer();
    if (p.dashTime > 0) {
      p.dashTime -= dt;
      state.afterimages.push({ x: p.x, y: p.y, angle: p.angle, life: .22 });
    } else {
      const touchDx = state.touch.moveId === null ? 0 : clamp((state.touch.x - state.touch.originX) / 42, -1, 1);
      const touchDy = state.touch.moveId === null ? 0 : clamp((state.touch.y - state.touch.originY) / 42, -1, 1);
      const dx = clamp(Number(state.keys.has("d") || state.keys.has("arrowright")) - Number(state.keys.has("a") || state.keys.has("arrowleft")) + touchDx + state.gamepad.moveX, -1, 1);
      const dy = clamp(Number(state.keys.has("s") || state.keys.has("arrowdown")) - Number(state.keys.has("w") || state.keys.has("arrowup")) + touchDy + state.gamepad.moveY, -1, 1);
      const len = Math.hypot(dx, dy);
      const accel = 920;
      if (len) { p.vx += dx / len * accel * dt; p.vy += dy / len * accel * dt; }
      const max = 225;
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > max) { p.vx = p.vx / speed * max; p.vy = p.vy / speed * max; }
      p.vx *= Math.pow(.0008, dt);
      p.vy *= Math.pow(.0008, dt);
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    resolveEntity(p);
  }

  function pollGamepad() {
    if (typeof navigator.getGamepads !== "function") return;
    const pad = Array.from(navigator.getGamepads()).find(gamepad => gamepad && gamepad.connected);
    if (!pad) {
      state.gamepad.moveX = 0;
      state.gamepad.moveY = 0;
      state.gamepad.aimX = 0;
      state.gamepad.aimY = 0;
      state.gamepad.fire = false;
      state.gamepadButtons.clear();
      return;
    }
    const axis = value => Math.abs(value) < .18 ? 0 : value;
    state.gamepad.moveX = axis(pad.axes[0] || 0);
    state.gamepad.moveY = axis(pad.axes[1] || 0);
    state.gamepad.aimX = axis(pad.axes[2] || 0);
    state.gamepad.aimY = axis(pad.axes[3] || 0);
    const pressed = index => !!pad.buttons[index] &&
      (pad.buttons[index].pressed || pad.buttons[index].value > .5);
    const justPressed = index => {
      const isPressed = pressed(index);
      const isNew = isPressed && !state.gamepadButtons.has(index);
      if (isPressed) state.gamepadButtons.add(index);
      else state.gamepadButtons.delete(index);
      return isNew;
    };
    state.gamepad.fire = pressed(0) || pressed(7);
    if (justPressed(4)) useDash();
    if (justPressed(2)) useEmp();
    if (justPressed(1)) useShield();
  }

  function shootEnemy(enemy, angle, speed, damage, color, size = 4) {
    state.enemyBullets.push({ x: enemy.x + Math.cos(angle) * (enemy.r + 4), y: enemy.y + Math.sin(angle) * (enemy.r + 4), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: size, damage, color, life: 4, dead: false });
  }

  function updateEnemies(dt) {
    const p = state.player;
    for (const enemy of state.enemies) {
      if (enemy.spawnTimer > 0) {
        enemy.spawnTimer = Math.max(0, enemy.spawnTimer - dt);
        continue;
      }
      enemy.hit = Math.max(0, enemy.hit - dt);
      enemy.stun = Math.max(0, enemy.stun - dt);
      enemy.shieldBroken = Math.max(0, enemy.shieldBroken - dt);
      enemy.knockbackTimer = Math.max(0, enemy.knockbackTimer - dt);
      if (enemy.knockbackTimer === 0) enemy.hazardBonusUsed = false;
      enemy.shotCd -= dt; enemy.attackCd -= dt;
      enemy.phase += dt;
      const dx = p.x - enemy.x; const dy = p.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.angle = Math.atan2(dy, dx);
      if (enemy.stun <= 0) {
        if (enemy.type === "drone") {
          if (enemy.lungeState === "windup") {
            enemy.lungeTimer -= dt;
            if (enemy.lungeTimer <= 0) {
              enemy.lungeState = "dash";
              enemy.lungeTimer = .2;
              enemy.vx = dx / d * 440;
              enemy.vy = dy / d * 440;
            }
          } else if (enemy.lungeState === "dash") {
            enemy.lungeTimer -= dt;
            if (d < enemy.r + p.r + 8) {
              hurtPlayer(12, enemy.x, enemy.y);
              enemy.lungeState = "recovery";
              enemy.lungeTimer = .8;
            } else if (enemy.lungeTimer <= 0) {
              enemy.lungeState = "recovery";
              enemy.lungeTimer = .65;
            }
          } else if (enemy.lungeState === "recovery") {
            enemy.lungeTimer -= dt;
            if (enemy.lungeTimer <= 0) enemy.lungeState = "idle";
          } else {
            const dir = d > 230 ? 1 : d < 145 ? -1 : 0;
            enemy.vx += (dx / d * enemy.speed * dir - dy / d * Math.sin(enemy.phase * 1.4) * 30) * dt;
            enemy.vy += (dy / d * enemy.speed * dir + dx / d * Math.sin(enemy.phase * 1.4) * 30) * dt;
            if (d > 48 && d < 240 && enemy.attackCd <= 0) {
              enemy.lungeState = "windup";
              enemy.lungeTimer = .65;
              enemy.attackCd = 3.2;
            }
          }
          if (enemy.shotCd <= 0 && d < 390) { shootEnemy(enemy, enemy.angle, 220, 8, COLORS.orange, 4); enemy.shotCd = 2.6; }
        } else if (enemy.type === "brawler") {
          if (d > 75) { enemy.vx += dx / d * enemy.speed * dt; enemy.vy += dy / d * enemy.speed * dt; }
          if (d < 245 && enemy.attackCd <= 0) {
            enemy.attackCd = 2.2; enemy.stun = .45;
            enemy.vx -= dx / d * 120; enemy.vy -= dy / d * 120;
            if (Math.abs(angleDiff(enemy.angle, Math.atan2(p.y - enemy.y, p.x - enemy.x))) < .7) hurtPlayer(10, enemy.x, enemy.y);
          }
        } else if (enemy.type === "swarm" || enemy.type === "rush") {
          enemy.vx += dx / d * enemy.speed * dt; enemy.vy += dy / d * enemy.speed * dt;
          if (d < enemy.r + p.r + 4) { hurtPlayer(enemy.type === "rush" ? 13 : 7, enemy.x, enemy.y); enemy.vx -= dx / d * 90; enemy.vy -= dy / d * 90; }
        } else if (enemy.type === "sniper") {
          const desired = d < 275 ? 1 : d > 420 ? -1 : 0;
          enemy.vx -= dx / d * enemy.speed * desired * dt;
          enemy.vy -= dy / d * enemy.speed * desired * dt;
          if (enemy.shotCd <= 0 && enemy.targetTimer <= 0) {
            enemy.targetTimer = 1.2;
            enemy.aiming = true;
            enemy.shotCd = 3.4;
            state.floaters.push({ x: enemy.x, y: enemy.y - 24, text: "TARGET LOCK", life: .8, color: "#c5a5ff" });
          }
          if (enemy.aiming) {
            enemy.targetTimer -= dt;
            if (enemy.targetTimer <= 0) {
              enemy.aiming = false;
              shootEnemy(enemy, enemy.angle, 520, 18, "#c5a5ff", 5);
            }
          }
        } else if (enemy.type === "boss") {
          enemy.vx += dx / d * enemy.speed * dt;
          enemy.vy += dy / d * enemy.speed * dt;
          const hpRatio = enemy.hp / enemy.maxHp;
          enemy.shieldTime = Math.max(0, enemy.shieldTime - dt);
          enemy.shieldCooldown = Math.max(0, enemy.shieldCooldown - dt);
          if (enemy.shieldTime === 0 && enemy.shieldCooldown === 0) {
            enemy.shieldTime = 2.2;
            enemy.shieldCooldown = 9;
            state.floaters.push({ x: enemy.x, y: enemy.y - enemy.r - 18, text: "APEX SHIELDS UP", life: 1.1, color: COLORS.cyan });
            sound("shield");
          }
          enemy.laserTimer -= dt;
          if (enemy.laserState === "idle" && enemy.laserTimer <= 0) {
            enemy.laserState = "warning";
            enemy.laserTimer = 1.2;
            enemy.laserAngle = enemy.angle;
            enemy.laserDirection = Math.sin(enemy.phase) < 0 ? -1 : 1;
          } else if (enemy.laserState === "warning" && enemy.laserTimer <= 0) {
            enemy.laserState = "active";
            enemy.laserTimer = 1.1;
          } else if (enemy.laserState === "active") {
            enemy.laserAngle += enemy.laserDirection * .9 * dt;
            const laserX = Math.cos(enemy.laserAngle);
            const laserY = Math.sin(enemy.laserAngle);
            const along = dx * laserX + dy * laserY;
            const across = Math.abs(dx * laserY - dy * laserX);
            if (along > 0 && along < 1100 && across < p.r + 8) hurtPlayer(14, enemy.x, enemy.y);
            if (enemy.laserTimer <= 0) {
              enemy.laserState = "idle";
              enemy.laserTimer = 3.2;
            }
          }
          if (enemy.shotCd <= 0) {
            if (hpRatio > .66) {
              const center = enemy.angle + Math.sin(enemy.phase * .7) * .5;
              for (let i = -2; i <= 2; i++) shootEnemy(enemy, center + i * .16, 280, 11, COLORS.red, 5);
              enemy.shotCd = 1.55;
            } else if (hpRatio > .32) {
              const a = enemy.phase * 1.1;
              for (let i = 0; i < 12; i++) shootEnemy(enemy, a + i * TAU / 12, 250, 10, COLORS.orange, 5);
              enemy.shotCd = 2.3;
            } else {
              const a = enemy.angle;
              for (let i = -1; i <= 1; i++) shootEnemy(enemy, a + i * .26, 420, 14, COLORS.red, 6);
              for (let i = 0; i < 8; i++) shootEnemy(enemy, enemy.phase + i * TAU / 8, 215, 8, COLORS.yellow, 4);
              enemy.shotCd = 1.15;
            }
          }
          if (hpRatio < .32 && !enemy.overdriveStarted) {
            enemy.overdriveStarted = true;
            for (let i = 0; i < 3; i++) {
              const angle = enemy.phase + i * TAU / 3;
              state.enemies.push(makeEnemy("swarm", enemy.x + Math.cos(angle) * 70, enemy.y + Math.sin(angle) * 70));
            }
            sound("alarm");
          }
          if (hpRatio < .32 && enemy.attackCd <= 0) {
            enemy.attackCd = 5;
            burst(enemy.x, enemy.y, COLORS.red, 28, 180);
            for (const other of state.enemies) if (other !== enemy && other.type !== "boss") other.stun = 0;
            if (d < 180) hurtPlayer(18, enemy.x, enemy.y);
            state.bannerTitle = "APEX OVERDRIVE";
            state.bannerSub = "THREAT LEVEL CRITICAL";
            state.banner = 1.4;
          }
        }
      }
      enemy.vx *= Math.pow(.035, dt);
      enemy.vy *= Math.pow(.035, dt);
      const maxSpeed = enemy.lungeState === "dash" ? 500 : enemy.speed * (enemy.type === "boss" ? 1.4 : 1.8);
      const speed = Math.hypot(enemy.vx, enemy.vy);
      if (speed > maxSpeed) { enemy.vx = enemy.vx / speed * maxSpeed; enemy.vy = enemy.vy / speed * maxSpeed; }
      enemy.x += enemy.vx * dt; enemy.y += enemy.vy * dt;
      resolveEntity(enemy);
      if (p.dashTime > 0 && !p.dashHits.has(enemy) &&
          distance(enemy, p) < enemy.r + p.r + 3) {
        p.dashHits.add(enemy);
        const dashAngle = Math.atan2(p.vy, p.vx);
        enemy.vx += Math.cos(dashAngle) * 240;
        enemy.vy += Math.sin(dashAngle) * 240;
        enemy.knockbackTimer = 1.5;
        hurtEnemy(enemy, 40, COLORS.cyan);
        burst(enemy.x, enemy.y, COLORS.cyan, 12, 130);
      }
      if (enemy.type === "brawler" && distance(enemy, p) < enemy.r + p.r) hurtPlayer(8 * dt, enemy.x, enemy.y);
    }
    for (let i = 0; i < state.enemies.length; i++) {
      for (let j = i + 1; j < state.enemies.length; j++) {
        resolveCircleCollision(state.enemies[i], state.enemies[j]);
      }
      resolveCircleCollision(p, state.enemies[i]);
      resolveEntity(p);
      resolveEntity(state.enemies[i]);
    }
  }

  function resolveCircleCollision(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distanceBetween = Math.hypot(dx, dy);
    const overlap = a.r + b.r - distanceBetween;
    if (overlap <= 0) return;
    const nx = distanceBetween > 0 ? dx / distanceBetween : 1;
    const ny = distanceBetween > 0 ? dy / distanceBetween : 0;
    const separation = overlap * .5;
    a.x -= nx * separation;
    a.y -= ny * separation;
    b.x += nx * separation;
    b.y += ny * separation;
    const closingSpeed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (closingSpeed < 0) {
      const impulse = closingSpeed * .5;
      a.vx += nx * impulse;
      a.vy += ny * impulse;
      b.vx -= nx * impulse;
      b.vy -= ny * impulse;
    }
  }

  function angleDiff(a, b) {
    let diff = (a - b + Math.PI) % TAU;
    if (diff < 0) diff += TAU;
    return diff - Math.PI;
  }

  function updateBullets(dt) {
    for (const bullet of state.bullets) {
      bullet.x += bullet.vx * dt; bullet.y += bullet.vy * dt; bullet.life -= dt;
      if (bullet.x < 40 || bullet.x > W - 40 || bullet.y < 48 || bullet.y > H - 28) {
        burst(bullet.x, bullet.y, COLORS.cyan, 5, 85);
        bullet.life = 0;
        continue;
      }
      if (state.obstacles.some(o => bullet.x > o.x && bullet.x < o.x + o.w && bullet.y > o.y && bullet.y < o.y + o.h)) {
        burst(bullet.x, bullet.y, COLORS.cyan, 5, 85);
        bullet.life = 0;
        continue;
      }
      if (bullet.life <= 0) continue;
      for (const enemy of state.enemies) {
        if (!enemy.dead && Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) < enemy.r + bullet.r) {
          const frontal = enemy.type === "brawler" && enemy.shieldBroken <= 0 && Math.abs(angleDiff(Math.atan2(bullet.y - enemy.y, bullet.x - enemy.x), enemy.angle)) < .8;
          enemy.vx += bullet.vx * .16;
          enemy.vy += bullet.vy * .16;
          enemy.knockbackTimer = 1.5;
          hurtEnemy(enemy, frontal ? bullet.damage * .25 : bullet.damage, frontal ? COLORS.orange : COLORS.cyan);
          bullet.life = 0;
          break;
        }
      }
    }
    state.bullets = state.bullets.filter(b => b.life > 0);
  }

  function updateEnemyBullets(dt) {
    const p = state.player;
    for (const bullet of state.enemyBullets) {
      bullet.x += bullet.vx * dt; bullet.y += bullet.vy * dt; bullet.life -= dt;
      if (bullet.x < 40 || bullet.x > W - 40 || bullet.y < 48 || bullet.y > H - 28) {
        burst(bullet.x, bullet.y, bullet.color, 4, 70);
        bullet.dead = true;
        continue;
      }
      if (state.obstacles.some(o => bullet.x > o.x && bullet.x < o.x + o.w && bullet.y > o.y && bullet.y < o.y + o.h)) {
        burst(bullet.x, bullet.y, bullet.color, 4, 70);
        bullet.dead = true;
        continue;
      }
      if (bullet.dead) continue;
      const incomingAngle = Math.atan2(bullet.y - p.y, bullet.x - p.x);
      if (bullet.reflected) {
        const target = state.enemies.find(enemy => !enemy.dead && distance(enemy, bullet) < enemy.r + bullet.r);
        if (target) {
          hurtEnemy(target, bullet.damage, COLORS.cyan);
          bullet.dead = true;
          continue;
        }
      }
      if (p.shieldTime > 0 && Math.hypot(bullet.x - p.x, bullet.y - p.y) < 39 &&
          Math.abs(angleDiff(incomingAngle, p.angle)) < .95) {
        if (bullet.damage <= 10) {
          bullet.vx *= -1;
          bullet.vy *= -1;
          bullet.damage = Math.max(1, bullet.damage * .65);
          bullet.color = COLORS.cyan;
          bullet.reflected = true;
          bullet.x += Math.cos(p.angle) * 5;
          bullet.y += Math.sin(p.angle) * 5;
        } else {
          bullet.dead = true;
        }
        burst(bullet.x, bullet.y, COLORS.cyan, 7, 100);
        state.score += 10;
        saveHighScore();
        sound("shield");
      } else if (Math.hypot(bullet.x - p.x, bullet.y - p.y) < bullet.r + p.r) {
        bullet.dead = true;
        hurtPlayer(bullet.damage, bullet.x, bullet.y);
      }
    }
    state.enemyBullets = state.enemyBullets.filter(b => !b.dead && b.life > 0);
  }

  function updateGravity(dt) {
    if (LEVELS[state.level].kind !== "gravity") return;
    state.gravityPhase += dt;
    const pull = Math.floor(state.gravityPhase / 8) % 2 === 0;
    const center = { x: W / 2, y: H / 2 };
    for (const entity of [state.player, ...state.enemies]) {
      const dx = center.x - entity.x, dy = center.y - entity.y;
      const d = Math.max(Math.hypot(dx, dy), 1);
      const force = (pull ? 1 : -1) * 95 / (1 + d / 110);
      entity.vx += dx / d * force * dt;
      entity.vy += dy / d * force * dt;
    }
    for (const bullet of state.bullets) {
      const dx = center.x - bullet.x, dy = center.y - bullet.y;
      const d = Math.max(Math.hypot(dx, dy), 1);
      const force = (pull ? 1 : -1) * 42 / (1 + d / 110);
      bullet.vx += dx / d * force * dt;
      bullet.vy += dy / d * force * dt;
    }
  }

  function draw() {
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (state.shake > 0) ctx.translate(rand(-state.shake, state.shake), rand(-state.shake, state.shake));
    drawArena();
    drawHazards();
    drawBossLaser();
    drawEmpRings();
    drawGravityCore();
    drawPortal();
    drawObstacles();
    drawAfterimages();
    drawBullets();
    drawPickups();
    drawEnemies();
    drawPlayer();
    drawTouchControls();
    drawParticles();
    drawFloaters();
    drawHud();
    drawMinimap();
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 65, 88, ${state.flash * .24})`;
      ctx.fillRect(0, 0, W, H);
    }
    drawOverlay();
    ctx.restore();
  }

  function drawPortal() {
    if (!state.portal) return;
    const portal = state.portal;
    const pulse = 1 + Math.sin(state.elapsed * 5) * .08;
    ctx.save();
    ctx.translate(portal.x, portal.y);
    ctx.scale(pulse, 1 / pulse);
    ctx.shadowColor = COLORS.green;
    ctx.shadowBlur = 20;
    ctx.strokeStyle = COLORS.green;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, portal.r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = .35;
    ctx.fillStyle = COLORS.green;
    ctx.beginPath();
    ctx.arc(0, 0, portal.r - 5, 0, TAU);
    ctx.fill();
    ctx.restore();
    label("EXIT", portal.x, portal.y + 4, COLORS.white, 8, "center");
  }

  function drawEmpRings() {
    for (const ring of state.empRings) {
      const progress = 1 - ring.life / ring.maxLife;
      ctx.save();
      ctx.globalAlpha = (1 - progress) * .8;
      ctx.strokeStyle = COLORS.blue;
      ctx.lineWidth = 3 * (1 - progress) + 1;
      ctx.shadowColor = COLORS.blue;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius * progress, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPickups() {
    for (const pickup of state.pickups) {
      ctx.save();
      ctx.globalAlpha = pickup.life < 3 ? .45 + Math.sin(state.elapsed * 12) * .4 : 1;
      ctx.translate(pickup.x, pickup.y + Math.sin(pickup.phase) * 3);
      ctx.shadowColor = COLORS.green;
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#17352b";
      ctx.fillRect(-9, -9, 18, 18);
      ctx.strokeStyle = COLORS.green;
      ctx.lineWidth = 2;
      ctx.strokeRect(-8, -8, 16, 16);
      ctx.fillStyle = COLORS.green;
      ctx.fillRect(-2, -6, 4, 12);
      ctx.fillRect(-6, -2, 12, 4);
      ctx.restore();
    }
  }

  function drawBossLaser() {
    const boss = state.enemies.find(enemy => enemy.type === "boss" && enemy.laserState !== "idle");
    if (!boss) return;
    const length = Math.hypot(W, H);
    ctx.save();
    ctx.globalAlpha = boss.laserState === "warning" ? .45 + Math.sin(state.elapsed * 18) * .3 : .85;
    ctx.strokeStyle = boss.laserState === "warning" ? COLORS.orange : COLORS.red;
    ctx.lineWidth = boss.laserState === "warning" ? 2 : 8;
    ctx.shadowColor = COLORS.red;
    ctx.shadowBlur = boss.laserState === "active" ? 18 : 6;
    if (boss.laserState === "warning") ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y);
    ctx.lineTo(boss.x + Math.cos(boss.laserAngle) * length, boss.y + Math.sin(boss.laserAngle) * length);
    ctx.stroke();
    ctx.restore();
  }

  function drawArena() {
    const accent = LEVELS[state.level] ? LEVELS[state.level].accent : COLORS.cyan;
    ctx.fillStyle = "#0a131e";
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 520);
    grad.addColorStop(0, "#132230"); grad.addColorStop(1, "#0b121b");
    ctx.fillStyle = grad; ctx.fillRect(40, 48, W - 80, H - 76);
    ctx.save();
    ctx.beginPath(); ctx.rect(40, 48, W - 80, H - 76); ctx.clip();
    ctx.strokeStyle = "rgba(100, 145, 174, .08)"; ctx.lineWidth = 1;
    for (let x = 40; x <= W - 40; x += 50) { ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, H - 28); ctx.stroke(); }
    for (let y = 48; y <= H - 28; y += 50) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(W - 40, y); ctx.stroke(); }
    ctx.strokeStyle = "rgba(110, 160, 190, .08)";
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 150, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 260, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = accent; ctx.globalAlpha = .45; ctx.lineWidth = 2;
    ctx.strokeRect(40, 48, W - 80, H - 76); ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    for (const [x, y, sx, sy] of [[40, 48, 1, 1], [W - 40, 48, -1, 1], [40, H - 28, 1, -1], [W - 40, H - 28, -1, -1]]) {
      ctx.fillRect(x - (sx < 0 ? 13 : 0), y - (sy < 0 ? 2 : 0), sx * 13, sy * 2);
      ctx.fillRect(x - (sx < 0 ? 2 : 0), y - (sy < 0 ? 13 : 0), sx * 2, sy * 13);
    }
    ctx.globalAlpha = .17; ctx.fillStyle = accent;
    ctx.fillRect(40, 46, W - 80, 2); ctx.globalAlpha = 1;
  }

  function drawObstacles() {
    for (const o of state.obstacles) {
      ctx.fillStyle = "#152434"; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = "rgba(112, 163, 193, .18)";
      ctx.fillRect(o.x + 4, o.y + 4, o.w - 8, 3);
      ctx.strokeStyle = "#36516a"; ctx.lineWidth = 1; ctx.strokeRect(o.x + .5, o.y + .5, o.w - 1, o.h - 1);
      ctx.fillStyle = "#6e91a8";
      for (const [x, y] of [[o.x + 5, o.y + 5], [o.x + o.w - 8, o.y + 5], [o.x + 5, o.y + o.h - 8], [o.x + o.w - 8, o.y + o.h - 8]]) {
        ctx.beginPath(); ctx.arc(x, y, 1.5, 0, TAU); ctx.fill();
      }
    }
  }

  function drawHazards() {
    for (const h of state.hazards) {
      const color = h.state === "ACTIVE" ? COLORS.yellow : h.state === "WARNING" ? COLORS.orange : COLORS.blue;
      const pulse = h.state === "WARNING" ? .55 + Math.sin(state.elapsed * 16) * .35 : 1;
      ctx.save();
      if (h.state !== "IDLE") {
        ctx.globalAlpha = h.state === "ACTIVE" ? .35 : pulse;
        ctx.strokeStyle = color;
        ctx.lineWidth = h.state === "ACTIVE" ? 11 : 2;
        if (h.state === "WARNING") ctx.setLineDash([8, 7]);
        ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x, h.endY); ctx.stroke();
      }
      for (const y of [h.y, h.endY]) {
        ctx.globalAlpha = h.state === "IDLE" ? .4 : pulse;
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(h.x, y, h.r, 0, TAU); ctx.fill();
        ctx.globalAlpha *= .23; ctx.beginPath(); ctx.arc(h.x, y, h.r + 15, 0, TAU); ctx.fill();
        ctx.globalAlpha = pulse; ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(h.x, y, h.r + 7, 0, TAU); ctx.stroke();
        ctx.fillStyle = "#101820"; ctx.beginPath(); ctx.arc(h.x, y, 8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawGravityCore() {
    if (!LEVELS[state.level] || LEVELS[state.level].kind !== "gravity") return;
    const pull = Math.floor(state.gravityPhase / 8) % 2 === 0;
    const color = pull ? "#b28bff" : COLORS.cyan;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(state.elapsed * (pull ? .2 : -.2));
    ctx.strokeStyle = color; ctx.globalAlpha = .6; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 42, 16, 0, 0, TAU); ctx.stroke();
    ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, 0, 42, 16, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 9 + Math.sin(state.elapsed * 4) * 2, 0, TAU); ctx.fill();
    ctx.restore();
    label(pull ? "GRAVITY: PULL" : "GRAVITY: REPULSE", W / 2, H / 2 + 56, color, 9, "center");
  }

  function drawAfterimages() {
    for (const image of state.afterimages) {
      ctx.save(); ctx.globalAlpha = image.life * 2.8; ctx.translate(image.x, image.y); ctx.rotate(image.angle);
      ctx.fillStyle = COLORS.cyan; ctx.fillRect(-10, -8, 20, 16); ctx.restore();
    }
  }

  function drawBullets() {
    for (const b of state.bullets) {
      ctx.fillStyle = COLORS.cyan; ctx.shadowColor = COLORS.cyan; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    }
    for (const b of state.enemyBullets) {
      ctx.fillStyle = b.color; ctx.shadowColor = b.color; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    }
  }

  function drawEnemies() {
    for (const e of state.enemies) {
      if (e.spawnTimer > 0) {
        ctx.save();
        ctx.globalAlpha = .35 + Math.sin(state.elapsed * 18) * .25;
        ctx.strokeStyle = e.color;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 10, 0, TAU);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (e.type === "drone" && e.lungeState === "windup") {
        ctx.save();
        ctx.globalAlpha = .35 + Math.sin(state.elapsed * 24) * .3;
        ctx.strokeStyle = COLORS.orange;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(state.player.x, state.player.y);
        ctx.stroke();
        ctx.restore();
      }
      if (e.type === "sniper" && e.aiming) {
        ctx.save(); ctx.globalAlpha = .25 + Math.sin(state.elapsed * 18) * .16;
        ctx.strokeStyle = "#c5a5ff"; ctx.setLineDash([6, 6]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(state.player.x, state.player.y); ctx.stroke();
        ctx.restore();
      }
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.angle);
      ctx.shadowColor = e.color; ctx.shadowBlur = e.hit > 0 ? 19 : 9;
      ctx.fillStyle = e.hit > 0 ? "#fff" : "#121d29";
      if (e.type === "boss") {
        ctx.fillStyle = e.hit > 0 ? "#fff" : "#381923";
        ctx.beginPath(); ctx.moveTo(e.r, 0); ctx.lineTo(e.r * .6, e.r * .74); ctx.lineTo(-e.r * .55, e.r * .82); ctx.lineTo(-e.r, 0); ctx.lineTo(-e.r * .55, -e.r * .82); ctx.lineTo(e.r * .6, -e.r * .74); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = e.color; ctx.lineWidth = 3; ctx.stroke();
        if (e.shieldTime > 0) {
          ctx.globalAlpha = .6 + Math.sin(state.elapsed * 16) * .2;
          ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, e.r + 9, 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = COLORS.red; ctx.fillRect(4, -5, 23, 10);
        ctx.fillStyle = COLORS.yellow; ctx.fillRect(12, -2, 12, 4);
        for (let i = -1; i <= 1; i++) { ctx.fillStyle = "#ffb55e"; ctx.fillRect(-20, i * 18 - 3, 9, 6); }
      } else if (e.type === "brawler") {
        ctx.fillStyle = "#331b26"; ctx.beginPath(); ctx.moveTo(e.r, 0); ctx.lineTo(0, e.r * .8); ctx.lineTo(-e.r, e.r * .65); ctx.lineTo(-e.r, -e.r * .65); ctx.lineTo(0, -e.r * .8); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = e.color; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = e.color; ctx.fillRect(3, -6, 14, 12);
        ctx.fillStyle = "#ffc17a"; ctx.fillRect(e.r - 3, -e.r * .65, 5, e.r * 1.3);
        if (e.shieldBroken <= 0) {
          ctx.strokeStyle = COLORS.orange; ctx.globalAlpha = .8;
          ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, e.r + 6, -.8, .8); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      } else if (e.type === "sniper") {
        ctx.fillStyle = "#211c35"; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = e.color; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = e.color; ctx.fillRect(0, -4, e.r + 9, 8);
        ctx.fillStyle = "#f3e7ff"; ctx.fillRect(e.r, -2, 8, 4);
      } else {
        const sides = e.type === "swarm" ? 3 : 4;
        ctx.fillStyle = "#17232d"; ctx.beginPath();
        for (let i = 0; i < sides; i++) { const a = i * TAU / sides; const x = Math.cos(a) * e.r; const y = Math.sin(a) * e.r; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.closePath(); ctx.fill(); ctx.strokeStyle = e.color; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = e.color; ctx.fillRect(0, -3, e.r + 2, 6);
      }
      ctx.shadowBlur = 0;
      if (e.stun > 0) {
        ctx.strokeStyle = COLORS.blue; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, 0, e.r + 6 + Math.sin(state.elapsed * 12) * 2, 0, TAU); ctx.stroke();
      }
      ctx.restore();
      if (e.hp < e.maxHp || e.type === "boss") {
        const width = e.type === "boss" ? 94 : e.r * 2;
        const y = e.y - e.r - (e.type === "boss" ? 12 : 8);
        ctx.fillStyle = "#301e29"; ctx.fillRect(e.x - width / 2, y, width, 4);
        ctx.fillStyle = e.color; ctx.fillRect(e.x - width / 2, y, width * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
    }
  }

  function drawPlayer() {
    const p = state.player;
    if (!p) return;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    if (p.shieldTime > 0) {
      ctx.strokeStyle = COLORS.cyan; ctx.globalAlpha = .72 + Math.sin(state.elapsed * 20) * .2;
      ctx.lineWidth = 3; ctx.shadowColor = COLORS.cyan; ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(0, 0, 31, -.95, .95); ctx.stroke();
      ctx.globalAlpha = .1; ctx.fillStyle = COLORS.cyan; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 31, -.95, .95); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = p.invuln > 0 && Math.floor(state.elapsed * 24) % 2 ? .4 : 1;
    ctx.shadowColor = COLORS.cyan; ctx.shadowBlur = 13;
    ctx.fillStyle = "#142a34";
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(10, 11); ctx.lineTo(-9, 12); ctx.lineTo(-14, 7); ctx.lineTo(-14, -7); ctx.lineTo(-9, -12); ctx.lineTo(10, -11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#6ffaf0"; ctx.fillRect(-4, -5, 13, 10);
    ctx.fillStyle = "#c8ffff"; ctx.fillRect(4, -2, 9, 4);
    ctx.fillStyle = "#34717a"; ctx.fillRect(-12, -9, 6, 4); ctx.fillRect(-12, 5, 6, 4);
    ctx.fillStyle = COLORS.cyan; ctx.fillRect(11 - p.recoil * 22, -3, 13, 6);
    ctx.restore();
  }

  function drawTouchControls() {
    if (!navigator.maxTouchPoints) return;
    ctx.save();
    ctx.globalAlpha = .28;
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(90, H - 115, 48, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(90, H - 115, 17, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(W - 82, H - 115, 39, 0, TAU); ctx.stroke();
    ctx.fillStyle = COLORS.cyan;
    ctx.font = '600 8px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("MOVE", 90, H - 111);
    ctx.fillText("AIM / FIRE", W - 82, H - 111);
    const abilities = [
      { x: W - 205, label: "DASH" },
      { x: W - 145, label: "EMP" },
      { x: W - 85, label: "SHIELD" }
    ];
    for (const ability of abilities) {
      ctx.beginPath();
      ctx.arc(ability.x, H - 205, 22, 0, TAU);
      ctx.stroke();
      ctx.fillText(ability.label, ability.x, H - 202);
    }
    if (state.touch.moveId !== null) {
      ctx.globalAlpha = .55;
      ctx.beginPath(); ctx.arc(state.touch.x, state.touch.y, 15, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    for (const f of state.floaters) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      label(f.text, f.x, f.y, f.color, 10, "center");
    }
    ctx.globalAlpha = 1;
  }

  function label(text, x, y, color = COLORS.white, size = 10, align = "left") {
    ctx.fillStyle = color; ctx.textAlign = align;
    ctx.font = `600 ${size}px "IBM Plex Mono", monospace`;
    ctx.fillText(text, x, y);
  }

  function drawHud() {
    if (!state.player) return;
    const p = state.player;
    ctx.fillStyle = "rgba(6, 11, 18, .86)"; ctx.fillRect(34, 0, W - 68, 42);
    ctx.fillStyle = LEVELS[state.level].accent; ctx.fillRect(34, 41, W - 68, 1);
    label(`SECTOR ${String(state.level + 1).padStart(2, "0")}`, 50, 25, LEVELS[state.level].accent, 11);
    label(LEVELS[state.level].name, W / 2, 25, "#c4d2e1", 10, "center");
    label(`${Math.max(0, state.enemies.length)} HOSTILES`, W - 50, 25, state.enemies.length ? COLORS.orange : COLORS.green, 10, "right");
    const totalWaves = LEVELS[state.level].waves.length;
    const currentWave = Math.min(state.wave + 1, totalWaves);
    label(`WAVE ${String(currentWave).padStart(2, "0")} / ${String(totalWaves).padStart(2, "0")}`, W - 50, 38, "#8da2b8", 8, "right");

    const hpX = 52, hpY = H - 53, hpW = 188;
    label("HULL", hpX, hpY - 9, "#91a5ba", 9);
    const armorSegments = 10, segmentGap = 2;
    const segmentWidth = (hpW - segmentGap * (armorSegments - 1)) / armorSegments;
    for (let i = 0; i < armorSegments; i++) {
      const x = hpX + i * (segmentWidth + segmentGap);
      const amount = clamp(p.hp / p.maxHp * armorSegments - i, 0, 1);
      ctx.fillStyle = "#1b2835";
      ctx.fillRect(x, hpY, segmentWidth, 8);
      if (amount > 0) {
        ctx.fillStyle = p.hp > 35 ? COLORS.cyan : COLORS.red;
        ctx.fillRect(x, hpY, segmentWidth * amount, 8);
      }
    }
    ctx.strokeStyle = "#32485d"; ctx.strokeRect(hpX + .5, hpY + .5, hpW - 1, 7);
    label(`${Math.ceil(p.hp)} / ${p.maxHp}`, hpX + hpW + 9, hpY + 8, "#bccbd9", 9);

    const timer = Math.ceil(state.time);
    label("TIME", W / 2, H - 49, "#8296ad", 8, "center");
    ctx.font = '700 22px "Barlow Condensed", sans-serif'; ctx.textAlign = "center";
    ctx.globalAlpha = timer <= 10 ? .6 + Math.sin(state.elapsed * 8) * .4 : 1;
    ctx.fillStyle = timer <= 10 ? COLORS.red : COLORS.white;
    ctx.fillText(`${String(Math.floor(timer / 60)).padStart(2, "0")}:${String(timer % 60).padStart(2, "0")}`, W / 2, H - 25);
    ctx.globalAlpha = 1;
    label(`SCORE ${String(state.score).padStart(6, "0")}`, W - 51, H - 28, COLORS.yellow, 10, "right");
    if (state.combo > 1) label(`COMBO x${Math.min(5, 1 + Math.floor((state.combo - 1) / 2))}`, W - 51, H - 45, COLORS.orange, 9, "right");

    drawAbility("⇧", "DASH", p.dashCd, 2.5, W / 2 - 119);
    drawAbility("E", "EMP", p.empCd, 5, W / 2 - 35);
    drawAbility("Q", "SHIELD", p.shieldCd, 6, W / 2 + 49);
    if (state.level === 0 && state.wave === 0 && state.enemies.length) {
      ctx.fillStyle = "rgba(5, 10, 16, .78)"; ctx.fillRect(W / 2 - 177, 52, 354, 28);
      label("DESTROY ALL HOSTILES  •  SHIFT DASH / E EMP / Q SHIELD", W / 2, 70, "#aec1d4", 9, "center");
    }
    if (state.level === 4) {
      const boss = state.enemies.find(e => e.type === "boss");
      if (boss) {
        const x = W / 2 - 180, y = 54, width = 360;
        label("APEX-01 // CORE INTEGRITY", W / 2, y - 7, COLORS.red, 9, "center");
        ctx.fillStyle = "#281923"; ctx.fillRect(x, y, width, 7);
        ctx.fillStyle = COLORS.red; ctx.fillRect(x, y, width * clamp(boss.hp / boss.maxHp, 0, 1), 7);
        ctx.strokeStyle = "#71404d"; ctx.strokeRect(x + .5, y + .5, width - 1, 6);
      }
    }
  }

  function drawMinimap() {
    if (!state.player || !["PLAYING", "PAUSED"].includes(state.mode)) return;
    const x = W - 127, y = 52, width = 84, height = 58;
    const mapX = worldX => x + 4 + (worldX - 40) / (W - 80) * (width - 8);
    const mapY = worldY => y + 4 + (worldY - 48) / (H - 76) * (height - 8);
    ctx.save();
    ctx.fillStyle = "rgba(5, 10, 16, .78)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = "#456176";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + .5, y + .5, width - 1, height - 1);
    ctx.fillStyle = COLORS.cyan;
    ctx.fillRect(mapX(state.player.x) - 2, mapY(state.player.y) - 2, 4, 4);
    for (const enemy of state.enemies) {
      if (enemy.dead || enemy.spawnTimer > 0) continue;
      ctx.fillStyle = enemy.type === "boss" ? COLORS.red : COLORS.orange;
      const radius = enemy.type === "boss" ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(mapX(enemy.x), mapY(enemy.y), radius, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAbility(key, name, cooldown, duration, x) {
    const ready = cooldown <= 0;
    const y = H - 37;
    ctx.fillStyle = ready ? "#10202a" : "#111a24"; ctx.fillRect(x, y - 12, 71, 29);
    ctx.strokeStyle = ready ? "#35717a" : "#293745"; ctx.strokeRect(x + .5, y - 11.5, 70, 28);
    label(key, x + 7, y + 6, ready ? COLORS.cyan : "#607287", 11);
    label(name, x + 24, y + 1, ready ? "#c0d0df" : "#73859a", 8);
    if (!ready) label(`${cooldown.toFixed(1)}s`, x + 24, y + 11, COLORS.orange, 8);
    else {
      ctx.fillStyle = COLORS.cyan; ctx.globalAlpha = .75;
      ctx.fillRect(x + 24, y + 8, 40 * clamp(1 - cooldown / duration, 0, 1), 2);
      ctx.globalAlpha = 1;
    }
  }

  function drawOverlay() {
    if (state.mode === "PLAYING") {
      if (state.banner <= 0) return;
      ctx.fillStyle = "rgba(4, 8, 14, .58)"; ctx.fillRect(40, 48, W - 80, H - 76);
      overlayTitle(state.bannerTitle, state.bannerSub, LEVELS[state.level].accent);
      return;
    }
    ctx.fillStyle = "rgba(4, 8, 14, .72)"; ctx.fillRect(40, 48, W - 80, H - 76);
    if (state.mode === "MENU") {
      ctx.fillStyle = "rgba(5, 10, 17, .81)"; ctx.fillRect(40, 48, W - 80, H - 76);
      ctx.save(); ctx.textAlign = "center";
      ctx.font = '900 62px "Barlow Condensed", sans-serif'; ctx.fillStyle = COLORS.white;
      ctx.shadowColor = COLORS.cyan; ctx.shadowBlur = 24; ctx.fillText("ROBOT BRAWL", W / 2, 205);
      ctx.shadowBlur = 0; ctx.font = '600 13px "IBM Plex Mono", monospace'; ctx.fillStyle = COLORS.cyan;
      ctx.fillText("OVERDRIVE NEXUS", W / 2, 235);
      ctx.font = '500 11px "IBM Plex Mono", monospace'; ctx.fillStyle = "#9db0c5";
      ctx.fillText("FIGHT THROUGH FIVE SECTORS. TAKE DOWN APEX-01.", W / 2, 285);
      ctx.font = '600 10px "IBM Plex Mono", monospace'; ctx.fillStyle = COLORS.yellow;
      ctx.fillText(`BEST SCORE  ${String(state.highScore).padStart(6, "0")}`, W / 2, 308);
      drawMenuControls();
      drawButton("ENTER ARENA", W / 2, 435, COLORS.cyan);
      drawButton("SELECT SECTOR", W / 2, 489, COLORS.blue);
      ctx.font = '500 9px "IBM Plex Mono", monospace'; ctx.fillStyle = "#61768d";
      ctx.fillText("ENTER TO DEPLOY  ·  L TO SELECT A SECTOR", W / 2, 527);
      ctx.restore();
      return;
    }
    if (state.mode === "LEVEL_SELECT") {
      overlayTitle("SELECT SECTOR", "CHOOSE A DEPLOYMENT ZONE", COLORS.blue);
      for (let i = 0; i < LEVELS.length; i++) {
        const x = LEVEL_CARD_START + i * (LEVEL_CARD_WIDTH + LEVEL_CARD_GAP);
        const y = 350;
        const selected = i === state.selectedLevel;
        ctx.fillStyle = selected ? "#10232d" : "#101923";
        ctx.fillRect(x, y, LEVEL_CARD_WIDTH, LEVEL_CARD_HEIGHT);
        ctx.strokeStyle = selected ? LEVELS[i].accent : "#2b3a49";
        ctx.lineWidth = selected ? 2 : 1;
        ctx.strokeRect(x + .5, y + .5, LEVEL_CARD_WIDTH - 1, LEVEL_CARD_HEIGHT - 1);
        label(`SECTOR 0${i + 1}`, x + LEVEL_CARD_WIDTH / 2, y + 24, LEVELS[i].accent, 9, "center");
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = '600 8px "IBM Plex Mono", monospace';
        ctx.fillStyle = selected ? COLORS.white : "#9aadc2";
        ctx.fillText(LEVELS[i].name, x + LEVEL_CARD_WIDTH / 2, y + 48, LEVEL_CARD_WIDTH - 8);
        ctx.font = '500 8px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#71869d";
        ctx.fillText(LEVELS[i].time + " SEC", x + LEVEL_CARD_WIDTH / 2, y + 68);
        ctx.restore();
      }
      label("USE ← / → OR CLICK A SECTOR", W / 2, 461, "#8da2b8", 9, "center");
      drawButton("DEPLOY", W / 2, 493, COLORS.green);
      label("ESC TO RETURN", W / 2, 540, "#73889c", 9, "center");
      return;
    }
    if (state.mode === "PAUSED") {
      overlayTitle("SYSTEM PAUSED", "PRESS P / ESC TO RESUME", COLORS.cyan);
      drawButton("RESUME", W / 2, 376, COLORS.cyan);
      drawButton("RESTART SECTOR", W / 2, 432, COLORS.orange);
      label("OR PRESS R", W / 2, 472, "#73889c", 9, "center");
    } else if (state.mode === "LEVEL_CLEAR") {
      overlayTitle(state.bannerTitle || "SECTOR CLEAR", state.bannerSub || "NEXT SECTOR READY", COLORS.green);
      drawButton(state.level === 4 ? "DEPLOY" : "CONTINUE", W / 2, 390, COLORS.green);
      if (state.banner > 0) label("DEPLOYING...", W / 2, 440, "#73889c", 9, "center");
      else label("CLICK OR PRESS ENTER", W / 2, 440, "#73889c", 9, "center");
    } else if (state.mode === "GAMEOVER") {
      overlayTitle("SYSTEM FAILURE", state.cause, COLORS.red);
      label(`FINAL SCORE  ${String(state.score).padStart(6, "0")}`, W / 2, 350, COLORS.yellow, 11, "center");
      label(`BEST SCORE  ${String(state.highScore).padStart(6, "0")}`, W / 2, 372, "#9aadc2", 9, "center");
      drawButton("RETRY SECTOR", W / 2, 409, COLORS.red);
      label("CLICK OR PRESS ENTER TO RETRY", W / 2, 456, "#73889c", 9, "center");
    } else if (state.mode === "VICTORY") {
      overlayTitle("APEX-01 DEFEATED", "ALL FIVE SECTORS SECURED", COLORS.cyan);
      label(`FINAL SCORE  ${String(state.score).padStart(6, "0")}`, W / 2, 354, COLORS.yellow, 12, "center");
      label(`BEST SCORE  ${String(state.highScore).padStart(6, "0")}`, W / 2, 376, "#9aadc2", 9, "center");
      drawButton("PLAY AGAIN", W / 2, 411, COLORS.cyan);
      label("CLICK OR PRESS ENTER TO RESTART", W / 2, 458, "#73889c", 9, "center");
    }
  }

  function overlayTitle(title, subtitle, color) {
    ctx.save(); ctx.textAlign = "center";
    ctx.font = '900 42px "Barlow Condensed", sans-serif'; ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 18; ctx.fillText(title, W / 2, 277);
    ctx.shadowBlur = 0; ctx.font = '600 10px "IBM Plex Mono", monospace'; ctx.fillStyle = "#9aadc2";
    ctx.fillText(subtitle, W / 2, 310);
    ctx.restore();
  }

  function drawButton(text, x, y, color) {
    ctx.save(); ctx.textAlign = "center";
    ctx.fillStyle = "#101e29"; ctx.fillRect(x - 104, y - 18, 208, 38);
    ctx.strokeStyle = color; ctx.strokeRect(x - 103.5, y - 17.5, 207, 37);
    ctx.font = '700 14px "Barlow Condensed", sans-serif'; ctx.fillStyle = color;
    ctx.fillText(text, x, y + 7);
    ctx.restore();
  }

  function drawMenuControls() {
    const lines = [
      ["MOVE", "WASD / ARROWS"],
      ["FIRE", "MOUSE / SPACE"],
      ["DASH · EMP · SHIELD", "SHIFT · E · Q"],
      ["GAMEPAD", "STICK / A / LB / X / B"]
    ];
    ctx.save(); ctx.textAlign = "left"; ctx.font = '600 9px "IBM Plex Mono", monospace';
    lines.forEach((line, i) => {
      const y = 335 + i * 20;
      ctx.fillStyle = "#71869d"; ctx.fillText(line[0], W / 2 - 115, y);
      ctx.fillStyle = "#c3d4e5"; ctx.fillText(line[1], W / 2 + 10, y);
    });
    ctx.restore();
  }

  function next() {
    if (state.mode === "MENU") { startGame(); return; }
    if (state.mode === "LEVEL_SELECT") { startGame(state.selectedLevel); return; }
    if (state.mode === "PAUSED") { state.mode = "PLAYING"; return; }
    if (state.mode === "LEVEL_CLEAR") {
      if (state.banner > 0) return;
      loadLevel(state.level + 1, false);
      state.mode = "PLAYING";
      return;
    }
    if (state.mode === "GAMEOVER") { restartCurrentSector(); return; }
    if (state.mode === "VICTORY") startGame();
  }

  function togglePause() {
    if (state.mode === "PLAYING") state.mode = "PAUSED";
    else if (state.mode === "PAUSED") state.mode = "PLAYING";
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }

  window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (event.repeat && ["q", "e", "shift", " "].includes(key)) return;
    if (state.mode === "LEVEL_SELECT") {
      if (key === "arrowleft" || key === "a") state.selectedLevel = (state.selectedLevel + LEVELS.length - 1) % LEVELS.length;
      if (key === "arrowright" || key === "d") state.selectedLevel = (state.selectedLevel + 1) % LEVELS.length;
      if (key === "escape") state.mode = "MENU";
      if (key === "enter") startGame(state.selectedLevel);
      return;
    }
    state.keys.add(key);
    if (key === "l" && state.mode === "MENU") state.mode = "LEVEL_SELECT";
    if (key === "r" && ["PLAYING", "PAUSED", "GAMEOVER"].includes(state.mode)) restartCurrentSector();
    if (key === "shift") useDash();
    if (key === "e") useEmp();
    if (key === "q") useShield();
    if (key === "p" || key === "escape") togglePause();
    if (key === "enter") next();
  });
  window.addEventListener("keyup", event => state.keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => {
    state.keys.clear();
    state.mouse.down = false;
    state.touch.moveId = null;
    state.touch.fireId = null;
    state.touch.fireDown = false;
    if (state.mode === "PLAYING") state.mode = "PAUSED";
  });
  canvas.addEventListener("pointermove", event => {
    const pos = pointerPosition(event);
    if (event.pointerType === "touch" && event.pointerId === state.touch.moveId) {
      state.touch.x = pos.x;
      state.touch.y = pos.y;
      return;
    }
    if (event.pointerType === "touch" && event.pointerId === state.touch.fireId) {
      state.touch.fireX = pos.x;
      state.touch.fireY = pos.y;
      return;
    }
    state.mouse.x = pos.x; state.mouse.y = pos.y; state.mouse.inside = true;
  });
  canvas.addEventListener("pointerleave", () => { state.mouse.inside = false; state.mouse.down = false; });
  canvas.addEventListener("pointerdown", event => {
    const pos = pointerPosition(event); state.mouse.x = pos.x; state.mouse.y = pos.y;
    if (event.pointerType === "touch" && state.mode === "PLAYING") {
      canvas.setPointerCapture(event.pointerId);
      if (pos.y >= H - 235 && pos.y <= H - 175 && pos.x >= W - 230) {
        if (pos.x < W - 175) useDash();
        else if (pos.x < W - 115) useEmp();
        else useShield();
        return;
      }
      if (pos.x < W / 2 && state.touch.moveId === null) {
        state.touch.moveId = event.pointerId;
        state.touch.originX = pos.x;
        state.touch.originY = pos.y;
        state.touch.x = pos.x;
        state.touch.y = pos.y;
      } else if (state.touch.fireId === null) {
        state.touch.fireId = event.pointerId;
        state.touch.fireX = pos.x;
        state.touch.fireY = pos.y;
        state.touch.fireDown = true;
      }
      return;
    }
    if (event.button === 0) {
      if (state.mode === "LEVEL_SELECT") {
        const cardsBottom = 350 + LEVEL_CARD_HEIGHT;
        if (pos.y >= 350 && pos.y <= cardsBottom) {
          const index = Math.floor((pos.x - LEVEL_CARD_START) / (LEVEL_CARD_WIDTH + LEVEL_CARD_GAP));
          if (index >= 0 && index < LEVELS.length &&
              pos.x <= LEVEL_CARD_START + index * (LEVEL_CARD_WIDTH + LEVEL_CARD_GAP) + LEVEL_CARD_WIDTH) {
            state.selectedLevel = index;
          }
        } else if (pos.y >= 475 && pos.y <= 512) {
          startGame(state.selectedLevel);
        } else if (pos.y >= 520) {
          state.mode = "MENU";
        }
      } else if (state.mode === "MENU" && pos.y >= 465) {
        state.mode = "LEVEL_SELECT";
      } else if (state.mode === "PAUSED" && pos.y >= 413 && pos.y <= 451) {
        restartCurrentSector();
      } else if (state.mode === "GAMEOVER") {
        restartCurrentSector();
      } else if (state.mode !== "PLAYING") {
        next();
      } else {
        state.mouse.down = true;
      }
    }
  });
  const releasePointer = event => {
    if (event.pointerId === state.touch.moveId) state.touch.moveId = null;
    if (event.pointerId === state.touch.fireId) {
      state.touch.fireId = null;
      state.touch.fireDown = false;
    }
    if (event.pointerType !== "touch") state.mouse.down = false;
  };
  window.addEventListener("pointerup", releasePointer);
  window.addEventListener("pointercancel", releasePointer);
  muteButton.addEventListener("click", () => {
    state.muted = !state.muted;
    updateMuteButton();
    try {
      window.localStorage.setItem(AUDIO_PREF_KEY, String(state.muted));
    } catch (error) {
      console.warn("Unable to save the sound preference.", error);
    }
  });
  volumeSlider.addEventListener("input", () => {
    state.volume = Number(volumeSlider.value) / 100;
    try {
      window.localStorage.setItem(VOLUME_PREF_KEY, String(state.volume));
    } catch (error) {
      console.warn("Unable to save the volume preference.", error);
    }
  });

  function frame(timestamp) {
    const dt = state.lastFrame ? Math.min((timestamp - state.lastFrame) / 1000, .05) : 0;
    state.lastFrame = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
