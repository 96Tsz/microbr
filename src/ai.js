// Minimal FSM bot brains. think() returns an input {mx,my,q,e} each tick.
// Behaviors: flee threats → engage heroes → farm creeps (kiting) → wander.

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

export class BotBrain {
  constructor(personality) {
    this.personality = personality;   // 'aggressive' | 'farm' | 'camper'
    this.wanderX = rand(-600, 600);
    this.wanderY = rand(-600, 600);
    this.repathT = 0;
    this.orbitDir = Math.random() < 0.5 ? 1 : -1;
  }

  get aggro()    { return this.personality === 'aggressive' ? 620 : this.personality === 'farm' ? 380 : 300; }
  get engageR()  { return this.personality === 'aggressive' ? 240 : 210; }
  get fleeHP()   { return this.personality === 'aggressive' ? 0.32 : 0.42; }
  get farmRange(){ return 250; }   // preferred distance vs creeps (attack range is 300)

  think(dt, hero, world) {
    const input = { mx: 0, my: 0, q: false, e: false };
    if (!hero.alive) return input;

    // nearest enemy hero
    let eh = null, ed = 1e9;
    for (const h of world.heroes) {
      if (h === hero || !h.alive) continue;
      const d = hero.dist(h);
      if (d < ed) { ed = d; eh = h; }
    }
    // nearest creep + how close the *nearest dangerous* creep is
    let cp = null, cd = 1e9;
    for (const c of world.creeps) {
      if (c.dead) continue;
      const d = hero.dist(c);
      if (d < cd) { cd = d; cp = c; }
    }

    const hpPct = hero.hp / hero.maxHp();
    const outside = Math.hypot(hero.x, hero.y) > world.stormRadius() * 0.9;

    // ---------- FLEE ----------
    // low hp and anything threatening, or caught outside the storm
    const heroThreat = eh && ed < 430;
    const creepThreat = cp && cd < 170;
    if ((hpPct < this.fleeHP && (heroThreat || creepThreat)) || (outside && (eh || cp))) {
      // run away from whichever threat is closer; if outside, run to center
      let ax = 0, ay = 0;
      if (outside) { ax = -hero.x; ay = -hero.y; }
      else {
        const t = (ed < cd && heroThreat) ? eh : cp;
        ax = hero.x - t.x; ay = hero.y - t.y;
      }
      const l = Math.hypot(ax, ay) || 1;
      input.mx = ax / l; input.my = ay / l;
      if (hero.qCd <= 0 && ed < 320) input.q = true;
      return input;
    }

    // ---------- ENGAGE hero ----------
    if (eh && ed < this.aggro) {
      if (ed > this.engageR) {
        const a = hero.angleTo(eh);
        input.mx = Math.cos(a); input.my = Math.sin(a);
        if (hero.qCd <= 0 && ed > 340) input.q = true;   // gap-close
      } else if (cd < 120) {
        // creeps chewing on us mid-fight — shuffle away from them
        const a = hero.angleTo(cp) + Math.PI / 2 * this.orbitDir;
        input.mx = Math.cos(a); input.my = Math.sin(a);
      }
      // Nova when enemy close or multiple heroes clustered
      let near = 0;
      for (const h of world.heroes) if (h.alive && h !== hero && hero.dist(h) < 170) near++;
      if (hero.eCd <= 0 && (ed < 150 || near >= 2)) input.e = true;
      return input;
    }

    // ---------- FARM creeps (kiting) ----------
    if (cp && cd < 900) {
      if (cd > this.farmRange) {
        // close distance
        const a = hero.angleTo(cp);
        input.mx = Math.cos(a); input.my = Math.sin(a);
      } else if (cd < this.farmRange * 0.55) {
        // too close — back off
        const a = hero.angleTo(cp) + Math.PI;
        input.mx = Math.cos(a); input.my = Math.sin(a);
      } else {
        // in the sweet spot — strafe orbit to dodge telegraphed hits
        const a = hero.angleTo(cp) + Math.PI / 2 * this.orbitDir;
        input.mx = Math.cos(a) * 0.7; input.my = Math.sin(a) * 0.7;
      }
      return input;
    }

    // ---------- WANDER ----------
    this.repathT -= dt;
    if (this.repathT <= 0 || Math.hypot(hero.x - this.wanderX, hero.y - this.wanderY) < 60) {
      const r = world.stormRadius() * 0.7;
      const a = rand(0, TAU), d = rand(0, r);
      this.wanderX = Math.cos(a) * d; this.wanderY = Math.sin(a) * d;
      this.repathT = rand(2, 5);
    }
    const a = Math.atan2(this.wanderY - hero.y, this.wanderX - hero.x);
    input.mx = Math.cos(a); input.my = Math.sin(a);
    return input;
  }
}
