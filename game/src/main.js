// Lantern Labyrinth — game logic and wiring.
//
// Find the brass key hidden in a dead end, then escape through the glowing
// EXIT gate. Five themed levels of growing mazes, a timer and move counter,
// gems to collect, three hints per maze, an explorer's map that fills in as
// you go, and a star rating for fast, efficient escapes. Move with the arrow
// keys / WASD, click any cell to walk there, or use the on-screen pad.

import { canStep, cellKey, generateMaze, solvePath } from './maze.js';
import { THEMES, drawMaze, drawMinimap } from './render.js';
import { isMuted, playBump, playGem, playKey, playLocked, playStep, playWin, setMuted, unlockAudio } from './audio.js';
import { stageShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const mazeCanvas = $('maze');
const minimapCanvas = $('minimap');
const mazeCtx = mazeCanvas.getContext('2d');
const minimapCtx = minimapCanvas.getContext('2d');

const STEP_MS = 130; // one cell of animated walking
const REVEAL_RADIUS = 2; // cells around the keeper added to the map

const state = {
  level: 0,
  theme: THEMES[0],
  maze: null,
  seed: 1,
  player: { x: 0, y: 0 },
  displayX: 0,
  displayY: 0,
  facing: { dx: 1, dy: 0 },
  hasKey: false,
  gemsTaken: 0,
  moves: 0,
  hintsLeft: 3,
  hintPath: null,
  hintUntil: 0,
  explored: new Set(),
  trail: [],
  particles: [],
  queue: [], // pending steps from click-to-walk
  animating: null, // { fromX, fromY, toX, toY, startedAt }
  startedAt: null, // clock start (performance.now), null until first move
  elapsedMs: 0,
  won: false,
  playing: false,
};

function formatTime(ms) {
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return minutes + ':' + seconds.toFixed(1).padStart(4, '0');
}

function bestKey(level) {
  return 'lantern-labyrinth-best-' + level;
}

function readBest(level) {
  try {
    const value = Number(localStorage.getItem(bestKey(level)));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeBest(level, ms) {
  try {
    localStorage.setItem(bestKey(level), String(Math.round(ms)));
  } catch {
    // Private browsing: best times simply do not persist.
  }
}

let messageTimer = null;
function showMessage(text, sticky = false) {
  const el = $('message');
  el.textContent = text;
  el.classList.add('show');
  $('status').textContent = text;
  clearTimeout(messageTimer);
  if (!sticky) messageTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/** Reveal the cells around (x, y) on the explorer's map. */
function revealAround(x, y) {
  for (let dy = -REVEAL_RADIUS; dy <= REVEAL_RADIUS; dy += 1) {
    for (let dx = -REVEAL_RADIUS; dx <= REVEAL_RADIUS; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < state.maze.cols && ny < state.maze.rows) {
        state.explored.add(cellKey(nx, ny));
      }
    }
  }
}

function burst(gridX, gridY, colours) {
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 0.012 + Math.random() * 0.03;
    state.particles.push({
      px: gridX + 0.5,
      py: gridY + 0.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.012,
      life: 1,
      colour: colours[i % colours.length],
    });
  }
}

/** Start a fresh maze on `level` (0-based) grown from `seed`. */
function newGame(level, seed) {
  state.level = Math.max(0, Math.min(THEMES.length - 1, level));
  state.theme = THEMES[state.level];
  state.seed = seed ?? Math.floor(Math.random() * 1e9);
  const size = state.theme.size;
  state.maze = generateMaze(size, size, state.seed);
  state.player = { x: state.maze.start.x, y: state.maze.start.y };
  state.displayX = state.player.x;
  state.displayY = state.player.y;
  state.facing = { dx: 1, dy: 0 };
  state.hasKey = false;
  state.gemsTaken = 0;
  state.moves = 0;
  state.hintsLeft = 3;
  state.hintPath = null;
  state.explored = new Set();
  state.trail = [{ x: state.player.x, y: state.player.y }];
  state.particles = [];
  state.queue = [];
  state.animating = null;
  state.startedAt = null;
  state.elapsedMs = 0;
  state.won = false;
  state.playing = true;
  revealAround(state.player.x, state.player.y);
  $('win-screen').hidden = true;
  updateHud();
  updateLevelButtons();
}

/** One logical step into cell (x, y): pickups, trail, map, win check. */
function arriveAt(x, y) {
  state.player = { x, y };
  state.displayX = x;
  state.displayY = y;
  state.moves += 1;
  if (state.startedAt === null) state.startedAt = performance.now() - state.elapsedMs;
  state.trail.push({ x, y });
  if (state.trail.length > 900) state.trail.shift();
  revealAround(x, y);

  const maze = state.maze;
  for (const gem of maze.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      state.gemsTaken += 1;
      playGem();
      burst(x, y, ['#39c6e8', '#b8f6ff', '#ffffff']);
      showMessage('💎 Gem collected! ' + state.gemsTaken + ' of ' + maze.gems.length);
    }
  }
  if (!state.hasKey && maze.key.x === x && maze.key.y === y) {
    state.hasKey = true;
    playKey();
    burst(x, y, ['#ffcf6e', '#ffe9a8', '#ffffff']);
    showMessage('🗝️ You found the brass key! The EXIT gate is open ⭐');
  }
  if (maze.exit.x === x && maze.exit.y === y) {
    if (state.hasKey) {
      winGame();
    } else {
      playLocked();
      showMessage('🔒 The gate is locked — find the brass key 🗝️ first!');
      state.queue = [];
    }
  }
  updateHud();
}

/** Escape! Stop the clock, rate the run, show the win screen. */
function winGame() {
  if (state.won) return;
  state.won = true;
  state.playing = false;
  state.queue = [];
  if (state.startedAt !== null) state.elapsedMs = performance.now() - state.startedAt;
  state.startedAt = null;
  playWin();
  burst(state.maze.exit.x, state.maze.exit.y, ['#7ef0b2', '#ffcf6e', '#39c6e8', '#ffffff']);
  finishWin();
}

/** Fill and show the win overlay from the current run's numbers. */
function finishWin() {
  state.won = true;
  state.playing = false;
  const par = state.maze.solutionLength;
  const efficiency = par > 0 ? par / Math.max(1, state.moves) : 1;
  let stars = 1;
  if (efficiency > 0.55) stars = 2;
  if (efficiency > 0.8 && state.gemsTaken >= 3) stars = 3;
  $('win-stars').innerHTML =
    '★'.repeat(stars) + '<span class="dim">' + '★'.repeat(3 - stars) + '</span>';
  $('win-title').textContent =
    state.level === THEMES.length - 1 ? '🏆 Grand escape!' : 'You escaped level ' + (state.level + 1) + '!';
  $('win-time').textContent = formatTime(state.elapsedMs);
  $('win-moves').textContent = String(state.moves);
  $('win-gems').textContent = state.gemsTaken + '/' + state.maze.gems.length;
  const previousBest = readBest(state.level);
  const isBest = previousBest === null || state.elapsedMs < previousBest;
  if (isBest && state.elapsedMs > 0) writeBest(state.level, state.elapsedMs);
  $('win-best').textContent = formatTime(isBest ? state.elapsedMs : previousBest);
  $('win-note').textContent =
    (isBest ? '🎉 New best time for this level! ' : '') +
    'Shortest possible route: ' + par + ' moves. ' +
    (stars === 3 ? 'A flawless lantern run!' : 'Collect more gems and wander less for more stars.');
  $('next-button').textContent =
    state.level === THEMES.length - 1 ? '↻ Play level 1 again' : 'Next level →';
  $('win-screen').hidden = false;
  updateHud();
}

/** Try to walk one cell in direction (dx, dy), animating the step. */
function tryStep(dx, dy) {
  if (!state.playing || state.won || state.animating) return false;
  state.facing = { dx, dy };
  const { x, y } = state.player;
  if (!canStep(state.maze, x, y, dx, dy)) {
    playBump();
    return false;
  }
  state.animating = { fromX: x, fromY: y, toX: x + dx, toY: y + dy, startedAt: performance.now() };
  playStep();
  return true;
}

/** Click-to-walk: queue the shortest path to the clicked cell. */
function walkTo(x, y) {
  if (!state.playing || state.won) return;
  const path = solvePath(state.maze, state.player, { x, y });
  if (!path || path.length < 2) return;
  state.queue = path.slice(1);
}

/** Spend a hint: draw the golden thread to the key (or the exit). */
function showHint() {
  if (!state.playing || state.won) return;
  if (state.hintsLeft <= 0) {
    showMessage('💡 No hints left in this maze — trust your map!');
    return;
  }
  const goal = state.hasKey ? state.maze.exit : state.maze.key;
  state.hintPath = solvePath(state.maze, state.player, goal);
  state.hintUntil = performance.now() + 4000;
  state.hintsLeft -= 1;
  showMessage(state.hasKey ? '💡 Follow the golden thread to the EXIT ⭐' : '💡 Follow the golden thread to the brass key 🗝️');
  updateHud();
}

function updateHud() {
  $('hud-level').textContent = String(state.level + 1);
  $('hud-moves').textContent = String(state.moves);
  $('hud-gems').textContent = '💎 ' + state.gemsTaken + '/' + (state.maze ? state.maze.gems.length : 5);
  $('hud-key').textContent = state.hasKey ? '🗝️' : '—';
  $('hud-time').textContent = formatTime(state.elapsedMs);
  $('hint-button').textContent = '💡 Hint (' + state.hintsLeft + ')';
  const total = state.maze ? state.maze.cols * state.maze.rows : 1;
  const percent = Math.round((state.explored.size / total) * 100);
  $('explored-fill').style.width = percent + '%';
  $('explored-text').textContent = 'Explored ' + percent + '% of the maze';
}

function updateLevelButtons() {
  const holder = $('level-buttons');
  holder.innerHTML = '';
  THEMES.forEach((theme, index) => {
    const button = document.createElement('button');
    button.textContent = String(index + 1);
    button.title = theme.name + ' (' + theme.size + '×' + theme.size + ')';
    if (index === state.level) button.classList.add('active');
    button.addEventListener('click', () => {
      unlockAudio();
      showTitle(false);
      newGame(index);
      showMessage('🌿 Level ' + (index + 1) + ': ' + theme.name + ' — find the key 🗝️');
    });
    holder.appendChild(button);
  });
  $('level-name').textContent =
    'Level ' + (state.level + 1) + ' · ' + state.theme.name + ' · ' +
    state.theme.size + '×' + state.theme.size + ' maze' +
    (readBest(state.level) ? ' · best ' + formatTime(readBest(state.level)) : '');
}

function showTitle(visible) {
  $('title-screen').hidden = !visible;
  if (visible) state.playing = false;
  else if (!state.won) state.playing = true;
}

/** Main loop: advance animation, clock and particles; draw both canvases. */
function frame(now) {
  if (state.animating) {
    const anim = state.animating;
    const t = Math.min(1, (now - anim.startedAt) / STEP_MS);
    state.displayX = anim.fromX + (anim.toX - anim.fromX) * t;
    state.displayY = anim.fromY + (anim.toY - anim.fromY) * t;
    if (t >= 1) {
      state.animating = null;
      arriveAt(anim.toX, anim.toY);
    }
  } else if (state.queue.length > 0 && state.playing && !state.won) {
    const next = state.queue.shift();
    if (!tryStep(next.x - state.player.x, next.y - state.player.y)) state.queue = [];
  }

  if (state.startedAt !== null && !state.won) {
    state.elapsedMs = performance.now() - state.startedAt;
    $('hud-time').textContent = formatTime(state.elapsedMs);
  }
  if (state.hintPath && now > state.hintUntil) state.hintPath = null;

  for (const particle of state.particles) {
    particle.px += particle.vx;
    particle.py += particle.vy;
    particle.vy += 0.0009;
    particle.life -= 0.016;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  drawMaze(mazeCtx, mazeCanvas.width, state, now);
  drawMinimap(minimapCtx, minimapCanvas.width, state);
  requestAnimationFrame(frame);
}

// ---- Input ---------------------------------------------------------------

const KEY_DIRECTIONS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

window.addEventListener('keydown', (event) => {
  unlockAudio();
  if (!$('title-screen').hidden && (event.code === 'Enter' || event.code === 'Space')) {
    showTitle(false);
    showMessage('🏮 Find the brass key 🗝️, then reach the EXIT ⭐');
    event.preventDefault();
    return;
  }
  const direction = KEY_DIRECTIONS[event.code];
  if (direction) {
    state.queue = [];
    tryStep(direction[0], direction[1]);
    event.preventDefault();
    return;
  }
  if (event.code === 'KeyH') showHint();
  else if (event.code === 'KeyR') { newGame(state.level, state.seed); showMessage('↻ Maze restarted — clock reset'); }
  else if (event.code === 'KeyN') { newGame(state.level); showMessage('🌿 A fresh maze has grown'); }
  else if (event.code === 'KeyM') toggleSound();
  else if (/^Digit[1-5]$/.test(event.code)) {
    showTitle(false);
    newGame(Number(event.code.slice(5)) - 1);
  }
});

mazeCanvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  if (!$('title-screen').hidden) return;
  const rect = mazeCanvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * state.maze.cols);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * state.maze.rows);
  if (x >= 0 && y >= 0 && x < state.maze.cols && y < state.maze.rows) walkTo(x, y);
});

