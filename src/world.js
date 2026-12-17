import { WORLD, STORM, STORM_DPS_BASE, CREEP_TYPES, CREEP_CAP, CREEP_SPAWN_EVERY, DAY_NIGHT } from './config.js';
import { Hero, Creep, Gem, Projectile } from './entities.js';
import { BotBrain } from './ai.js';
import { HEROES } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// Fixed farm-camp locations: inner ring + outer ring. Clearing a camp starts
// its respawn timer — this creates farm routes and rewards map control.
const CAMP_SPOTS = [
  // inner ring (4)
  { x:  520 * Math.cos(Math.PI * 0.25), y:  520 * Math.sin(Math.PI * 0.25) },
  { x:  520 * Math.cos(Math.PI * 0.75), y:  520 * Math.sin(Math.PI * 0.75) },
  { x:  520 * Math.cos(Math.PI * 1.25), y:  520 * Math.sin(Math.PI * 1.25) },
  { x:  520 * Math.cos(Math.PI * 1.75), y:  520 * Math.sin(Math.PI * 1.75) },
  // outer ring (5)
  ...[0, 1, 2, 3, 4].map(i => {
    const a = Math.PI * 2 * i / 5 + Math.PI / 10;
    return { x: 1000 * Math.cos(a), y: 1000 * Math.sin(a) };
  }),
];
const CAMP_RESPAWN = 45;          // seconds after clear (only ticks during DAY)
const OBSTACLE_COUNT = 30;

export class World {
  constructor() {
    this.time = 0;
    this.heroes = [];
    this.creeps = [];
    this.gems = [];
    this.projs = [];
    this.effects = [];
    this.obstacles = [];
    this.camps = [];
    this.spawnT = 0;
    this.phaseIdx = 0;
    this.cycle = { isDay: true, t: DAY_NIGHT.day };
    this.storm = {
      phase: 0,
      timer: STORM[0].wait,          // counts down wait, then shrink
      shrinking: false,
      fromR: STORM[0].radius,
      toR: STORM[0].radius,
      shrinkT: 0,
      cur: STORM[0].radius,
    };
    this.gameOver = null;             // {winner, placement}
    this.onLevelUp = null;            // callback(hero)
    this.feed = [];

    this.genObstacles();
    this.genCamps();
  }

