/* ==========================================================================
   IRON VEIL — tactical bot AI: perception, FSM, cover, flanking, grenades
   ========================================================================== */
(function () {
  'use strict';
  const { V, clamp, lerp, rand, randInt, chance, choice, angleLerp, angleDelta, normalizeAngle, damp } = window.IV;

  const WEAPONS = {
    rifle: {
      id: 'rifle', name: 'VK-7 PULSE RIFLE', short: 'VK-7', damage: 24, botDamage: 11,
      rpm: 640, botRpm: 560, mag: 30, reserve: 180, auto: true, reload: 1.75,
      pellets: 1, range: 120, headMult: 2.1, recoil: 1.0, adsSpread: 0.0018, hipSpread: 0.016
    },
    smg: {
      id: 'smg', name: 'WASP-9 SMG', short: 'WASP-9', damage: 16, botDamage: 8,
      rpm: 820, botRpm: 780, mag: 36, reserve: 216, auto: true, reload: 1.5,
      pellets: 1, range: 80, headMult: 1.8, recoil: 0.72, adsSpread: 0.0035, hipSpread: 0.022
    },
    shotgun: {
      id: 'shotgun', name: 'BR-12 BREACHER', short: 'BR-12', damage: 11, botDamage: 10,
      rpm: 78, botRpm: 68, mag: 7, reserve: 42, auto: false, reload: 2.5,
      pellets: 8, range: 42, headMult: 1.5, recoil: 2.6, adsSpread: 0.030, hipSpread: 0.045
    },
    dmr: {
      id: 'dmr', name: 'LONGSHOT DMR', short: 'LONGSHOT', damage: 52, botDamage: 25,
      rpm: 190, botRpm: 165, mag: 10, reserve: 60, auto: false, reload: 2.2,
      pellets: 1, range: 170, headMult: 2.5, recoil: 2.0, adsSpread: 0.0008, hipSpread: 0.026
    },
    lmg: {
      id: 'lmg', name: 'HAMMER LMG', short: 'HAMMER', damage: 21, botDamage: 9,
      rpm: 700, botRpm: 620, mag: 60, reserve: 180, auto: true, reload: 3.2,
      pellets: 1, range: 110, headMult: 1.7, recoil: 1.35, adsSpread: 0.004, hipSpread: 0.028
    },
    knife: {
      id: 'knife', name: 'V-9 COMBAT KNIFE', short: 'KNIFE', damage: 100, botDamage: 45,
      rpm: 80, botRpm: 75, mag: 0, reserve: 0, auto: false, reload: 0,
      pellets: 1, range: 2.6, headMult: 1.0, recoil: 0, adsSpread: 0, hipSpread: 0, melee: true
    },
    pistol: {
      id: 'pistol', name: 'M9 SIDEARM', short: 'M9', damage: 34, botDamage: 12,
      rpm: 430, botRpm: 380, mag: 12, reserve: 72, auto: false, reload: 1.35,
      pellets: 1, range: 90, headMult: 2.2, recoil: 1.1, adsSpread: 0.003, hipSpread: 0.012
    }
  };

  const DIFFICULTIES = {
    recruit: {
      key: 'recruit', name: 'RECRUIT', desc: '反应较慢，容错率高。 Slow reactions, forgiving aim.',
      reaction: 0.88, aimErrorDeg: 3.4, damageMul: 0.62, viewRange: 34,
      aggression: 0.34, grenadeChance: 0.05, turn: 3.0, burstPause: 0.65, lead: 0.2
    },
    regular: {
      key: 'regular', name: 'REGULAR', desc: '懂得利用掩体与侧翼包抄。 Competent soldiers.',
      reaction: 0.58, aimErrorDeg: 2.05, damageMul: 0.82, viewRange: 42,
      aggression: 0.54, grenadeChance: 0.15, turn: 4.4, burstPause: 0.45, lead: 0.42
    },
    veteran: {
      key: 'veteran', name: 'VETERAN', desc: '反应快、枪法准，擅长协同压制。 Fast, accurate squads.',
      reaction: 0.38, aimErrorDeg: 1.35, damageMul: 0.96, viewRange: 48,
      aggression: 0.72, grenadeChance: 0.27, turn: 5.8, burstPause: 0.32, lead: 0.62
    },
    elite: {
      key: 'elite', name: 'ELITE', desc: '精准而凶狠，会协同推进。 Ruthless aim, no mercy.',
      reaction: 0.24, aimErrorDeg: 0.88, damageMul: 1.08, viewRange: 55,
      aggression: 0.88, grenadeChance: 0.4, turn: 7.2, burstPause: 0.22, lead: 0.82
    }
  };

  const ROLES = {
    assault: { weapon: 'rifle', preferred: 15, speed: 4.1, label: 'ASSAULT' },
    support: { weapon: 'lmg', preferred: 19, speed: 3.5, label: 'SUPPORT' },
    scout: { weapon: 'smg', preferred: 8, speed: 4.9, label: 'SCOUT' },
    breacher: { weapon: 'shotgun', preferred: 5, speed: 4.5, label: 'BREACHER' },
    marksman: { weapon: 'dmr', preferred: 27, speed: 3.6, label: 'MARKSMAN' }
  };

  const LINES = {
    contact: ['Contact — hostile spotted!', 'Eyes on enemy!', 'Tango, moving in!', 'Contact front!'],
    kill: ['Tango down.', 'Hostile eliminated.', 'One less of them.', 'Target neutralized.'],
    reload: ['Reloading — cover me!', 'Changing mag!', 'Mag out, cover me!', 'Reloading!'],
    grenade: ['Frag out!', 'Grenade away!', 'Fire in the hole!'],
    flash: ['Flash out!', 'Closing your eyes!', 'Flashbang away!'],
    knife: ['Knife out!', 'Going in close!', 'Blade ready!'],
    pickup: ['Got a flashbang.', 'Flash acquired.'],
    pain: ['I\'m hit!', 'Taking fire!', 'Need support!', 'They got me!'],
    cover: ['Moving to cover!', 'I\'m pinned — relocating!', 'Suppressed, falling back!'],
    search: ['Where did he go?', 'Sweeping the area.', 'No visual — searching.'],
    push: ['Push up!', 'Moving on objective!', 'Advancing!'],
    lost: ['Lost visual.', 'Target slipped away.']
  };

  function characterEye(c) {
    if (c.isPlayer) return { x: c.pos.x, y: c.pos.y + c.eyeHeight, z: c.pos.z };
    return { x: c.pos.x, y: c.pos.y + (c.crouchAmt > 0.5 ? 1.14 : 1.64), z: c.pos.z };
  }
  function characterChest(c) {
    if (c.isPlayer) return { x: c.pos.x, y: c.pos.y + (c.eyeHeight * 0.67), z: c.pos.z };
    return { x: c.pos.x, y: c.pos.y + (c.crouchAmt > 0.5 ? 0.85 : 1.24), z: c.pos.z };
  }

  class Bot {
    constructor(game, cfg) {
      this.game = game;
      this.id = game.nextEntityId++;
      this.isBot = true;
      this.name = cfg.name;
      this.team = cfg.team;
      this.role = cfg.role;
      this.roleCfg = ROLES[cfg.role];
      this.weaponId = cfg.weapon || this.roleCfg.weapon;
      this.weapon = WEAPONS[this.weaponId];
      this.diff = game.difficulty;
      this.color = cfg.color;
      this.accent = cfg.accent || (cfg.team === 'blue' ? '#3fe6ff' : '#ff5462');
      this.pos = { x: 0, y: 0, z: 0 };
      this.velocity = { x: 0, z: 0 };
      this.radius = 0.42;
      this.height = 1.8;
      this.health = 100;
      this.maxHealth = 100;
      this.alive = true;
      this.dead = false;
      this.kills = 0;
      this.deaths = 0;
      this.headshots = 0;
      this.ammo = this.weapon.mag;
      this.reloadTimer = 0;
      this.target = null;
      this.targetVisible = false;
      this.lastSeenPos = null;
      this.lastSeenTime = -100;
      this.state = 'patrol';
      this.stateTime = 0;
      this.yaw = 0;
      this.aimYaw = 0;
      this.aimPitch = 0;
      this.bodyYaw = 0;
      this.crouchAmt = 0;
      this.crouchTarget = 0;
      this.path = null;
      this.pathIndex = 0;
      this.goal = null;
      this.pathFailTime = 0;
      this.fireCooldown = 0;
      this.burstLeft = randInt(3, 6);
      this.burstPause = rand(0.2, 0.5);
      this.reactionTimer = 0;
      this.perceptionTimer = rand(0, 0.12);
      this.suppression = 0;
      this.hitFlash = 0;
      this.hitReact = 0;
      this.muzzleTimer = 0;
      this.muzzlePos = { x: 0, y: 0, z: 0 };
      this.legPhase = rand(0, 6);
      this.moving = false;
      this.moveSpeed = 0;
      this.strafeDir = chance(0.5) ? 1 : -1;
      this.strafeTimer = rand(0.7, 1.8);
      this.voiceCooldown = rand(1, 4);
      this.coverPoint = null;
      this.coverUntil = 0;
      this.peeking = false;
      this.peekTimer = rand(0.7, 1.4);
      this.searchTimer = 0;
      this.scanTimer = 0;
      this.grenadeTimer = 0;
      this.grenadePoint = null;
      this.nextGrenade = rand(6, 16);
      this.flashbangs = 0;
      this.flashed = 0;
      this.flashDuration = 0;
      this.nextFlash = rand(8, 18);
      this.flashTimer = 0;
      this.flashTarget = null;
      this.flashMoveTimer = 0;
      this.flashDir = rand(0, Math.PI * 2);
      this.meleeMode = false;
      this.meleeTimer = 0;
      this.nextMelee = 0;
      this.respawnTimer = 0;
      this.deathTime = 0;
      this.spawnProtect = 2;
      this.aimJitter = { x: 0, y: 0, z: 0 };
      this.jitterTimer = 0;
      this.spottedOnce = false;
      this.coverCheckTimer = 0;
      this.footstepTimer = 0;
      this.recentDamage = 0;
      this.hitReact = 0;
      this.hitDirX = 0;
      this.hitDirZ = 0;
      this.lastAttacker = null;
      this.burstShots = 0;
      this.spawnPoint = null;
    }

    resetAt(point, now) {
      this.pos.x = point.x;
      this.pos.z = point.z;
      this.pos.y = 0;
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.health = this.maxHealth;
      this.alive = true;
      this.dead = false;
      this.ammo = this.weapon.mag;
      this.reloadTimer = 0;
      this.target = null;
      this.targetVisible = false;
      this.lastSeenPos = null;
      this.lastSeenTime = -100;
      this.state = 'patrol';
      this.stateTime = 0;
      this.path = null;
      this.pathIndex = 0;
      this.goal = null;
      this.fireCooldown = 0.3;
      this.burstLeft = randInt(3, 6);
      this.burstPause = rand(0.2, 0.4);
      this.reactionTimer = 0;
      this.suppression = 0;
      this.hitFlash = 0;
      this.hitReact = 0;
      this.muzzleTimer = 0;
      this.coverPoint = null;
      this.crouchAmt = 0;
      this.crouchTarget = 0;
      this.moving = false;
      this.deathTime = 0;
      this.spawnProtect = this.game.settings.spawnProtect;
      this.nextGrenade = now + rand(7, 16);
      this.flashbangs = 0;
      this.flashed = 0;
      this.flashTimer = 0;
      this.flashTarget = null;
      this.nextFlash = now + rand(10, 20);
      this.nextMelee = 0;
      this.meleeMode = false;
      this.yaw = Math.atan2(-point.x, point.z);
      this.aimYaw = this.yaw;
      this.bodyYaw = this.yaw;
      this.aimPitch = 0;
      this.spawnPoint = point;
      this.voiceCooldown = rand(1.5, 4);
    }

    eye() { return characterEye(this); }
    chest() { return characterChest(this); }
    forward() { return { x: Math.sin(this.aimYaw), y: 0, z: -Math.cos(this.aimYaw) }; }

    isEnemy(c) { return c && c.team !== this.team; }

    canSee(target) {
      if (!target || target.dead || !target.alive) return false;
      const eye = this.eye();
      const chest = characterChest(target);
      const head = characterEye(target);
      const dx = target.pos.x - this.pos.x, dz = target.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      let range = this.diff.viewRange;
      if (target.isPlayer && target.crouchAmt > 0.5) range *= 0.82;
      if (target.isBot && target.crouchAmt > 0.5) range *= 0.86;
      if (dist > range) return false;
      if (dist > 3.2) {
        const inv = 1 / Math.max(0.001, dist);
        const fwd = this.forward();
        const dot = (dx * inv) * fwd.x + (dz * inv) * fwd.z;
        const fovCos = (this.target || this.suppression > 0.4 || this.state === 'engage') ? -0.05 : 0.40;
        if (dot < fovCos) return false;
      }
      if (!this.game.world.losClear(eye, chest)) {
        // high cover may hide the body but leave the head exposed
        if (!this.game.world.losClear(eye, head)) return false;
      }
      return true;
    }

    hear(pos, source, loudness = 1) {
      if (this.dead || this.team === source.team) return;
      const d = Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z);
      const range = 34 * loudness;
      if (d > range) return;
      if (this.targetVisible) return;
      this.lastSeenPos = { x: pos.x + rand(-2, 2), z: pos.z + rand(-2, 2) };
      this.lastSeenTime = this.game.time;
      if (this.state === 'patrol') {
        this.setState('search');
        if (chance(0.35)) this.say('search');
      }
    }

    receiveIntel(pos, from, strength = 1) {
      if (this.dead || this.targetVisible) return;
      if (this.target && this.game.time - this.lastSeenTime < 3) return;
      this.lastSeenPos = { x: pos.x + rand(-1.5, 1.5), z: pos.z + rand(-1.5, 1.5) };
      this.lastSeenTime = this.game.time;
      if (this.state === 'patrol' || (this.state === 'search' && this.game.time - this.stateTime > 4)) {
        this.setState('search');
      }
    }

    say(kind, force = false) {
      if (this.dead) return;
      if (!force && this.voiceCooldown > 0) return;
      this.voiceCooldown = rand(3.5, 6.5);
      const lines = LINES[kind];
      if (!lines) return;
      this.game.radio(this, choice(lines), kind);
    }

    setState(s) {
      if (this.state === s) return;
      this.state = s;
      this.stateTime = 0;
      this.crouchTarget = 0;
      this.peeking = false;
      this.path = null;
      this.pathIndex = 0;
      this.meleeMode = (s === 'knife' || s === 'melee');
      if (s === 'search') {
        this.searchTimer = 0;
        this.scanTimer = 0;
        if (this.lastSeenPos) this.setPath(this.lastSeenPos);
        this.say('search');
      } else if (s === 'patrol') {
        this.pickPatrolGoal();
      } else if (s === 'cover') {
        this.say('cover');
      } else if (s === 'engage') {
        this.strafeTimer = rand(0.4, 1.3);
      } else if (s === 'grenade') {
        this.grenadeTimer = 0.7;
        this.say('grenade');
      } else if (s === 'flash') {
        this.flashTimer = 0.55;
        this.say('flash');
      } else if (s === 'knife') {
        this.say('knife');
        this.nextMelee = 0;
      } else if (s === 'melee') {
        this.meleeTimer = 0.34;
      } else if (s === 'flank') {
        this.pickFlankGoal();
      }
    }

    setPath(goal) {
      this.goal = { x: goal.x, z: goal.z };
      this.path = this.game.world.findPath(this.pos, goal);
      this.pathIndex = 0;
      if (!this.path) this.pathFailTime = this.game.time;
    }

    arrived() {
      if (!this.goal) return true;
      return Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < 1.0;
    }

    pickPatrolGoal() {
      let biasX = rand(-20, 20), biasZ;
      if (this.team === 'blue') biasZ = -8 + rand(-10, 8);
      else biasZ = 8 + rand(-8, 10);
      if (this.role === 'scout') biasX = (chance(0.5) ? 1 : -1) * rand(12, 28);
      if (this.role === 'marksman') biasX = this.pos.x + rand(-18, 18);
      const goal = this.game.world.randomNavPoint({ x: biasX, z: biasZ }, 15);
      this.setPath(goal);
    }

    pickFlankGoal() {
      if (!this.target) { this.setState('engage'); return; }
      const tp = this.target.pos;
      const ang = this.aimYaw + (chance(0.5) ? 1 : -1) * rand(0.9, 1.5);
      const dist = rand(8, 13);
      const gx = tp.x + Math.sin(ang) * dist, gz = tp.z - Math.cos(ang) * dist;
      const p = this.game.world.nearestWalkableCell(gx, gz);
      if (p) {
        const c = this.game.world.cellCenter(p.ix, p.iz);
        this.setPath(c);
      } else {
        this.setPath(this.game.world.randomNavPoint(tp, 10));
      }
    }

    update(dt, now) {
      if (this.dead) return;
      this.stateTime += dt;
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.burstPause = Math.max(0, this.burstPause - dt);
      this.reactionTimer = Math.max(0, this.reactionTimer - dt);
      this.voiceCooldown = Math.max(0, this.voiceCooldown - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
      this.suppression = Math.max(0, this.suppression - dt * 0.55);
      this.spawnProtect = Math.max(0, this.spawnProtect - dt);
      this.recentDamage = Math.max(0, this.recentDamage - dt);
      this.hitReact = Math.max(0, this.hitReact - dt);
      this.meleeTimer = Math.max(0, this.meleeTimer - dt);
      this.crouchAmt = damp(this.crouchAmt, this.crouchTarget, 9, dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt);

      if (this.flashed > 0) {
        this.flashed = Math.max(0, this.flashed - dt);
        this.targetVisible = false;
        this.target = null;
        this.crouchTarget = 0;
        this.aimYaw = normalizeAngle(this.aimYaw + (Math.sin(now * 13 + this.id * 2.1) * 2.0 + rand(-1.4, 1.4)) * dt);
        this.aimPitch = Math.sin(now * 9 + this.id) * 0.28;
        this.flashMoveTimer -= dt;
        if (this.flashMoveTimer <= 0) {
          this.flashMoveTimer = rand(0.2, 0.5);
          this.flashDir = rand(0, Math.PI * 2);
        }
        const cx = this.pos.x, cz = this.pos.z;
        this.game.world.moveCircle(this.pos,
          Math.cos(this.flashDir) * 1.6 * dt, Math.sin(this.flashDir) * 1.6 * dt,
          this.radius, this.height);
        this.moving = Math.hypot(this.pos.x - cx, this.pos.z - cz) > 0.0005;
        this.moveSpeed = this.moving ? 1.6 : 0;
        this.bodyYaw = angleLerp(this.bodyYaw, this.aimYaw, 1 - Math.exp(-4 * dt));
        this.animate(dt);
        if (this.flashed <= 0) {
          this.lastSeenTime = this.game.time - 5;
          this.setState('search');
          this.say('pain');
        }
        return;
      }

      if (this.reloadTimer > 0) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          this.reloadTimer = 0;
          this.ammo = this.weapon.mag;
          this.game.audio.reload(0);
        }
      }

      this.perceptionTimer -= dt;
      if (this.perceptionTimer <= 0) {
        this.perceptionTimer = 0.1 + rand(0, 0.04);
        this.perceive(now);
      }

      // decay / clean stale target
      if (this.target && this.target.dead) {
        this.target = null;
        this.targetVisible = false;
      }
      if (this.target && !this.targetVisible && now - this.lastSeenTime > 18) {
        this.target = null;
      }

      if (this.reloadTimer > 0) {
        this.crouchTarget = this.targetVisible ? 0.15 : 0.55;
        if (this.targetVisible) this.backAway(dt, 1.5);
        this.updateAim(dt);
        this.animate(dt);
        return;
      }

      if (this.weapon.auto && this.burstLeft <= 0 && this.burstPause <= 0) {
        this.burstLeft = randInt(3, 6);
      }

      // global transition from unaware states
      if (this.targetVisible && (this.state === 'patrol' || this.state === 'search')) {
        this.setState('engage');
      }

      switch (this.state) {
        case 'patrol': this.updatePatrol(dt); break;
        case 'search': this.updateSearch(dt); break;
        case 'engage': this.updateEngage(dt, now); break;
        case 'knife': this.updateKnife(dt, now); break;
        case 'cover': this.updateCover(dt, now); break;
        case 'flank': this.updateFlank(dt); break;
        case 'grenade': this.updateGrenade(dt); break;
        case 'flash': this.updateFlashAction(dt); break;
        case 'melee': this.updateMelee(dt); break;
        default: this.setState('patrol'); break;
      }

      this.updateAim(dt);
      this.animate(dt);
      // footsteps for nearby player
      if (this.moving) {
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          this.footstepTimer = this.moveSpeed > 3.4 ? 0.34 : 0.5;
          if (this.game.player && Math.hypot(this.pos.x - this.game.player.pos.x, this.pos.z - this.game.player.pos.z) < 9) {
            this.game.audio.step(this.moveSpeed > 3.4);
          }
        }
      }
    }

    animate(dt) {
      this.legPhase += this.moveSpeed * dt * 2.4;
      if (!this.moving) this.legPhase += dt * 0.8;
    }

    perceive(now) {
      let best = null, bestScore = Infinity;
      for (const e of this.game.combatants()) {
        if (!this.isEnemy(e) || e.dead) continue;
        if (!this.canSee(e)) continue;
        let score = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
        if (e === this.target) score -= 8;
        if (e.isPlayer) score -= 2;
        if (e.health < 40) score -= 4;
        if (score < bestScore) { bestScore = score; best = e; }
      }
      const hadTarget = !!this.target;
      if (best) {
        if (this.target !== best) {
          if (!this.target || this.target.dead || !this.targetVisible || bestScore + 6 < Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z)) {
            this.target = best;
            this.reactionTimer = this.diff.reaction + rand(0, 0.12);
            this.burstLeft = randInt(3, 6);
            this.burstPause = rand(0.08, 0.2);
          }
        }
        if (!this.targetVisible || !hadTarget) {
          this.reactionTimer = Math.max(this.reactionTimer, this.diff.reaction * 0.6);
          this.say('contact');
          this.game.reportContact(this, best);
          if (this.state === 'patrol' || this.state === 'search') this.setState('engage');
        }
        this.targetVisible = true;
        this.lastSeenPos = { x: best.pos.x, z: best.pos.z };
        this.lastSeenTime = now;
        this.spottedOnce = true;
      } else {
        this.targetVisible = false;
      }
    }

    updateAim(dt) {
      let desiredYaw = this.aimYaw, desiredPitch = this.aimPitch;
      const targetPos = this.targetVisible && this.target ? characterChest(this.target) : (this.lastSeenPos ? { x: this.lastSeenPos.x, y: 1.25, z: this.lastSeenPos.z } : null);
      if (targetPos) {
        const eye = this.eye();
        const dx = targetPos.x - eye.x, dy = targetPos.y - eye.y, dz = targetPos.z - eye.z;
        desiredYaw = Math.atan2(dx, -dz);
        desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
      } else if (this.moving && this.path) {
        const t = this.path[Math.min(this.pathIndex, this.path.length - 1)];
        if (t) {
          const dx = t.x - this.pos.x, dz = t.z - this.pos.z;
          if (Math.hypot(dx, dz) > 0.5) desiredYaw = Math.atan2(dx, -dz);
        }
      }
      const turn = this.diff.turn * (this.targetVisible ? 1.0 : 0.55);
      this.aimYaw = angleLerp(this.aimYaw, desiredYaw, 1 - Math.exp(-turn * dt));
      this.aimPitch = damp(this.aimPitch, clamp(desiredPitch, -0.9, 0.9), turn * 0.75, dt);
      this.bodyYaw = angleLerp(this.bodyYaw, this.aimYaw, 1 - Math.exp(-7 * dt));
    }

    moveTowards(x, z, speed, dt, face = true) {
      let dx = x - this.pos.x, dz = z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.001) { this.moving = false; this.moveSpeed = 0; return; }
      dx /= d; dz /= d;
      const sep = this.game.botSeparation(this);
      let mx = dx * speed * dt + sep.x * dt * 1.4;
      let mz = dz * speed * dt + sep.z * dt * 1.4;
      const beforeX = this.pos.x, beforeZ = this.pos.z;
      this.game.world.moveCircle(this.pos, mx, mz, this.radius, this.height);
      const moved = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ);
      this.moving = moved > 0.0008;
      this.moveSpeed = dt > 0 ? moved / dt : 0;
      this.velocity.x = (this.pos.x - beforeX) / Math.max(dt, 0.001);
      this.velocity.z = (this.pos.z - beforeZ) / Math.max(dt, 0.001);
      if (face && !this.targetVisible && this.moving) {
        this.yaw = angleLerp(this.yaw, Math.atan2(dx, -dz), 1 - Math.exp(-8 * dt));
      }
    }

    followPath(dt, speed) {
      if (!this.path || this.pathIndex >= this.path.length) {
        this.moving = false; this.moveSpeed = 0;
        return true;
      }
      let node = this.path[this.pathIndex];
      let d = Math.hypot(node.x - this.pos.x, node.z - this.pos.z);
      if (d < 0.7) {
        this.pathIndex++;
        if (this.pathIndex >= this.path.length) { this.moving = false; this.moveSpeed = 0; return true; }
        node = this.path[this.pathIndex];
        d = Math.hypot(node.x - this.pos.x, node.z - this.pos.z);
      }
      this.moveTowards(node.x, node.z, speed, dt);
      return false;
    }

    backAway(dt, speed) {
      if (!this.target) return;
      let dx = this.pos.x - this.target.pos.x, dz = this.pos.z - this.target.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      const beforeX = this.pos.x, beforeZ = this.pos.z;
      this.game.world.moveCircle(this.pos, dx * speed * dt, dz * speed * dt, this.radius, this.height);
      const moved = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ);
      this.moving = moved > 0.0008;
      this.moveSpeed = moved / Math.max(dt, 0.001);
      if (moved < 0.001) this.strafeDir *= -1;
    }

    strafe(dt, speed) {
      if (!this.target) return;
      const dx = this.target.pos.x - this.pos.x, dz = this.target.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const rx = -dz / d, rz = dx / d;
      const sep = this.game.botSeparation(this);
      const mx = (rx * this.strafeDir * speed + sep.x) * dt;
      const mz = (rz * this.strafeDir * speed + sep.z) * dt;
      const beforeX = this.pos.x, beforeZ = this.pos.z;
      this.game.world.moveCircle(this.pos, mx, mz, this.radius, this.height);
      const moved = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ);
      if (moved < 0.001) this.strafeDir *= -1;
      this.moving = moved > 0.001;
      this.moveSpeed = moved / Math.max(dt, 0.001);
    }

    updatePatrol(dt) {
      this.crouchTarget = 0;
      if (!this.path || this.arrived() || (this.pathFailTime && this.game.time - this.pathFailTime > 2)) {
        if (this.stateTime > rand(2, 4) || !this.path) this.pickPatrolGoal();
      }
      const speed = this.roleCfg.speed * 0.82;
      const done = this.followPath(dt, speed);
      if (done && this.stateTime > 2) this.pickPatrolGoal();
      this.pathFailTime = 0;
      if (chance(dt * 0.012)) this.say('push');
    }

    updateSearch(dt) {
      this.crouchTarget = 0;
      this.searchTimer += dt;
      this.scanTimer -= dt;
      if (this.scanTimer <= 0) {
        this.scanTimer = rand(1.1, 2.2);
        const near = this.lastSeenPos || this.pos;
        const p = this.game.world.randomNavPoint(near, 8);
        this.setPath(p);
      }
      if (!this.path || this.pathIndex >= this.path.length) {
        this.moving = false; this.moveSpeed = 0;
        this.aimYaw += dt * 0.9;
      } else {
        this.followPath(dt, 3.0);
      }
      if (this.searchTimer > 9 || (this.lastSeenTime && this.game.time - this.lastSeenTime > 12)) {
        this.target = null;
        this.setState('patrol');
      }
    }

    updateEngage(dt, now) {
      if (!this.target) { this.setState('patrol'); return; }
      if (!this.targetVisible) {
        if (now - this.lastSeenTime < 5) this.setState('search');
        else { this.target = null; this.setState('patrol'); }
        return;
      }
      const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
      const hard = this.diff.key === 'veteran' || this.diff.key === 'elite';
      if (hard && dist < 3.4) {
        this.setState('knife');
        return;
      }
      // low health / heavy suppression -> seek cover
      if ((this.health < 36 || this.suppression > 1.25) && now > this.coverCheckTimer) {
        this.coverCheckTimer = now + 3.0;
        if (this.findCover(this.target, now)) return;
      }
      // grenade decision
      if (now > this.nextGrenade && dist > 7 && dist < 23 && chance(this.diff.grenadeChance * 0.22)) {
        this.grenadePoint = this.targetVisible
          ? { x: this.target.pos.x + this.target.velocity.x * 0.5, z: this.target.pos.z + this.target.velocity.z * 0.5 }
          : this.lastSeenPos;
        if (this.grenadePoint) { this.setState('grenade'); return; }
      }
      if (this.flashbangs > 0 && now > this.nextFlash && dist > 4 && dist < 22 && chance(dt * 0.35)) {
        this.flashTarget = {
          x: this.target.pos.x + this.target.velocity.x * 0.35,
          z: this.target.pos.z + this.target.velocity.z * 0.35
        };
        this.setState('flash');
        return;
      }
      // point blank melee
      if (dist < 2.2 && now > this.nextMelee) {
        this.setState('melee');
        return;
      }
      // flanking
      if (this.diff.aggression > 0.5 && dist > 13 && this.stateTime > 5.5 && chance(dt * 0.25)) {
        this.setState('flank');
        this.say('push');
        return;
      }
      const preferred = this.roleCfg.preferred;
      const speed = this.roleCfg.speed;
      this.crouchTarget = 0;
      if (dist > preferred + 5) {
        // close distance, using direct movement if the lane is clear
        if (this.game.world.segmentWalkable(this.pos, this.target.pos)) {
          this.moveTowards(this.target.pos.x, this.target.pos.z, speed * 0.92, dt, false);
        } else {
          if (!this.path || this.stateTime % 1.5 < dt) this.setPath(this.target.pos);
          this.followPath(dt, speed * 0.9);
        }
      } else if (dist < preferred - 3.5) {
        this.backAway(dt, speed * 0.62);
      } else {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeTimer = rand(0.8, 1.9);
          this.strafeDir *= -1;
          if (chance(0.35)) this.strafeDir = chance(0.5) ? 1 : -1;
        }
        this.strafe(dt, speed * 0.42);
      }
      this.tryFire(now);
    }

    findCover(threat, now) {
      const points = this.game.world.coverPoints;
      let best = null, bestScore = -Infinity;
      const threatChest = characterChest(threat);
      for (const p of points) {
        if (!this.game.world.coverAvailable(p, this.id, now)) continue;
        const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
        if (d > 24 || d < 1.5) continue;
        const dt = Math.hypot(p.x - threat.pos.x, p.z - threat.pos.z);
        if (dt < 5 || dt > 30) continue;
        const covered = !this.game.world.losClear(threatChest, { x: p.x, y: 1.15, z: p.z });
        if (!covered) continue;
        let score = -d * 0.32 - Math.abs(dt - 12) * 0.22 + Math.min(p.height, 2.2) * 1.2 + rand(0, 1.2);
        if (this.health < 30) score += dt * 0.12;
        if (score > bestScore) { bestScore = score; best = p; }
      }
      if (!best) return false;
      this.coverPoint = best;
      this.game.world.reserveCover(best, this.id, now);
      this.coverUntil = now + rand(3.5, 6.0);
      this.setState('cover');
      return true;
    }

    updateKnife(dt, now) {
      if (!this.target || this.target.dead) {
        this.meleeMode = false;
        this.setState('search');
        return;
      }
      if (!this.targetVisible || now - this.lastSeenTime > 4.5) {
        this.meleeMode = false;
        this.setState(this.targetVisible ? 'search' : 'patrol');
        return;
      }
      const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
      if (dist > 4.4) {
        this.meleeMode = false;
        this.setState('engage');
        return;
      }
      this.crouchTarget = 0;
      if (dist > 2.0) {
        this.moveTowards(this.target.pos.x, this.target.pos.z, 5.3, dt, false);
      } else {
        this.moving = false;
        this.moveSpeed = 0;
        if (now > this.nextMelee) {
          this.meleeTimer = 0.32;
          this.game.botMelee(this, this.target);
          this.nextMelee = now + rand(0.65, 0.95);
        }
      }
    }

    updateCover(dt, now) {
      this.crouchTarget = 1;
      if (!this.coverPoint) { this.setState('engage'); return; }
      const d = Math.hypot(this.coverPoint.x - this.pos.x, this.coverPoint.z - this.pos.z);
      if (d > 0.9) {
        if (!this.path) this.setPath({ x: this.coverPoint.x, z: this.coverPoint.z });
        this.followPath(dt, this.roleCfg.speed * 1.02);
        this.crouchTarget = 0;
      } else {
        this.moving = false; this.moveSpeed = 0;
        this.peekTimer -= dt;
        if (this.peekTimer <= 0) {
          this.peekTimer = rand(1.0, 2.0);
          this.peeking = !this.peeking;
        }
        this.crouchTarget = this.peeking ? 0 : 1;
      }
      if (this.target && this.targetVisible) {
        const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
        if (dist < 5.5 && now > this.nextMelee) { this.setState('melee'); return; }
        this.tryFire(now, true);
      }
      if (now > this.coverUntil) {
        if (this.targetVisible && this.health > 30) this.setState('engage');
        else if (!this.targetVisible && now - this.lastSeenTime > 5) this.setState('search');
        else this.coverUntil = now + rand(1.5, 3.0);
      }
    }

    updateFlank(dt) {
      this.crouchTarget = 0;
      if (!this.path || this.pathIndex >= this.path.length) {
        this.setState('engage');
        return;
      }
      this.followPath(dt, this.roleCfg.speed * 1.02);
      if (this.targetVisible) this.tryFire(this.game.time);
      if (this.stateTime > 6.5) this.setState('engage');
    }

    updateGrenade(dt) {
      this.grenadeTimer -= dt;
      this.crouchTarget = 0;
      if (this.grenadeTimer <= 0) {
        if (this.grenadePoint) this.game.botGrenade(this, this.grenadePoint);
        this.nextGrenade = this.game.time + rand(13, 23);
        this.setState('engage');
      }
    }

    updateFlashAction(dt) {
      this.flashTimer -= dt;
      this.crouchTarget = 0;
      if (this.flashTimer <= 0) {
        if (this.flashTarget && this.flashbangs > 0) {
          this.flashbangs--;
          this.game.botThrowFlash(this, this.flashTarget);
        }
        this.nextFlash = this.game.time + rand(16, 28);
        this.setState('engage');
      }
    }

    updateMelee(dt) {
      this.crouchTarget = 0;
      if (this.meleeTimer <= 0) {
        if (this.target && !this.target.dead) {
          const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
          if (dist < 2.7) this.game.botMelee(this, this.target);
        }
        this.nextMelee = this.game.time + rand(2.5, 5.0);
        this.setState('engage');
      }
    }

    tryFire(now, fromCover = false) {
      if (!this.target || !this.targetVisible || this.target.dead) return;
      if (this.reloadTimer > 0 || this.spawnProtect > 0) return;
      if (this.fireCooldown > 0 || this.burstPause > 0 || (this.weapon.auto && this.burstLeft <= 0)) return;
      if (this.aimYaw === undefined) return;
      const chest = characterChest(this.target);
      const eye = this.eye();
      const dx = chest.x - eye.x, dz = chest.z - eye.z;
      const wantYaw = Math.atan2(dx, -dz);
      if (angleDelta(this.aimYaw, wantYaw) > 0.16) return;
      if (this.reactionTimer > 0) return;
      // line of fire through teammates is a real consideration
      const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
      if (dist > this.weapon.range) return;
      this.fireWeapon(now);
    }

    fireWeapon(now) {
      const w = this.weapon;
      if (this.ammo <= 0) { this.startReload(); return; }
      this.ammo--;
      this.fireCooldown = 60 / w.botRpm;
      this.burstLeft--;
      this.burstShots++;
      this.muzzleTimer = 0.075;
      this.aimJitter = {
        x: rand(-1, 1), y: rand(-1, 1), z: rand(-1, 1)
      };
      const muzzle = this.game.botMuzzle(this);
      this.muzzlePos = muzzle;
      this.game.botFire(this, muzzle);
      if (this.ammo <= 0) {
        this.startReload();
      } else if (this.weapon.auto && this.burstLeft <= 0) {
        this.burstPause = this.diff.burstPause * rand(0.7, 1.4);
      } else if (!this.weapon.auto) {
        this.burstPause = 60 / w.botRpm * rand(1.2, 2.1);
      }
      if (this.burstShots % 14 === 0) this.say('reload');
    }

    startReload() {
      if (this.reloadTimer > 0 || this.ammo >= this.weapon.mag) return;
      this.reloadTimer = this.weapon.reload;
      this.burstLeft = randInt(3, 6);
      this.burstPause = 0;
      this.say('reload', true);
    }

    onDamaged(amount, attacker, head, normal) {
      if (this.dead) return;
      this.health -= amount;
      this.hitFlash = 0.18;
      this.hitReact = Math.min(0.3, 0.16 + amount * 0.004);
      if (attacker) {
        const dx = this.pos.x - attacker.pos.x, dz = this.pos.z - attacker.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        this.hitDirX = dx / d;
        this.hitDirZ = dz / d;
        this.game.world.moveCircle(this.pos, this.hitDirX * Math.min(0.14, amount * 0.003),
          this.hitDirZ * Math.min(0.14, amount * 0.003), this.radius, this.height);
      }
      this.suppression = Math.min(2.2, this.suppression + 0.55);
      this.reactionTimer = Math.max(0, this.reactionTimer * 0.5);
      this.lastAttacker = attacker;
      if (attacker && !attacker.dead) {
        if (!this.targetVisible || !this.target || chance(0.6)) {
          this.target = attacker;
          this.lastSeenPos = { x: attacker.pos.x, z: attacker.pos.z };
          this.lastSeenTime = this.game.time;
          if (this.state === 'patrol' || this.state === 'search') this.setState('engage');
        }
      }
      if (this.health <= 0) {
        this.health = 0;
        this.game.killBot(this, attacker, head);
        return;
      }
      if (this.health < 38 && this.state !== 'cover' && this.state !== 'grenade' && this.state !== 'melee') {
        this.coverCheckTimer = 0;
      }
      if (chance(0.22)) this.say('pain');
      // flinch shifts aim
      this.aimYaw += rand(-0.035, 0.035);
      this.aimPitch += rand(-0.02, 0.02);
    }

    onKilled() {
      this.dead = true;
      this.alive = false;
      this.target = null;
      this.targetVisible = false;
      this.path = null;
      this.moving = false;
      this.moveSpeed = 0;
      this.crouchTarget = 0;
      this.muzzleTimer = 0;
    }

    getAimPointForShot() {
      if (!this.target) return null;
      const t = this.target;
      const chest = characterChest(t);
      const head = characterEye(t);
      const headChance = (this.weaponId === 'dmr' ? 0.22 : 0.08) + (this.diff.aimErrorDeg < 1.5 ? 0.06 : 0);
      const aim = chance(headChance) ? head : chest;
      const dist = Math.hypot(aim.x - this.pos.x, aim.z - this.pos.z);
      const lead = this.diff.lead * rand(0.25, 0.8);
      let px = aim.x + t.velocity.x * lead;
      let pz = aim.z + t.velocity.z * lead;
      let py = aim.y;
      let errDeg = this.diff.aimErrorDeg;
      errDeg *= (1 + this.suppression * 0.75);
      if (this.moving) errDeg *= 1.35;
      if (this.crouchAmt > 0.5) errDeg *= 0.72;
      if (this.target.isPlayer && this.target.speed > 4.5) errDeg *= 1.25;
      const spread = Math.tan(errDeg * Math.PI / 180) * Math.max(3, dist);
      // gaussian-ish offset in the plane facing the shooter
      const g1 = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      const g2 = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      const fwdX = Math.sin(this.aimYaw), fwdZ = -Math.cos(this.aimYaw);
      const rightX = Math.cos(this.aimYaw), rightZ = Math.sin(this.aimYaw);
      px += rightX * g1 * spread;
      pz += rightZ * g1 * spread;
      py += g2 * spread * 0.8;
      return { x: px, y: py, z: pz };
    }
  }

  window.IV.WEAPONS = WEAPONS;
  window.IV.DIFFICULTIES = DIFFICULTIES;
  window.IV.ROLES = ROLES;
  window.IV.Bot = Bot;
  window.IV.characterEye = characterEye;
  window.IV.characterChest = characterChest;
})();