document.querySelectorAll('#dpad button').forEach((button) => {
  button.addEventListener('click', () => {
    unlockAudio();
    const [dx, dy] = button.dataset.dir.split(',').map(Number);
    state.queue = [];
    tryStep(dx, dy);
  });
});

function toggleSound() {
  setMuted(!isMuted());
  $('sound-button').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
}

$('play-button').addEventListener('click', () => {
  unlockAudio();
  showTitle(false);
  showMessage('🏮 Find the brass key 🗝️, then reach the EXIT ⭐');
});
$('next-button').addEventListener('click', () => {
  unlockAudio();
  newGame(state.level === THEMES.length - 1 ? 0 : state.level + 1);
  showMessage('🌿 Level ' + (state.level + 1) + ': ' + state.theme.name);
});
$('again-button').addEventListener('click', () => {
  unlockAudio();
  newGame(state.level);
  showMessage('🌿 A fresh maze has grown — good luck!');
});
$('new-button').addEventListener('click', () => {
  unlockAudio();
  showTitle(false);
  newGame(state.level);
  showMessage('🌿 A fresh maze has grown');
});
$('hint-button').addEventListener('click', () => {
  unlockAudio();
  showTitle(false);
  showHint();
});
$('sound-button').addEventListener('click', () => {
  unlockAudio();
  toggleSound();
});

// ---- Boot ----------------------------------------------------------------
// Screenshot scenes (?shot=play|hard|win|start&seed=N) stage a real run;
// otherwise the title screen opens over a fresh level-1 maze.
const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed'));
const game = {
  state,
  newGame,
  showTitle,
  showHint,
  finishWin,
  teleportStep(x, y) {
    state.facing = { dx: Math.sign(x - state.player.x), dy: Math.sign(y - state.player.y) };
    arriveAt(x, y);
  },
  setClock(seconds) {
    state.elapsedMs = seconds * 1000;
    state.startedAt = state.won ? null : performance.now() - state.elapsedMs;
    updateHud();
  },
};

if (params.has('shot')) {
  stageShot(params.get('shot'), game, seedParam > 0 ? seedParam : 7);
} else {
  newGame(0, seedParam > 0 ? seedParam : undefined);
  showTitle(true);
}
requestAnimationFrame(frame);
