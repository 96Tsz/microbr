import { WORLD, HERO_BASE, CREEP_TYPES, CREEP_LEASH } from './config.js';
import { baseStats } from './items.js';
import { sfx } from './sfx.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

export class Unit {
  constructor(x, y, fid) {
    this.x = x; this.y = y; this.fid = fid;
    this.vx = 0; this.vy = 0;
    this.dead = false;
  }
  dist(o) { return Math.hypot(o.x - this.x, o.y - this.y); }
  angleTo(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  move(dx, dy, dt, speed) {
    const l = Math.hypot(dx, dy) || 1;
    this.x += (dx / l) * speed * dt;
    this.y += (dy / l) * speed * dt;
    this.x = Math.max(-WORLD.w / 2 + 24, Math.min(WORLD.w / 2 - 24, this.x));
    this.y = Math.max(-WORLD.h / 2 + 24, Math.min(WORLD.h / 2 - 24, this.y));
  }
  hostileTo(o) {
    if (this.fid === o.fid) return false;
    return true; // every unit is hostile to every other faction (FFA + mobs)
  }
  stormHit(dmg, world) {
    if (this.dead) return;
    this.hp -= dmg;
    if (this.hp <= 0) this.die(null, world);
  }
}

// ---------------- HERO ----------------
export class Hero extends Unit {
  constructor(idx, name, color, isPlayer, brain) {
    super(rand(-700, 700), rand(-700, 700), idx);
    this.idx = idx; this.name = name; this.color = color; this.isPlayer = isPlayer;
    this.brain = brain || null;
    this.brainInput = { mx: 0, my: 0, q: false, e: false };
    this.thinkT = Math.random() * 0.15;

    this.baseHp = HERO_BASE.hp;
    this.stats = baseStats();
    this.hp = this.maxHp();
    this.speed = HERO_BASE.speed;
    this.radius = HERO_BASE.radius;

    this.level = 1; this.xp = 0; this.xpNext = 10; this.pendingLevels = 0; this.kills = 0;
    this.items = {};

    this.atkCd = 0; this.qCd = 0; this.eCd = 0;
    this.slowT = 0; this.slowMul = 1; this.iframes = 0; this.flashT = 0;
    this.faceA = rand(0, TAU);
    this.aliveT = 0;
  }

  maxHp() { return HERO_BASE.hp + (this.stats.maxHpBonus || 0); }
  get alive() { return this.hp > 0 && !this.dead; }

  heal(v) { if (this.alive) this.hp = Math.min(this.maxHp(), this.hp + v); }

  gainXp(v) {
    if (!this.alive) return;
    this.xp += v * this.stats.xpMul;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = Math.round(10 + this.level * this.level * 1.6 + this.level * 7);
      this.pendingLevels++;
    }
  }

