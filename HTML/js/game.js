/* ==========================================================================
   IRON VEIL — match flow, player controller, combat, HUD and presentation
   ========================================================================== */
(function () {
  'use strict';
  const IV = window.IV;
  const {
    V, M4, clamp, lerp, rand, randInt, chance, choice, damp, angleLerp,
    normalizeAngle, hex, shade, Builder, rayAABB, pointSegmentDist2
  } = IV;
  const WEAPONS = IV.WEAPONS;
  const DIFFS = IV.DIFFICULTIES;
  const Bot = IV.Bot;

  const ALLY_DEFS = [
    { name: 'NOVA', role: 'assault', weapon: 'rifle', accent: '#45d9ff' },
    { name: 'ROOK', role: 'support', weapon: 'lmg', accent: '#45d9ff' },
    { name: 'ECHO', role: 'scout', weapon: 'smg', accent: '#45d9ff' }
  ];
  const ENEMY_DEFS = [
    { name: 'VIPER', role: 'assault', weapon: 'rifle', accent: '#ff5a68' },
    { name: 'KESTREL', role: 'scout', weapon: 'smg', accent: '#ff5a68' },
    { name: 'BRUTE', role: 'breacher', weapon: 'shotgun', accent: '#ff7b58' },
    { name: 'WRAITH', role: 'marksman', weapon: 'dmr', accent: '#ff4d8f' }
  ];
  const TEAM_BLUE = { base: hex('#193440'), light: hex('#285262'), pants: hex('#101a21'), vest: hex('#26333a'), skin: hex('#b78e6b') };
  const TEAM_RED = { base: hex('#3a2027'), light: hex('#5b2b36'), pants: hex('#1d1418'), vest: hex('#33282a'), skin: hex('#a97a5c') };
  const TEAM_BLUE_ALT = { base: hex('#203d43'), light: hex('#2e5b61'), pants: hex('#111d22'), vest: hex('#26383b'), skin: hex('#c49a74') };
  const TEAM_RED_ALT = { base: hex('#41272a'), light: hex('#663138'), pants: hex('#211619'), vest: hex('#3b2a2b'), skin: hex('#b98b66') };

  const $ = id => document.getElementById(id);
  const fmtTime = s => {
    s = Math.max(0, Math.ceil(s));
    const m = Math.floor(s / 60), sec = s % 60;
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  };
  const smoothstep = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  class Game {
    constructor() {
      this.state = 'menu';
      this.last = 0;
      this.menuTime = 0;
      this.time = 0;
      this.matchTimer = 480;
      this.score = { blue: 0, red: 0 };
      this.nextEntityId = 1;
      this.killLimit = 30;
      this.matchLength = 480;
      this.locked = false;
      this.testMode = false;
      this.firing = false;
      this.adsHeld = false;
      this.scoreboardVisible = false;
      this.cameraMode = 0;
      this.flashSpawnTimer = 5;
      this.fps = 60;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.frame = 0;
      this.tracers = [];
      this.particles = [];
      this.decals = [];
      this.grenades = [];
      this.pickups = [];
      this.killTimes = [];
      this.radioRows = [];
      this.lastRadioTime = 0;
      this.announceTimer = 0;
      this.minimapTick = 0;
      this.squadTick = 0;
      this.hudTick = 0;
      this.lastDamageDir = 0;
      this.settings = this.loadSettings();

      this.ui = {
        start: $('startScreen'), hud: $('hud'), pause: $('pauseScreen'), end: $('endScreen'),
        click: $('clickToPlay'), error: $('loadingError'), errorText: $('loadingErrorText'),
        deploy: $('deployBtn'), resume: $('resumeBtn'), pauseRestart: $('pauseRestartBtn'),
        quit: $('quitBtn'), replay: $('replayBtn'), menu: $('menuBtn'),
        difficulty: $('difficultyButtons'), diffDesc: $('difficultyDesc'),
        qualityButtons: Array.from(document.querySelectorAll('[data-quality]')),
        qualityDesc: $('qualityDesc'), pauseQualityDesc: $('pauseQualityDesc'),
        sens: $('sensRange'), sensVal: $('sensVal'), vol: $('volRange'), volVal: $('volVal'),
        pauseSens: $('pauseSens'), pauseSensVal: $('pauseSensVal'), pauseVol: $('pauseVol'), pauseVolVal: $('pauseVolVal'),
        healthFill: $('healthFill'), healthText: $('healthText'), armorFill: $('armorFill'), armorText: $('armorText'),
        scoreBlue: $('scoreBlue'), scoreRed: $('scoreRed'), matchClock: $('matchClock'),
        ammoMag: $('ammoMag'), ammoReserve: $('ammoReserve'), weaponName: $('weaponName'),
        grenadeCount: $('grenadeCount'), fireMode: $('fireMode'), weaponSlotLabel: $('weaponSlotLabel'),
        slots: Array.from(document.querySelectorAll('#weaponSlots .slot')),
        crosshair: $('crosshair'), hitmarker: $('hitmarker'), damageVignette: $('damageVignette'),
        lowHealth: $('lowHealth'), adsVignette: $('adsVignette'), bloodOverlay: $('bloodOverlay'), flashOverlay: $('flashOverlay'),
        flashCount: $('flashCount'), viewChip: $('viewChip'),
        killfeed: $('killfeed'), radio: $('radioFeed'), squad: $('squadList'),
        scoreboard: $('scoreboard'), sbRows: $('scoreboardRows'), sbBlue: $('sbBlue'), sbRed: $('sbRed'),
        death: $('deathScreen'), deathBy: $('deathBy'), respawn: $('respawnCount'), deathTip: $('deathTip'),
        grenadeWarn: $('grenadeWarn'), grenadeDist: $('grenadeDist'),
        announce: $('announce'), reloadWrap: $('reloadBarWrap'), reloadBar: $('reloadBar'), reloadText: $('reloadText'),
        shieldChip: $('shieldChip'), sprintChip: $('sprintChip'), crouchChip: $('crouchChip'),
        compass: $('compassCanvas'), compassBearing: $('compassBearing'), minimap: $('minimapCanvas'),
        minimapPos: $('minimapPos'), worldMarkers: $('worldMarkers'),
        pauseBlue: $('pauseBlue'), pauseRed: $('pauseRed'), fps: $('fpsCounter'),
        endKicker: $('endKicker'), endTitle: $('endTitle'), endScore: $('endScore'),
        endKills: $('endKills'), endDeaths: $('endDeaths'), endHs: $('endHs'), endAcc: $('endAcc'),
        endStreak: $('endStreak'), endScorePoints: $('endScorePoints'), endMvp: $('endMvp')
      };
      this.canvas = $('glcanvas');
      this.keys = Object.create(null);
      this.player = this.createPlayer();

      try {
        this.world = new IV.World();
        this.renderer = new IV.Renderer(this.canvas);
        this.renderer.setLevel(this.world.levelData);
        this.quality = this.settings.quality;
        this.renderer.setQuality(this.quality);
      } catch (err) {
        console.error(err);
        this.showFatal(err);
        return;
      }
      this.audio = new IV.AudioSystem();
      this.audio.setVolume(this.settings.volume);
      this.difficulty = DIFFS[this.settings.difficulty] || DIFFS.regular;
      this.audio.volume = this.settings.volume;

      this.bots = [];
      this.createBots();
      this.markerEls = new Map();
      this.createMarkers();
      this.buildMinimapBase();
      this.buildSquadList();
      this.bindUI();
      this.bindInput();
      this.applySettingsToUI();
      this.prepareMenu();
      this.updateScoreboard();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);

      window.IRONVEIL = { game: this, start: (diff) => this.startMatch(true, diff) };

      const params = new URLSearchParams(location.search);
      if (params.get('difficulty') && DIFFS[params.get('difficulty')]) {
        this.setDifficulty(params.get('difficulty'), true);
      }
      if (params.get('god') === '1') this.godMode = true;
      if (params.get('autostart') === '1') {
        setTimeout(() => this.startMatch(true), 450);
      }
    }

    /* ======================= setup / data ======================= */
    loadSettings() {
      let s = {};
      try { s = JSON.parse(localStorage.getItem('ironveil.settings') || '{}'); } catch (e) { s = {}; }
      return {
        sensitivity: clamp(Number(s.sensitivity) || 1, 0.2, 3),
        volume: s.volume === undefined ? 0.7 : clamp(Number(s.volume), 0, 1),
        difficulty: DIFFS[s.difficulty] ? s.difficulty : 'regular',
        quality: ['low', 'medium', 'high'].includes(s.quality) ? s.quality : 'medium',
        spawnProtect: 2.0
      };
    }
    saveSettings() {
      try { localStorage.setItem('ironveil.settings', JSON.stringify(this.settings)); } catch (e) { /* local file */ }
    }
    showFatal(err) {
      this.ui.error.classList.remove('hidden');
      this.ui.start.classList.add('hidden');
      this.ui.errorText.textContent = 'WebGL 2 could not start: ' + (err && err.message ? err.message : err) +
        ' — try a current version of Edge, Chrome or Firefox with hardware acceleration enabled.';
    }
    createPlayer() {
      return {
        isPlayer: true, team: 'blue', name: 'YOU',
        pos: { x: 0, y: 0, z: 30 }, velocity: { x: 0, z: 0 }, velY: 0,
        yaw: 0, pitch: 0, eyeHeight: 1.65, height: 1.8, crouchAmt: 0, crouchToggle: false,
        radius: 0.38, health: 100, armor: 75, maxHealth: 100, maxArmor: 75,
        alive: true, dead: false, deathTimer: 0, killerName: '',
        weaponIndex: 0, mags: { rifle: 30, pistol: 12 }, reserves: { rifle: 180, pistol: 72 },
        grenades: 3, nextGrenade: 0, flashbangs: 0, nextFlash: 0, flashed: 0,
        fireCooldown: 0, reloadTimer: 0, reloadTotal: 0, switchTimer: 0, throwTimer: 0,
        deathAnim: 0, deathLookYaw: 0, deathLookPitch: 0,
        slideTimer: 0, slideTotal: 0.72, slideCooldown: 0, slidePose: 0, slideDirX: 0, slideDirZ: -1, slideDustTimer: 0, lastShiftTap: -99,
        meleeTimer: 0, nextMelee: 0, meleeDone: true,
        adsT: 0, sprintT: 0, bloom: 0, recoilPitch: 0, recoilYaw: 0, recoilRoll: 0, recoilIndex: 0, lastShotAt: -99, viewKick: 0,
        bobPhase: 0, footstepTimer: 0, sway: 0, swayTarget: 0,
        muzzleTimer: 0, flashSeed: 0, viewMuzzle: { x: 0, y: 0, z: -0.8 },
        spawnProtect: 0, lastDamageTime: -100, damageFlash: 0, bloodFlash: 0, shake: 0,
        speed: 0, grounded: true, moveInput: 0, strafeInput: 0,
        kills: 0, deaths: 0, headshots: 0, streak: 0, bestStreak: 0,
        shotsFired: 0, shotsHit: 0, scorePoints: 0,
        semiLatch: false, triggerPulled: false,
        fov: 76, lastDeathBy: ''
      };
    }
    createBots() {
      const allies = ALLY_DEFS.map(d => new Bot(this, {
        name: d.name, team: 'blue', role: d.role, weapon: d.weapon, accent: d.accent,
        color: '#45d9ff'
      }));
      const enemies = ENEMY_DEFS.map(d => new Bot(this, {
        name: d.name, team: 'red', role: d.role, weapon: d.weapon, accent: d.accent,
        color: '#ff5a68'
      }));
      this.bots = allies.concat(enemies);
    }
    combatants() { return [this.player].concat(this.bots); }
    liveBots(team) {
      if (team) return this.bots.filter(b => !b.dead && b.team === team);
      return this.bots.filter(b => !b.dead);
    }
    currentWeapon() { return WEAPONS[this.currentWeaponId()]; }
    currentWeaponId() { return ['rifle', 'pistol', 'knife'][this.player.weaponIndex] || 'rifle'; }

    prepareMenu() {
      this.state = 'menu';
      this.ui.start.classList.remove('hidden');
      this.ui.hud.classList.add('hidden');
      this.ui.end.classList.add('hidden');
      this.ui.pause.classList.add('hidden');
      this.ui.click.classList.add('hidden');
      this.ui.death.classList.add('hidden');
      this.ui.scoreboard.classList.add('hidden');
      this.ui.flashOverlay.style.opacity = 0;
      this.ui.death.classList.add('hidden');
      if (document.pointerLockElement) document.exitPointerLock();
      this.tracers.length = 0; this.particles.length = 0; this.decals.length = 0;
      this.grenades.length = 0; this.pickups.length = 0;
      this.killTimes.length = 0;
      const allySpots = [
        { x: -7, z: 10 }, { x: -12, z: 13 }, { x: -3, z: 15 }
      ];
      const enemySpots = [
        { x: 10, z: -8 }, { x: 16, z: -12 }, { x: 4, z: -14 }, { x: 20, z: -3 }
      ];
      let ai = 0, ei = 0;
      for (const b of this.bots) {
        const spot = b.team === 'blue' ? allySpots[ai++ % allySpots.length] : enemySpots[ei++ % enemySpots.length];
        b.resetAt(spot, 0);
        b.deathTime = 0;
        const dx = -spot.x, dz = -spot.z;
        b.yaw = b.aimYaw = b.bodyYaw = Math.atan2(dx, -dz);
        b.state = 'patrol';
      }
      this.player.pos.x = 0; this.player.pos.z = 33;
      this.player.dead = true; // keeps player model out of preview
    }

    startMatch(skipLock = false, diffKey) {
      if (diffKey && DIFFS[diffKey]) this.setDifficulty(diffKey, true);
      this.audio.init();
      this.audio.setVolume(this.settings.volume);
      this.resetMatch();
      this.state = 'playing';
      this.testMode = !!skipLock;
      this.ui.start.classList.add('hidden');
      this.ui.end.classList.add('hidden');
      this.ui.pause.classList.add('hidden');
      this.ui.hud.classList.remove('hidden');
      this.ui.death.classList.add('hidden');
      this.ui.click.classList.add('hidden');
      this.ui.flashOverlay.style.opacity = 0;
      document.body.classList.add('playing');
      this.ui.hud.classList.remove('ads');
      this.scoreboardVisible = false;
      this.ui.scoreboard.classList.add('hidden');
      this.resetInputState();
      this.updateHUD(0);
      if (!skipLock) this.requestPointerLock();
      this.last = performance.now();
    }

    resetMatch() {
      // Rebuild the arena so each match gets a fresh set of random props.
      this.world = new IV.World();
      this.renderer.setLevel(this.world.levelData);
      this.buildMinimapBase();
      this.time = 0;
      this.matchTimer = this.matchLength;
      this.score.blue = 0;
      this.score.red = 0;
      this.killTimes.length = 0;
      this.tracers.length = 0; this.particles.length = 0; this.decals.length = 0;
      this.grenades.length = 0; this.pickups.length = 0;
      this.ui.killfeed.innerHTML = '';
      this.ui.radio.innerHTML = '';
      this.radioRows.length = 0;
      this.ui.death.classList.add('hidden');
      this.ui.grenadeWarn.classList.add('hidden');
      this.ui.announce.classList.add('hidden');
      this.announceTimer = 0;
      this.ui.scoreboard.classList.add('hidden');
      this.scoreboardVisible = false;
      const p = this.player;
      p.kills = 0; p.deaths = 0; p.headshots = 0; p.streak = 0; p.bestStreak = 0;
      p.shotsFired = 0; p.shotsHit = 0; p.scorePoints = 0;
      p.dead = false; p.alive = true; p.deathTimer = 0; p.killerName = '';
      p.weaponIndex = 0;
      p.mags.rifle = WEAPONS.rifle.mag; p.mags.pistol = WEAPONS.pistol.mag;
      p.reserves.rifle = WEAPONS.rifle.reserve; p.reserves.pistol = WEAPONS.pistol.reserve;
      p.grenades = 3; p.flashbangs = 0; p.nextFlash = 0; p.flashed = 0;
      p.deathAnim = 0; p.deathLookYaw = 0; p.deathLookPitch = 0;
      p.slideTimer = 0; p.slideCooldown = 0; p.slidePose = 0; p.lastShiftTap = -99;
      p.reloadTimer = 0; p.switchTimer = 0; p.throwTimer = 0;
      p.meleeTimer = 0; p.meleeDone = true; p.nextMelee = 0; p.nextGrenade = 0;
      p.recoilPitch = 0; p.recoilYaw = 0; p.recoilRoll = 0; p.recoilIndex = 0; p.viewKick = 0; p.bloom = 0;
      p.adsT = 0; p.sprintT = 0; p.spawnProtect = 2.5;
      p.lastDamageTime = -100; p.damageFlash = 0; p.bloodFlash = 0; p.shake = 0;
      p.crouchToggle = false;
      const enemies = this.bots.filter(b => b.team === 'red');
      const spawn = this.world.randomSpawn('blue', enemies);
      this.spawnPlayer(spawn, true);
      const blueSpawns = [{ x: -17, z: 30 }, { x: 17, z: 30 }, { x: -7, z: 24 }];
      const redSpawns = [{ x: -17, z: -30 }, { x: 17, z: -30 }, { x: 0, z: -31 }, { x: -7, z: -24 }];
      let bi = 0, ri = 0;
      for (const b of this.bots) {
        const sp = b.team === 'blue' ? blueSpawns[bi++ % blueSpawns.length] : redSpawns[ri++ % redSpawns.length];
        b.resetAt(this.world.safeSpawnNear(sp.x + rand(-1, 1), sp.z + rand(-1, 1), b.radius), this.time);
        b.deathTime = 0;
      }
      this.flashSpawnTimer = 6;
      this.spawnFlashPickup();
      this.spawnFlashPickup();
      this.updateScoreboard();
      this.updateSquadList();
      this.updateHUD(0);
    }

    spawnPlayer(point) {
      const p = this.player;
      const safe = this.world.safeSpawnNear(point.x, point.z, p.radius);
      point = safe;
      p.pos.x = point.x;
      p.pos.z = point.z;
      p.pos.y = 0;
      p.velY = 0;
      p.velocity.x = 0; p.velocity.z = 0;
      p.health = p.maxHealth;
      p.armor = p.maxArmor;
      p.dead = false;
      p.alive = true;
      p.deathTimer = 0;
      p.spawnProtect = 2.5;
      p.mags.rifle = WEAPONS.rifle.mag; p.mags.pistol = WEAPONS.pistol.mag;
      p.reserves.rifle = WEAPONS.rifle.reserve; p.reserves.pistol = WEAPONS.pistol.reserve;
      p.grenades = 3; p.flashbangs = 0; p.nextFlash = 0; p.flashed = 0;
      p.deathAnim = 0; p.deathLookYaw = 0; p.deathLookPitch = 0;
      p.slideTimer = 0; p.slideCooldown = 0; p.slidePose = 0; p.lastShiftTap = -99;
      p.reloadTimer = 0; p.switchTimer = 0; p.throwTimer = 0;
      p.meleeTimer = 0; p.meleeDone = true;
      p.recoilPitch = 0; p.recoilYaw = 0; p.recoilRoll = 0; p.recoilIndex = 0; p.viewKick = 0; p.bloom = 0;
      p.adsT = 0; p.damageFlash = 0; p.bloodFlash = 0; p.shake = 0; p.crouchToggle = false; p.crouchAmt = 0;
      p.lastDamageTime = -100;
      p.yaw = Math.atan2(-point.x, point.z);
      p.pitch = 0;
      p.eyeHeight = 1.65;
      p.height = 1.8;
      p.fireCooldown = 0;
      p.semiLatch = false;
      p.triggerPulled = false;
      this.ui.death.classList.add('hidden');
      this.updateHUD(0);
    }

    requestPointerLock() {
      try {
        const promise = this.canvas.requestPointerLock();
        if (promise && promise.catch) promise.catch(() => this.showClickToPlay());
      } catch (e) {
        this.showClickToPlay();
      }
    }
    showClickToPlay() {
      if (this.state === 'playing') this.ui.click.classList.remove('hidden');
    }

    /* ======================= UI wiring ======================= */
    applySettingsToUI() {
      this.ui.sens.value = this.settings.sensitivity;
      this.ui.sensVal.textContent = Number(this.settings.sensitivity).toFixed(2);
      this.ui.vol.value = this.settings.volume;
      this.ui.volVal.textContent = Math.round(this.settings.volume * 100) + '%';
      this.ui.pauseSens.value = this.settings.sensitivity;
      this.ui.pauseSensVal.textContent = Number(this.settings.sensitivity).toFixed(2);
      this.ui.pauseVol.value = this.settings.volume;
      this.ui.pauseVolVal.textContent = Math.round(this.settings.volume * 100) + '%';
      for (const btn of this.ui.difficulty.querySelectorAll('button')) {
        btn.classList.toggle('active', btn.dataset.diff === this.settings.difficulty);
      }
      const d = DIFFS[this.settings.difficulty] || DIFFS.regular;
      this.ui.diffDesc.textContent = d.desc;
      this.syncQualityUI();
    }
    qualityDescription(key) {
      return key === 'low'
        ? '低配：关闭实时阴影与光追反射，降低分辨率，使用简化模型，适合核显。'
        : key === 'high'
          ? '高配：4096 阴影、屏幕空间光追反射、泛光、高分辨率与精细武器模型。'
          : '中配：实时阴影、完整光照、标准分辨率与精细武器模型。';
    }
    syncQualityUI() {
      for (const btn of this.ui.qualityButtons) {
        btn.classList.toggle('active', btn.dataset.quality === this.settings.quality);
      }
      if (this.ui.qualityDesc) this.ui.qualityDesc.textContent = this.qualityDescription(this.settings.quality);
      if (this.ui.pauseQualityDesc) this.ui.pauseQualityDesc.textContent = this.qualityDescription(this.settings.quality);
    }
    setQuality(key, silent) {
      if (!['low', 'medium', 'high'].includes(key)) return;
      this.settings.quality = key;
      this.quality = key;
      if (this.renderer) this.renderer.setQuality(key);
      this.syncQualityUI();
      if (!silent) { this.saveSettings(); this.audio.ui(); }
    }
    setDifficulty(key, silent) {
      if (!DIFFS[key]) return;
      this.settings.difficulty = key;
      this.difficulty = DIFFS[key];
      for (const b of this.bots) b.diff = this.difficulty;
      for (const btn of this.ui.difficulty.querySelectorAll('button')) {
        btn.classList.toggle('active', btn.dataset.diff === key);
      }
      this.ui.diffDesc.textContent = this.difficulty.desc;
      if (!silent) { this.saveSettings(); this.audio.ui(); }
    }
    setSensitivity(v) {
      this.settings.sensitivity = clamp(Number(v), 0.2, 3);
      this.ui.sens.value = this.settings.sensitivity;
      this.ui.sensVal.textContent = this.settings.sensitivity.toFixed(2);
      this.ui.pauseSens.value = this.settings.sensitivity;
      this.ui.pauseSensVal.textContent = this.settings.sensitivity.toFixed(2);
      this.saveSettings();
    }
    setVolume(v) {
      this.settings.volume = clamp(Number(v), 0, 1);
      this.ui.vol.value = this.settings.volume;
      this.ui.volVal.textContent = Math.round(this.settings.volume * 100) + '%';
      this.ui.pauseVol.value = this.settings.volume;
      this.ui.pauseVolVal.textContent = Math.round(this.settings.volume * 100) + '%';
      this.audio.setVolume(this.settings.volume);
      this.saveSettings();
    }
    bindUI() {
      this.ui.deploy.addEventListener('click', () => this.startMatch(false));
      this.ui.resume.addEventListener('click', () => this.resume());
      this.ui.pauseRestart.addEventListener('click', () => { this.ui.pause.classList.add('hidden'); this.startMatch(false); });
      this.ui.quit.addEventListener('click', () => { this.ui.pause.classList.add('hidden'); this.prepareMenu(); });
      this.ui.replay.addEventListener('click', () => { this.ui.end.classList.add('hidden'); this.startMatch(false); });
      this.ui.menu.addEventListener('click', () => { this.ui.end.classList.add('hidden'); this.prepareMenu(); });
      this.ui.click.addEventListener('click', () => {
        this.audio.init();
        this.requestPointerLock();
      });
      for (const btn of this.ui.difficulty.querySelectorAll('button')) {
        btn.addEventListener('click', () => { this.setDifficulty(btn.dataset.diff); });
      }
      for (const btn of this.ui.qualityButtons) {
        btn.addEventListener('click', () => this.setQuality(btn.dataset.quality));
      }
      this.ui.sens.addEventListener('input', e => this.setSensitivity(e.target.value));
      this.ui.vol.addEventListener('input', e => this.setVolume(e.target.value));
      this.ui.pauseSens.addEventListener('input', e => this.setSensitivity(e.target.value));
      this.ui.pauseVol.addEventListener('input', e => this.setVolume(e.target.value));
      this.canvas.addEventListener('click', () => {
        if (this.state === 'playing' && !this.locked && !this.testMode) this.requestPointerLock();
      });
      document.addEventListener('pointerlockchange', () => {
        this.locked = document.pointerLockElement === this.canvas;
        if (this.locked) this.ui.click.classList.add('hidden');
        if (!this.locked && this.state === 'playing' && !this.testMode) this.pause();
      });
      document.addEventListener('pointerlockerror', () => {
        if (this.state === 'playing') this.showClickToPlay();
      });
      document.addEventListener('contextmenu', e => e.preventDefault());
      document.addEventListener('keydown', e => {
        if (e.code === 'F3') { e.preventDefault(); this.ui.fps.classList.toggle('hidden'); }
        if (e.code === 'Enter' && this.state === 'menu') this.startMatch(false);
      });
    }
    resetInputState() {
      this.keys = Object.create(null);
      this.firing = false;
      this.adsHeld = false;
      const p = this.player;
      if (p) { p.triggerPulled = false; p.semiLatch = false; }
    }

    bindInput() {
      // Capture F5 before the browser refresh shortcut can fire.
      window.addEventListener('keydown', e => {
        if (e.code === 'F5' || e.key === 'F5') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (this.state === 'playing' || this.state === 'paused') this.cycleCameraView();
        }
      }, true);
      window.addEventListener('keydown', e => {
        const code = e.code;
        if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
        if (this.state !== 'playing') return;
        if (code === 'Tab') {
          this.scoreboardVisible = true;
          this.ui.scoreboard.classList.remove('hidden');
          this.updateScoreboard();
          return;
        }
        if (code === 'Escape') {
          if (this.locked) document.exitPointerLock();
          else this.pause();
          return;
        }
        if (this.keys[code]) return;
        this.keys[code] = true;
        if (this.player.dead) return;
        if (code === 'Space') this.tryJump();
        if (code === 'ShiftLeft' || code === 'ShiftRight') this.trySlide();
        if (code === 'KeyC') this.player.crouchToggle = !this.player.crouchToggle;
        if (code === 'KeyR') this.startReload();
        if (code === 'KeyG') this.throwPlayerGrenade();
        if (code === 'KeyF') this.throwPlayerFlash();
        if (code === 'KeyV') this.playerMelee();
        if (code === 'Digit1') this.switchWeapon(0);
        if (code === 'Digit2') this.switchWeapon(1);
        if (code === 'Digit3') this.switchWeapon(2);
      });
      window.addEventListener('keyup', e => {
        this.keys[e.code] = false;
        if (e.code === 'Tab' && this.state === 'playing') {
          this.scoreboardVisible = false;
          this.ui.scoreboard.classList.add('hidden');
        }
      });
      window.addEventListener('blur', () => {
        this.keys = Object.create(null);
        this.firing = false;
        this.adsHeld = false;
      });
      document.addEventListener('mousemove', e => {
        if (this.state !== 'playing') return;
        if (!this.locked && !this.testMode) return;
        const p = this.player;
        if (p.dead) {
          const ds = 0.0016 * this.settings.sensitivity;
          p.deathLookYaw = normalizeAngle(p.deathLookYaw + e.movementX * ds);
          p.deathLookPitch = clamp(p.deathLookPitch - e.movementY * ds, -0.65, 0.95);
          return;
        }
        const zoom = 1 - p.adsT * 0.55;
        const s = 0.00215 * this.settings.sensitivity * zoom;
        p.yaw = normalizeAngle(p.yaw + e.movementX * s);
        p.pitch = clamp(p.pitch - e.movementY * s, -1.43, 1.43);
        p.swayTarget = clamp(-e.movementX * 0.00045, -0.03, 0.03);
      });
      document.addEventListener('mousedown', e => {
        if (this.state !== 'playing') return;
        if (!this.locked && !this.testMode) return;
        if (e.button === 0) { this.firing = true; this.player.triggerPulled = true; this.audio.init(); }
        if (e.button === 2) { this.adsHeld = true; }
      });
      document.addEventListener('mouseup', e => {
        if (e.button === 0) { this.firing = false; this.player.triggerPulled = false; this.player.semiLatch = false; }
        if (e.button === 2) this.adsHeld = false;
      });
      document.addEventListener('wheel', e => {
        if (this.state !== 'playing' || this.player.dead) return;
        if (Math.abs(e.deltaY) < 2) return;
        this.switchWeapon((this.player.weaponIndex + 1) % 3);
      }, { passive: true });
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.firing = false;
      this.adsHeld = false;
      this.keys = Object.create(null);
      if (document.pointerLockElement) document.exitPointerLock();
      this.ui.pauseBlue.textContent = this.score.blue;
      this.ui.pauseRed.textContent = this.score.red;
      this.ui.pause.classList.remove('hidden');
      this.ui.click.classList.add('hidden');
      this.ui.scoreboard.classList.add('hidden');
      this.scoreboardVisible = false;
      this.audio.ui();
    }
    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.ui.pause.classList.add('hidden');
      this.audio.init();
      this.audio.ui();
      this.resetInputState();
      this.requestPointerLock();
      this.last = performance.now();
    }
    finishMatch(winner) {
      if (this.state !== 'playing') return;
      this.state = 'over';
      this.firing = false;
      this.adsHeld = false;
      this.player.flashed = 0;
      this.ui.flashOverlay.style.opacity = 0;
      this.ui.death.classList.add('hidden');
      this.ui.grenadeWarn.classList.add('hidden');
      this.ui.click.classList.add('hidden');
      this.ui.scoreboard.classList.add('hidden');
      this.scoreboardVisible = false;
      if (document.pointerLockElement) document.exitPointerLock();
      const win = winner === 'blue';
      const draw = winner === 'draw';
      this.ui.endKicker.textContent = 'SIMULATION COMPLETE // FOUNDRY FLOOR';
      this.ui.endTitle.textContent = draw ? 'STALEMATE' : (win ? 'VICTORY' : 'DEFEAT');
      this.ui.endTitle.className = draw ? '' : (win ? 'win' : 'lose');
      this.ui.endScore.textContent = this.score.blue + ' : ' + this.score.red;
      this.ui.endKills.textContent = this.player.kills;
      this.ui.endDeaths.textContent = this.player.deaths;
      this.ui.endHs.textContent = this.player.headshots;
      const acc = this.player.shotsFired ? Math.round(this.player.shotsHit / this.player.shotsFired * 100) : 0;
      this.ui.endAcc.textContent = acc + '%';
      this.ui.endStreak.textContent = this.player.bestStreak;
      this.player.scorePoints = Math.max(0, this.player.kills * 100 + this.player.headshots * 25 - this.player.deaths * 10);
      this.ui.endScorePoints.textContent = this.player.scorePoints;
      const mvp = this.getMVP();
      this.ui.endMvp.innerHTML = 'MATCH MVP — <b>' + mvp.name + '</b>';
      this.ui.end.classList.remove('hidden');
      this.audio.ui();
    }
    getMVP() {
      const all = [{ name: this.player.name, kills: this.player.kills, deaths: this.player.deaths, hs: this.player.headshots }].concat(
        this.bots.map(b => ({ name: b.name, kills: b.kills, deaths: b.deaths, hs: b.headshots }))
      );
      all.sort((a, b) => (b.kills * 100 + b.hs * 20 - b.deaths * 8) - (a.kills * 100 + a.hs * 20 - a.deaths * 8));
      return all[0];
    }

    /* ======================= main loop ======================= */
    loop(ts) {
      const raw = this.last ? (ts - this.last) / 1000 : 0.016;
      const dt = clamp(raw, 0, 0.05);
      this.last = ts;
      this.fpsAccum += raw; this.fpsFrames++;
      if (this.fpsAccum > 0.5) {
        this.fps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0; this.fpsFrames = 0;
        if (!this.ui.fps.classList.contains('hidden')) this.ui.fps.textContent = this.fps + ' FPS';
      }
      if (this.state === 'menu') this.menuTime += dt;
      if (this.state === 'playing') this.update(dt);
      this.frame++;
      this.render();
      requestAnimationFrame(this.loop);
    }

    update(dt) {
      this.time += dt;
      this.matchTimer -= dt;
      this.updatePlayer(dt);
      for (const b of this.bots) {
        b.update(dt, this.time);
        if (!b.dead && this.world.circleCollides(b.pos.x, b.pos.z, b.radius, 0, b.height)) {
          const s = this.world.safeSpawnNear(b.pos.x, b.pos.z, b.radius);
          b.pos.x = s.x; b.pos.z = s.z; b.path = null;
        }
      }
      this.separateBots();
      this.updateGrenades(dt);
      this.updatePickups(dt);
      this.updateFlashSpawns(dt);
      this.updateEffects(dt);
      this.updateRespawns(dt);
      this.updateHUD(dt);
      if (this.state !== 'playing') return;
      this.audio.setListener(this.playerCameraPosition(), this.cameraForward(), { x: Math.cos(this.player.yaw), y: 0, z: Math.sin(this.player.yaw) });
      if (this.matchTimer <= 0) {
        const winner = this.score.blue === this.score.red ? 'draw' : (this.score.blue > this.score.red ? 'blue' : 'red');
        this.finishMatch(winner);
      }
    }

    /* ======================= player ======================= */
    tryJump() {
      const p = this.player;
      if (p.dead || !p.grounded || p.slideTimer > 0) return;
      p.velY = 6.0;
      p.grounded = false;
      this.audio.step(true);
    }

    trySlide() {
      const p = this.player;
      if (p.dead || p.slideCooldown > 0 || p.slideTimer > 0) return;
      const doubleTap = this.time - p.lastShiftTap < 0.38;
      p.lastShiftTap = this.time;
      if ((!doubleTap && p.sprintT < 0.55) || p.adsT > 0.4) return;
      if (!(this.keys.KeyW || p.speed > 2.5)) return;
      p.slideTimer = p.slideTotal;
      p.slideCooldown = 1.15;
      p.slidePose = 1;
      p.slideDirX = Math.sin(p.yaw);
      p.slideDirZ = -Math.cos(p.yaw);
      p.slideDustTimer = 0;
      this.audio.slide();
    }

    updatePlayer(dt) {
      const p = this.player;
      p.spawnProtect = Math.max(0, p.spawnProtect - dt);
      p.damageFlash = Math.max(0, p.damageFlash - dt * 1.8);
      p.bloodFlash = Math.max(0, p.bloodFlash - dt * 1.5);
      p.shake = Math.max(0, p.shake - dt * 2.2);
      p.muzzleTimer = Math.max(0, p.muzzleTimer - dt);
      p.flashed = Math.max(0, p.flashed - dt);
      p.viewKick = damp(p.viewKick, 0, 13, dt);
      p.recoilPitch = damp(p.recoilPitch, 0, 8.5, dt);
      p.recoilYaw = damp(p.recoilYaw, 0, 9, dt);
      p.recoilRoll = damp(p.recoilRoll, 0, 7, dt);
      p.bloom = Math.max(0, p.bloom - dt * 0.014);
      p.sway = damp(p.sway, p.swayTarget, 10, dt);
      p.swayTarget = damp(p.swayTarget, 0, 3.5, dt);
      p.adsT = damp(p.adsT, this.adsHeld && this.currentWeaponId() !== 'knife' && !p.dead && p.reloadTimer <= 0 && p.sprintT < 0.3 && p.slideTimer <= 0 ? 1 : 0, 11, dt);
      p.sprintT = damp(p.sprintT, (this.keys.ShiftLeft || this.keys.ShiftRight) && p.moveInput > 0.1 && !this.adsHeld && !p.dead ? 1 : 0, 9, dt);
      p.fireCooldown = Math.max(0, p.fireCooldown - dt);
      p.switchTimer = Math.max(0, p.switchTimer - dt);
      p.throwTimer = Math.max(0, p.throwTimer - dt);
      p.nextMelee = Math.max(0, p.nextMelee - dt);
      p.nextGrenade = Math.max(0, p.nextGrenade - dt);
      p.nextFlash = Math.max(0, p.nextFlash - dt);
      p.slideCooldown = Math.max(0, p.slideCooldown - dt);

      if (p.dead) {
        p.deathTimer -= dt;
        p.deathAnim = Math.min(1, p.deathAnim + dt / 1.55);
        this.ui.respawn.textContent = Math.max(0, Math.ceil(p.deathTimer));
        if (p.deathTimer <= 0) this.respawnPlayer();
        return;
      }

      if (p.reloadTimer > 0) {
        p.reloadTimer -= dt;
        if (p.reloadTimer <= 0) this.finishReload();
      }
      if (p.meleeTimer > 0) {
        p.meleeTimer -= dt;
        if (!p.meleeDone && p.meleeTimer < 0.13) {
          p.meleeDone = true;
          this.resolvePlayerMelee();
        }
      }

      // movement intent
      let ix = 0, iz = 0;
      if (this.keys.KeyW) iz += 1;
      if (this.keys.KeyS) iz -= 1;
      if (this.keys.KeyD) ix += 1;
      if (this.keys.KeyA) ix -= 1;
      const inLen = Math.hypot(ix, iz);
      if (inLen > 0) { ix /= inLen; iz /= inLen; }
      p.moveInput = iz;
      p.strafeInput = ix;
      const slideActive = p.slideTimer > 0;
      if (slideActive) p.slideTimer = Math.max(0, p.slideTimer - dt);
      p.slidePose = damp(p.slidePose, slideActive ? 1 : 0, slideActive ? 18 : 8, dt);
      const crouchHeld = this.keys.ControlLeft || this.keys.ControlRight || p.crouchToggle;
      if (crouchHeld || slideActive) p.sprintT = damp(p.sprintT, 0, 12, dt);
      const sprinting = !slideActive && p.sprintT > 0.45 && !crouchHeld && !this.adsHeld;
      p.crouchAmt = damp(p.crouchAmt, (crouchHeld || slideActive) ? 1 : 0, 10, dt);
      p.eyeHeight = lerp(1.65, 1.12, p.crouchAmt) - p.slidePose * 0.24;
      p.height = lerp(1.8, 1.34, p.crouchAmt);
      const crouchSpeed = lerp(1, 0.53, p.crouchAmt);
      const speed = (sprinting ? 7.8 : 5.15) * crouchSpeed * (this.adsHeld ? 0.66 : 1);
      const fwdX = Math.sin(p.yaw), fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw), rightZ = Math.sin(p.yaw);
      let targetX, targetZ;
      if (slideActive) {
        const prog = 1 - p.slideTimer / p.slideTotal;
        const slideSpeed = lerp(10.5, 3.8, clamp(prog, 0, 1));
        targetX = p.slideDirX * slideSpeed + rightX * ix * 2.0;
        targetZ = p.slideDirZ * slideSpeed + rightZ * ix * 2.0;
      } else {
        targetX = (fwdX * iz + rightX * ix) * speed;
        targetZ = (fwdZ * iz + rightZ * ix) * speed;
      }
      const accel = slideActive ? 22 : (p.grounded ? 13 : 4);
      p.velocity.x = damp(p.velocity.x, targetX, accel, dt);
      p.velocity.z = damp(p.velocity.z, targetZ, accel, dt);
      const oldX = p.pos.x, oldZ = p.pos.z;
      this.world.moveCircle(p.pos, p.velocity.x * dt, p.velocity.z * dt, p.radius, p.height);
      const moved = Math.hypot(p.pos.x - oldX, p.pos.z - oldZ);
      p.speed = dt > 0 ? moved / dt : 0;
      if (moved < 0.0005 && inLen > 0.1) {
        p.velocity.x *= 0.2; p.velocity.z *= 0.2;
      }
      if (slideActive) {
        p.slideDustTimer -= dt;
        if (p.slideDustTimer <= 0) {
          p.slideDustTimer = 0.055;
          this.particles.push({
            pos: { x: p.pos.x + rand(-0.25, 0.25), y: 0.06, z: p.pos.z + rand(-0.25, 0.25) },
            vel: { x: -p.slideDirX * rand(0.5, 1.6) + rand(-0.5, 0.5), y: rand(0.05, 0.35), z: -p.slideDirZ * rand(0.5, 1.6) + rand(-0.5, 0.5) },
            life: rand(0.35, 0.7), maxLife: 0.7, size: rand(0.10, 0.22),
            color: [0.48, 0.50, 0.46, 0.18], gravity: -0.1, drag: 1.6, grow: 0.7, type: 'smoke'
          });
        }
      }
      p.velY -= 18 * dt;
      p.pos.y += p.velY * dt;
      if (p.pos.y <= 0) {
        p.pos.y = 0; p.velY = 0; p.grounded = true;
      }
      if (p.grounded && p.speed > 0.4 && !slideActive) {
        p.bobPhase += p.speed * dt * 1.7;
        p.footstepTimer -= dt;
        if (p.footstepTimer <= 0) {
          p.footstepTimer = p.speed > 5.5 ? 0.31 : (p.crouchAmt > 0.5 ? 0.62 : 0.44);
          this.audio.step(p.speed > 5.5);
        }
      }
      // health regeneration after a quiet period
      if (p.health < p.maxHealth && this.time - p.lastDamageTime > 6.5) {
        p.health = Math.min(p.maxHealth, p.health + 7.5 * dt);
      }

      const w = this.currentWeapon();
      const auto = w.auto;
      if (p.fireCooldown <= 0 && (this.firing || (p.triggerPulled && !auto && !p.semiLatch))) {
        this.tryPlayerFire();
      }
      if (!this.firing) p.semiLatch = false;
      if (this.world.circleCollides(p.pos.x, p.pos.z, p.radius, p.pos.y, p.height)) {
        const s = this.world.safeSpawnNear(p.pos.x, p.pos.z, p.radius);
        p.pos.x = s.x; p.pos.z = s.z; p.pos.y = 0; p.velY = 0;
      }
      this.resolvePlayerBotOverlap();
    }

    playerCameraPosition() {
      const p = this.player;
      const bobAmt = clamp(p.speed / 6, 0, 1) * (1 - p.adsT * 0.75);
      const bobY = Math.sin(p.bobPhase * 2) * 0.032 * bobAmt;
      const bobX = Math.cos(p.bobPhase) * 0.022 * bobAmt;
      const rightX = Math.cos(p.yaw), rightZ = Math.sin(p.yaw);
      return {
        x: p.pos.x + rightX * bobX,
        y: p.pos.y + (p.dead ? 0.32 : p.eyeHeight) + bobY,
        z: p.pos.z + rightZ * bobX
      };
    }
    cameraForward() {
      const p = this.player;
      const yaw = p.yaw, pitch = clamp(p.pitch + p.recoilPitch, -1.5, 1.5);
      return { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
    }
    cycleCameraView() {
      this.cameraMode = (this.cameraMode + 1) % 3;
      const names = ['第一人称 · FIRST PERSON', '第三人称 · THIRD PERSON', '第二人称 · OVER-SHOULDER'];
      this.announce(names[this.cameraMode], 0.9);
      this.updateViewChip();
    }
    updateViewChip() {
      const tags = ['1ST', '3RD', '2ND'];
      if (this.ui.viewChip) this.ui.viewChip.textContent = 'F5 · ' + tags[this.cameraMode];
    }
    getCamera() {
      const p = this.player;
      let pos = this.playerCameraPosition();
      let yaw = p.yaw + p.recoilYaw;
      let pitch = p.pitch + p.recoilPitch;
      let roll = p.strafeInput * -0.012 + Math.sin(p.bobPhase) * 0.0035 - p.slidePose * 0.085 + p.recoilRoll;
      let fov = lerp(76, this.currentWeaponId() === 'rifle' ? 48 : 58, p.adsT);
      fov += p.sprintT * 4.5 + p.slidePose * 5 + p.viewKick * 1.6;
      if (p.adsT > 0.04 && !p.dead) {
        yaw += Math.sin(this.time * 1.35) * 0.0017 * p.adsT * (1 - p.crouchAmt * 0.45);
        pitch += Math.sin(this.time * 1.9 + 1.1) * 0.0011 * p.adsT;
      }
      if (p.dead) {
        // Fall to the floor while the camera drifts back into an orbit.
        const t = clamp(p.deathAnim, 0, 1);
        const ease = t * t * (3 - 2 * t);
        const angle = p.yaw + p.deathLookYaw;
        const radius = lerp(0.3, 3.9, ease);
        const center = { x: p.pos.x, y: p.pos.y + 0.38, z: p.pos.z };
        pos = {
          x: center.x - Math.sin(angle) * radius,
          y: center.y + lerp(1.28, 1.62 + p.deathLookPitch * 0.9, ease),
          z: center.z + Math.cos(angle) * radius
        };
        const dx = center.x - pos.x, dz = center.z - pos.z, dy = center.y - pos.y;
        yaw = Math.atan2(dx, -dz);
        pitch = Math.atan2(dy, Math.hypot(dx, dz));
        roll = lerp(0.42, 0.16, ease);
        fov = 68;
        return { pos, yaw, pitch, roll, fov };
      }
      if (this.cameraMode > 0) {
        const third = this.cameraMode === 1;
        const back = third ? 3.6 : 2.7;
        const rightOff = third ? 0.82 : 0.72;
        const upOff = third ? 0.82 : 0.28;
        const rx = Math.cos(yaw), rz = Math.sin(yaw);
        const fx = Math.sin(yaw), fz = -Math.cos(yaw);
        const eye = pos;
        let want = {
          x: eye.x + rx * rightOff - fx * back,
          y: eye.y + upOff,
          z: eye.z + rz * rightOff - fz * back
        };
        const dx = want.x - eye.x, dy = want.y - eye.y, dz = want.z - eye.z;
        const dist = Math.hypot(dx, dy, dz);
        const hit = this.world.raycast(eye.x, eye.y, eye.z, dx / dist, dy / dist, dz / dist, dist + 0.1);
        if (hit && hit.t < dist) {
          const safe = Math.max(0.35, hit.t - 0.25);
          want = { x: eye.x + dx / dist * safe, y: eye.y + dy / dist * safe, z: eye.z + dz / dist * safe };
        }
        want.y = Math.max(0.35, want.y);
        pos = want;
      }
      if (p.shake > 0.001) {
        const sh = p.shake;
        yaw += Math.sin(this.time * 57) * 0.0022 * sh;
        pitch += Math.sin(this.time * 71 + 1.2) * 0.0018 * sh;
        roll += Math.sin(this.time * 43) * 0.008 * sh;
      }
      return { pos, yaw, pitch: clamp(pitch, -1.53, 1.53), roll, fov };
    }
    getMenuCamera() {
      const a = this.menuTime * 0.055;
      const r = 27;
      const pos = { x: Math.sin(a) * r, y: 13.5 + Math.sin(this.menuTime * 0.21) * 1.1, z: Math.cos(a) * r };
      const dx = -pos.x, dz = -pos.z;
      const yaw = Math.atan2(dx, -dz);
      const pitch = Math.atan2(1.5 - pos.y, Math.hypot(dx, dz));
      return { pos, yaw, pitch, roll: 0, fov: 58 };
    }

    /* ======================= weapons ======================= */
    switchWeapon(index) {
      const p = this.player;
      if (p.dead || p.weaponIndex === index || p.switchTimer > 0) return;
      p.weaponIndex = index;
      p.switchTimer = 0.32;
      p.reloadTimer = 0;
      p.adsT = 0;
      this.audio.reload(0);
      this.updateWeaponHUD();
    }
    startReload() {
      const p = this.player;
      if (p.dead || p.reloadTimer > 0 || p.switchTimer > 0) return;
      const id = this.currentWeaponId();
      const w = WEAPONS[id];
      if (w.melee) return;
      if (p.mags[id] >= w.mag || p.reserves[id] <= 0) return;
      p.reloadTotal = w.reload;
      p.reloadTimer = w.reload;
      p.reloadSoundStage = 0;
      p.adsT = 0;
      this.audio.reload(0);
    }
    finishReload() {
      const p = this.player;
      const id = this.currentWeaponId();
      const w = WEAPONS[id];
      if (w.melee) { p.reloadTimer = 0; return; }
      const need = w.mag - p.mags[id];
      const take = Math.min(need, p.reserves[id]);
      p.mags[id] += take;
      p.reserves[id] -= take;
      p.reloadTimer = 0;
      this.audio.reload(2);
    }
    currentSpread() {
      const p = this.player;
      const w = this.currentWeapon();
      if (w.melee) return 0;
      let spread = lerp(w.hipSpread, w.adsSpread, p.adsT);
      spread *= 1 + clamp(p.speed / 6.5, 0, 1.4) * 1.15;
      spread *= 1 - p.crouchAmt * 0.3;
      spread += p.bloom;
      if (p.sprintT > 0.4) spread *= 1.7;
      if (p.slideTimer > 0) spread *= 2.1;
      return spread;
    }
    tryPlayerFire() {
      const p = this.player;
      const id = this.currentWeaponId();
      const w = WEAPONS[id];
      if (p.dead || p.reloadTimer > 0 || p.switchTimer > 0 || p.meleeTimer > 0.12) return;
      if (w.melee) {
        this.playerMelee();
        return;
      }
      if (p.mags[id] <= 0) {
        p.fireCooldown = 0.25;
        p.triggerPulled = false;
        this.audio.empty();
        this.startReload();
        return;
      }
      if (!w.auto) { p.semiLatch = true; p.triggerPulled = false; }
      p.shotsFired++;
      p.mags[id]--;
      p.fireCooldown = 60 / w.rpm;
      p.muzzleTimer = 0.055;
      p.flashSeed = Math.random();
      if (this.time - p.lastShotAt > 0.55) p.recoilIndex = 0;
      p.lastShotAt = this.time;
      const shotN = p.recoilIndex++;
      const adsFactor = 1 - p.adsT * 0.58;
      const climb = 1 + Math.min(shotN, 12) * 0.055;
      p.viewKick = Math.min(1.8, p.viewKick + (0.65 + w.recoil * 0.18) * adsFactor);
      p.recoilPitch += (0.0075 + w.recoil * 0.0042) * climb * adsFactor;
      p.recoilYaw += (Math.sin(shotN * 1.73) * 0.75 + rand(-0.45, 0.45)) * (0.0032 + w.recoil * 0.0011) * adsFactor;
      p.recoilRoll += rand(-1, 1) * (0.004 + w.recoil * 0.0015) * adsFactor;
      p.shake = Math.min(1.2, p.shake + (0.045 + w.recoil * 0.012) * adsFactor);
      p.bloom = Math.min(0.055, p.bloom + w.hipSpread * 0.34);
      this.audio.shot(id, null, true);
      const eye = this.cameraMode !== 0 ? this.getCamera().pos : this.playerCameraPosition();
      const yaw = p.yaw + p.recoilYaw;
      const pitch = clamp(p.pitch + p.recoilPitch, -1.5, 1.5);
      const baseDir = {
        x: Math.sin(yaw) * Math.cos(pitch),
        y: Math.sin(pitch),
        z: -Math.cos(yaw) * Math.cos(pitch)
      };
      const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      const up = { x: 0, y: 1, z: 0 };
      const spread = this.currentSpread();
      const muzzle = this.getPlayerMuzzle();
      let hitSomething = false;
      let headHit = false;
      const pellets = w.id === 'shotgun' ? w.pellets : 1;
      for (let i = 0; i < pellets; i++) {
        const g1 = (Math.random() + Math.random() - 1);
        const g2 = (Math.random() + Math.random() - 1);
        let dx = baseDir.x + right.x * g1 * spread + up.x * g2 * spread;
        let dy = baseDir.y + (g2 * spread) * 0.8;
        let dz = baseDir.z + right.z * g1 * spread + up.z * g2 * spread;
        const len = Math.hypot(dx, dy, dz) || 1;
        dx /= len; dy /= len; dz /= len;
        const hit = this.traceShot(eye, { x: dx, y: dy, z: dz }, w.range, p);
        const end = hit.point;
        const color = [1.0, 0.84, 0.46, 1];
        this.tracers.push({ a: { x: muzzle.x, y: muzzle.y, z: muzzle.z }, b: { x: end.x, y: end.y, z: end.z }, life: 0.085, maxLife: 0.085, width: 0.014, color });
        if (hit.type === 'bot' && hit.character.team !== p.team) {
          const dist = hit.t;
          let dmg = w.damage * (hit.head ? w.headMult : 1);
          if (w.id === 'shotgun') dmg *= clamp(1 - dist / w.range * 0.55, 0.4, 1);
          if (w.id === 'smg') dmg *= clamp(1 - dist / w.range * 0.25, 0.7, 1);
          hitSomething = true;
          headHit = headHit || hit.head;
          this.damageBot(hit.character, dmg, p, hit.head, hit.point, { x: dx, y: dy, z: dz });
          this.spawnBlood(hit.point, { x: dx, y: dy, z: dz }, hit.head);
          this.audio.hit(hit.head);
          this.showHitmarker(hit.head);
        } else if (hit.type === 'world') {
          this.spawnImpact(hit.point, hit.normal, 'concrete');
          this.audio.impact(hit.point);
          this.addDecal(hit.point, hit.normal, 0.09, [0.015, 0.018, 0.018, 0.65]);
        }
      }
      if (hitSomething) p.shotsHit++;
      if (hitSomething && headHit && chance(0.15)) this.audio.hit(true);
      this.alertBotsToSound(muzzle, p, 1);
      this.spawnShell(muzzle, right);
      if (p.mags[id] === 0) setTimeout(() => this.startReload(), 180);
    }
    getPlayerMuzzle() {
      const p = this.player;
      const eye = this.playerCameraPosition();
      const yaw = p.yaw, pitch = clamp(p.pitch + p.recoilPitch, -1.5, 1.5);
      const fwd = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
      const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      return { x: eye.x + fwd.x * 0.68 + right.x * 0.16, y: eye.y + fwd.y * 0.68 - 0.10, z: eye.z + fwd.z * 0.68 + right.z * 0.16 };
    }
    spawnShell(muzzle, right) {
      const pos = { x: muzzle.x - right.x * 0.2, y: muzzle.y, z: muzzle.z - right.z * 0.2 };
      this.particles.push({
        pos, vel: { x: right.x * rand(1, 2.2) + rand(-0.4, 0.4), y: rand(0.5, 1.4), z: right.z * rand(1, 2.2) + rand(-0.4, 0.4) },
        life: 0.8, maxLife: 0.8, size: 0.026, color: [0.9, 0.65, 0.24, 1],
        gravity: 12, drag: 0.6, grow: 0, type: 'debris'
      });
    }

    traceShot(origin, dir, range, shooter) {
      let bestT = range;
      let type = 'none';
      let character = null;
      let head = false;
      let normal = { x: 0, y: 1, z: 0 };
      const wh = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, range);
      if (wh) {
        bestT = wh.t; type = 'world'; normal = wh.normal;
      }
      for (const c of this.combatants()) {
        if (c === shooter || c.dead || !c.alive || c.team === shooter.team) continue;
        const boxes = this.hitboxes(c);
        for (const box of boxes) {
          const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, box.minx, box.miny, box.minz, box.maxx, box.maxy, box.maxz);
          if (t >= 0 && t < bestT) {
            bestT = t; type = c.isPlayer ? 'player' : 'bot'; character = c; head = box.head;
          }
        }
      }
      return {
        type, character, head, t: bestT, normal,
        point: { x: origin.x + dir.x * bestT, y: origin.y + dir.y * bestT, z: origin.z + dir.z * bestT }
      };
    }
    hitboxes(c) {
      const crouch = c.isPlayer ? c.crouchAmt : c.crouchAmt;
      const headY = c.isPlayer ? c.pos.y + c.eyeHeight : c.pos.y + (1.64 - 0.36 * crouch);
      const top = c.pos.y + (c.isPlayer ? c.eyeHeight + 0.08 : 1.78 - 0.36 * crouch);
      const headHalf = 0.19 - crouch * 0.02;
      const bodyTop = headY - 0.16;
      return [
        {
          minx: c.pos.x - 0.32, miny: c.pos.y + 0.22, minz: c.pos.z - 0.30,
          maxx: c.pos.x + 0.32, maxy: bodyTop, maxz: c.pos.z + 0.30, head: false
        },
        {
          minx: c.pos.x - headHalf, miny: headY - 0.17, minz: c.pos.z - headHalf,
          maxx: c.pos.x + headHalf, maxy: Math.min(top, headY + 0.18), maxz: c.pos.z + headHalf, head: true
        }
      ];
    }
    playerMelee() {
      const p = this.player;
      if (p.dead || p.nextMelee > 0 || p.meleeTimer > 0) return;
      p.meleeTimer = 0.30;
      p.meleeDone = false;
      p.nextMelee = 0.72;
      this.audio.reload(1);
      this.swayKick(0.01);
    }
    resolvePlayerMelee() {
      const p = this.player;
      const eye = this.playerCameraPosition();
      const fwd = this.cameraForward();
      let best = null, bestD = 2.6;
      for (const b of this.bots) {
        if (b.dead || b.team === p.team) continue;
        const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.7) continue;
        const dot = (dx / (d || 1)) * fwd.x + (dz / (d || 1)) * fwd.z;
        if (dot < 0.35) continue;
        if (!this.world.losClear(eye, IV.characterChest(b))) continue;
        if (d < bestD) { bestD = d; best = b; }
      }
      if (best) {
        this.damageBot(best, 100, p, false, IV.characterChest(best));
        this.spawnBlood(IV.characterChest(best), fwd, false);
        this.audio.hit(false);
        this.showHitmarker(false);
        this.audio.impact(IV.characterChest(best));
      }
      for (let i = 0; i < 5; i++) {
        this.particles.push({
          pos: { x: eye.x + fwd.x * 1.2, y: eye.y - 0.25, z: eye.z + fwd.z * 1.2 },
          vel: { x: fwd.x * rand(1, 3) + rand(-1, 1), y: rand(-0.5, 0.8), z: fwd.z * rand(1, 3) + rand(-1, 1) },
          life: 0.18, maxLife: 0.18, size: 0.05, color: [0.65, 0.85, 0.9, 0.35],
          gravity: 4, drag: 2, grow: 0.2, type: 'smoke'
        });
      }
    }
    throwPlayerGrenade() {
      const p = this.player;
      if (p.dead || p.grenades <= 0 || p.nextGrenade > 0) {
        if (p.grenades <= 0) this.audio.empty();
        return;
      }
      p.grenades--;
      p.nextGrenade = 0.9;
      p.throwTimer = 0.35;
      const eye = this.playerCameraPosition();
      const fwd = this.cameraForward();
      const pos = { x: eye.x + fwd.x * 0.55, y: eye.y - 0.08, z: eye.z + fwd.z * 0.55 };
      const vel = {
        x: fwd.x * 11.5 + p.velocity.x * 0.35,
        y: fwd.y * 11.5 + 3.8,
        z: fwd.z * 11.5 + p.velocity.z * 0.35
      };
      this.grenades.push({ pos, vel, fuse: 2.35, owner: p, team: p.team, radius: 0.13, bounces: 0, flash: 0, kind: 'frag' });
      this.audio.reload(1);
    }
    throwPlayerFlash() {
      const p = this.player;
      if (p.dead || p.flashbangs <= 0 || p.nextFlash > 0) {
        if (p.flashbangs <= 0) this.audio.empty();
        return;
      }
      p.flashbangs--;
      p.nextFlash = 0.9;
      p.throwTimer = 0.35;
      const eye = this.playerCameraPosition();
      const fwd = this.cameraForward();
      const pos = { x: eye.x + fwd.x * 0.55, y: eye.y - 0.06, z: eye.z + fwd.z * 0.55 };
      this.grenades.push({
        pos,
        vel: { x: fwd.x * 9.0 + p.velocity.x * 0.35, y: fwd.y * 9.0 + 3.0, z: fwd.z * 9.0 + p.velocity.z * 0.35 },
        fuse: 1.65, owner: p, team: p.team, radius: 0.14, bounces: 0, flash: 0, kind: 'flash'
      });
      this.audio.reload(1);
    }
    spawnFlashPickup() {
      const flashCount = this.pickups.filter(u => u.type === 'flash').length;
      if (flashCount >= 3) return;
      const spot = this.world.randomNavPoint({ x: rand(-20, 20), z: rand(-20, 20) }, 18);
      this.pickups.push({ x: spot.x, z: spot.z, y: 0.55, type: 'flash', life: 38, phase: rand(0, 6) });
    }
    flashPlayer(seconds) {
      const p = this.player;
      if (p.dead) return;
      p.flashed = Math.max(p.flashed, seconds || 3);
      this.ui.flashOverlay.classList.remove('blind');
      void this.ui.flashOverlay.offsetWidth;
      this.ui.flashOverlay.classList.add('blind');
      this.audio.flashbang();
      this.announce('FLASHED · 致盲', 1.1);
    }
    flashBurst(g) {
      const pos = g.pos;
      this.lastFlashPos = { x: pos.x, y: pos.y, z: pos.z };
      this.audio.flashbang(pos);
      const eye = this.playerCameraPosition();
      const pd = Math.hypot(eye.x - pos.x, eye.y - pos.y, eye.z - pos.z);
      if (pd < 16) this.player.shake = Math.min(1.6, this.player.shake + (1 - pd / 16) * 1.2);
      for (let i = 0; i < 22; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(0.5, 4);
        this.particles.push({
          pos: { x: pos.x, y: pos.y + 0.15, z: pos.z },
          vel: { x: Math.cos(a) * sp, y: rand(0.4, 3), z: Math.sin(a) * sp },
          life: rand(0.25, 0.65), maxLife: 0.65, size: rand(0.04, 0.12),
          color: [1, 1, 1, 0.95], gravity: 1, drag: 2.2, grow: 0.2, type: 'spark'
        });
      }
      this.particles.push({
        pos: { x: pos.x, y: pos.y + 0.2, z: pos.z },
        vel: { x: 0, y: 0.2, z: 0 }, life: 0.35, maxLife: 0.35, size: 1.6,
        color: [1, 1, 1, 1], gravity: 0, drag: 0, grow: 7.0, type: 'fire'
      });
      const r = 4.5; // three navigation cells (1.5m each)
      for (const c of this.combatants()) {
        if (c.dead || c.team === g.team) continue;
        const chest = IV.characterChest(c);
        if (Math.hypot(chest.x - pos.x, chest.z - pos.z) > r) continue;
        if (!this.world.losClear({ x: pos.x, y: pos.y + 0.15, z: pos.z }, chest)) continue;
        if (c.isPlayer) this.flashPlayer(3);
        else {
          c.flashed = Math.max(c.flashed || 0, 3);
          c.flashDuration = 3;
          c.target = null;
          c.targetVisible = false;
          c.crouchTarget = 0;
          if (chance(0.6)) this.radio(c, 'I can\'t see! Flash!', 'pain');
        }
      }
    }

    /* ======================= bot combat hooks ======================= */
    botMuzzle(bot) {
      const eye = bot.eye();
      const cp = Math.cos(bot.aimPitch), sp = Math.sin(bot.aimPitch);
      const fwd = { x: Math.sin(bot.aimYaw) * cp, y: sp, z: -Math.cos(bot.aimYaw) * cp };
      const right = { x: Math.cos(bot.aimYaw), z: Math.sin(bot.aimYaw) };
      return {
        x: eye.x + fwd.x * 0.62 + right.x * 0.17,
        y: eye.y + fwd.y * 0.62 - 0.12,
        z: eye.z + fwd.z * 0.62 + right.z * 0.17
      };
    }
    botFire(bot, muzzle) {
      const w = bot.weapon;
      const aim = bot.getAimPointForShot();
      if (!aim) return;
      let dx = aim.x - muzzle.x, dy = aim.y - muzzle.y, dz = aim.z - muzzle.z;
      let len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
      const pellets = w.id === 'shotgun' ? 6 : 1;
      const teamColor = bot.team === 'blue' ? [0.30, 0.88, 1.0, 0.8] : [1.0, 0.36, 0.28, 0.82];
      let anyPlayerHit = false;
      this.audio.shot(w.id, muzzle, false);
      for (let i = 0; i < pellets; i++) {
        let sx = dx, sy = dy, sz = dz;
        if (pellets > 1) {
          const spread = 0.035;
          const rx = Math.cos(bot.aimYaw), rz = Math.sin(bot.aimYaw);
          const ox = rand(-spread, spread), oy = rand(-spread, spread);
          sx += rx * ox; sy += oy; sz += rz * ox;
          len = Math.hypot(sx, sy, sz) || 1; sx /= len; sy /= len; sz /= len;
        }
        const hit = this.traceShot(muzzle, { x: sx, y: sy, z: sz }, w.range, bot);
        const end = hit.point;
        this.tracers.push({
          a: { x: muzzle.x, y: muzzle.y, z: muzzle.z },
          b: { x: end.x, y: end.y, z: end.z },
          life: 0.11, maxLife: 0.11, width: 0.017, color: teamColor
        });
        if (hit.type === 'player') {
          anyPlayerHit = true;
          const dmg = w.botDamage * bot.diff.damageMul * (hit.head ? 1.5 : 1);
          this.damagePlayer(dmg, bot, hit.head, hit.point);
          this.spawnBlood(hit.point, { x: sx, y: sy, z: sz }, hit.head);
        } else if (hit.type === 'bot' && hit.character.team !== bot.team) {
          const dmg = w.botDamage * bot.diff.damageMul * (hit.head ? 1.45 : 1);
          this.damageBot(hit.character, dmg, bot, hit.head, hit.point, { x: sx, y: sy, z: sz });
          this.spawnBlood(hit.point, { x: sx, y: sy, z: sz }, hit.head);
        } else if (hit.type === 'world') {
          if (i < 2) {
            this.spawnImpact(hit.point, hit.normal, 'concrete');
            if (chance(0.6)) this.addDecal(hit.point, hit.normal, 0.08, [0.015, 0.018, 0.018, 0.5]);
          }
        }
        // near-miss feedback
        if (hit.type !== 'player' && !anyPlayerHit) {
          const eye = this.playerCameraPosition();
          const pd = Math.sqrt(pointSegmentDist2(eye.x, eye.y, eye.z, muzzle.x, muzzle.y, muzzle.z, end.x, end.y, end.z));
          if (pd < 2.2 && chance(0.55)) {
            this.audio.whiz(eye);
            this.player.shake = Math.min(1.2, this.player.shake + 0.10);
          }
        }
        // suppression on bots near the bullet path
        for (const b of this.bots) {
          if (b.dead || b.team === bot.team) continue;
          const chest = IV.characterChest(b);
          const d2 = pointSegmentDist2(chest.x, chest.y, chest.z, muzzle.x, muzzle.y, muzzle.z, end.x, end.y, end.z);
          if (d2 < 4.0) b.suppression = Math.min(2.3, b.suppression + 0.10);
        }
      }
      this.muzzleSmoke(muzzle, bot);
      this.alertBotsToSound(muzzle, bot, 1);
    }
    muzzleSmoke(muzzle, bot) {
      const p = bot ? { x: muzzle.x, y: muzzle.y, z: muzzle.z } : muzzle;
      this.particles.push({
        pos: p, vel: { x: rand(-0.2, 0.2), y: rand(0.1, 0.5), z: rand(-0.2, 0.2) },
        life: 0.45, maxLife: 0.45, size: 0.10, color: [0.55, 0.55, 0.52, 0.16],
        gravity: -0.2, drag: 1.8, grow: 0.55, type: 'smoke'
      });
    }
    alertBotsToSound(pos, source, loudness) {
      for (const b of this.bots) {
        if (b.dead || b.team === source.team) continue;
        b.hear(pos, source, loudness || 1);
      }
      // allied squad also reacts to the player's contact
      if (source.isPlayer) {
        for (const b of this.bots) {
          if (b.dead || b.team !== source.team) continue;
          if (b.state === 'patrol' && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < 24 && chance(0.25)) {
            b.lastSeenPos = null;
          }
        }
      }
    }
    reportContact(bot, target) {
      for (const other of this.bots) {
        if (other === bot || other.dead || other.team !== bot.team) continue;
        if (Math.hypot(other.pos.x - bot.pos.x, other.pos.z - bot.pos.z) < 34) {
          other.receiveIntel(target.pos, bot);
        }
      }
    }
    damageBot(bot, amount, attacker, head, point, dir) {
      if (!bot || bot.dead) return;
      if (bot.spawnProtect > 0) {
        if (attacker && attacker.isPlayer) this.spawnShieldHit(point || IV.characterChest(bot));
        return;
      }
      bot.onDamaged(amount, attacker, head, point || null);
    }
    damagePlayer(amount, attacker, head, point) {
      const p = this.player;
      if (p.dead || p.spawnProtect > 0 || this.godMode) {
        if (p.spawnProtect > 0) this.spawnShieldHit(point || this.playerCameraPosition());
        return;
      }
      if (head) amount *= 1.0;
      const absorbed = Math.min(p.armor, amount * 0.55);
      p.armor -= absorbed;
      p.health -= amount - absorbed;
      p.lastDamageTime = this.time;
      p.damageFlash = Math.min(1.2, p.damageFlash + 0.55 + amount * 0.012);
      p.bloodFlash = Math.min(1, p.bloodFlash + 0.30 + amount * 0.012 + (head ? 0.25 : 0));
      p.shake = Math.min(1.4, p.shake + 0.45 + amount * 0.008);
      p.recoilRoll += rand(-1, 1) * (0.018 + amount * 0.0006);
      p.recoilPitch -= 0.006 + amount * 0.00025;
      this.audio.hurt();
      if (attacker) {
        const dx = p.pos.x - attacker.pos.x, dz = p.pos.z - attacker.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        p.velocity.x += dx / d * Math.min(1.8, amount * 0.06);
        p.velocity.z += dz / d * Math.min(1.8, amount * 0.06);
        this.showDamageDirection(attacker.pos);
      }
      if (p.health <= 0) this.killPlayer(attacker, head);
    }
    showDamageDirection(pos) {
      const p = this.player;
      const dx = pos.x - p.pos.x, dz = pos.z - p.pos.z;
      const yaw = Math.atan2(dx, -dz);
      const rel = normalizeAngle(yaw - p.yaw);
      const el = document.createElement('div');
      el.className = 'dmgArrow';
      el.style.transform = 'rotate(' + (rel * 180 / Math.PI) + 'deg)';
      this.ui.hud.appendChild(el);
      setTimeout(() => el.remove(), 950);
    }
    spawnShieldHit(point) {
      for (let i = 0; i < 7; i++) {
        this.particles.push({
          pos: { x: point.x, y: point.y, z: point.z },
          vel: { x: rand(-2, 2), y: rand(-1, 3), z: rand(-2, 2) },
          life: 0.35, maxLife: 0.35, size: 0.05, color: [0.3, 0.9, 1.0, 0.9],
          gravity: 2, drag: 1.4, grow: 0.1, type: 'spark'
        });
      }
      this.audio.hit(false);
    }

    killBot(bot, killer, head) {
      if (!bot || bot.dead) return;
      bot.onKilled();
      bot.deathTime = 0;
      bot.respawnTimer = 6.0;
      this.audio.death();
      const chest = IV.characterChest(bot);
      this.spawnBlood(chest, { x: 0, y: 1, z: 0 }, head);
      if (head) {
        for (let i = 0; i < 8; i++) {
          this.particles.push({
            pos: { x: chest.x, y: chest.y, z: chest.z },
            vel: { x: rand(-2.4, 2.4), y: rand(0.8, 3.2), z: rand(-2.4, 2.4) },
            life: rand(0.5, 1.0), maxLife: 1.0, size: 0.05, color: [0.55, 0.015, 0.02, 0.85],
            gravity: 9, drag: 0.8, grow: 0.1, type: 'blood'
          });
        }
      }
      if (killer && killer.team !== bot.team) {
        this.score[killer.team] = (this.score[killer.team] || 0) + 1;
      }
      if (killer && killer.isPlayer) {
        this.player.kills++;
        this.player.streak++;
        this.player.bestStreak = Math.max(this.player.bestStreak, this.player.streak);
        if (head) this.player.headshots++;
        this.killTimes.push(this.time);
        this.checkMultiKill();
        this.audio.hit(true);
      } else if (killer) {
        killer.kills++;
        if (head) killer.headshots++;
        if (chance(0.45)) killer.say('kill');
      }
      bot.deaths++;
      this.addKillFeed(killer, bot, head);
      bot.lastAttacker = killer;
      if (chance(0.38)) this.dropPickup(bot.pos);
      if (this.score.blue >= this.killLimit || this.score.red >= this.killLimit) {
        this.finishMatch(this.score.blue >= this.killLimit ? 'blue' : 'red');
      }
    }

    killPlayer(attacker, head) {
      const p = this.player;
      if (p.dead) return;
      p.dead = true;
      p.alive = false;
      p.deathTimer = 4.5;
      p.deathAnim = 0;
      p.deathLookYaw = 0;
      p.deathLookPitch = 0;
      p.flashed = 0;
      p.slideTimer = 0;
      p.slidePose = 0;
      p.deaths++;
      p.streak = 0;
      p.lastDeathBy = attacker ? attacker.name : 'EXPLOSIVE';
      p.killerName = p.lastDeathBy;
      p.health = 0;
      this.ui.deathBy.innerHTML = 'BY <b>' + (attacker ? attacker.name : 'UNKNOWN') + '</b>' + (head ? ' · HEADSHOT' : '');
      this.ui.death.classList.remove('hidden');
      this.ui.deathTip.textContent = choice([
        'Crouching reduces your detection range. Use it.',
        'Listen for footsteps before you round a corner.',
        'A grenade can break a stubborn defender out of cover.',
        'Cover blocks bullets — but not a well-placed frag.',
        'Your squad marks targets. Watch the minimap.',
        'Sprinting raises your spread. Slow down to shoot.'
      ]);
      this.ui.respawn.textContent = '4';
      this.firing = false;
      this.adsHeld = false;
      p.triggerPulled = false;
      this.audio.death();
      if (attacker && attacker.team !== p.team) {
        this.score[attacker.team]++;
        if (!attacker.isPlayer) {
          attacker.kills++;
          if (head) attacker.headshots++;
          if (chance(0.5)) attacker.say('kill');
        }
      }
      this.addKillFeed(attacker, p, head);
      if (this.score.red >= this.killLimit) this.finishMatch('red');
    }
    respawnPlayer() {
      const p = this.player;
      const enemies = this.bots.filter(b => b.team !== p.team && !b.dead);
      const sp = this.world.randomSpawn('blue', enemies);
      this.spawnPlayer(sp);
      this.ui.death.classList.add('hidden');
      this.audio.spawn();
      this.announce('REDEPLOYED');
    }
    addKillFeed(killer, victim, head) {
      const row = document.createElement('div');
      row.className = 'killRow';
      const kn = document.createElement('span');
      kn.className = 'kName ' + (killer ? (killer.isPlayer ? 'you' : killer.team) : '');
      kn.textContent = killer ? (killer.isPlayer ? 'YOU' : killer.name) : 'ENVIRONMENT';
      const icon = document.createElement('span');
      icon.className = 'kIcon' + (head ? ' hs' : '');
      icon.textContent = head ? '⌖ HS' : '⌖';
      const vn = document.createElement('span');
      vn.className = 'kName ' + victim.team;
      vn.textContent = victim.isPlayer ? 'YOU' : victim.name;
      const weapon = document.createElement('span');
      weapon.className = 'kWeapon';
      weapon.textContent = killer && killer.isPlayer ? this.currentWeapon().short : (killer ? killer.weapon.short : 'BLAST');
      row.append(kn, weapon, icon, vn);
      this.ui.killfeed.appendChild(row);
      while (this.ui.killfeed.children.length > 6) this.ui.killfeed.firstChild.remove();
      setTimeout(() => row.remove(), 6500);
    }
    checkMultiKill() {
      const recent = this.killTimes.filter(t => this.time - t < 3.4);
      this.killTimes = recent;
      if (recent.length === 2) this.announce('DOUBLE KILL');
      else if (recent.length === 3) this.announce('TRIPLE KILL');
      else if (recent.length >= 4) this.announce('RAMPAGE');
    }
    announce(text, duration = 1.3) {
      this.ui.announce.textContent = text;
      this.ui.announce.classList.remove('hidden');
      this.ui.announce.style.animation = 'none';
      void this.ui.announce.offsetWidth;
      this.ui.announce.style.animation = '';
      clearTimeout(this.announceTimer);
      this.announceTimer = setTimeout(() => this.ui.announce.classList.add('hidden'), duration * 1000);
    }
    radio(bot, line, kind) {
      if (this.state !== 'playing') return;
      const now = performance.now();
      if (now - this.lastRadioTime < 240) return;
      this.lastRadioTime = now;
      if (bot.team === 'red') {
        const d = Math.hypot(bot.pos.x - this.player.pos.x, bot.pos.z - this.player.pos.z);
        if (d > 28 && kind !== 'kill') return;
      }
      const row = document.createElement('div');
      row.className = 'radioRow' + (bot.team === 'red' ? ' enemy' : '');
      const name = document.createElement('span');
      name.className = 'rName';
      name.textContent = bot.team === 'red' ? 'INTERCEPT · ' + bot.name : bot.name;
      const l = document.createElement('span');
      l.className = 'rLine';
      l.textContent = line;
      row.append(name, l);
      this.ui.radio.appendChild(row);
      while (this.ui.radio.children.length > 4) this.ui.radio.firstChild.remove();
      setTimeout(() => { row.classList.add('fade'); setTimeout(() => row.remove(), 800); }, 4300);
    }
    botGrenade(bot, point) {
      const eye = bot.eye();
      const dx = point.x - eye.x, dz = point.z - eye.z;
      const dist = Math.hypot(dx, dz);
      const t = clamp(dist / 13, 0.8, 1.7);
      const vel = { x: dx / t, y: (0.2 - eye.y + 0.5 * 20 * t * t) / t, z: dz / t };
      this.grenades.push({ pos: { x: eye.x, y: eye.y, z: eye.z }, vel, fuse: 2.35, owner: bot, team: bot.team, radius: 0.13, bounces: 0, flash: 0, kind: 'frag' });
      this.audio.reload(1);
      this.alertBotsToSound(eye, bot, 0.35);
    }
    botThrowFlash(bot, point) {
      const eye = bot.eye();
      const dx = point.x - eye.x, dz = point.z - eye.z;
      const dist = Math.hypot(dx, dz);
      const t = clamp(dist / 12, 0.7, 1.5);
      const vel = { x: dx / t, y: (0.2 - eye.y + 0.5 * 20 * t * t) / t, z: dz / t };
      this.grenades.push({ pos: { x: eye.x, y: eye.y, z: eye.z }, vel, fuse: 1.65, owner: bot, team: bot.team, radius: 0.14, bounces: 0, flash: 0, kind: 'flash' });
      this.audio.reload(1);
      this.alertBotsToSound(eye, bot, 0.3);
    }
    botMelee(bot, target) {
      if (target.isPlayer) {
        this.damagePlayer(38, bot, false, IV.characterEye(target));
      } else {
        this.damageBot(target, 45, bot, false, IV.characterChest(target));
      }
      this.audio.impact(IV.characterChest(target));
      for (let i = 0; i < 6; i++) {
        this.particles.push({
          pos: IV.characterChest(target),
          vel: { x: rand(-2, 2), y: rand(-0.5, 2), z: rand(-2, 2) },
          life: 0.4, maxLife: 0.4, size: 0.04, color: [0.5, 0.02, 0.03, 0.8],
          gravity: 7, drag: 1, grow: 0.08, type: 'blood'
        });
      }
    }
    botSeparation(bot) {
      let fx = 0, fz = 0;
      for (const other of this.bots) {
        if (other === bot || other.dead) continue;
        const dx = bot.pos.x - other.pos.x, dz = bot.pos.z - other.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 1.7) {
          const w = (1.7 - d) / 1.7;
          fx += dx / d * w * 2.2;
          fz += dz / d * w * 2.2;
        }
      }
      if (!this.player.dead) {
        const dx = bot.pos.x - this.player.pos.x, dz = bot.pos.z - this.player.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 1.25) {
          const w = (1.25 - d) / 1.25;
          fx += dx / d * w * 1.3;
          fz += dz / d * w * 1.3;
        }
      }
      return { x: fx, z: fz };
    }
    separateBots() {
      for (let i = 0; i < this.bots.length; i++) {
        const a = this.bots[i];
        if (a.dead) continue;
        for (let j = i + 1; j < this.bots.length; j++) {
          const b = this.bots[j];
          if (b.dead) continue;
          const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.001 && d < 0.78) {
            const push = (0.78 - d) * 0.5;
            const nx = dx / d, nz = dz / d;
            this.world.moveCircle(a.pos, -nx * push, -nz * push, a.radius, a.height);
            this.world.moveCircle(b.pos, nx * push, nz * push, b.radius, b.height);
          }
        }
      }
    }
    resolvePlayerBotOverlap() {
      const p = this.player;
      if (p.dead) return;
      for (const b of this.bots) {
        if (b.dead) continue;
        const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.72) {
          const push = (0.72 - d);
          this.world.moveCircle(p.pos, dx / d * push, dz / d * push, p.radius, p.height);
        }
      }
    }
    updateRespawns(dt) {
      for (const b of this.bots) {
        if (b.dead) {
          b.deathTime += dt;
          b.respawnTimer -= dt;
          if (b.respawnTimer <= 0 && this.state === 'playing') {
            const enemies = this.combatants().filter(e => !e.dead && e.team !== b.team);
            const sp = this.world.randomSpawn(b.team, enemies);
            b.resetAt(this.world.safeSpawnNear(sp.x, sp.z, b.radius), this.time);
            this.audio.spawn();
          }
        }
      }
    }

    /* ======================= grenades / effects ======================= */
    updateGrenades(dt) {
      for (let i = this.grenades.length - 1; i >= 0; i--) {
        const g = this.grenades[i];
        g.fuse -= dt;
        g.flash += dt;
        const steps = Math.max(1, Math.ceil(dt / 0.008));
        const sdt = dt / steps;
        for (let s = 0; s < steps; s++) {
          g.vel.y -= 20 * sdt;
          g.pos.x += g.vel.x * sdt;
          g.pos.y += g.vel.y * sdt;
          g.pos.z += g.vel.z * sdt;
          this.collideGrenade(g);
        }
        if (g.fuse <= 0) {
          this.explode(g);
          this.grenades.splice(i, 1);
        }
      }
    }
    collideGrenade(g) {
      const r = g.radius;
      if (g.pos.y < r) {
        g.pos.y = r;
        if (g.vel.y < -0.5) {
          g.vel.y *= -0.42;
          g.vel.x *= 0.72; g.vel.z *= 0.72;
          this.audio.grenadeBounce(g.pos);
        } else g.vel.y = 0;
      }
      if (Math.abs(g.pos.x) > 34) { g.pos.x = clamp(g.pos.x, -34, 34); g.vel.x *= -0.45; this.audio.grenadeBounce(g.pos); }
      if (Math.abs(g.pos.z) > 34) { g.pos.z = clamp(g.pos.z, -34, 34); g.vel.z *= -0.45; this.audio.grenadeBounce(g.pos); }
      for (const c of this.world.colliders) {
        const nx = clamp(g.pos.x, c.minx, c.maxx);
        const ny = clamp(g.pos.y, c.miny, c.maxy);
        const nz = clamp(g.pos.z, c.minz, c.maxz);
        const dx = g.pos.x - nx, dy = g.pos.y - ny, dz = g.pos.z - nz;
        const d = Math.hypot(dx, dy, dz);
        if (d < r && d > 0.0001) {
          const ux = dx / d, uy = dy / d, uz = dz / d;
          g.pos.x += ux * (r - d); g.pos.y += uy * (r - d); g.pos.z += uz * (r - d);
          const vn = g.vel.x * ux + g.vel.y * uy + g.vel.z * uz;
          if (vn < 0) {
            g.vel.x -= (1 + 0.42) * vn * ux;
            g.vel.y -= (1 + 0.42) * vn * uy;
            g.vel.z -= (1 + 0.42) * vn * uz;
            if (Math.abs(vn) > 1.2) this.audio.grenadeBounce(g.pos);
          }
        } else if (d <= 0.0001) {
          g.pos.y = c.maxy + r + 0.01; g.vel.y = Math.abs(g.vel.y) * 0.4;
        }
      }
    }
    explode(g) {
      if (g.kind === 'flash') { this.flashBurst(g); return; }
      const pos = g.pos;
      this.spawnExplosion(pos);
      this.audio.explosion(pos);
      const eye = this.playerCameraPosition();
      const pd = Math.hypot(eye.x - pos.x, eye.y - pos.y, eye.z - pos.z);
      if (pd < 14) this.player.shake = Math.min(1.8, this.player.shake + (1 - pd / 14) * 1.4);
      const ownerTeam = g.team;
      for (const c of this.combatants()) {
        if (c.dead || c.team === ownerTeam) continue;
        const chest = IV.characterChest(c);
        const d = Math.hypot(chest.x - pos.x, chest.y - pos.y, chest.z - pos.z);
        if (d > 9) continue;
        const clear = this.world.losClear({ x: pos.x, y: pos.y + 0.2, z: pos.z }, chest);
        let dmg = 118 * Math.pow(1 - d / 9, 1.25);
        if (!clear) dmg *= 0.25;
        if (dmg < 2) continue;
        if (c.isPlayer) {
          this.damagePlayer(dmg, g.owner, false, chest);
        } else {
          this.damageBot(c, dmg, g.owner, false, chest);
        }
      }
    }
    spawnExplosion(pos) {
      this.particles.push({
        pos: { x: pos.x, y: pos.y + 0.2, z: pos.z },
        vel: { x: 0, y: 0.4, z: 0 }, life: 0.28, maxLife: 0.28, size: 1.1,
        color: [1.0, 0.55, 0.14, 1], gravity: 0, drag: 0, grow: 5.5, type: 'fire'
      });
      for (let i = 0; i < 24; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(2, 9);
        this.particles.push({
          pos: { x: pos.x, y: pos.y + 0.15, z: pos.z },
          vel: { x: Math.cos(a) * sp, y: rand(1.5, 7), z: Math.sin(a) * sp },
          life: rand(0.3, 0.8), maxLife: 0.8, size: rand(0.04, 0.09),
          color: [1, rand(0.4, 0.8), 0.12, 1], gravity: 12, drag: 1.2, grow: 0.02, type: 'spark'
        });
      }
      for (let i = 0; i < 16; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(0.8, 4);
        this.particles.push({
          pos: { x: pos.x + rand(-0.5, 0.5), y: pos.y + rand(0.1, 0.8), z: pos.z + rand(-0.5, 0.5) },
          vel: { x: Math.cos(a) * sp, y: rand(1, 3), z: Math.sin(a) * sp },
          life: rand(0.8, 1.7), maxLife: 1.7, size: rand(0.35, 0.7),
          color: [0.22, 0.20, 0.18, 0.5], gravity: -0.4, drag: 1.4, grow: 0.9, type: 'smoke'
        });
      }
      this.addDecal({ x: pos.x, y: 0.02, z: pos.z }, { x: 0, y: 1, z: 0 }, 1.4, [0.01, 0.008, 0.007, 0.7]);
    }
    updatePickups(dt) {
      const p = this.player;
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const u = this.pickups[i];
        u.life -= dt;
        u.phase += dt * 2.6;
        if (u.life <= 0) { this.pickups.splice(i, 1); continue; }
        if (u.type === 'flash') {
          if (u.botFlash) continue;
          let taken = false;
          if (!p.dead && Math.hypot(p.pos.x - u.x, p.pos.z - u.z) < 1.4 && Math.abs(p.pos.y - u.y) < 2.3) {
            p.flashbangs = Math.min(3, p.flashbangs + 1);
            this.audio.pickup();
            this.announce('闪光弹 +1 · FLASHBANG', 0.9);
            taken = true;
          } else {
            for (const b of this.bots) {
              if (b.dead || b.flashbangs > 0) continue;
              if (Math.hypot(b.pos.x - u.x, b.pos.z - u.z) < 1.35) {
                b.flashbangs = 1;
                taken = true;
                if (b.team === 'blue') this.radio(b, 'Got a flashbang.', 'pickup');
                break;
              }
            }
          }
          if (taken) this.pickups.splice(i, 1);
          continue;
        }
        if (!p.dead && Math.hypot(p.pos.x - u.x, p.pos.z - u.z) < 1.4 && Math.abs(p.pos.y - u.y) < 2.3) {
          if (u.type === 'health') p.health = Math.min(p.maxHealth, p.health + 35);
          else if (u.type === 'armor') p.armor = Math.min(p.maxArmor, p.armor + 40);
          else {
            let id = this.currentWeaponId();
            if (WEAPONS[id].melee) id = 'rifle';
            p.reserves[id] = Math.min(WEAPONS[id].reserve, p.reserves[id] + Math.ceil(WEAPONS[id].mag * 1.5));
          }
          this.audio.pickup();
          this.announce(u.type === 'health' ? 'HEALTH +35' : (u.type === 'armor' ? 'ARMOR +40' : 'AMMO RESUPPLY'), 0.7);
          this.pickups.splice(i, 1);
        }
      }
    }
    updateFlashSpawns(dt) {
      this.flashSpawnTimer -= dt;
      if (this.flashSpawnTimer <= 0) {
        this.flashSpawnTimer = rand(13, 22);
        this.spawnFlashPickup();
      }
    }
    dropPickup(pos) {
      const type = chance(0.45) ? 'health' : (chance(0.6) ? 'ammo' : 'armor');
      this.pickups.push({ x: pos.x + rand(-0.5, 0.5), z: pos.z + rand(-0.5, 0.5), y: 0.45, type, life: 24, phase: rand(0, 6) });
    }
    spawnImpact(point, normal, kind) {
      const n = normal || { x: 0, y: 1, z: 0 };
      const count = kind === 'blood' ? 5 : 6;
      for (let i = 0; i < count; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(1, 5);
        this.particles.push({
          pos: { x: point.x, y: point.y, z: point.z },
          vel: {
            x: n.x * rand(0.5, 2.5) + Math.cos(a) * sp * 0.4,
            y: n.y * rand(0.5, 2.5) + rand(0.3, 2),
            z: n.z * rand(0.5, 2.5) + Math.sin(a) * sp * 0.4
          },
          life: rand(0.16, 0.45), maxLife: 0.45, size: rand(0.022, 0.05),
          color: [1, rand(0.5, 0.85), 0.2, 0.95], gravity: 13, drag: 1.2, grow: 0, type: 'spark'
        });
      }
      this.particles.push({
        pos: { x: point.x + n.x * 0.05, y: point.y + n.y * 0.05, z: point.z + n.z * 0.05 },
        vel: { x: n.x * rand(0.2, 0.8), y: 0.4, z: n.z * rand(0.2, 0.8) },
        life: rand(0.5, 1.0), maxLife: 1.0, size: 0.12,
        color: [0.45, 0.45, 0.43, 0.22], gravity: -0.2, drag: 1.6, grow: 0.5, type: 'smoke'
      });
    }
    spawnBlood(point, dir, head) {
      const count = head ? 10 : 5;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          pos: { x: point.x, y: point.y, z: point.z },
          vel: {
            x: dir.x * rand(0.5, 2.5) + rand(-1.4, 1.4),
            y: rand(0.3, 2.2),
            z: dir.z * rand(0.5, 2.5) + rand(-1.4, 1.4)
          },
          life: rand(0.28, 0.62), maxLife: 0.62, size: rand(0.03, 0.06),
          color: [0.55, 0.012, 0.018, 0.85], gravity: 10, drag: 1.0, grow: 0.05, type: 'blood'
        });
      }
      if (head) {
        this.particles.push({
          pos: { x: point.x, y: point.y, z: point.z },
          vel: { x: dir.x, y: 0.4, z: dir.z },
          life: 0.35, maxLife: 0.35, size: 0.15, color: [0.55, 0.01, 0.015, 0.35],
          gravity: 0, drag: 2, grow: 1.0, type: 'blood'
        });
      }
    }
    addDecal(point, normal, size, color) {
      this.decals.push({ point: { x: point.x, y: point.y, z: point.z }, normal: { x: normal.x, y: normal.y, z: normal.z }, size, color, life: 30 });
      if (this.decals.length > 110) this.decals.shift();
    }
    updateEffects(dt) {
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        this.tracers[i].life -= dt;
        if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        p.vel.y -= (p.gravity || 0) * dt;
        const drag = Math.exp(-(p.drag || 0) * dt);
        p.vel.x *= drag; p.vel.z *= drag;
        if (p.type !== 'smoke' && p.type !== 'blood') p.vel.y *= drag;
        p.pos.x += p.vel.x * dt;
        p.pos.y += p.vel.y * dt;
        p.pos.z += p.vel.z * dt;
        p.size += (p.grow || 0) * dt;
        if (p.pos.y < 0.02 && p.type !== 'smoke') {
          p.pos.y = 0.02; p.vel.y *= -0.25; p.vel.x *= 0.6; p.vel.z *= 0.6;
        }
      }
      for (let i = this.decals.length - 1; i >= 0; i--) {
        this.decals[i].life -= dt;
        if (this.decals[i].life <= 0) this.decals.splice(i, 1);
      }
      if (this.particles.length > 520) this.particles.splice(0, this.particles.length - 520);
    }
    spawnTracer(a, b, color, width, life) {
      this.tracers.push({ a: { x: a.x, y: a.y, z: a.z }, b: { x: b.x, y: b.y, z: b.z }, color: color || [1, 0.8, 0.4, 1], width: width || 0.014, life: life || 0.08, maxLife: life || 0.08 });
    }

    /* ======================= HUD ======================= */
    updateHUD(dt) {
      const p = this.player;
      this.hudTick += dt;
      this.ui.healthFill.style.width = clamp(p.health / p.maxHealth * 100, 0, 100) + '%';
      this.ui.healthText.textContent = Math.ceil(Math.max(0, p.health));
      this.ui.armorFill.style.width = clamp(p.armor / p.maxArmor * 100, 0, 100) + '%';
      this.ui.armorText.textContent = Math.ceil(Math.max(0, p.armor));
      this.ui.healthFill.style.background = p.health < 35
        ? 'linear-gradient(90deg,#8c1420,#ff4b5c)'
        : 'linear-gradient(90deg,#16b5a5,#38f0d4)';
      this.ui.lowHealth.classList.toggle('active', p.health < 32 && !p.dead);
      this.ui.shieldChip.classList.toggle('active', p.spawnProtect > 0);
      this.ui.shieldChip.textContent = p.spawnProtect > 0 ? 'SHIELD ' + Math.ceil(p.spawnProtect) : 'SHIELD';
      this.ui.sprintChip.classList.toggle('active', p.sprintT > 0.4 || p.slidePose > 0.3);
      this.ui.sprintChip.textContent = p.slidePose > 0.3 ? 'SLIDE' : 'SPRINT';
      this.ui.crouchChip.classList.toggle('active', p.crouchAmt > 0.5);
      this.ui.flashCount.textContent = '✦ ' + p.flashbangs;
      this.updateViewChip();
      const flashOpacity = p.flashed > 0 ? (p.flashed < 0.28 ? p.flashed / 0.28 : 1) : 0;
      // fully white while blinded; fades only during the final fraction of a second
      this.ui.flashOverlay.style.opacity = flashOpacity;
      this.ui.damageVignette.style.opacity = clamp(p.damageFlash, 0, 0.95);
      this.ui.bloodOverlay.style.opacity = clamp(p.bloodFlash, 0, 0.85);
      this.ui.adsVignette.style.opacity = p.adsT * 0.97;
      this.ui.hud.classList.toggle('ads', p.adsT > 0.55);
      this.ui.crosshair.style.opacity = p.dead ? '0' : (p.adsT > 0.8 ? '0.72' : '1');
      const adsFovNow = this.currentWeaponId() === 'rifle' ? 48 : 58;
      const spreadPx = Math.tan(this.currentSpread()) / Math.tan((p.adsT > 0.5 ? adsFovNow : 76) * Math.PI / 360) * (window.innerHeight / 2);
      this.ui.crosshair.style.setProperty('--gap', clamp(9 + spreadPx * 1.1 + (p.speed > 2 ? 2 : 0), 8, 70) + 'px');
      this.ui.reloadWrap.classList.toggle('active', p.reloadTimer > 0);
      if (p.reloadTimer > 0) {
        const prog = clamp(1 - p.reloadTimer / p.reloadTotal, 0, 1);
        this.ui.reloadBar.style.width = (prog * 100) + '%';
        this.ui.reloadText.textContent = 'RELOADING ' + Math.round(prog * 100) + '%';
      }
      this.updateWeaponHUD();
      this.ui.scoreBlue.textContent = this.score.blue;
      this.ui.scoreRed.textContent = this.score.red;
      this.ui.matchClock.textContent = fmtTime(this.matchTimer);
      this.ui.minimapPos.textContent = Math.round(p.pos.x) + ' / ' + Math.round(p.pos.z);
      this.ui.sprintChip.style.display = '';
      this.ui.death.classList.toggle('hidden', !p.dead);
      if (p.dead) {
        this.ui.respawn.textContent = Math.max(0, Math.ceil(p.deathTimer));
      }
      // grenade threat warning
      let closest = null, cd = 99;
      for (const g of this.grenades) {
        if (g.team === p.team) continue;
        const d = Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z);
        if (d < cd) { cd = d; closest = g; }
      }
      if (closest && cd < 14 && !p.dead) {
        this.ui.grenadeWarn.classList.remove('hidden');
        this.ui.grenadeDist.textContent = Math.round(cd) + 'm';
      } else {
        this.ui.grenadeWarn.classList.add('hidden');
      }
      this.squadTick += dt;
      if (this.squadTick > 0.25) { this.squadTick = 0; this.updateSquadList(); }
      this.updateCompass();
      this.minimapTick += dt;
      if (this.minimapTick > 0.09) { this.minimapTick = 0; this.drawMinimap(); }
    }
    showHitmarker(head) {
      const el = this.ui.hitmarker;
      el.classList.remove('show');
      el.classList.toggle('head', !!head);
      // force animation restart
      void el.offsetWidth;
      el.classList.add('show');
      clearTimeout(this._hitmarkerTimer);
      this._hitmarkerTimer = setTimeout(() => el.classList.remove('show'), 230);
    }
    updateWeaponHUD() {
      const p = this.player;
      const id = this.currentWeaponId();
      const w = WEAPONS[id];
      this.ui.weaponName.textContent = w.name;
      if (w.melee) {
        this.ui.ammoMag.textContent = '∞';
        this.ui.ammoReserve.textContent = '—';
        this.ui.ammoMag.style.color = '#f2fbfd';
        this.ui.fireMode.textContent = 'MELEE';
      } else {
        this.ui.ammoMag.textContent = p.mags[id];
        this.ui.ammoReserve.textContent = p.reserves[id];
        this.ui.ammoMag.style.color = p.mags[id] <= Math.ceil(w.mag * 0.25) ? '#ff6675' : '#f2fbfd';
        this.ui.fireMode.textContent = w.auto ? 'AUTO' : 'SEMI';
      }
      this.ui.grenadeCount.textContent = '◈ ' + p.grenades;
      this.ui.weaponSlotLabel.textContent = p.weaponIndex + 1;
      this.ui.slots.forEach((el, i) => el.classList.toggle('active', i === p.weaponIndex));
      const slotIds = ['rifle', 'pistol', 'knife'];
      for (const el of this.ui.slots) {
        const i = Number(el.dataset.slot);
        el.querySelector('b').textContent = WEAPONS[slotIds[i]].short;
      }
    }
    updateSquadList() {
      if (!this.ui.squad.children.length) this.buildSquadList();
      const rows = this.ui.squad.children;
      const all = [this.player].concat(this.bots.filter(b => b.team === 'blue'));
      all.forEach((c, i) => {
        const row = rows[i];
        if (!row) return;
        const hp = clamp(c.health / c.maxHealth * 100, 0, 100);
        row.classList.toggle('dead', c.dead);
        row.querySelector('.sqBar i').style.width = hp + '%';
        row.querySelector('.sqBar i').style.background = hp < 35 ? '#ff4b5c' : '#43cbff';
      });
    }
    buildSquadList() {
      this.ui.squad.innerHTML = '';
      const all = [this.player].concat(this.bots.filter(b => b.team === 'blue'));
      for (const c of all) {
        const row = document.createElement('div');
        row.className = 'squadRow';
        const n = document.createElement('span'); n.className = 'sqName'; n.textContent = c.isPlayer ? 'YOU' : c.name;
        const r = document.createElement('span'); r.className = 'sqRole'; r.textContent = c.isPlayer ? 'PLAYER' : (c.roleCfg ? c.roleCfg.label : 'ASSIST');
        const bar = document.createElement('span'); bar.className = 'sqBar'; const fill = document.createElement('i'); bar.appendChild(fill);
        row.append(n, r, bar);
        this.ui.squad.appendChild(row);
      }
    }
    updateCompass() {
      const cvs = this.ui.compass;
      const ctx = cvs.getContext('2d');
      const w = cvs.width, h = cvs.height;
      ctx.clearRect(0, 0, w, h);
      const bearing = ((this.player.yaw * 180 / Math.PI) % 360 + 360) % 360;
      this.ui.compassBearing.textContent = String(Math.round(bearing) % 360).padStart(3, '0');
      ctx.save();
      ctx.fillStyle = 'rgba(8,15,19,0.42)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(127,185,198,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, h - 4); ctx.lineTo(w, h - 4); ctx.stroke();
      const pxPerDeg = w / 140;
      const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      for (let d = 0; d < 360; d += 5) {
        let rel = d - bearing;
        while (rel > 180) rel -= 360;
        while (rel < -180) rel += 360;
        if (Math.abs(rel) > 70) continue;
        const x = w / 2 + rel * pxPerDeg;
        const major = d % 45 === 0;
        ctx.strokeStyle = major ? 'rgba(178,225,234,0.7)' : 'rgba(127,185,198,0.25)';
        ctx.beginPath();
        ctx.moveTo(x, h - 4);
        ctx.lineTo(x, h - (major ? 15 : 9));
        ctx.stroke();
        if (labels[d]) {
          ctx.fillStyle = d === 0 ? '#38f0d4' : 'rgba(185,218,225,0.8)';
          ctx.font = '700 ' + (major ? 12 : 8) + 'px "Bahnschrift","Segoe UI",sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(labels[d], x, h - 20);
        }
      }
      ctx.fillStyle = '#38f0d4';
      ctx.beginPath();
      ctx.moveTo(w / 2, h - 1);
      ctx.lineTo(w / 2 - 5, h - 9);
      ctx.lineTo(w / 2 + 5, h - 9);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    buildMinimapBase() {
      const cvs = document.createElement('canvas');
      cvs.width = 190; cvs.height = 190;
      const ctx = cvs.getContext('2d');
      ctx.fillStyle = '#071015'; ctx.fillRect(0, 0, 190, 190);
      const scale = 190 / 74;
      const tx = x => (x + 37) * scale;
      const tz = z => (z + 37) * scale;
      ctx.strokeStyle = 'rgba(88,150,164,0.12)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath(); ctx.moveTo(i / 8 * 190, 0); ctx.lineTo(i / 8 * 190, 190); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i / 8 * 190); ctx.lineTo(190, i / 8 * 190); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(55,75,84,0.78)';
      ctx.strokeStyle = 'rgba(102,150,160,0.3)';
      for (const c of this.world.colliders) {
        if (c.maxy < 0.5) continue;
        const x = tx(c.minx), z = tz(c.minz);
        const w = (c.maxx - c.minx) * scale, h = (c.maxz - c.minz) * scale;
        ctx.fillStyle = c.maxy > 3 ? 'rgba(62,83,92,0.82)' : 'rgba(75,88,92,0.72)';
        ctx.fillRect(x, z, w, h);
        ctx.strokeRect(x, z, w, h);
      }
      // central marker / spawn bands
      ctx.fillStyle = 'rgba(56,240,212,0.18)'; ctx.fillRect(tx(-24), tz(27), 48 * scale / 2, 3);
      ctx.fillStyle = 'rgba(255,75,92,0.18)'; ctx.fillRect(tx(0), tz(-30), 48 * scale / 2, 3);
      this.minimapBase = cvs;
    }
    drawMinimap() {
      const ctx = this.ui.minimap.getContext('2d');
      ctx.clearRect(0, 0, 190, 190);
      ctx.drawImage(this.minimapBase, 0, 0);
      const scale = 190 / 74;
      const tx = x => (x + 37) * scale;
      const tz = z => (z + 37) * scale;
      // sweep
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = '#38f0d4';
      const ang = (this.time * 0.9) % (Math.PI * 2);
      ctx.beginPath(); ctx.moveTo(95, 95); ctx.lineTo(95 + Math.cos(ang) * 120, 95 + Math.sin(ang) * 120); ctx.stroke();
      ctx.restore();
      for (const u of this.pickups) {
        ctx.fillStyle = u.type === 'health' ? '#55ff9a' :
          (u.type === 'ammo' ? '#ffc04a' : (u.type === 'flash' ? '#ffffff' : '#45baff'));
        ctx.fillRect(tx(u.x) - 1.5, tz(u.z) - 1.5, 3, 3);
      }
      for (const b of this.bots) {
        if (b.dead) continue;
        if (b.team === 'blue') {
          ctx.fillStyle = '#43cbff';
          ctx.beginPath(); ctx.arc(tx(b.pos.x), tz(b.pos.z), 2.7, 0, 6.283); ctx.fill();
        } else if (this.playerCanSeeBot(b)) {
          ctx.fillStyle = '#ff4b5c';
          ctx.beginPath(); ctx.arc(tx(b.pos.x), tz(b.pos.z), 3, 0, 6.283); ctx.fill();
          ctx.strokeStyle = 'rgba(255,75,92,.35)'; ctx.beginPath(); ctx.arc(tx(b.pos.x), tz(b.pos.z), 6, 0, 6.283); ctx.stroke();
        }
      }
      const p = this.player;
      ctx.save();
      ctx.translate(tx(p.pos.x), tz(p.pos.z));
      ctx.rotate(p.yaw);
      ctx.fillStyle = '#e9ffff';
      ctx.shadowColor = '#38f0d4'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(56,240,212,.24)';
      ctx.strokeRect(0.5, 0.5, 189, 189);
    }
    playerCanSeeBot(bot) {
      if (bot.dead) return false;
      const p = this.player;
      if (p.dead) return false;
      const dx = bot.pos.x - p.pos.x, dz = bot.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 52) return false;
      if (d > 6) {
        const fwd = this.cameraForward();
        const dot = (dx / d) * fwd.x + (dz / d) * fwd.z;
        if (dot < 0.32) return false;
      }
      return this.world.losClear(this.playerCameraPosition(), IV.characterChest(bot));
    }
    createMarkers() {
      for (const b of this.bots) {
        const el = document.createElement('div');
        el.className = 'wMarker ' + (b.team === 'blue' ? 'ally' : 'enemy');
        el.innerHTML = '<span class="wmDiamond"></span><span class="wmName">' + b.name + '</span><span class="wmBar"><i></i></span>';
        el.style.display = 'none';
        this.ui.worldMarkers.appendChild(el);
        this.markerEls.set(b, el);
      }
    }
    updateWorldMarkers() {
      if (this.state !== 'playing') {
        for (const el of this.markerEls.values()) el.style.display = 'none';
        return;
      }
      const vp = this.renderer.vp;
      const W = window.innerWidth, H = window.innerHeight;
      for (const b of this.bots) {
        const el = this.markerEls.get(b);
        if (!el) continue;
        const visible = !b.dead && (b.team === 'blue' || this.playerCanSeeBot(b) || b.hitFlash > 0);
        if (!visible) { el.style.display = 'none'; continue; }
        const chest = IV.characterChest(b);
        const clip = M4.transformPoint(vp, chest.x, chest.y + 0.5, chest.z);
        if (clip.w <= 0 || Math.abs(clip.x) > 1.2 || Math.abs(clip.y) > 1.2) { el.style.display = 'none'; continue; }
        const sx = (clip.x * 0.5 + 0.5) * W;
        const sy = (-clip.y * 0.5 + 0.5) * H;
        el.style.display = 'flex';
        el.style.left = sx + 'px';
        el.style.top = sy + 'px';
        const hp = clamp(b.health / b.maxHealth * 100, 0, 100);
        const fill = el.querySelector('.wmBar i');
        if (fill) fill.style.width = hp + '%';
        const nameEl = el.querySelector('.wmName');
        if (nameEl) nameEl.textContent = b.team === 'blue' ? b.name + ' · ' + Math.ceil(b.health) : b.name;
      }
    }
    updateScoreboard() {
      const all = [this.player].concat(this.bots).slice();
      all.sort((a, b) => {
        if (a.team !== b.team) return a.team === 'blue' ? -1 : 1;
        return b.kills - a.kills;
      });
      this.ui.sbRows.innerHTML = '';
      this.ui.sbBlue.textContent = this.score.blue;
      this.ui.sbRed.textContent = this.score.red;
      for (const c of all) {
        const row = document.createElement('div');
        row.className = 'sbRow ' + c.team + (c.isPlayer ? ' you' : '');
        const name = document.createElement('div'); name.className = 'sbName';
        name.textContent = c.isPlayer ? 'YOU' : c.name;
        if (c.isPlayer) { const tag = document.createElement('span'); tag.textContent = 'PLAYER'; name.appendChild(tag); }
        const role = document.createElement('div'); role.className = 'sbRole'; role.textContent = c.isPlayer ? 'OPERATOR' : (c.roleCfg ? c.roleCfg.label : 'UNIT');
        const k = document.createElement('div'); k.className = 'sbStat'; k.textContent = c.kills;
        const d = document.createElement('div'); d.className = 'sbStat'; d.textContent = c.deaths;
        const hs = document.createElement('div'); hs.className = 'sbStat'; hs.textContent = c.headshots;
        const st = document.createElement('div'); st.className = 'sbState' + (c.dead ? ' dead' : '');
        st.textContent = c.dead ? 'KIA' : (c.isPlayer ? 'ACTIVE' : 'LIVE');
        row.append(name, role, k, d, hs, st);
        this.ui.sbRows.appendChild(row);
      }
      this.ui.pauseBlue.textContent = this.score.blue;
      this.ui.pauseRed.textContent = this.score.red;
    }

    /* ======================= rendering geometry ======================= */
    render() {
      if (!this.renderer) return;
      const isMenu = this.state === 'menu';
      const camera = isMenu ? this.getMenuCamera() : this.getCamera();
      const showPlayer = !isMenu && (this.cameraMode !== 0 || this.player.dead);
      const botData = this.buildDynamicGeometry(isMenu, showPlayer);
      let vmData = null, fxAdd = null, fxAlpha = null, fxCam = null;
      if (!isMenu) {
        vmData = (this.cameraMode === 0 && !this.player.dead) ? this.buildViewmodel() :
          { pos: new Float32Array(0), norm: new Float32Array(0), col: new Float32Array(0), emis: new Float32Array(0), count: 0 };
        const fx = this.buildEffects(camera);
        fxAdd = fx.add.data;
        fxAlpha = fx.alpha.data;
        fxCam = fx.cam.data;
      }
      this.renderer.render({
        camera,
        botData,
        vmData,
        fxAdd,
        fxAlpha,
        fxCam,
        shadows: true
      });
      if (!isMenu) this.updateWorldMarkers();
      this.currentCamera = camera;
    }
    buildDynamicGeometry(isMenu, showPlayer) {
      const b = new Builder();
      for (const bot of this.bots) {
        if (!bot.dead) this.buildBotModel(b, bot, isMenu);
        else if (bot.deathTime < 3.6) this.buildDeadBot(b, bot);
      }
      if (showPlayer) this.buildPlayerAvatar(b);
      // grenades
      for (const g of this.grenades) {
        const blink = (Math.sin(g.flash * 22) > 0) ? 1.4 : 0.2;
        const flashKind = g.kind === 'flash';
        b.addBoxBasis(g.pos.x, g.pos.y, g.pos.z, 0.15, 0.17, 0.15,
          { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 },
          flashKind ? hex('#d9eef2') : hex('#2b3632'), flashKind ? 0.9 : 0.05);
        b.addBox(g.pos.x, g.pos.y + 0.02, g.pos.z + 0.08, 0.06, 0.04, 0.03,
          flashKind ? [0.75, 0.95, 1] : [1, 0.15, 0.1], blink);
      }
      // dropped pickups
      for (const u of this.pickups) {
        const bob = Math.sin(u.phase) * 0.12;
        const color = u.type === 'health' ? hex('#55ff9a') :
          (u.type === 'ammo' ? hex('#ffc04a') : (u.type === 'flash' ? hex('#e9fbff') : hex('#45baff')));
        const y = u.y + bob;
        if (u.type === 'flash') {
          b.addBoxBasis(u.x, y, u.z, 0.20, 0.42, 0.20,
            { x: Math.cos(u.phase), y: 0, z: Math.sin(u.phase) },
            { x: 0, y: 1, z: 0 },
            { x: -Math.sin(u.phase), y: 0, z: Math.cos(u.phase) }, color, 1.8);
          b.addBox(u.x, y + 0.20, u.z, 0.26, 0.06, 0.26, color, 2.2);
          b.addBox(u.x, y - 0.18, u.z, 0.28, 0.06, 0.28, [0.25, 0.65, 0.78], 1.2);
        } else {
          b.addBoxBasis(u.x, y, u.z, 0.34, 0.34, 0.34,
            { x: Math.cos(u.phase), y: 0, z: Math.sin(u.phase) },
            { x: 0, y: 1, z: 0 },
            { x: -Math.sin(u.phase), y: 0, z: Math.cos(u.phase) }, color, 1.2);
          b.addBox(u.x, y, u.z, 0.12, 0.46, 0.12, [1, 1, 1], 1.3);
          b.addBox(u.x, y, u.z, 0.46, 0.12, 0.12, [1, 1, 1], 1.3);
        }
      }
      return b.uploadArrays();
    }
    buildBotModel(b, bot, isMenu) {
      if (bot.dead) return;
      const teamCol = bot.team === 'blue' ? (bot.id % 2 ? TEAM_BLUE : TEAM_BLUE_ALT) : (bot.id % 2 ? TEAM_RED : TEAM_RED_ALT);
      const accent = hex(bot.accent || (bot.team === 'blue' ? '#45d9ff' : '#ff5a68'));
      const crouch = bot.crouchAmt;
      const yaw = bot.targetVisible || bot.state === 'engage' || bot.state === 'cover' ? bot.aimYaw : bot.bodyYaw;
      const fwd = { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      const up = { x: 0, y: 1, z: 0 };
      const px = bot.pos.x, pz = bot.pos.z;
      const hipY = 0.92 - crouch * 0.34;
      const shoulderY = hipY + 0.51;
      const torsoY = hipY + 0.30;
      const headY = hipY + 0.78;
      const bob = (isMenu ? Math.sin(this.menuTime * 1.6 + bot.id) * 0.018 : Math.sin(bot.legPhase * 2) * Math.min(0.025, bot.moveSpeed * 0.006)) +
        (bot.flashed > 0 ? Math.sin(this.time * 16 + bot.id * 1.7) * 0.07 : 0) +
        (bot.hitReact > 0 ? -Math.sin((bot.hitReact / 0.3) * Math.PI) * 0.055 : 0);
      const spd = clamp(bot.moveSpeed / 4.5, 0, 1);
      const swing = Math.sin(bot.legPhase) * 0.62 * spd;
      const legLen = hipY - 0.06;
      const footL = {
        x: px + right.x * -0.16 + fwd.x * swing * 0.38,
        y: 0.07 + Math.max(0, Math.sin(bot.legPhase)) * 0.04 * spd,
        z: pz + right.z * -0.16 + fwd.z * swing * 0.38
      };
      const footR = {
        x: px + right.x * 0.16 - fwd.x * swing * 0.38,
        y: 0.07 + Math.max(0, -Math.sin(bot.legPhase)) * 0.04 * spd,
        z: pz + right.z * 0.16 - fwd.z * swing * 0.38
      };
      const hipL = { x: px + right.x * -0.15, y: hipY, z: pz + right.z * -0.15 };
      const hipR = { x: px + right.x * 0.15, y: hipY, z: pz + right.z * 0.15 };
      // soft contact shadow
      b.addCircle(px, 0.016, pz, 0.46, 14, 'y', [0.012, 0.017, 0.021]);
      b.addLimb(hipL, footL, 0.20, 0.22, teamCol.pants);
      b.addLimb(hipR, footR, 0.20, 0.22, teamCol.pants);
      // boots
      b.addBoxBasis(footL.x, 0.08, footL.z, 0.22, 0.13, 0.34, right, up, fwd, hex('#121619'));
      b.addBoxBasis(footR.x, 0.08, footR.z, 0.22, 0.13, 0.34, right, up, fwd, hex('#121619'));
      // pelvis and belt kit
      b.addBoxBasis(px, hipY - 0.04 + bob, pz, 0.44, 0.18, 0.28, right, up, fwd, teamCol.pants);
      b.addBoxBasis(px, hipY + 0.06 + bob, pz, 0.46, 0.055, 0.30, right, up, fwd, hex('#1a2024'));
      b.addBoxBasis(px + fwd.x * 0.16, hipY + 0.055 + bob, pz + fwd.z * 0.16, 0.10, 0.035, 0.02, right, up, fwd, accent, 0.8);
      // torso
      b.addBoxBasis(px, torsoY + bob, pz, 0.56, 0.62, 0.31, right, up, fwd, teamCol.base);
      b.addBoxBasis(px, torsoY + 0.02 + bob, pz, 0.48, 0.40, 0.35, right, up, fwd, teamCol.vest);
      // harness straps
      for (const s of [-1, 1]) {
        b.addBoxBasis(px + right.x * s * 0.13 + fwd.x * 0.185, torsoY + 0.10 + bob, pz + right.z * s * 0.13 + fwd.z * 0.185,
          0.055, 0.32, 0.018, right, up, fwd, hex('#171d20'));
      }
      // chest light strip
      b.addBoxBasis(px + fwd.x * 0.19, torsoY + 0.14 + bob, pz + fwd.z * 0.19, 0.20, 0.035, 0.02, right, up, fwd, accent, 1.2);
      b.addBoxBasis(px + right.x * 0.20 + fwd.x * 0.17, torsoY + 0.02 + bob, pz + right.z * 0.20 + fwd.z * 0.17, 0.11, 0.06, 0.02, right, up, fwd, accent, 0.7);
      // backpack / role kit
      if (bot.role === 'support' || bot.role === 'assault') {
        b.addBoxBasis(px - fwd.x * 0.20, torsoY + 0.02 + bob, pz - fwd.z * 0.20, 0.34, 0.40, 0.18, right, up, fwd, teamCol.light);
      }
      if (bot.role === 'marksman') {
        b.addBoxBasis(px - fwd.x * 0.21, torsoY + bob, pz - fwd.z * 0.21, 0.24, 0.5, 0.14, right, up, fwd, hex('#252c31'));
      }
      // shoulders
      b.addBoxBasis(px + right.x * -0.32, shoulderY + bob, pz + right.z * -0.32, 0.18, 0.18, 0.26, right, up, fwd, teamCol.vest);
      b.addBoxBasis(px + right.x * 0.32, shoulderY + bob, pz + right.z * 0.32, 0.18, 0.18, 0.26, right, up, fwd, teamCol.vest);
      // neck + head + helmet + visor
      b.addBoxBasis(px, headY - 0.18 + bob, pz, 0.15, 0.11, 0.15, right, up, fwd, teamCol.skin);
      b.addBoxBasis(px, headY + bob, pz, 0.30, 0.31, 0.29, right, up, fwd, teamCol.skin);
      b.addBoxBasis(px, headY + 0.15 + bob, pz, 0.34, 0.14, 0.34, right, up, fwd, bot.role === 'scout' ? teamCol.light : hex('#20272b'));
      b.addBoxBasis(px + fwd.x * 0.09, headY + 0.17 + bob, pz + fwd.z * 0.09, 0.24, 0.055, 0.26, right, up, fwd, hex('#2a3237'));
      b.addBoxBasis(px + fwd.x * 0.16, headY + 0.015 + bob, pz + fwd.z * 0.16, 0.25, 0.082, 0.022, right, up, fwd, accent, 1.5);
      b.addBoxBasis(px + fwd.x * 0.17, headY + 0.095 + bob, pz + fwd.z * 0.17, 0.19, 0.018, 0.016, right, up, fwd, hex('#101518'));
      // shoulder patch / antenna beacon
      b.addBoxBasis(px + right.x * 0.315, shoulderY + 0.055 + bob, pz + right.z * 0.315, 0.02, 0.07, 0.10, right, up, fwd, accent, 0.9);
      b.addBoxBasis(px + right.x * 0.14 - fwd.x * 0.02, headY + 0.31 + bob, pz + right.z * 0.14 - fwd.z * 0.02, 0.025, 0.16, 0.025, right, up, fwd, accent, 1.8);
      // arms in aiming pose
      const pitch = bot.aimPitch || 0;
      const aimDir = {
        x: Math.sin(bot.aimYaw) * Math.cos(pitch),
        y: Math.sin(pitch),
        z: -Math.cos(bot.aimYaw) * Math.cos(pitch)
      };
      const aRight = { x: Math.cos(bot.aimYaw), y: 0, z: Math.sin(bot.aimYaw) };
      const aUp = { x: -aimDir.z * 0, y: 1, z: 0 };
      const upAim = {
        x: aRight.y * aimDir.z - aRight.z * aimDir.y,
        y: aRight.z * aimDir.x - aRight.x * aimDir.z,
        z: aRight.x * aimDir.y - aRight.y * aimDir.x
      };
      const wCenter = {
        x: px + aimDir.x * 0.50 + aRight.x * 0.17,
        y: shoulderY - 0.12 + aimDir.y * 0.34 + bob,
        z: pz + aimDir.z * 0.50 + aRight.z * 0.17
      };
      const rightShoulder = { x: px + right.x * 0.31, y: shoulderY + bob, z: pz + right.z * 0.31 };
      const leftShoulder = { x: px - right.x * 0.31, y: shoulderY + bob, z: pz - right.z * 0.31 };
      const rightHand = {
        x: wCenter.x + aimDir.x * 0.04 - aRight.x * 0.02,
        y: wCenter.y - 0.04,
        z: wCenter.z + aimDir.z * 0.04 - aRight.z * 0.02
      };
      const leftHand = {
        x: wCenter.x + aimDir.x * 0.28 - aRight.x * 0.02,
        y: wCenter.y - 0.005,
        z: wCenter.z + aimDir.z * 0.28 - aRight.z * 0.02
      };
      b.addLimb(rightShoulder, rightHand, 0.14, 0.15, teamCol.base);
      b.addLimb(leftShoulder, leftHand, 0.14, 0.15, teamCol.base);
      b.addBoxBasis(rightHand.x, rightHand.y, rightHand.z, 0.09, 0.10, 0.10, aRight, upAim, aimDir, teamCol.skin);
      b.addBoxBasis(leftHand.x, leftHand.y, leftHand.z, 0.09, 0.09, 0.10, aRight, upAim, aimDir, teamCol.skin);
      // weapon (knife in close-quarters hard-mode combat)
      const gunColor = hex('#2a3035');
      const gunLen = bot.weaponId === 'pistol' ? 0.24 : (bot.weaponId === 'smg' ? 0.42 : 0.62);
      const knifeMode = bot.meleeMode || bot.state === 'knife' || bot.state === 'melee';
      if (knifeMode) {
        const swing = bot.meleeTimer > 0 ? Math.sin((1 - bot.meleeTimer / 0.34) * Math.PI) : 0;
        b.addBoxBasis(wCenter.x + aimDir.x * (0.26 + swing * 0.16), wCenter.y + 0.02, wCenter.z + aimDir.z * (0.26 + swing * 0.16),
          0.03, 0.045, 0.34, aRight, upAim, aimDir, hex('#d2e1e5'), 0.35);
        b.addBoxBasis(wCenter.x + aimDir.x * 0.02, wCenter.y - 0.03, wCenter.z + aimDir.z * 0.02,
          0.055, 0.065, 0.10, aRight, upAim, aimDir, hex('#201815'));
      } else {
        b.addBoxBasis(wCenter.x, wCenter.y, wCenter.z, 0.09, 0.11, gunLen, aRight, upAim, aimDir, gunColor);
        b.addBoxBasis(wCenter.x + aimDir.x * gunLen * 0.58, wCenter.y + aimDir.y * gunLen * 0.58, wCenter.z + aimDir.z * gunLen * 0.58, 0.045, 0.045, gunLen * 0.55, aRight, upAim, aimDir, hex('#161b1e'));
        b.addBoxBasis(wCenter.x + aimDir.x * 0.12 - aRight.x * 0.02, wCenter.y - 0.10, wCenter.z + aimDir.z * 0.12 - aRight.z * 0.02, 0.07, 0.18, 0.10, aRight, upAim, aimDir, hex('#191f22'));
        b.addBoxBasis(wCenter.x + aimDir.x * 0.12, wCenter.y + 0.075, wCenter.z + aimDir.z * 0.12, 0.04, 0.025, 0.18, aRight, upAim, aimDir, accent, 0.5);
      }
      if (this.quality !== 'low') {
        const wpart = (lx, ly, lz, sx, sy, sz, col, emis) => {
          b.addBoxBasis(
            wCenter.x + aRight.x * lx + upAim.x * ly + aimDir.x * lz,
            wCenter.y + aRight.y * lx + upAim.y * ly + aimDir.y * lz,
            wCenter.z + aRight.z * lx + upAim.z * ly + aimDir.z * lz,
            sx, sy, sz, aRight, upAim, aimDir, col, emis || 0
          );
        };
        if (knifeMode) {
          wpart(0, 0.02, 0.30, 0.045, 0.015, 0.26, hex('#eefafb'), 0.6);
          wpart(0, -0.02, 0.05, 0.075, 0.055, 0.10, hex('#3a2a24'));
          wpart(0, -0.03, 0.03, 0.065, 0.02, 0.045, hex('#b68d5b'));
        } else {
          const wt = bot.weaponId;
          const dark = hex('#13191c');
          const light = hex('#3c464c');
          if (wt === 'rifle' || wt === 'lmg') {
            wpart(0, 0, gunLen * 0.78, 0.030, 0.030, 0.38, dark);
            wpart(0, 0.005, -gunLen * 0.62, 0.06, 0.075, 0.18, light);
            wpart(0, 0.075, gunLen * 0.15, 0.035, 0.022, 0.16, accent, 0.8);
            wpart(0, -0.11, gunLen * 0.22, 0.055, 0.15, 0.08, dark);
          } else if (wt === 'smg') {
            wpart(0, -0.02, -gunLen * 0.55, 0.045, 0.05, 0.16, light);
            wpart(0, 0.07, 0.10, 0.030, 0.035, 0.10, accent, 0.9);
            wpart(0, -0.09, 0.06, 0.04, 0.14, 0.07, dark);
          } else if (wt === 'shotgun') {
            wpart(0, -0.005, gunLen * 0.55, 0.07, 0.07, 0.40, dark);
            wpart(0, -0.045, gunLen * 0.36, 0.085, 0.075, 0.18, light);
            wpart(0, -0.02, -gunLen * 0.65, 0.07, 0.10, 0.20, hex('#5a3d28'));
          } else if (wt === 'dmr') {
            wpart(0, 0.01, gunLen * 0.85, 0.028, 0.028, 0.48, dark);
            wpart(0, 0.12, 0.14, 0.045, 0.045, 0.26, light);
            wpart(0, 0.12, 0.28, 0.035, 0.035, 0.012, accent, 1.4);
            wpart(0, -0.07, gunLen * 0.35, 0.018, 0.18, 0.018, dark);
            wpart(0, -0.02, -gunLen * 0.7, 0.06, 0.09, 0.20, hex('#4d3a2d'));
          } else if (wt === 'pistol') {
            wpart(0, 0.035, 0.06, 0.048, 0.018, 0.18, light);
            wpart(0, 0.055, 0.27, 0.012, 0.02, 0.012, accent, 0.8);
            wpart(0, -0.10, -0.02, 0.05, 0.14, 0.06, dark);
          }
        }
      }
      // squad chevron for allies
      if (bot.team === 'blue') {
        const cy = headY + 0.52 + bob;
        b.addBox(px, cy, pz, 0.14, 0.05, 0.03, accent, 1.6);
        b.addBox(px, cy - 0.07, pz, 0.07, 0.04, 0.03, accent, 1.2);
      }
      bot._renderMuzzle = {
        x: wCenter.x + aimDir.x * (gunLen * 0.9),
        y: wCenter.y + aimDir.y * (gunLen * 0.9),
        z: wCenter.z + aimDir.z * (gunLen * 0.9)
      };
    }
    buildDeadBot(b, bot) {
      const teamCol = bot.team === 'blue' ? TEAM_BLUE : TEAM_RED;
      const accent = hex(bot.accent || (bot.team === 'blue' ? '#45d9ff' : '#ff5a68'));
      const yaw = bot.bodyYaw || bot.yaw;
      const fwd = { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      const up = { x: 0, y: 1, z: 0 };
      const px = bot.pos.x, pz = bot.pos.z;
      b.addFlatQuad(px, pz, 1.0, 0.8, 0.018, [0.16, 0.005, 0.008]);
      b.addBoxBasis(px + fwd.x * 0.1, 0.22, pz + fwd.z * 0.1, 0.58, 0.28, 0.68, right, up, fwd, teamCol.base);
      b.addBoxBasis(px + fwd.x * 0.48, 0.17, pz + fwd.z * 0.48, 0.27, 0.26, 0.28, right, up, fwd, teamCol.skin);
      b.addBoxBasis(px + fwd.x * 0.48, 0.30, pz + fwd.z * 0.48, 0.30, 0.09, 0.30, right, up, fwd, hex('#20272b'));
      b.addLimb(
        { x: px - fwd.x * 0.15 + right.x * 0.16, y: 0.23, z: pz - fwd.z * 0.15 + right.z * 0.16 },
        { x: px - fwd.x * 0.75 + right.x * 0.48, y: 0.09, z: pz - fwd.z * 0.75 + right.z * 0.48 }, 0.19, 0.20, teamCol.pants);
      b.addLimb(
        { x: px - fwd.x * 0.15 - right.x * 0.16, y: 0.23, z: pz - fwd.z * 0.15 - right.z * 0.16 },
        { x: px - fwd.x * 0.62 - right.x * 0.30, y: 0.09, z: pz - fwd.z * 0.62 - right.z * 0.30 }, 0.19, 0.20, teamCol.pants);
      b.addBoxBasis(px + fwd.x * 0.20 + right.x * 0.40, 0.45, pz + fwd.z * 0.20 + right.z * 0.40, 0.08, 0.08, 0.58, right, up, fwd, hex('#282f33'));
      b.addBoxBasis(px + fwd.x * 0.12, 0.36, pz + fwd.z * 0.12, 0.18, 0.03, 0.02, right, up, fwd, accent, 1.0);
    }
    buildPlayerAvatar(b) {
      const p = this.player;
      const accent = hex('#45d9ff');
      const fwd = { x: Math.sin(p.yaw), y: 0, z: -Math.cos(p.yaw) };
      const right = { x: Math.cos(p.yaw), y: 0, z: Math.sin(p.yaw) };
      const up = { x: 0, y: 1, z: 0 };
      const px = p.pos.x, pz = p.pos.z, py = p.pos.y;
      if (p.dead) {
        const fall = clamp(p.deathAnim / 0.55, 0, 1);
        const e = fall * fall * (3 - 2 * fall);
        const a = e * 1.47;
        const by = { x: fwd.x * Math.sin(a), y: Math.cos(a), z: fwd.z * Math.sin(a) };
        const bz = { x: fwd.x * Math.cos(a), y: -Math.sin(a), z: fwd.z * Math.cos(a) };
        const pivotY = py + lerp(0.92, 0.20, e);
        const pivot = { x: px, y: pivotY, z: pz };
        const C = (d) => ({ x: pivot.x + by.x * d, y: pivot.y + by.y * d, z: pivot.z + by.z * d });
        b.addCircle(px, py + 0.017, pz, 0.62, 16, 'y', [0.12, 0.004, 0.006]);
        b.addBoxBasis(px, py + 0.24, pz, 1.0, 0.22, 1.4, right, up, fwd, [0.12, 0.006, 0.008]);
        const torso = C(0.31), head = C(0.80), hip = C(0.0);
        b.addBoxBasis(torso.x, torso.y, torso.z, 0.56, 0.60, 0.31, right, by, bz, TEAM_BLUE.base);
        b.addBoxBasis(torso.x, torso.y + 0.03, torso.z, 0.48, 0.38, 0.35, right, by, bz, TEAM_BLUE.vest);
        b.addBoxBasis(head.x, head.y, head.z, 0.30, 0.31, 0.29, right, by, bz, TEAM_BLUE.skin);
        b.addBoxBasis(head.x + 0.02, head.y + 0.07, head.z, 0.34, 0.14, 0.34, right, by, bz, hex('#20272b'));
        b.addBoxBasis(head.x + 0.04, head.y + 0.01, head.z, 0.25, 0.08, 0.02, right, by, bz, accent, 1.2);
        b.addLimb({ x: hip.x + right.x * 0.15, y: hip.y, z: hip.z + right.z * 0.15 },
          { x: px + right.x * 0.46 - fwd.x * 0.62, y: py + 0.09, z: pz + right.z * 0.46 - fwd.z * 0.62 }, 0.20, 0.22, TEAM_BLUE.pants);
        b.addLimb({ x: hip.x - right.x * 0.15, y: hip.y, z: hip.z - right.z * 0.15 },
          { x: px - right.x * 0.38 - fwd.x * 0.48, y: py + 0.09, z: pz - right.z * 0.38 - fwd.z * 0.48 }, 0.20, 0.22, TEAM_BLUE.pants);
        b.addBoxBasis(px + fwd.x * 0.45 + right.x * 0.62, py + 0.12, pz + fwd.z * 0.45 + right.z * 0.62,
          0.07, 0.07, 0.62, right, up, fwd, hex('#282f33'));
        return;
      }
      const crouch = p.crouchAmt;
      const slide = p.slidePose;
      const hipY = py + 0.92 - crouch * 0.34 - slide * 0.26;
      const torsoY = hipY + 0.30;
      const shoulderY = hipY + 0.51;
      const headY = hipY + 0.78;
      const spd = clamp(p.speed / 5, 0, 1);
      const swing = Math.sin(p.bobPhase) * 0.55 * spd;
      let footL = { x: px - right.x * 0.16 + fwd.x * swing * 0.36, y: py + 0.07, z: pz - right.z * 0.16 + fwd.z * swing * 0.36 };
      let footR = { x: px + right.x * 0.16 - fwd.x * swing * 0.36, y: py + 0.07, z: pz + right.z * 0.16 - fwd.z * swing * 0.36 };
      if (slide > 0.02) {
        footL = { x: px + fwd.x * (0.62 * slide) - right.x * (0.10 * slide), y: py + 0.08, z: pz + fwd.z * (0.62 * slide) - right.z * (0.10 * slide) };
        footR = { x: px - fwd.x * (0.18 * slide) + right.x * (0.58 * slide), y: py + 0.08, z: pz - fwd.z * (0.18 * slide) + right.z * (0.58 * slide) };
      }
      const hipL = { x: px - right.x * 0.15, y: hipY, z: pz - right.z * 0.15 };
      const hipR = { x: px + right.x * 0.15, y: hipY, z: pz + right.z * 0.15 };
      b.addCircle(px, py + 0.017, pz, 0.44, 14, 'y', [0.012, 0.017, 0.021]);
      b.addLimb(hipL, footL, 0.20, 0.22, TEAM_BLUE.pants);
      b.addLimb(hipR, footR, 0.20, 0.22, TEAM_BLUE.pants);
      b.addBoxBasis(footL.x, py + 0.08, footL.z, 0.22, 0.13, 0.34, right, up, fwd, hex('#121619'));
      b.addBoxBasis(footR.x, py + 0.08, footR.z, 0.22, 0.13, 0.34, right, up, fwd, hex('#121619'));
      b.addBoxBasis(px, hipY - 0.03, pz, 0.44, 0.18, 0.28, right, up, fwd, TEAM_BLUE.pants);
      b.addBoxBasis(px, torsoY, pz, 0.56, 0.62, 0.31, right, up, fwd, TEAM_BLUE.base);
      b.addBoxBasis(px, torsoY + 0.02, pz, 0.48, 0.40, 0.35, right, up, fwd, TEAM_BLUE.vest);
      b.addBoxBasis(px + fwd.x * 0.19, torsoY + 0.14, pz + fwd.z * 0.19, 0.20, 0.035, 0.02, right, up, fwd, accent, 1.2);
      b.addBoxBasis(px, headY - 0.18, pz, 0.15, 0.11, 0.15, right, up, fwd, TEAM_BLUE.skin);
      b.addBoxBasis(px, headY, pz, 0.30, 0.31, 0.29, right, up, fwd, TEAM_BLUE.skin);
      b.addBoxBasis(px, headY + 0.15, pz, 0.34, 0.14, 0.34, right, up, fwd, hex('#20272b'));
      b.addBoxBasis(px + fwd.x * 0.16, headY + 0.015, pz + fwd.z * 0.16, 0.25, 0.082, 0.022, right, up, fwd, accent, 1.5);
      const pitch = clamp(p.pitch + p.recoilPitch, -1.2, 1.2);
      const aimDir = { x: Math.sin(p.yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(p.yaw) * Math.cos(pitch) };
      const aRight = { x: Math.cos(p.yaw), y: 0, z: Math.sin(p.yaw) };
      const upAim = { x: -Math.sin(p.yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(p.yaw) * Math.sin(pitch) };
      const isPistol = this.player.weaponIndex === 1;
      const isKnife = this.player.weaponIndex === 2;
      const gunLen = isPistol ? 0.26 : 0.62;
      const wCenter = { x: px + aimDir.x * 0.48 + aRight.x * 0.30, y: shoulderY - 0.15 + aimDir.y * 0.30, z: pz + aimDir.z * 0.48 + aRight.z * 0.30 };
      const rightHand = { x: wCenter.x + aimDir.x * 0.04, y: wCenter.y - 0.04, z: wCenter.z + aimDir.z * 0.04 };
      const leftHand = { x: wCenter.x + aimDir.x * 0.28, y: wCenter.y - 0.005, z: wCenter.z + aimDir.z * 0.28 };
      b.addLimb({ x: px + right.x * 0.31, y: shoulderY, z: pz + right.z * 0.31 }, rightHand, 0.14, 0.15, TEAM_BLUE.base);
      b.addLimb({ x: px - right.x * 0.31, y: shoulderY, z: pz - right.z * 0.31 }, leftHand, 0.14, 0.15, TEAM_BLUE.base);
      if (isKnife) {
        const swing = p.meleeTimer > 0 ? Math.sin((1 - p.meleeTimer / 0.3) * Math.PI) : 0;
        b.addBoxBasis(wCenter.x + aimDir.x * (0.30 + swing * 0.12), wCenter.y + 0.02, wCenter.z + aimDir.z * (0.30 + swing * 0.12),
          0.035, 0.05, 0.36, aRight, upAim, aimDir, hex('#d5e4e8'), 0.5);
        b.addBoxBasis(wCenter.x + aimDir.x * 0.04, wCenter.y - 0.03, wCenter.z + aimDir.z * 0.04,
          0.06, 0.07, 0.12, aRight, upAim, aimDir, hex('#241b18'));
        if (this.quality !== 'low') {
          b.addBoxBasis(wCenter.x + aimDir.x * 0.42, wCenter.y + 0.045, wCenter.z + aimDir.z * 0.42,
            0.012, 0.012, 0.20, aRight, upAim, aimDir, hex('#f0ffff'), 1.0);
        }
      } else {
        b.addBoxBasis(wCenter.x, wCenter.y, wCenter.z, 0.09, 0.11, gunLen, aRight, upAim, aimDir, hex('#2a3035'));
        b.addBoxBasis(wCenter.x + aimDir.x * gunLen * 0.6, wCenter.y + aimDir.y * gunLen * 0.6, wCenter.z + aimDir.z * gunLen * 0.6,
          0.045, 0.045, gunLen * 0.5, aRight, upAim, aimDir, hex('#161b1e'));
        b.addBoxBasis(wCenter.x + aimDir.x * 0.12, wCenter.y + 0.075, wCenter.z + aimDir.z * 0.12, 0.04, 0.025, 0.16, aRight, upAim, aimDir, accent, 0.6);
        if (this.quality !== 'low') {
          b.addBoxBasis(wCenter.x + aimDir.x * 0.10, wCenter.y - 0.09, wCenter.z + aimDir.z * 0.10,
            0.055, 0.16, 0.09, aRight, upAim, aimDir, hex('#141a1d'));
          b.addBoxBasis(wCenter.x + aimDir.x * 0.14, wCenter.y + 0.11, wCenter.z + aimDir.z * 0.14,
            0.05, 0.035, isPistol ? 0.10 : 0.20, aRight, upAim, aimDir, hex('#2b3439'));
          b.addBoxBasis(wCenter.x - aimDir.x * gunLen * 0.58, wCenter.y + aimDir.y * gunLen * 0.58, wCenter.z - aimDir.z * gunLen * 0.58,
            0.06, 0.085, 0.15, aRight, upAim, aimDir, hex('#3d3027'));
          b.addBoxBasis(wCenter.x + aimDir.x * gunLen * 0.9, wCenter.y + 0.08, wCenter.z + aimDir.z * gunLen * 0.9,
            0.018, 0.035, 0.018, aRight, upAim, aimDir, accent, 0.8);
        }
      }
    }
    buildViewmodel() {
      const b = new Builder();
      const p = this.player;
      if (p.dead) return b.uploadArrays();
      const id = this.currentWeaponId();
      const w = WEAPONS[id];
      const ads = p.adsT;
      const reloadProg = p.reloadTimer > 0 ? 1 - p.reloadTimer / Math.max(0.01, p.reloadTotal) : 0;
      const reloadDip = Math.sin(reloadProg * Math.PI);
      const sprint = p.sprintT;
      const melee = p.meleeTimer > 0 ? clamp(p.meleeTimer / 0.30, 0, 1) : 0;
      const throwDip = p.throwTimer > 0 ? Math.sin((1 - p.throwTimer / 0.35) * Math.PI) : 0;
      const switchDip = p.switchTimer > 0 ? Math.sin((1 - p.switchTimer / 0.32) * Math.PI) : 0;
      const bobAmt = clamp(p.speed / 6, 0, 1) * (1 - ads * 0.78);
      const bobX = Math.sin(p.bobPhase) * 0.014 * bobAmt;
      const bobY = Math.abs(Math.cos(p.bobPhase)) * 0.012 * bobAmt;
      const kick = p.viewKick;
      let ox = lerp(0.228, 0.075, ads) + p.sway * 1.5 + bobX + sprint * 0.07;
      let oy = lerp(-0.190, -0.235, ads) + bobY - reloadDip * 0.15 - sprint * 0.09 - throwDip * 0.17 - switchDip * 0.16;
      let oz = lerp(-0.52, -0.62, ads) + kick * 0.05 + sprint * 0.05;
      let roll = lerp(0.022, 0, ads) - sprint * 0.40 + reloadDip * 0.55 + throwDip * 0.4 + switchDip * 0.4;
      let yawTilt = lerp(-0.035, 0, ads) + p.sway * 2.2 - sprint * 0.12;
      let pitchTilt = -kick * 0.07 - reloadDip * 0.22 - sprint * 0.16;
      if (melee > 0) {
        const t = 1 - melee;
        ox += 0.06; oy += 0.03; oz += 0.05;
        roll += Math.sin(t * Math.PI) * 0.4;
      }
      // basis
      let right = { x: Math.cos(yawTilt), y: 0, z: Math.sin(yawTilt) };
      let up = { x: 0, y: 1, z: 0 };
      let fwd = { x: Math.sin(yawTilt), y: 0, z: -Math.cos(yawTilt) };
      const cp = Math.cos(pitchTilt), sp = Math.sin(pitchTilt);
      const f2 = { x: fwd.x * cp, y: sp, z: fwd.z * cp };
      const u2 = { x: -fwd.x * sp, y: cp, z: -fwd.z * sp };
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const r2 = { x: right.x * cr + u2.x * sr, y: u2.y * sr, z: right.z * cr + u2.z * sr };
      const u3 = { x: u2.x * cr - right.x * sr, y: u2.y * cr, z: u2.z * cr - right.z * sr };
      const origin = { x: ox, y: oy, z: oz };
      const vmScale = 1 - ads * 0.16;
      const part = (lx, ly, lz, sx, sy, sz, col, emis) => {
        lx *= vmScale; ly *= vmScale; lz *= vmScale;
        sx *= vmScale; sy *= vmScale; sz *= vmScale;
        b.addBoxBasis(
          origin.x + r2.x * lx + u3.x * ly + f2.x * lz,
          origin.y + r2.y * lx + u3.y * ly + f2.y * lz,
          origin.z + r2.z * lx + u3.z * ly + f2.z * lz,
          sx, sy, sz, r2, u3, f2, col, emis || 0
        );
      };
      const metal = hex('#1b2227');
      const metalDark = hex('#0d1114');
      const metalLight = hex('#333d43');
      const accent = hex(id === 'rifle' ? '#38f0d4' : '#ffab4a');
      const skin = hex('#a97953');
      const glove = hex('#8f6a4d');
      const sleeve = hex('#16282f');
      const detailed = this.quality !== 'low';
      if (id === 'knife') {
        part(0, -0.08, 0.16, 0.065, 0.125, 0.13, glove);
        part(0, -0.03, 0.29, 0.05, 0.055, 0.30, hex('#cbdde1'), 0.55);
        part(0, 0.01, 0.46, 0.022, 0.025, 0.16, hex('#f2ffff'), 1.0);
        part(0, -0.045, 0.10, 0.09, 0.04, 0.05, hex('#2a1b18'));
        part(0.045, -0.13, 0.12, 0.08, 0.10, 0.14, sleeve);
        if (detailed) {
          part(0, 0.023, 0.34, 0.018, 0.012, 0.24, hex('#eaf7f8'), 0.7);
          part(0, -0.055, 0.20, 0.075, 0.018, 0.04, hex('#3a302c'));
          for (let i = 0; i < 4; i++) part(0.035, -0.015 + i * 0.008, 0.30 + i * 0.045, 0.008, 0.02, 0.028, hex('#7c9096'));
          part(0, -0.11, 0.12, 0.055, 0.025, 0.055, metalDark);
          part(0, -0.15, 0.16, 0.06, 0.03, 0.045, hex('#886146'));
          for (let i = 0; i < 3; i++) part(0, -0.09, 0.10 + i * 0.026, 0.07, 0.018, 0.012, hex('#201817'));
        }
      } else if (id === 'rifle') {
        // receiver, upper, stock and cheek rest
        part(0, -0.005, 0.13, 0.072, 0.092, 0.38, metal);
        part(0, 0.056, 0.16, 0.055, 0.038, 0.35, metalLight);
        part(0, 0.052, 0.36, 0.032, 0.018, 0.27, metalDark);
        part(0, -0.015, -0.13, 0.060, 0.105, 0.20, metal);
        part(0, 0.052, -0.12, 0.046, 0.038, 0.15, metalDark);
        part(0, 0.003, -0.24, 0.052, 0.085, 0.05, metalDark);
        // handguard with vent cuts
        part(0, 0.012, 0.48, 0.062, 0.066, 0.30, metal);
        part(0, 0.048, 0.48, 0.048, 0.014, 0.27, metalLight);
        for (let i = 0; i < 3; i++) part(0.034, 0.012, 0.38 + i * 0.075, 0.008, 0.024, 0.038, metalDark);
        // barrel + muzzle device
        part(0, 0.022, 0.68, 0.026, 0.026, 0.21, metalDark);
        part(0, 0.022, 0.80, 0.044, 0.036, 0.075, metal);
        part(0, 0.022, 0.845, 0.022, 0.022, 0.022, metalDark);
        // pistol grip, trigger guard and magazine
        part(0, -0.105, 0.02, 0.052, 0.145, 0.075, metalDark);
        part(0, -0.060, 0.09, 0.058, 0.055, 0.11, metal);
        part(0, -0.135, 0.16, 0.058, 0.16, 0.10, metalDark);
        part(0, -0.205, 0.18, 0.050, 0.08, 0.08, metal);
        // rail and irons
        part(0, 0.088, 0.13, 0.030, 0.016, 0.32, metalLight);
        part(0, 0.120, 0.61, 0.016, 0.052, 0.016, metalLight);
        part(0, 0.108, 0.60, 0.045, 0.014, 0.020, metalDark);
        part(0, 0.115, -0.02, 0.050, 0.030, 0.018, metalLight);
        part(0, 0.136, -0.02, 0.012, 0.018, 0.016, metalDark);
        // glowing identification strip
        part(-0.039, 0.018, 0.43, 0.006, 0.016, 0.19, accent, 0.85);
        part(0.039, 0.018, 0.43, 0.006, 0.016, 0.19, accent, 0.85);
        part(0, 0.072, 0.28, 0.026, 0.006, 0.055, accent, 0.7);
        // hands and sleeves
        part(0, -0.105, 0.015, 0.075, 0.090, 0.10, glove);
        part(-0.005, -0.078, 0.38, 0.078, 0.070, 0.12, glove);
        part(0.038, -0.165, 0.02, 0.080, 0.105, 0.15, sleeve);
        part(-0.048, -0.110, 0.40, 0.078, 0.090, 0.16, sleeve);
        if (detailed) {
          // holographic sight, bolt, ejection port, handguard rails and brake
          part(0, 0.128, 0.22, 0.070, 0.045, 0.15, metalDark);
          part(0, 0.157, 0.22, 0.052, 0.018, 0.10, metalLight);
          part(0, 0.129, 0.298, 0.043, 0.034, 0.008, accent, 1.5);
          part(-0.043, 0.020, 0.14, 0.016, 0.026, 0.095, metalLight);
          part(0.038, 0.022, 0.12, 0.010, 0.034, 0.085, metalDark);
          for (let i = 0; i < 5; i++) part(0, 0.078, 0.34 + i * 0.055, 0.034, 0.012, 0.030, i % 2 ? metalLight : metalDark);
          for (let i = 0; i < 3; i++) part(0.024 + i * 0.007, 0.022, 0.835 + i * 0.012, 0.008, 0.030, 0.010, metalDark);
          part(0, -0.055, 0.56, 0.048, 0.088, 0.065, metalDark);
          part(0, -0.012, -0.255, 0.062, 0.095, 0.035, metalLight);
          part(-0.041, -0.030, 0.27, 0.006, 0.020, 0.060, accent, 0.7);
        }
      } else {
        part(0, 0.005, 0.13, 0.055, 0.060, 0.23, metal);
        part(0, 0.050, 0.14, 0.048, 0.020, 0.22, metalLight);
        part(0, 0.015, 0.285, 0.030, 0.030, 0.10, metalDark);
        part(0, 0.015, 0.335, 0.036, 0.030, 0.025, metal);
        part(0, -0.095, 0.055, 0.048, 0.160, 0.075, metalDark);
        part(0, -0.055, 0.055, 0.055, 0.045, 0.10, metal);
        part(0, 0.077, 0.16, 0.030, 0.014, 0.12, metalLight);
        part(0, 0.094, 0.245, 0.012, 0.040, 0.012, accent, 0.8);
        part(0.030, 0.02, 0.15, 0.005, 0.012, 0.10, accent, 0.8);
        part(0, -0.095, 0.015, 0.075, 0.095, 0.10, glove);
        part(-0.005, -0.055, 0.17, 0.078, 0.075, 0.11, glove);
        part(0.036, -0.155, 0.00, 0.078, 0.100, 0.14, sleeve);
        if (detailed) {
          for (let i = 0; i < 5; i++) part(0, 0.032, 0.055 + i * 0.038, 0.052, 0.035, 0.012, i % 2 ? metalLight : metalDark);
          part(0, 0.088, 0.25, 0.012, 0.022, 0.012, metalLight);
          part(0, 0.088, 0.045, 0.030, 0.020, 0.012, metalLight);
          part(0, -0.015, 0.315, 0.030, 0.026, 0.018, metalDark);
          part(0, -0.155, 0.06, 0.055, 0.020, 0.07, metalDark);
          part(0.033, 0.010, 0.18, 0.008, 0.012, 0.11, accent, 0.8);
          part(0, -0.060, 0.005, 0.050, 0.040, 0.015, metalLight);
        }
      }
      // knife during melee
      if (p.meleeTimer > 0) {
        const t = 1 - clamp(p.meleeTimer / 0.30, 0, 1);
        const swing = Math.sin(t * Math.PI);
        const kx = -0.16 + swing * 0.34, ky = -0.02 + swing * 0.12, kz = 0.34 + swing * 0.16;
        part(kx, ky, kz, 0.035, 0.045, 0.28, hex('#c9dce0'), 0.6);
        part(kx, ky - 0.02, kz - 0.16, 0.05, 0.06, 0.09, hex('#2a2020'));
        part(kx, ky, kz + 0.18, 0.018, 0.02, 0.18, [1, 1, 1], 0.9);
      }
      const muzzleDist = (id === 'rifle' ? 0.865 : 0.345) * vmScale;
      p.viewMuzzle = {
        x: origin.x + r2.x * 0 + u3.x * 0.022 + f2.x * muzzleDist,
        y: origin.y + r2.y * 0 + u3.y * 0.022 + f2.y * muzzleDist,
        z: origin.z + r2.z * 0 + u3.z * 0.022 + f2.z * muzzleDist
      };
      return b.uploadArrays();
    }
    buildEffects(camera) {
      const add = new IV.FxBuilder();
      const alpha = new IV.FxBuilder();
      const camFx = new IV.FxBuilder();
      const cb = this.cameraBasis(camera);
      const right = cb.right, up = cb.up, forward = cb.forward;
      const camPos = camera.pos;
      // tracers
      for (const t of this.tracers) {
        const f = clamp(t.life / t.maxLife, 0, 1);
        const col = [t.color[0], t.color[1], t.color[2], (t.color[3] || 1) * f];
        add.tracer(t.a, t.b, t.width * (0.7 + f * 0.6), col, camPos, [col[0] * 1.4, col[1] * 1.4, col[2] * 1.4, col[3]]);
      }
      // particles
      for (const p of this.particles) {
        const f = clamp(p.life / p.maxLife, 0, 1);
        if (p.type === 'smoke') {
          alpha.glow(p.pos, p.size * (1.2 - f * 0.2), [p.color[0], p.color[1], p.color[2], p.color[3] * f], right, up, p.maxLife * 3);
        } else if (p.type === 'blood') {
          alpha.glow(p.pos, p.size * 1.5, [p.color[0], p.color[1], p.color[2], p.color[3] * f], right, up, 0);
        } else if (p.type === 'debris') {
          alpha.billboard(p.pos, p.size, p.size * 0.6, [p.color[0], p.color[1], p.color[2], f], right, up, p.life * 8);
        } else {
          add.glow(p.pos, p.size * (0.8 + f * 0.9), [p.color[0], p.color[1], p.color[2], p.color[3] * f], right, up, 0);
        }
      }
      // bullet holes
      for (const d of this.decals) {
        if (d.life <= 0) continue;
        const fade = clamp(d.life / 2, 0, 1);
        alpha.decal(d.point, d.normal.x, d.normal.y, d.normal.z, d.size, [d.color[0], d.color[1], d.color[2], d.color[3] * fade]);
      }
      // bot muzzle flashes
      for (const bot of this.bots) {
        if (bot.dead || bot.muzzleTimer <= 0) continue;
        const m = bot._renderMuzzle || bot.muzzlePos;
        if (!m) continue;
        const flick = 0.7 + Math.random() * 0.5;
        add.glow(m, 0.30 * flick, [1, 0.58, 0.16, 0.9], right, up, Math.random() * 3);
        add.glow(m, 0.13 * flick, [1, 0.92, 0.62, 1], right, up, Math.random() * 3);
        add.billboard(m, 0.24, 0.05, [1, 0.75, 0.35, 0.8], right, up, Math.random() * 3);
      }
      // player's world muzzle flash (visible from the new camera views)
      const p = this.player;
      if (p.muzzleTimer > 0 && !p.dead && this.cameraMode !== 0) {
        const m = this.getPlayerMuzzle();
        add.glow(m, 0.28, [1, 0.62, 0.18, 0.9], right, up, Math.random() * 3);
        add.glow(m, 0.12, [1, 0.94, 0.65, 1], right, up, Math.random() * 3);
      }
      // pickup / grenade glows
      for (const u of this.pickups) {
        const color = u.type === 'health' ? [0.33, 1, 0.6] :
          (u.type === 'ammo' ? [1, 0.75, 0.29] : (u.type === 'flash' ? [1, 1, 1] : [0.27, 0.73, 1]));
        add.glow({ x: u.x, y: u.y + Math.sin(u.phase) * 0.12, z: u.z }, u.type === 'flash' ? 0.55 : 0.42, [color[0], color[1], color[2], 0.45], right, up, 0);
      }
      for (const g of this.grenades) {
        if (g.kind === 'flash') {
          add.glow(g.pos, 0.26, [0.82, 0.98, 1, 0.55], right, up, 0);
          continue;
        }
        const blink = Math.sin(g.flash * 22) > 0 ? 0.8 : 0.1;
        add.glow(g.pos, 0.16, [1, 0.12, 0.08, blink], right, up, 0);
      }
      // camera-space muzzle flash
      if (p.muzzleTimer > 0 && !p.dead && this.cameraMode === 0) {
        const m = p.viewMuzzle;
        const flick = 0.9 + Math.random() * 0.45;
        const cr = { x: 1, y: 0, z: 0 }, cu = { x: 0, y: 1, z: 0 };
        camFx.glow(m, 0.085 * flick, [1, 0.55, 0.13, 0.95], cr, cu, Math.random() * 3);
        camFx.glow(m, 0.045 * flick, [1, 0.92, 0.65, 1], cr, cu, Math.random() * 3);
        camFx.billboard(m, 0.16 * flick, 0.02, [1, 0.72, 0.3, 0.9], cr, cu, Math.random() * 3);
        camFx.billboard(m, 0.02, 0.16 * flick, [1, 0.72, 0.3, 0.9], cr, cu, Math.random() * 3);
      }
      return { add, alpha, cam: camFx };
    }
    cameraBasis(camera) {
      const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
      const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
      const forward = { x: sy * cp, y: sp, z: -cy * cp };
      let right = { x: cy, y: 0, z: sy };
      let up = { x: 0, y: 1, z: 0 };
      if (camera.roll) {
        const cr = Math.cos(camera.roll), sr = Math.sin(camera.roll);
        const r2 = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
        const u2 = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
        right = r2; up = u2;
      }
      return { forward, right, up };
    }
    swayKick(v) { this.player.swayTarget += v; }
  }

  function boot() {
    try {
      new Game();
    } catch (e) {
      console.error(e);
      const err = document.getElementById('loadingError');
      const txt = document.getElementById('loadingErrorText');
      if (err) err.classList.remove('hidden');
      if (txt) txt.textContent = String(e && e.message ? e.message : e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
