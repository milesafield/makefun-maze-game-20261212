// game.js — Lantern Maze rules and wiring: levels, the player, guard AI
// (patrol and chase), keys, lantern oil, scoring, keyboard + mouse input,
// overlays and the HUD. Maze maths lives in maze.js, drawing in render.js,
// synthesised sound in audio.js.

import {
  mulberry32, shuffle, generateMaze, mazeToTiles, isFloor,
  bfsPath, bfsDistances, farCellCentres, hasLineOfSight,
} from './maze.js';
import { LanternAudio } from './audio.js';
import { drawScene, drawMinimap } from './render.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const minimapCtx = minimap.getContext('2d');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const overlayButtons = document.getElementById('overlayButtons');
const messageEl = document.getElementById('message');
const hud = {
  level: document.getElementById('hudLevel'),
  time: document.getElementById('hudTime'),
  score: document.getElementById('hudScore'),
  steps: document.getElementById('hudSteps'),
  keys: document.getElementById('hudKeys'),
  lives: document.getElementById('hudLives'),
  oilFill: document.getElementById('oilFill'),
};

const audio = new LanternAudio();
const params = new URLSearchParams(location.search);
const baseSeed = params.has('seed')
  ? Number(params.get('seed')) >>> 0
  : (Math.random() * 0xffffffff) >>> 0;

// Five hand-tuned levels, then endless scaling for anyone who escapes.
const LEVELS = [
  { cols: 13, rows: 9, guards: 1, keys: 1, par: 75 },
  { cols: 15, rows: 11, guards: 2, keys: 1, par: 95 },
  { cols: 17, rows: 11, guards: 2, keys: 2, par: 115 },
  { cols: 19, rows: 13, guards: 3, keys: 2, par: 140 },
  { cols: 21, rows: 13, guards: 4, keys: 3, par: 165 },
];

function levelConfig(level) {
  if (level <= LEVELS.length) return LEVELS[level - 1];
  const extra = level - LEVELS.length;
  return {
    cols: Math.min(25, 21 + extra * 2),
    rows: Math.min(17, 13 + extra),
    guards: Math.min(5, 4 + extra),
    keys: 3,
    par: 165 + extra * 20,
  };
}

const S = {
  mode: 'menu', // menu | playing | paused | complete | gameover
  level: 1,
  config: LEVELS[0],
  grid: null,
  tile: 32,
  player: { x: 1.5, y: 1.5, faceX: 1, faceY: 0, moving: false, invuln: 0 },
  guards: [],
  keys: [],
  oils: [],
  exit: { x: 1, y: 1 },
  doorOpen: false,
  explored: new Uint8Array(0),
  path: null,
  oil: 100,
  lives: 3,
  score: 0,
  levelStartScore: 0,
  steps: 0,
  levelTime: 0,
  totalTime: 0,
  totalSteps: 0,
  flash: 0,
  messageUntil: 0,
  lockedHintAt: -10,
  lastTileX: 1,
  lastTileY: 1,
  demoFreeze: false,
  rng: mulberry32(baseSeed),
};
window.__lantern = S;

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function showMessage(text, seconds = 2.6) {
  messageEl.textContent = text;
  messageEl.classList.add('show');
  S.messageUntil = performance.now() + seconds * 1000;
}

// Pick spread-out placement spots from far cell centres so keys, guards and
// flasks are never clustered in one corner.
function pickSpread(candidates, count, minGap, taken) {
  const picked = [];
  for (const cand of candidates) {
    if (picked.length >= count) break;
    const clear = [...taken, ...picked].every(
      (other) => Math.hypot(other.x - cand.x, other.y - cand.y) >= minGap);
    if (clear) picked.push(cand);
  }
  for (const cand of candidates) {
    if (picked.length >= count) break;
    if (!picked.includes(cand)) picked.push(cand);
  }
  return picked;
}