  takeDamage(amount, src, world) {
    if (!this.alive || this.iframes > 0) return;
    let dmg = Math.max(1, amount - this.stats.armor);
    if (src && src.stats && src.stats.execute && this.hp / this.maxHp() < 0.35)
      dmg *= 1 + src.stats.execute;
    this.hp -= dmg;
    this.flashT = 0.12;
    if (src && src.stats && src.stats.lifesteal) this.heal(dmg * src.stats.lifesteal);
    if (src && src.takeDamage && this.stats.thorns)
      src.takeDamage(this.stats.thorns, null, world);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; world.onHeroDeath(this, src); }
  }

  update(dt, world, input) {
    if (!this.alive) return;
    this.aliveT += dt;
    this.atkCd -= dt; this.qCd -= dt; this.eCd -= dt;
    this.iframes -= dt; this.flashT -= dt; this.slowT -= dt;
    if (this.stats.regen) this.heal(this.stats.regen * dt);

    // movement
    const slow = this.slowT > 0 ? this.slowMul : 1;
    const spd = this.speed * this.stats.speedMul * slow;
    if (input.mx || input.my) {
      this.faceA = Math.atan2(input.my, input.mx);
      this.move(input.mx, input.my, dt, spd);
    }

    // aim: player aims at mouse, bots aim at their target
    if (this.isPlayer && input.aimA !== undefined) this.faceA = input.aimA;

    // attack: player fires manually (hold LMB), bots auto-fire at nearest hostile
    if (this.atkCd <= 0) {
      if (this.isPlayer) {
        if (input.fire) { this.fireAngle(this.faceA, world); this.atkCd = HERO_BASE.atkCd * this.stats.cdMul; }
      } else {
        const t = this.nearestHostile(world, HERO_BASE.atkRange);
        if (t) { this.fireAt(t, world); this.atkCd = HERO_BASE.atkCd * this.stats.cdMul; }
      }
    }

    // skills
    if (input.q && this.qCd <= 0) this.castQ(world, input);
    if (input.e && this.eCd <= 0) this.castE(world);
  }

  nearestHostile(world, range) {
    let best = null, bd = range;
    for (const h of world.heroes) {
      if (h === this || !h.alive) continue;
      const d = this.dist(h);
      if (d < bd) { bd = d; best = h; }
    }
    for (const c of world.creeps) {
      if (c.dead) continue;
      const d = this.dist(c);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  fireAt(target, world) {
    this.fireAngle(this.angleTo(target), world);
  }

  fireAngle(baseAng, world) {
    const count = this.stats.proj;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 0.14;
      const a = baseAng + off;
      let dmg = HERO_BASE.projDmg * this.stats.dmgMul * this.stats.projDmgMul;
      const crit = Math.random() < this.stats.crit;
      if (crit) dmg *= this.stats.critMul;
      world.projs.push(new Projectile(
        this.x + Math.cos(a) * (this.radius + 6), this.y + Math.sin(a) * (this.radius + 6),
        a, HERO_BASE.projSpeed, dmg, this, false, this.stats.pierce, crit
      ));
    }
    sfx.shoot();
    // Arc Lash: chance to fork onto a second target near the hero
    if (this.stats.chain > 0 && Math.random() < this.stats.chain) {
      const alt = this.nearestHostile(world, 380);
      if (alt) {
        const a2 = this.angleTo(alt);
        world.projs.push(new Projectile(
          this.x + Math.cos(a2) * (this.radius + 6), this.y + Math.sin(a2) * (this.radius + 6),
          a2, HERO_BASE.projSpeed, HERO_BASE.projDmg * this.stats.dmgMul * 0.7, this, false, 0, false
        ));
      }
    }
  }

  castQ(world, input) {
    this.qCd = HERO_BASE.qCd * this.stats.qCdMul;
    let dx = input.mx, dy = input.my;
    if (!dx && !dy) {
      const t = this.nearestHostile(world, 500);
      if (t) { const a = this.angleTo(t); dx = Math.cos(a); dy = Math.sin(a); }
      else { dx = Math.cos(this.faceA); dy = Math.sin(this.faceA); }
    }
    const d = 250;
    this.x += dx * d; this.y += dy * d;
    this.x = Math.max(-WORLD.w / 2 + 24, Math.min(WORLD.w / 2 - 24, this.x));
    this.y = Math.max(-WORLD.h / 2 + 24, Math.min(WORLD.h / 2 - 24, this.y));
    this.iframes = Math.max(this.iframes, 0.18);
    world.effects.push({ kind: 'ring', x: this.x, y: this.y, r: 40, life: 0.3, max: 0.3, color: this.color });
  }

  castE(world) {
    this.eCd = HERO_BASE.eCd * this.stats.novaCdMul;
    const radius = 150 * this.stats.novaRMul;
    const dmg = 30 * this.stats.dmgMul * this.stats.novaMul;
    world.effects.push({ kind: 'ring', x: this.x, y: this.y, r: radius, life: 0.35, max: 0.35, color: '#9fd8ff' });
    sfx.nova();
    const slow = this.stats.novaSlow > 0;
    const hit = (u) => {
      if (u === this || u.dead || !this.hostileTo(u)) return;
      if (Math.hypot(u.x - this.x, u.y - this.y) > radius + (u.radius || 0)) return;
      u.takeDamage(dmg, this, world);
      if (slow && u.slowT !== undefined) { u.slowT = 1.6; u.slowMul = 0.55; }
    };
    for (const h of world.heroes) hit(h);
    for (const c of world.creeps) hit(c);
  }

  onKill(src) {
    if (src && src.stats && src.stats.dashReset) this.qCd = 0;
  }

  die(src, world) {
    this.dead = true; this.hp = 0;
    if (world) world.onHeroDeath(this, src);
  }

  draw(ctx) {
    if (!this.alive && this.dead) return;
    const r = this.radius;
    // body
    ctx.beginPath(); ctx.arc(this.x, this.y, r, 0, TAU);
    ctx.fillStyle = this.flashT > 0 ? '#ffffff' : this.color;
    ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = this.isPlayer ? '#ffffff' : 'rgba(0,0,0,.45)';
    ctx.stroke();
    // facing tick
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x + Math.cos(this.faceA) * (r + 7), this.y + Math.sin(this.faceA) * (r + 7));
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2; ctx.stroke();
    // aim line for the player (mouse direction)
    if (this.isPlayer) {
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(this.faceA) * (r + 8), this.y + Math.sin(this.faceA) * (r + 8));
      ctx.lineTo(this.x + Math.cos(this.faceA) * (r + 22), this.y + Math.sin(this.faceA) * (r + 22));
      ctx.strokeStyle = this.color; ctx.lineWidth = 3; ctx.stroke();
    }
    // hp bar
    const w = 36, pct = Math.max(0, this.hp / this.maxHp());
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(this.x - w / 2, this.y - r - 12, w, 5);
    ctx.fillStyle = pct > 0.4 ? '#7ef0a5' : '#ff5d6c';
    ctx.fillRect(this.x - w / 2, this.y - r - 12, w * pct, 5);
    // name + level
    ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillText(`${this.name} · ${this.level}`, this.x, this.y - r - 16);
  }
}