  // ---------- static map features ----------
  genObstacles() {
    const heroSpawns = HEROES.map((_, i) => {
      const a = Math.PI * 2 * i / HEROES.length + Math.PI / 10;
      return { x: 1080 * Math.cos(a), y: 1080 * Math.sin(a) };
    });
    let tries = 0;
    while (this.obstacles.length < OBSTACLE_COUNT && tries++ < 800) {
      const a = rand(0, TAU), d = rand(120, 1180);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      const r = rand(26, 54);
      let ok = true;
      for (const c of CAMP_SPOTS) if (Math.hypot(c.x - x, c.y - y) < 170) { ok = false; break; }
      if (ok) for (const s of heroSpawns) if (Math.hypot(s.x - x, s.y - y) < 240) { ok = false; break; }
      if (ok) for (const o of this.obstacles) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 60) { ok = false; break; }
      if (ok) this.obstacles.push({ x, y, r });
    }
  }

  genCamps() {
    this.camps = CAMP_SPOTS.map(s => ({ ...s, t: rand(1, 5), members: [] }));
  }

  hitObstacle(x, y) {
    for (const o of this.obstacles) {
      if (Math.hypot(o.x - x, o.y - y) < o.r) return true;
    }
    return false;
  }

  resolveCollisions(u) {
    for (const o of this.obstacles) {
      const dx = u.x - o.x, dy = u.y - o.y;
      const d = Math.hypot(dx, dy), min = o.r + u.radius;
      if (d < min && d > 0.001) {
        u.x = o.x + dx / d * min;
        u.y = o.y + dy / d * min;
      }
    }
  }

  stormRadius() { return this.storm.cur; }
  isNight() { return !this.cycle.isDay; }

  updateCycle(dt) {
    const c = this.cycle;
    c.t -= dt;
    if (c.t <= 0) {
      c.isDay = !c.isDay;
      c.t = c.isDay ? DAY_NIGHT.day : DAY_NIGHT.night;
      this.feed.push(c.isDay ? 'Dawn — the wilds replenish' : 'Night falls — no respawns, hunt or be hunted');
    }
  }

  setupHeroes() {
    HEROES.forEach((h, i) => {
      const hero = new Hero(i, h.name, h.color, h.isPlayer, h.brain ? new BotBrain(h.brain) : null);
      // spawn far apart — early PvP is discouraged by distance, not by rules.
      // farming near your spawn is simply the efficient play.
      const a = Math.PI * 2 * i / HEROES.length + Math.PI / 10 + rand(-0.15, 0.15);
      const d = 1080 + rand(-60, 60);
      hero.x = Math.cos(a) * d; hero.y = Math.sin(a) * d;
      this.heroes.push(hero);
    });
  }

  updateCamps(dt) {
    const phase = this.storm.phase;
    for (const camp of this.camps) {
      camp.members = camp.members.filter(c => !c.dead);
      if (camp.members.length > 0) continue;
      if (!this.cycle.isDay) continue;   // camps only respawn during the day
      camp.t -= dt;
      if (camp.t > 0) continue;
      // spawn a pack
      const pack = [];
      const nGrunt = 3;
      for (let i = 0; i < nGrunt; i++) {
        const c = new Creep('grunt', camp.x + rand(-70, 70), camp.y + rand(-70, 70), phase);
        pack.push(c); this.creeps.push(c);
      }
      if (Math.random() < 0.4) {
        const c = new Creep('spitter', camp.x + rand(-80, 80), camp.y + rand(-80, 80), phase);
        pack.push(c); this.creeps.push(c);
      }
      if (phase >= 2 && Math.random() < 0.4) {
        const c = new Creep('brute', camp.x + rand(-50, 50), camp.y + rand(-50, 50), phase);
        pack.push(c); this.creeps.push(c);
      }
      camp.members = pack;
      camp.t = CAMP_RESPAWN * rand(0.85, 1.2);
      this.effects.push({ kind: 'ring', x: camp.x, y: camp.y, r: 90, life: 0.5, max: 0.5, color: '#6fd66f' });
    }
  }

  update(dt) {
    this.time += dt;
    this.updateStorm(dt);
    this.updateCycle(dt);
    this.updateCamps(dt);
    this.spawnCreeps(dt);

    for (const h of this.heroes) h.update(dt, this, h.isPlayer ? this.input : h.brainInput);
    for (const c of this.creeps) c.update(dt, this);
    // static obstacle collision
    for (const h of this.heroes) if (h.alive) this.resolveCollisions(h);
    for (const c of this.creeps) if (!c.dead) this.resolveCollisions(c);
    for (const g of this.gems) g.update(dt, this);
    for (const p of this.projs) p.update(dt, this);
    for (const e of this.effects) e.life -= dt;

    this.creeps = this.creeps.filter(c => !c.dead);
    this.gems = this.gems.filter(g => !g.dead);
    this.projs = this.projs.filter(p => !p.dead);
    this.effects = this.effects.filter(e => e.life > 0);

    // storm damage to everything outside the ring
    const dps = STORM_DPS_BASE + this.storm.phase * 3.5;
    const r = this.storm.cur;
    const hurt = (u) => {
      if (u.dead) return;
      if (Math.hypot(u.x, u.y) > r) u.stormHit(dps * dt, this);
    };
    for (const h of this.heroes) hurt(h);
    for (const c of this.creeps) hurt(c);

    // bot thinking
    for (const h of this.heroes) {
      if (!h.brain || !h.alive) continue;
      h.thinkT -= dt;
      if (h.thinkT <= 0) {
        h.brainInput = h.brain.think(0.15, h, this);
        h.thinkT = 0.15;
      }
    }
  }

  updateStorm(dt) {
    const s = this.storm;
    const ph = STORM[s.phase];
    if (!s.shrinking) {
      s.timer -= dt;
      if (s.timer <= 0 && s.phase < STORM.length - 1) {
        s.shrinking = true;
        s.fromR = s.cur;
        s.toR = ph.radius;
        s.shrinkT = ph.shrink;
      } else if (s.timer <= 0) {
        // final phase reached — hold
        s.timer = 9999;
      }
    } else {
      s.shrinkT -= dt;
      const k = Math.max(0, s.shrinkT / ph.shrink);
      s.cur = s.toR + (s.fromR - s.toR) * k;
      if (s.shrinkT <= 0) {
        s.cur = s.toR;
        s.phase++;
        s.shrinking = false;
        s.timer = STORM[s.phase].wait;
        this.feed.push(`Storm shrinking — phase ${s.phase + 1}`);
      }
    }
  }

  spawnCreeps(dt) {
    this.spawnT -= dt;
    // no monster spawns at night — dead camps stay dead until dawn
    if (!this.cycle.isDay) return;
    // ambient trickle only when the map isn't already saturated by camps
    if (this.spawnT > 0 || this.creeps.length >= CREEP_CAP - 8) return;
    this.spawnT = CREEP_SPAWN_EVERY * rand(0.6, 1.4);

    const phase = this.storm.phase;
    const roll = Math.random();
    let type = 'grunt';
    let acc = 0;
    for (const [t, cfg] of Object.entries(CREEP_TYPES)) {
      acc += t === 'brute' && phase === 0 ? cfg.score * 0.3 : cfg.score;
      if (roll <= acc) { type = t; break; }
    }

    // spawn inside current ring, away from heroes
    for (let tries = 0; tries < 12; tries++) {
      const a = rand(0, TAU);
      const d = rand(this.storm.cur * 0.25, this.storm.cur * 0.9);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (Math.abs(x) > WORLD.w / 2 - 40 || Math.abs(y) > WORLD.h / 2 - 40) continue;
      let ok = true;
      for (const h of this.heroes) {
        if (h.alive && Math.hypot(h.x - x, h.y - y) < 480) { ok = false; break; }
      }
      if (!ok) continue;
      this.creeps.push(new Creep(type, x, y, phase));
      return;
    }
  }

  // ---------- kill / loot callbacks ----------
  onCreepDeath(creep, src) {
    this.gems.push(new Gem(creep.x + rand(-14, 14), creep.y + rand(-14, 14), creep.xp));
    if (creep.type === 'brute') {
      this.effects.push({ kind: 'ring', x: creep.x, y: creep.y, r: 60, life: 0.4, max: 0.4, color: '#ff9a4d' });
    }
    if (src && src.isHero) {
      src.kills++;
      if (src.stats.dashReset) src.qCd = 0;
    }
  }

  onHeroDeath(hero, src) {
    if (this.gameOver) return;
    this.effects.push({ kind: 'ring', x: hero.x, y: hero.y, r: 80, life: 0.6, max: 0.6, color: hero.color });
    if (src && src.isHero) src.elims = (src.elims || 0) + 1;
    const alive = this.heroes.filter(h => h.alive).length;
    if (this.heroes.find(h => h.isPlayer)?.alive === false) {
      // player died — placement = alive others + 1
      this.gameOver = { winner: alive === 1 ? this.heroes.find(h => h.alive)?.name : null, placement: alive + 1, playerDied: true };
    } else if (alive === 1) {
      const w = this.heroes.find(h => h.alive);
      this.gameOver = { winner: w.name, placement: w.isPlayer ? 1 : alive + 1, playerDied: !w.isPlayer };
    }
  }

  onGem(hero) { /* hook for sfx/feed later */ }

  drawGround(ctx) {
    // subtle grid for motion reference
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    const step = 200;
    for (let x = -WORLD.w / 2; x <= WORLD.w / 2; x += step) {
      ctx.beginPath(); ctx.moveTo(x, -WORLD.h / 2); ctx.lineTo(x, WORLD.h / 2); ctx.stroke();
    }
    for (let y = -WORLD.h / 2; y <= WORLD.h / 2; y += step) {
      ctx.beginPath(); ctx.moveTo(-WORLD.w / 2, y); ctx.lineTo(WORLD.w / 2, y); ctx.stroke();
    }
    // world border
    ctx.strokeStyle = 'rgba(120,160,255,0.25)'; ctx.lineWidth = 4;
    ctx.strokeRect(-WORLD.w / 2, -WORLD.h / 2, WORLD.w, WORLD.h);

    // obstacles — rocky outcrops that block movement and projectiles
    for (const o of this.obstacles) {
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU);
      ctx.fillStyle = '#3a4157'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#59617e'; ctx.stroke();
      ctx.beginPath(); ctx.arc(o.x - o.r * 0.25, o.y - o.r * 0.25, o.r * 0.45, 0, TAU);
      ctx.fillStyle = '#4a5372'; ctx.fill();
    }

    // camp markers — faint circle so players can spot farm spots on the minimap-adjacent view
    for (const c of this.camps) {
      const alive = c.members.filter(m => !m.dead).length;
      ctx.beginPath(); ctx.arc(c.x, c.y, 46, 0, TAU);
      ctx.strokeStyle = alive > 0 ? 'rgba(111,214,111,0.28)' : 'rgba(255,210,126,0.4)';
      ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  drawStorm(ctx) {
    // dark overlay outside safe zone (screen space handled by caller via clip path)
    const s = this.storm;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-WORLD.w / 2 - 500, -WORLD.h / 2 - 500, WORLD.w + 1000, WORLD.h + 1000);
    ctx.arc(0, 0, s.cur, 0, TAU, true);
    ctx.fillStyle = 'rgba(30,10,60,0.38)';
    ctx.fill('evenodd');
    // ring edge
    ctx.beginPath(); ctx.arc(0, 0, s.cur, 0, TAU);
    ctx.strokeStyle = 'rgba(160,80,255,0.7)'; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
  }

  drawNight(ctx) {
    if (!this.isNight()) return;
    // cold blue tint over everything — drawn before the storm overlay
    ctx.fillStyle = 'rgba(12,18,55,0.30)';
    ctx.fillRect(-WORLD.w / 2 - 500, -WORLD.h / 2 - 500, WORLD.w + 1000, WORLD.h + 1000);
  }

  drawEffects(ctx) {
    for (const e of this.effects) {
      const k = 1 - e.life / e.max;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * (0.4 + 0.6 * k), 0, TAU);
      ctx.strokeStyle = e.color; ctx.globalAlpha = e.life / e.max; ctx.lineWidth = 4;
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}