function setupLevel(level) {
  S.level = level;
  S.config = levelConfig(level);
  const rng = mulberry32((baseSeed + level * 7919) >>> 0);
  S.rng = rng;
  const maze = generateMaze(S.config.cols, S.config.rows, rng);
  S.grid = mazeToTiles(maze);
  S.tile = Math.max(16, Math.floor(Math.min(880 / S.grid.width, 620 / S.grid.height)));
  canvas.width = S.grid.width * S.tile;
  canvas.height = S.grid.height * S.tile;

  const start = { x: 1, y: 1 };
  const far = farCellCentres(S.grid, start.x, start.y);
  const maxDist = far.length ? far[0].dist : 1;
  S.exit = { x: far[0].x, y: far[0].y };

  const keyCandidates = shuffle(
    far.filter((c) => c.dist > maxDist * 0.45 && !(c.x === S.exit.x && c.y === S.exit.y)), rng);
  S.keys = pickSpread(keyCandidates, S.config.keys, 7, [S.exit, start])
    .map((c) => ({ x: c.x, y: c.y, taken: false }));

  const guardCandidates = shuffle(
    far.filter((c) => c.dist > maxDist * 0.35 && c.dist < maxDist * 0.9), rng);
  S.guards = pickSpread(guardCandidates, S.config.guards, 8, [start, S.exit, ...S.keys])
    .map((c, i) => ({
      x: c.x + 0.5, y: c.y + 0.5, homeX: c.x, homeY: c.y,
      faceX: i % 2 ? -1 : 1, faceY: 0, mode: 'patrol',
      path: null, repathIn: 0, loseSightIn: 0, phase: rng() * Math.PI * 2,
    }));

  const oilCandidates = shuffle(
    far.filter((c) => c.dist > maxDist * 0.2), rng);
  S.oils = pickSpread(oilCandidates, 3, 8, [start, S.exit, ...S.keys])
    .map((c) => ({ x: c.x, y: c.y, taken: false }));

  S.player = { x: start.x + 0.5, y: start.y + 0.5, faceX: 1, faceY: 0, moving: false, invuln: 0 };
  S.lastTileX = start.x;
  S.lastTileY = start.y;
  S.doorOpen = false;
  S.path = null;
  S.oil = 100;
  S.steps = 0;
  S.levelTime = 0;
  S.flash = 0;
  S.levelStartScore = S.score;
  S.explored = new Uint8Array(S.grid.width * S.grid.height);
  markExplored();
  updateObjective();
}

function updateObjective() {
  const el = document.getElementById('objective');
  const held = S.keys.filter((k) => k.taken).length;
  el.textContent = S.doorOpen
    ? 'Objective: the EXIT door is open — escape before the guards catch you!'
    : `Objective: collect ${S.keys.length} golden key${S.keys.length > 1 ? 's' : ''} (${held} held), then escape through the EXIT door.`;
}

function markExplored() {
  const radius = 2.6 + (Math.max(0, Math.min(100, S.oil)) / 100) * 3.4;
  const cx = Math.floor(S.player.x);
  const cy = Math.floor(S.player.y);
  const reach = Math.ceil(radius);
  for (let ty = cy - reach; ty <= cy + reach; ty++) {
    for (let tx = cx - reach; tx <= cx + reach; tx++) {
      if (tx < 0 || ty < 0 || tx >= S.grid.width || ty >= S.grid.height) continue;
      if (Math.hypot(tx + 0.5 - S.player.x, ty + 0.5 - S.player.y) > radius) continue;
      if (hasLineOfSight(S.grid, S.player.x, S.player.y, tx + 0.5, ty + 0.5)) {
        S.explored[ty * S.grid.width + tx] = 1;
      }
    }
  }
}

// Circle-vs-wall collision: test the four tiles the player's circle touches.
function collides(x, y) {
  const r = 0.32;
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isFloor(S.grid, tx, ty)) continue;
      const nearX = Math.max(tx, Math.min(x, tx + 1));
      const nearY = Math.max(ty, Math.min(y, ty + 1));
      if (Math.hypot(x - nearX, y - nearY) < r) return true;
    }
  }
  return false;
}