// ---------------- CREEP ----------------
export class Creep extends Unit {
  constructor(type, x, y, phase) {
    const t = CREEP_TYPES[type];
    super(x, y, -1);
    this.type = type; this.radius = t.radius;
    const hpScale = 1 + phase * 0.12;
    this.hp = this.maxHp = Math.round(t.hp * hpScale);
    this.speed = t.speed; this.dmg = t.dmg;
    this.atkRange = t.atkRange; this.atkCdMax = t.atkCd;
    this.atkCd = rand(0.2, t.atkCd); this.xp = t.xp; this.aggro = t.aggro;
    this.ranged = !!t.ranged; this.color = t.color;
    this.homeX = x; this.homeY = y; this.leash = CREEP_LEASH;
    this.faceA = rand(0, TAU);
    this.wanderA = rand(0, TAU); this.wanderT = 0;
  }
  get alive() { return this.hp > 0 && !this.dead; }
  takeDamage(amount, src, world) {
    if (this.dead) return;
    this.hp -= amount;
    if (this.hp <= 0) { this.hp = 0; this.dead = true; world.onCreepDeath(this, src); }
  }
  die(src, world) { this.dead = true; if (world) world.onCreepDeath(this, src); }
  stormDie(world) { this.die(null, world); }

  update(dt, world) {
    if (this.dead) return;
    this.atkCd -= dt;
    // nearest hero
    let tgt = null, bd = this.aggro;
    for (const h of world.heroes) {
      if (!h.alive) continue;
      const d = this.dist(h);
      if (d < bd) { bd = d; tgt = h; }
    }
    // leash: don't chase or wander too far from the spawn point
    const homeD = Math.hypot(this.x - this.homeX, this.y - this.homeY);
    if (tgt && homeD > this.leash) tgt = null;
    if (tgt) {
      const a = this.angleTo(tgt);
      if (this.ranged) {
        this.faceA = a;
        if (bd > this.atkRange * 0.8) this.move(Math.cos(a), Math.sin(a), dt, this.speed);
        else if (bd < this.atkRange * 0.5) this.move(-Math.cos(a), -Math.sin(a), dt, this.speed * 0.7);
        if (this.atkCd <= 0 && bd < this.atkRange) {
          this.atkCd = this.atkCdMax;
          const ang = this.angleTo(tgt);
          world.projs.push(new Projectile(this.x, this.y, ang, 380, this.dmg, this, true, 0, false));
        }
      } else {
        if (bd > this.atkRange) this.move(Math.cos(a), Math.sin(a), dt, this.speed);
        else if (this.atkCd <= 0) {
          this.atkCd = this.atkCdMax;
          tgt.takeDamage(this.dmg, this, world);
        }
      }
    } else if (homeD > this.leash * 0.7) {
      // drifted too far from spawn — head back
      this.move(this.homeX - this.x, this.homeY - this.y, dt, this.speed);
    } else {
      // wander
      this.wanderT -= dt;
      if (this.wanderT <= 0) { this.wanderA = rand(0, TAU); this.wanderT = rand(1.5, 4); }
      this.move(Math.cos(this.wanderA), Math.sin(this.wanderA), dt, this.speed * 0.35);
    }
  }

