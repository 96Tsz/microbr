// ---- World / match tuning ----
export const WORLD = { w: 2600, h: 2600 };          // square arena, centered at 0,0

// Storm phases: wait seconds at current radius, then shrink to `radius` over `shrink` seconds.
export const STORM = [
  { wait: 12, shrink: 16, radius: 1250 },
  { wait: 12, shrink: 16, radius: 980  },
  { wait: 11, shrink: 15, radius: 760  },
  { wait: 11, shrink: 14, radius: 560  },
  { wait: 10, shrink: 14, radius: 400  },
  { wait: 10, shrink: 14, radius: 280  },
  { wait: 9999, shrink: 1, radius: 200 },           // final ring: last stand
];
// Day/night cycle — day = farm & camp respawns, night = creeps enrage, no respawns.
export const DAY_NIGHT = { day: 55, night: 40 };
export const NIGHT_BUFF = 1.0;                 // unused — night is quiet PvP time, not enrage

export const STORM_DPS_BASE = 5;                     // + phase scaling

// ---- Hero base stats ----
export const HERO_BASE = {
  hp: 120, speed: 235, radius: 14,
  atkRange: 300, atkCd: 0.85, projSpeed: 560, projDmg: 12, projLife: 1.1,
  qCd: 6, eCd: 9,
};

// ---- Creeps ----
export const CREEP_TYPES = {
  grunt:   { hp: 34,  speed: 95,  radius: 11, dmg: 7,  atkRange: 300, atkCd: 1.2, xp: 2, aggro: 380, color: '#6fd66f', score: 0.70, ranged: true },
  spitter: { hp: 26,  speed: 80,  radius: 11, dmg: 9,  atkRange: 340, atkCd: 1.2, xp: 3, aggro: 420, color: '#c07bff', score: 0.18, ranged: true },
  brute:   { hp: 150, speed: 62,  radius: 18, dmg: 18, atkRange: 48,  atkCd: 1.4, xp: 9, aggro: 420, color: '#ff9a4d', score: 0.12 },
};
export const CREEP_CAP = 26;
export const CREEP_SPAWN_EVERY = 1.1;
export const CREEP_LEASH = 100;               // max distance a creep roams/chases from its spawn point

// ---- XP curve ----
export function xpForLevel(level) {
  return Math.round(10 + level * level * 1.6 + level * 7);
}

// Heroes for the prototype (one per player slot; extend later).
export const HEROES = [
  { name: 'YOU',   color: '#57c8ff', isPlayer: true },
  { name: 'VEX',   color: '#ff5d6c', isPlayer: false, brain: 'aggressive' },
  { name: 'ROOK',  color: '#ffb84d', isPlayer: false, brain: 'farm'       },
  { name: 'NYX',   color: '#b48cff', isPlayer: false, brain: 'camper'    },
];