function movePlayer(dx, dy, dt) {
  const speed = S.oil > 0 ? 3.45 : 2.9;
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    S.player.moving = false;
    return;
  }
  const vx = (dx / len) * speed * dt;
  const vy = (dy / len) * speed * dt;
  if (!collides(S.player.x + vx, S.player.y)) S.player.x += vx;
  if (!collides(S.player.x, S.player.y + vy)) S.player.y += vy;
  S.player.faceX = dx / len;
  S.player.faceY = dy / len;
  S.player.moving = true;
}

const heldKeys = new Set();
function keyboardDirection() {
  let dx = 0;
  let dy = 0;
  if (heldKeys.has('arrowleft') || heldKeys.has('a')) dx -= 1;
  if (heldKeys.has('arrowright') || heldKeys.has('d')) dx += 1;
  if (heldKeys.has('arrowup') || heldKeys.has('w')) dy -= 1;
  if (heldKeys.has('arrowdown') || heldKeys.has('s')) dy += 1;
  return { dx, dy };
}

function followPath(actor, dt, speed) {
  if (!actor.path || actor.path.length === 0) return true;
  const target = actor.path[0];
  const tx = target.x + 0.5;
  const ty = target.y + 0.5;
  const dx = tx - actor.x;
  const dy = ty - actor.y;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (dist <= Math.max(step, 0.02)) {
    actor.x = tx;
    actor.y = ty;
    actor.path.shift();
  } else {
    actor.x += (dx / dist) * step;
    actor.y += (dy / dist) * step;
    actor.faceX = dx / dist;
    actor.faceY = dy / dist;
  }
  return actor.path.length === 0;
}

function guardPatrolTarget(guard) {
  const dist = bfsDistances(S.grid, Math.floor(guard.x), Math.floor(guard.y));
  const options = [];
  for (let y = 1; y < S.grid.height; y += 2) {
    for (let x = 1; x < S.grid.width; x += 2) {
      const d = dist[y * S.grid.width + x];
      if (d >= 8 && d <= 26) options.push({ x, y });
    }
  }
  if (options.length === 0) return;
  const goal = options[Math.floor(S.rng() * options.length)];
  guard.path = bfsPath(S.grid, Math.floor(guard.x), Math.floor(guard.y), goal.x, goal.y);
  if (guard.path) guard.path.shift();
}

function updateGuard(guard, dt) {
  const playerDist = Math.hypot(S.player.x - guard.x, S.player.y - guard.y);
  const seesPlayer = playerDist < 5.4 &&
    hasLineOfSight(S.grid, guard.x, guard.y, S.player.x, S.player.y);
  if (seesPlayer) {
    if (guard.mode !== 'chase') {
      guard.mode = 'chase';
      guard.repathIn = 0;
      audio.alert();
      showMessage('A guard has spotted you — run!', 1.6);
    }
    guard.loseSightIn = 3;
  } else if (guard.mode === 'chase') {
    guard.loseSightIn -= dt;
    if (guard.loseSightIn <= 0) {
      guard.mode = 'patrol';
      guard.path = null;
    }
  }

  if (guard.mode === 'chase') {
    guard.repathIn -= dt;
    if (guard.repathIn <= 0) {
      guard.repathIn = 0.35;
      guard.path = bfsPath(
        S.grid, Math.floor(guard.x), Math.floor(guard.y),
        Math.floor(S.player.x), Math.floor(S.player.y));
      if (guard.path) guard.path.shift();
    }
    followPath(guard, dt, 2.5 + S.level * 0.07);
  } else {
    if (!guard.path || guard.path.length === 0) guardPatrolTarget(guard);
    followPath(guard, dt, 1.5 + S.level * 0.06);
  }

  if (playerDist < 0.55 && S.player.invuln <= 0 && S.mode === 'playing') {
    onCaught();
  }
}

function onCaught() {
  S.lives -= 1;
  S.score = Math.max(0, S.score - 200);
  S.flash = 0.5;
  audio.caught();
  if (S.lives <= 0) {
    S.mode = 'gameover';
    audio.gameOver();
    showGameOver();
    return;
  }
  showMessage(`Caught! ${S.lives} ${S.lives === 1 ? 'life' : 'lives'} left — back to the entrance.`, 2.8);
  S.player.x = 1.5;
  S.player.y = 1.5;
  S.player.invuln = 2.2;
  S.path = null;
  for (const guard of S.guards) {
    guard.x = guard.homeX + 0.5;
    guard.y = guard.homeY + 0.5;
    guard.mode = 'patrol';
    guard.path = null;
  }
  markExplored();
}

