import { WORLD } from './config.js';
import { World } from './world.js';
import { rollChoices } from './items.js';
import { sfx } from './sfx.js';

// ---------- DOM ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const mm = document.getElementById('minimap');
const mmc = mm.getContext('2d');
const $ = id => document.getElementById(id);
const ui = {
  hud: $('hud'), lvl: $('lvl'), xpfill: $('xpfill'), alive: $('alive'), storminfo: $('storminfo'), daynight: $('daynight'),
  hpfill: $('hpfill'), hptext: $('hptext'), skLMB: $('skLMB'), skQ: $('skQ'), skE: $('skE'), lvprompt: $('lvprompt'),
  start: $('overlay-start'), lvup: $('overlay-levelup'), choices: $('choices'),
  end: $('overlay-end'), endtitle: $('endtitle'), endsub: $('endsub'), feed: $('feed'),
};

let W = 0, H = 0;
function resize() { W = canvas.width = innerWidth; H = canvas.height = innerHeight; }
addEventListener('resize', resize); resize();

// ---------- input ----------
const keys = {};
const input = { mx: 0, my: 0, q: false, e: false, fire: false, aimA: 0 };
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };

canvas.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('mouseleave', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'q' || e.key === 'Q') input.q = true;
  if (e.key === 'e' || e.key === 'E') input.e = true;
  if (e.key === 'm' || e.key === 'M') sfx.toggleMute();
  if (e.key === 'r' || e.key === 'R') { if (state === 'over') location.reload(); }
  // Number keys pick a card while the picker is open (game keeps running).
  if (pickerOpen && ['1', '2', '3'].includes(e.key)) pickChoice(+e.key - 1);
  // L toggles the level-up picker. It NEVER pauses the game — you can fight
  // with it open, or close it and pick later.
  if (e.key === 'l' || e.key === 'L') {
    if (state !== 'play') return;
    const p = world && world.heroes.find(h => h.isPlayer);
    if (!p || p.pendingLevels <= 0) return;
    if (pickerOpen) closePicker();
    else openLevelUp(p);
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

function pollInput() {
  input.mx = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
  input.my = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
  // mouse → world aim angle (screen center is the camera)
  const p = world.heroes.find(h => h.isPlayer);
  if (p) {
    const wmx = cam.x + (mouse.x - W / 2);
    const wmy = cam.y + (mouse.y - H / 2);
    input.aimA = Math.atan2(wmy - p.y, wmx - p.x);
  }
  input.fire = mouse.down;
}

// ---------- game state ----------
let state = 'menu';           // menu | play | over   ('levelup' is just an overlay now)
let pickerOpen = false;       // level-up cards visible — game NEVER pauses for this
let world = null;
let cam = { x: 0, y: 0 };
let currentChoices = [];
let levelupHero = null;

function startGame() {
  world = new World();
  world.setupHeroes();
  world.input = input;
  cam.x = cam.y = 0;
  state = 'play';
  pickerOpen = false;
  ui.start.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.end.classList.add('hidden');
}

// Opens the picker as a non-modal overlay. The simulation keeps running —
// the player can keep moving/fighting while deciding, or close it with L.
function openLevelUp(hero) {
  levelupHero = hero;
  currentChoices = rollChoices(hero);
  pickerOpen = true;
  showChoices();
  sfx.levelup();
}

function closePicker() {
  pickerOpen = false;
  levelupHero = null;
  ui.lvup.classList.add('hidden');
}

function botPickLevel(hero) {
  // simple bot policy: prefer vit/proj/dmg early, else random available
  const ch = rollChoices(hero);
  const pref = ['vit', 'proj', 'dmg', 'haste', 'speed', 'crit'];
  let best = ch[0], bs = -1;
  for (const c of ch) {
    const i = pref.indexOf(c.id);
    const s = i === -1 ? 0 : pref.length - i;
    if (s > bs) { bs = s; best = c; }
  }
  applyChoice(hero, best);
}

function applyChoice(hero, item) {
  hero.items[item.id] = (hero.items[item.id] || 0) + 1;
  item.apply(hero.stats, hero);
}

function showChoices() {
  ui.choices.innerHTML = '';
  currentChoices.forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'choice';
    d.innerHTML = `<span class="key">${i + 1}</span><h3>${c.name}</h3><p>${c.desc}</p>
      <span class="tag2 ${c.kind === 'trait' ? '' : 'item'}">${c.kind === 'trait' ? 'SKILL TRAIT' : 'EQUIPMENT'}</span>`;
    d.onclick = () => pickChoice(i);
    ui.choices.appendChild(d);
  });
  ui.lvup.classList.remove('hidden');
}