  draw(ctx) {
    ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, TAU);
    ctx.fillStyle = this.color; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.stroke();
    if (this.type === 'brute') {
      ctx.beginPath(); ctx.arc(this.x, this.y, this.radius * 0.45, 0, TAU);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
    }
    // facing tick for ranged creeps so shooters are readable
    if (this.ranged) {
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(this.faceA) * this.radius, this.y + Math.sin(this.faceA) * this.radius);
      ctx.lineTo(this.x + Math.cos(this.faceA) * (this.radius + 6), this.y + Math.sin(this.faceA) * (this.radius + 6));
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; ctx.stroke();
    }
    const pct = this.hp / this.maxHp;
    if (pct < 1) {
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(this.x - 12, this.y - this.radius - 9, 24, 3.5);
      ctx.fillStyle = '#ff8d7e';
      ctx.fillRect(this.x - 12, this.y - this.radius - 9, 24 * pct, 3.5);
    }
  }
}

// ---------------- PROJECTILE ----------------
export class Projectile {
  constructor(x, y, angle, speed, dmg, owner, isMob, pierce, crit) {
    this.x = x; this.y = y;
    this.vx = Math.cos(angle) * speed; this.vy = Math.sin(angle) * speed;
    this.dmg = dmg; this.owner = owner; this.isMob = isMob;
    this.pierce = pierce || 0; this.crit = !!crit;
    this.life = HERO_BASE.projLife; this.dead = false; this.hit = new Set();
    this.radius = 4;
  }
  update(dt, world) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (Math.abs(this.x) > WORLD.w / 2 || Math.abs(this.y) > WORLD.h / 2) { this.dead = true; return; }
    if (world.hitObstacle(this.x, this.y)) { this.dead = true; return; }

    if (this.isMob) {
      for (const h of world.heroes) {
        if (!h.alive || this.hit.has(h)) continue;
        if (Math.hypot(h.x - this.x, h.y - this.y) < h.radius + this.radius) {
          h.takeDamage(this.dmg, this.owner, world);
          this.hit.add(h);
          if (this.pierce-- <= 0) { this.dead = true; return; }
        }
      }
    } else {
      // hero projectile: hits creeps and enemy heroes
      for (const c of world.creeps) {
        if (c.dead || this.hit.has(c)) continue;
        if (Math.hypot(c.x - this.x, c.y - this.y) < c.radius + this.radius) {
          c.takeDamage(this.dmg, this.owner, world);
          this.hit.add(c);
          if (this.pierce-- <= 0) { this.dead = true; return; }
        }
      }
      for (const h of world.heroes) {
        if (h === this.owner || !h.alive || this.hit.has(h)) continue;
        if (Math.hypot(h.x - this.x, h.y - this.y) < h.radius + this.radius) {
          h.takeDamage(this.dmg, this.owner, world);
          this.hit.add(h);
          if (this.pierce-- <= 0) { this.dead = true; return; }
        }
      }
    }
  }
  draw(ctx) {
    ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, TAU);
    ctx.fillStyle = this.isMob ? '#ff9a6d' : (this.crit ? '#ffe27e' : '#9fd8ff');
    ctx.fill();
  }
}

// ---------------- XP GEM ----------------
export class Gem {
  constructor(x, y, val) {
    this.x = x; this.y = y; this.val = val; this.dead = false;
    this.vx = rand(-40, 40); this.vy = rand(-40, 40); this.life = 45;
  }
  dist(o) { return Math.hypot(o.x - this.x, o.y - this.y); }
  angleTo(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  update(dt, world) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    // drift then magnet
    let tgt = null, bd = 1e9;
    for (const h of world.heroes) {
      if (!h.alive) continue;
      const d = this.dist(h);
      if (d < bd) { bd = d; tgt = h; }
    }
    if (tgt && bd < tgt.stats.pickupR + 40) {
      const a = this.angleTo(tgt), pull = 340;
      this.vx += Math.cos(a) * pull * dt * 4;
      this.vy += Math.sin(a) * pull * dt * 4;
    } else {
      this.vx *= (1 - 2 * dt); this.vy *= (1 - 2 * dt);
    }
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > 520) { this.vx = this.vx / sp * 520; this.vy = this.vy / sp * 520; }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (tgt && bd < tgt.radius + 10) {
      tgt.gainXp(this.val);
      this.dead = true;
      world.onGem(tgt);
    }
  }
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.PI / 4);
    const s = 5;
    ctx.fillStyle = '#6ef0c8';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  }
}