function onLevelComplete() {
  const timeBonus = Math.max(0, Math.round((S.config.par - S.levelTime) * 10));
  const clearBonus = 500;
  S.score += clearBonus + timeBonus;
  S.totalSteps += S.steps;
  S.mode = 'complete';
  S.path = null;
  audio.levelClear();
  const isFinale = S.level === LEVELS.length;
  overlayTitle.textContent = isFinale ? 'You escaped the Lantern Maze!' : `Level ${S.level} clear!`;
  overlayText.innerHTML =
    `<div class="statRow"><span>Level time</span><b>${formatTime(S.levelTime)} (par ${formatTime(S.config.par)})</b></div>` +
    `<div class="statRow"><span>Steps this level</span><b>${S.steps}</b></div>` +
    `<div class="statRow"><span>Clear bonus</span><b>+${clearBonus}</b></div>` +
    `<div class="statRow"><span>Time bonus</span><b>+${timeBonus}</b></div>` +
    `<div class="statRow"><span>Total score</span><b>${S.score}</b></div>` +
    `<div class="statRow"><span>Lives left</span><b>${'♥'.repeat(S.lives)}</b></div>` +
    (isFinale
      ? '<p>Five mazes escaped. Keep going into endless, larger mazes — or start a fresh run.</p>'
      : `<p>Level ${S.level + 1} is bigger, darker and better guarded.</p>`);
  setOverlayButtons([
    { label: isFinale ? 'Endless mazes →' : `Level ${S.level + 1} →`, action: () => startLevel(S.level + 1) },
    { label: 'New run', secondary: true, action: () => newRun() },
  ]);
  overlay.classList.remove('hidden');
}

function checkPickupsAndExit() {
  for (const key of S.keys) {
    if (key.taken) continue;
    if (Math.hypot(S.player.x - (key.x + 0.5), S.player.y - (key.y + 0.5)) < 0.62) {
      key.taken = true;
      S.score += 150;
      audio.pickupKey();
      const held = S.keys.filter((k) => k.taken).length;
      if (held === S.keys.length) {
        S.doorOpen = true;
        audio.unlock();
        showMessage('All keys found — the EXIT door is open!', 3.2);
      } else {
        showMessage(`Key ${held} of ${S.keys.length} — keep exploring!`, 2.4);
      }
      updateObjective();
    }
  }
  for (const oil of S.oils) {
    if (oil.taken) continue;
    if (Math.hypot(S.player.x - (oil.x + 0.5), S.player.y - (oil.y + 0.5)) < 0.62) {
      oil.taken = true;
      S.oil = Math.min(100, S.oil + 38);
      S.score += 25;
      audio.pickupOil();
      showMessage('Lantern refilled — your light reaches further.', 2.2);
    }
  }
  const atExit = Math.hypot(S.player.x - (S.exit.x + 0.5), S.player.y - (S.exit.y + 0.5)) < 0.55;
  if (atExit && S.doorOpen) {
    onLevelComplete();
  } else if (atExit && !S.doorOpen && S.levelTime - S.lockedHintAt > 2.5) {
    S.lockedHintAt = S.levelTime;
    audio.locked();
    const missing = S.keys.filter((k) => !k.taken).length;
    showMessage(`Locked! You still need ${missing} key${missing > 1 ? 's' : ''}.`, 2.4);
  }
}