function pickChoice(i) {
  if (!pickerOpen || !levelupHero) return;
  applyChoice(levelupHero, currentChoices[i]);
  levelupHero.pendingLevels--;
  sfx.shoot();
  if (levelupHero.pendingLevels > 0) {
    currentChoices = rollChoices(levelupHero);
    showChoices();
  } else {
    closePicker();
  }
}

$('btnStart').onclick = startGame;
$('lvprompt').onclick = () => {
  if (state !== 'play' || pickerOpen) return;
  const p = world && world.heroes.find(h => h.isPlayer);
  if (p && p.pendingLevels > 0) openLevelUp(p);
};

// ---------- per-frame ----------
let last = performance.now();
let lastDt = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now; lastDt = dt;

  if (state === 'play') {
    pollInput();
    world.update(dt);                    // ALWAYS real-time — picker never pauses
    input.q = false; input.e = false;   // consume edge-triggered skills

    // bots auto-pick their levels instantly; the player's choice is manual (press L)
    for (const h of world.heroes) {
      if (h.isPlayer || !h.alive) continue;
      while (h.pendingLevels > 0) { h.pendingLevels--; botPickLevel(h); }
    }

    if (world.gameOver) endGame();
  } else if (state === 'menu') {
    // idle backdrop: nothing simulates until start
  }
  render();
  if (state !== 'menu') updateHUD();
}

function endGame() {
  state = 'over';
  pickerOpen = false;
  const g = world.gameOver;
  if (g.playerDied) { ui.endtitle.textContent = `PLACED #${g.placement}`; sfx.lose(); }
  else { ui.endtitle.textContent = 'VICTORY'; sfx.win(); }
  ui.endsub.textContent = g.winner ? `Last one standing: ${g.winner}` : '';
  ui.end.classList.remove('hidden');
  ui.lvup.classList.add('hidden');
  pickerOpen = false;
}

// ---------- render ----------
function render() {
  ctx.fillStyle = '#0b0e1a';
  ctx.fillRect(0, 0, W, H);
  if (!world) return;

  const p = world.heroes.find(h => h.isPlayer);
  const tx = p ? p.x : 0, ty = p ? p.y : 0;
  cam.x += (tx - cam.x) * Math.min(1, lastDt * 8);
  cam.y += (ty - cam.y) * Math.min(1, lastDt * 8);

  ctx.save();
  ctx.translate(W / 2 - cam.x, H / 2 - cam.y);

  world.drawGround(ctx);
  for (const g of world.gems) g.draw(ctx);
  for (const c of world.creeps) c.draw(ctx);
  // heroes sorted by y for pseudo-depth
  const hs = [...world.heroes].filter(h => h.alive).sort((a, b) => a.y - b.y);
  for (const h of hs) h.draw(ctx);
  for (const pr of world.projs) pr.draw(ctx);
  world.drawEffects(ctx);
  world.drawNight(ctx);
  world.drawStorm(ctx);
  ctx.restore();

  // crosshair (OS cursor is hidden over the canvas)
  if (state === 'play') {
    ctx.strokeStyle = 'rgba(160,220,255,.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - 14, mouse.y); ctx.lineTo(mouse.x - 5, mouse.y);
    ctx.moveTo(mouse.x + 5, mouse.y); ctx.lineTo(mouse.x + 14, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 14); ctx.lineTo(mouse.x, mouse.y - 5);
    ctx.moveTo(mouse.x, mouse.y + 5); ctx.lineTo(mouse.x, mouse.y + 14);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(mouse.x - 1, mouse.y - 1, 2, 2);
  }

  drawMinimap();
}

