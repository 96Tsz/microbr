// Level-up pool. Two layers, per design:
//  - ITEMS: generic build stats (the "RNG" layer)
//  - SKILL_TRAITS: hero-specific trait upgrades (the "identity" layer)
// Milestone levels (every 3rd) offer ONLY skill traits; other levels mix 2 items + 1 trait.

function baseStats() {
  return {
    dmgMul: 1, cdMul: 1, speedMul: 1, proj: 1, projDmgMul: 1,
    crit: 0, critMul: 2, lifesteal: 0, xpMul: 1, armor: 0, regen: 0,
    pickupR: 110, novaMul: 1, novaRMul: 1, novaCdMul: 1, qCdMul: 1,
    pierce: 0, thorns: 0, execute: 0, novaSlow: 0, dashReset: 0, chain: 0,
  };
}

export const ITEMS = [
  { id: 'dmg',    name: 'Sharpened Edge',  desc: '+15% attack damage',            max: 5, kind: 'item', apply: s => { s.dmgMul += 0.15; } },
  { id: 'haste',  name: 'Swift Casting',   desc: '-12% all cooldowns',            max: 4, kind: 'item', apply: s => { s.cdMul *= 0.88; s.qCdMul *= 0.92; s.novaCdMul *= 0.92; } },
  { id: 'speed',  name: 'Tailwind',        desc: '+9% move speed',                max: 4, kind: 'item', apply: s => { s.speedMul += 0.09; } },
  { id: 'vit',    name: 'Bulwark Plate',   desc: '+35 max HP and heal 35',        max: 5, kind: 'item', apply: (s, h) => { s.maxHpBonus = (s.maxHpBonus || 0) + 35; h.heal(35); } },
  { id: 'proj',   name: 'Split Shot',      desc: '+1 projectile (max 4)',         max: 2, kind: 'item', apply: s => { s.proj = Math.min(4, s.proj + 1); } },
  { id: 'crit',   name: 'Deadeye Sigil',   desc: '+12% crit chance (crits x2)',    max: 3, kind: 'item', apply: s => { s.crit += 0.12; } },
  { id: 'leech',  name: 'Blood Chalice',   desc: 'Heal for 8% of damage dealt',    max: 3, kind: 'item', apply: s => { s.lifesteal += 0.08; } },
  { id: 'wis',    name: 'Scholar Tome',    desc: '+25% XP gain',                  max: 3, kind: 'item', apply: s => { s.xpMul += 0.25; } },
  { id: 'armor',  name: 'Iron Hide',       desc: '+2 armor (flat reduction)',     max: 5, kind: 'item', apply: s => { s.armor += 2; } },
  { id: 'regen',  name: 'Second Wind',     desc: '+1.6 HP/s regen',               max: 3, kind: 'item', apply: s => { s.regen += 1.6; } },
  { id: 'magnet', name: 'Magnet Core',     desc: '+60% pickup radius',            max: 3, kind: 'item', apply: s => { s.pickupR *= 1.6; } },
  { id: 'novaP',  name: 'Nova Catalyst',   desc: '+22% Nova damage',              max: 3, kind: 'item', apply: s => { s.novaMul += 0.22; } },
  { id: 'novaS',  name: 'Nova Expansion',  desc: '+16% Nova radius',              max: 2, kind: 'item', apply: s => { s.novaRMul += 0.16; } },
  { id: 'novaH',  name: 'Nova Efficiency', desc: '-14% Nova cooldown',            max: 3, kind: 'item', apply: s => { s.novaCdMul *= 0.86; } },
  { id: 'dashH',  name: 'Phase Soles',     desc: '-14% Blink cooldown',           max: 3, kind: 'item', apply: s => { s.qCdMul *= 0.86; } },
  { id: 'thorns', name: 'Briar Mail',      desc: 'Reflect 6 damage when hit',     max: 3, kind: 'item', apply: s => { s.thorns += 6; } },
  { id: 'pierce', name: 'Lance Tip',       desc: 'Projectiles pierce +1 enemy',   max: 2, kind: 'item', apply: s => { s.pierce += 1; } },
  { id: 'focus',  name: 'Killer Instinct', desc: '+25% damage vs targets <35% HP',max: 2, kind: 'item', apply: s => { s.execute += 0.25; } },
];

// Hero-identity traits. Offered as the "fixed line" — milestone levels guarantee these.
export const SKILL_TRAITS = [
  { id: 'nova_slow',  name: 'Chill Nova',     desc: 'Nova slows enemies 45% for 1.6s',     max: 2, kind: 'trait', apply: s => { s.novaSlow += 1; } },
  { id: 'nova_burn',  name: 'Searing Nova',   desc: 'Nova damage +35%',                   max: 2, kind: 'trait', apply: s => { s.novaMul += 0.35; } },
  { id: 'dash_reset', name: 'Momentum',       desc: 'Blink cooldown resets on kill',      max: 1, kind: 'trait', apply: s => { s.dashReset = 1; } },
  { id: 'chain',      name: 'Arc Lash',       desc: '25% chance attacks fork to a 2nd target', max: 2, kind: 'trait', apply: s => { s.chain += 0.25; } },
  { id: 'execute_t',  name: 'Executioner',    desc: '+40% damage vs targets <35% HP',     max: 2, kind: 'trait', apply: s => { s.execute += 0.4; } },
  { id: 'glass',      name: 'Glass Cannon',   desc: '+25% damage, -15 max HP',            max: 1, kind: 'trait', apply: (s, h) => { s.dmgMul += 0.25; s.maxHpBonus = (s.maxHpBonus || 0) - 15; h.hp = Math.min(h.hp, h.maxHp()); } },
];

export { baseStats };

function owned(hero, pool) {
  return pool.filter(it => (hero.items[it.id] || 0) < it.max);
}

// Milestone (every 3rd level): pure trait choice. Otherwise: 2 items + 1 trait.
export function rollChoices(hero) {
  const items = owned(hero, ITEMS);
  const traits = owned(hero, SKILL_TRAITS);
  const pick = (arr, n) => {
    const out = [];
    const bag = [...arr];
    while (out.length < n && bag.length) {
      out.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
    }
    return out;
  };

  if (hero.level % 3 === 0 && traits.length >= 3) return pick(traits, 3);

  const choices = [...pick(items, 2), ...pick(traits, 1)];
  // backfill if a pool ran dry
  const all = [...ITEMS, ...SKILL_TRAITS].filter(it => (hero.items[it.id] || 0) < it.max);
  while (choices.length < 3 && all.length) {
    const c = all.splice(Math.floor(Math.random() * all.length), 1)[0];
    if (!choices.includes(c)) choices.push(c);
  }
  return choices.slice(0, 3);
}