function update(dt) {
  if (S.mode !== 'playing' || S.demoFreeze) return;
  S.levelTime += dt;
  S.totalTime += dt;
  S.oil = Math.max(0, S.oil - (100 / (S.config.par * 1.7)) * dt);
  if (S.player.invuln > 0) S.player.invuln -= dt;
  if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 0.9);

  const { dx, dy } = keyboardDirection();
  if (dx !== 0 || dy !== 0) {
    S.path = null;
    movePlayer(dx, dy, dt);
  } else if (S.path && S.path.length > 0) {
    const beforeX = S.player.x;
    const beforeY = S.player.y;
    const done = followPath(S.player, dt, S.oil > 0 ? 3.45 : 2.9);
    S.player.moving = !done;
    if (Math.hypot(S.player.x - beforeX, S.player.y - beforeY) > 0) {
      S.player.faceX = Math.sign(S.player.x - beforeX) || S.player.faceX;
      S.player.faceY = Math.sign(S.player.y - beforeY) || 0;
      if (S.player.x !== beforeX) S.player.faceY = 0;
    }
    if (done) S.path = null;
  } else {
    S.player.moving = false;
  }

  const tileX = Math.floor(S.player.x);
  const tileY = Math.floor(S.player.y);
  if (tileX !== S.lastTileX || tileY !== S.lastTileY) {
    S.lastTileX = tileX;
    S.lastTileY = tileY;
    S.steps += 1;
    if (S.player.moving && S.steps % 2 === 0) audio.step();
  }

  for (const guard of S.guards) {
    if (S.mode !== 'playing') break;
    updateGuard(guard, dt);
  }
  if (S.mode === 'playing') {
    checkPickupsAndExit();
    markExplored();
  }
}

function updateHud() {
  hud.level.textContent = S.level <= LEVELS.length ? `${S.level} / ${LEVELS.length}` : `${S.level} ∞`;
  hud.time.textContent = formatTime(S.levelTime);
  hud.score.textContent = String(S.score);
  hud.steps.textContent = String(S.steps);
  hud.keys.textContent = `${S.keys.filter((k) => k.taken).length} / ${S.keys.length}`;
  hud.lives.textContent = '♥'.repeat(Math.max(0, S.lives)) || '—';
  hud.oilFill.style.width = `${Math.round(S.oil)}%`;
  hud.oilFill.style.background = S.oil < 25
    ? 'linear-gradient(90deg,#dc2626,#f97316)'
    : 'linear-gradient(90deg,#f59e0b,#ffd76a)';
  if (performance.now() > S.messageUntil) messageEl.classList.remove('show');
}

function setOverlayButtons(buttons) {
  overlayButtons.innerHTML = '';
  for (const button of buttons) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = button.label;
    if (button.secondary) el.className = 'secondary';
    el.addEventListener('click', () => {
      audio.ensure();
      audio.uiClick();
      button.action();
    });
    overlayButtons.appendChild(el);
  }
}

function showMenu() {
  S.mode = 'menu';
  overlayTitle.textContent = 'Lantern Maze';
  overlayText.innerHTML =
    '<p>Night has fallen on the old stone maze. With only a lantern, ' +
    'find every <b>golden key</b>, slip past the <b>red guards</b>, and escape ' +
    'through the <b>EXIT door</b> — across 5 mazes that grow larger and darker.</p>' +
    '<ul class="howto">' +
    '<li>Move with <b>WASD / arrow keys</b>, or <b>click</b> a corridor to walk there.</li>' +
    '<li>Your lantern burns oil: light shrinks as it empties. Teal flasks refill it.</li>' +
    '<li>Guards patrol, then chase when they see you. Being caught costs a life and 200 points.</li>' +
    '<li>The map fills in as you explore. Faster escapes earn bigger time bonuses.</li>' +
    '</ul>';
  setOverlayButtons([{ label: '▶ Start level 1', action: () => newRun() }]);
  overlay.classList.remove('hidden');
}

function showPause() {
  overlayTitle.textContent = 'Paused';
  overlayText.innerHTML =
    `<div class="statRow"><span>Level</span><b>${S.level}</b></div>` +
    `<div class="statRow"><span>Time</span><b>${formatTime(S.levelTime)}</b></div>` +
    `<div class="statRow"><span>Score</span><b>${S.score}</b></div>` +
    '<p>Take a breath. The guards are frozen too.</p>';
  setOverlayButtons([
    { label: 'Resume', action: () => resumeGame() },
    { label: 'Restart level', secondary: true, action: () => restartLevel() },
  ]);
  overlay.classList.remove('hidden');
}