function drawMinimap() {
  const S = mm.width, k = S / WORLD.w;
  mmc.clearRect(0, 0, S, S);
  mmc.fillStyle = 'rgba(8,10,22,.7)';
  mmc.fillRect(0, 0, S, S);
  // storm circle
  mmc.beginPath(); mmc.arc(S / 2, S / 2, world.storm.cur * k, 0, Math.PI * 2);
  mmc.strokeStyle = 'rgba(160,80,255,.8)'; mmc.lineWidth = 1.5; mmc.stroke();
  mmc.fillStyle = 'rgba(160,80,255,.06)'; mmc.fill();
  for (const h of world.heroes) {
    if (!h.alive) continue;
    mmc.beginPath();
    mmc.arc(S / 2 + h.x * k, S / 2 + h.y * k, h.isPlayer ? 4 : 3, 0, Math.PI * 2);
    mmc.fillStyle = h.color; mmc.fill();
  }
  // camp markers: green = monsters up, gold = respawning
  for (const c of world.camps) {
    const up = c.members.some(m => !m.dead);
    mmc.fillStyle = up ? 'rgba(111,214,111,.8)' : 'rgba(255,210,126,.55)';
    mmc.fillRect(S / 2 + c.x * k - 1.5, S / 2 + c.y * k - 1.5, 3, 3);
  }
}

// ---------- HUD ----------
function updateHUD() {
  const p = world.heroes.find(h => h.isPlayer);
  if (!p) return;
  $('lvl').textContent = `LV ${p.level}`;
  ui.xpfill.style.width = `${(p.xp / p.xpNext) * 100}%`;
  const aliveN = world.heroes.filter(h => h.alive).length;
  ui.alive.textContent = `${aliveN} alive`;
  const s = world.storm;
  ui.storminfo.textContent = s.shrinking ? 'STORM SHRINKING!' : `Storm in ${Math.ceil(s.timer)}s`;
  const c = world.cycle;
  ui.daynight.textContent = c.isDay ? `DAY ${Math.ceil(c.t)}s` : `NIGHT ${Math.ceil(c.t)}s`;
  ui.daynight.style.color = c.isDay ? '#7ef0a5' : '#8f9fff';
  ui.lvprompt.classList.toggle('hidden', !(p.pendingLevels > 0 && !pickerOpen));

  const pct = Math.max(0, p.hp / p.maxHp());
  ui.hpfill.style.width = `${pct * 100}%`;
  ui.hptext.textContent = `${Math.ceil(p.hp)} / ${p.maxHp()}`;

  // cooldown overlays: dark fill rises + radial sweep shrinks as cooldown ends
  const setCd = (el, cd, max) => {
    const i = el.querySelector('i');
    const sp = el.querySelector('span');
    const ready = cd <= 0.05;
    const pct = ready ? 0 : Math.min(1, cd / max);
    i.style.height = `${pct * 100}%`;
    sp.textContent = ready ? '' : (cd < 1 ? cd.toFixed(1) : Math.ceil(cd));
    // radial sweep: dark wedge covers the remaining cooldown, drains clockwise
    el.style.background = ready ? ''
      : `conic-gradient(rgba(4,8,20,.85) ${pct * 360}deg, rgba(20,26,48,.88) 0deg)`;
    el.classList.toggle('ready', ready);
    el.classList.toggle('oncd', !ready);
  };
  setCd(ui.skLMB, Math.max(0, p.atkCd), 0.85);
  setCd(ui.skQ, Math.max(0, p.qCd), 6);
  setCd(ui.skE, Math.max(0, p.eCd), 9);
}

requestAnimationFrame(frame);