function showGameOver() {
  overlayTitle.textContent = 'The lantern goes out…';
  overlayText.innerHTML =
    `<div class="statRow"><span>Reached level</span><b>${S.level}</b></div>` +
    `<div class="statRow"><span>Total time</span><b>${formatTime(S.totalTime)}</b></div>` +
    `<div class="statRow"><span>Final score</span><b>${S.score}</b></div>` +
    '<p>The guards caught you three times. The maze keeps its secrets — this time.</p>';
  setOverlayButtons([{ label: 'Try again', action: () => newRun() }]);
  overlay.classList.remove('hidden');
}

function startLevel(level) {
  setupLevel(level);
  S.mode = 'playing';
  overlay.classList.add('hidden');
  showMessage(
    `Level ${level}: find ${S.keys.length} key${S.keys.length > 1 ? 's' : ''}, then reach the EXIT door.`,
    3);
}

function newRun() {
  S.score = 0;
  S.lives = 3;
  S.totalTime = 0;
  S.totalSteps = 0;
  startLevel(1);
}

function restartLevel() {
  S.score = S.levelStartScore;
  startLevel(S.level);
}

function resumeGame() {
  if (S.mode !== 'paused') return;
  S.mode = 'playing';
  overlay.classList.add('hidden');
}

function togglePause() {
  if (S.mode === 'playing') {
    S.mode = 'paused';
    showPause();
  } else if (S.mode === 'paused') {
    resumeGame();
  }
}

// Mouse: click a corridor and the player pathfinds there; the dotted route
// is drawn on the maze. Clicking a wall snaps to the nearest open tile.
canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  if (S.mode !== 'playing') return;
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
  let tx = Math.floor(px / S.tile);
  let ty = Math.floor(py / S.tile);
  if (!isFloor(S.grid, tx, ty)) {
    let best = null;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (isFloor(S.grid, tx + ox, ty + oy)) {
          const d = Math.hypot(ox, oy);
          if (!best || d < best.d) best = { x: tx + ox, y: ty + oy, d };
        }
      }
    }
    if (!best) return;
    tx = best.x;
    ty = best.y;
  }
  const path = bfsPath(
    S.grid, Math.floor(S.player.x), Math.floor(S.player.y), tx, ty);
  if (path && path.length > 1) {
    path.shift();
    S.path = path;
    audio.uiClick();
  }
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) {
    event.preventDefault();
  }
  audio.ensure();
  heldKeys.add(key);
  if (key === 'enter') {
    if (S.mode === 'menu' || S.mode === 'gameover') newRun();
    else if (S.mode === 'complete') startLevel(S.level + 1);
    else if (S.mode === 'paused') resumeGame();
  } else if (key === 'p' || key === 'escape') {
    togglePause();
  } else if (key === 'r' && (S.mode === 'playing' || S.mode === 'paused')) {
    restartLevel();
  } else if (key === 'm') {
    toggleMute();
  }
});
window.addEventListener('keyup', (event) => heldKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => heldKeys.clear());

const btnMute = document.getElementById('btnMute');
function toggleMute() {
  audio.setMuted(!audio.muted);
  btnMute.textContent = audio.muted ? 'Sound: off' : 'Sound: on';
}
document.getElementById('btnPause').addEventListener('click', () => { audio.ensure(); togglePause(); });
document.getElementById('btnRestart').addEventListener('click', () => {
  audio.ensure();
  if (S.mode === 'playing' || S.mode === 'paused') restartLevel();
});
btnMute.addEventListener('click', () => { audio.ensure(); toggleMute(); });

// Demo scenes (?demo=play|key|win) pose the real game in a representative
// state — used by the maker to take honest screenshots of actual renders.
function applyDemoScene(name) {
  S.demoFreeze = true;
  if (name === 'play') {
    S.score = 300;
    startLevel(2);
    const far = farCellCentres(S.grid, 1, 1);
    const spot = far[Math.floor(far.length * 0.55)];
    S.player.x = spot.x + 0.5;
    S.player.y = spot.y + 0.5;
    S.player.faceX = 1;
    S.player.faceY = 0;
    S.levelTime = 37;
    S.steps = 128;
    S.oil = 72;
    S.score = 450;
    const route = bfsPath(S.grid, 1, 1, spot.x, spot.y) || [];
    for (const cell of route) {
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const tx = cell.x + ox;
          const ty = cell.y + oy;
          if (tx >= 0 && ty >= 0 && tx < S.grid.width && ty < S.grid.height) {
            S.explored[ty * S.grid.width + tx] = 1;
          }
        }
      }
    }
    const near = bfsDistances(S.grid, spot.x, spot.y);
    let guardSpot = null;
    for (let y = 1; y < S.grid.height && !guardSpot; y += 2) {
      for (let x = 1; x < S.grid.width; x += 2) {
        if (near[y * S.grid.width + x] === 4 &&
            hasLineOfSight(S.grid, spot.x + 0.5, spot.y + 0.5, x + 0.5, y + 0.5)) {
          guardSpot = { x, y };
          break;
        }
      }
    }
    if (guardSpot && S.guards[0]) {
      S.guards[0].x = guardSpot.x + 0.5;
      S.guards[0].y = guardSpot.y + 0.5;
      S.guards[0].mode = 'chase';
      S.guards[0].faceX = Math.sign(S.player.x - S.guards[0].x) || 1;
      S.guards[0].faceY = 0;
    }
    const keyRoute = S.keys[0]
      ? bfsPath(S.grid, spot.x, spot.y, S.keys[0].x, S.keys[0].y)
      : null;
    if (keyRoute && keyRoute.length > 2) S.path = keyRoute.slice(1, 11);
    markExplored();
    showMessage('A guard has spotted you — run!', 9999);
  } else if (name === 'key') {
    S.score = 900;
    startLevel(3);
    for (const key of S.keys) key.taken = true;
    S.doorOpen = true;
    const route = bfsPath(S.grid, 1, 1, S.exit.x, S.exit.y) || [];
    const approach = route[Math.max(0, route.length - 3)] || { x: S.exit.x, y: S.exit.y };
    S.player.x = approach.x + 0.5;
    S.player.y = approach.y + 0.5;
    S.player.faceX = Math.sign(S.exit.x - approach.x) || 1;
    S.player.faceY = Math.sign(S.exit.y - approach.y);
    if (S.player.faceX !== 0) S.player.faceY = 0;
    S.levelTime = 84;
    S.steps = 231;
    S.oil = 58;
    S.score = 1250;
    for (const cell of route) {
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const tx = cell.x + ox;
          const ty = cell.y + oy;
          if (tx >= 0 && ty >= 0 && tx < S.grid.width && ty < S.grid.height) {
            S.explored[ty * S.grid.width + tx] = 1;
          }
        }
      }
    }
    markExplored();
    updateObjective();
    showMessage('All keys found — the EXIT door is open!', 9999);
  } else if (name === 'win') {
    S.score = 450;
    startLevel(1);
    for (const key of S.keys) key.taken = true;
    S.doorOpen = true;
    S.player.x = S.exit.x + 0.5;
    S.player.y = S.exit.y + 0.5;
    S.levelTime = 52;
    S.steps = 164;
    S.oil = 64;
    const route = bfsPath(S.grid, 1, 1, S.exit.x, S.exit.y) || [];
    for (const cell of route) {
      for (let oy = -3; oy <= 3; oy++) {
        for (let ox = -3; ox <= 3; ox++) {
          const tx = cell.x + ox;
          const ty = cell.y + oy;
          if (tx >= 0 && ty >= 0 && tx < S.grid.width && ty < S.grid.height) {
            S.explored[ty * S.grid.width + tx] = 1;
          }
        }
      }
    }
    markExplored();
    updateObjective();
    onLevelComplete();
  }
}

setupLevel(1);
const demo = params.get('demo');
if (demo) {
  applyDemoScene(demo);
} else {
  showMenu();
}

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  update(dt);
  drawScene(ctx, S, now);
  drawMinimap(minimapCtx, S, minimap.width, minimap.height);
  updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
