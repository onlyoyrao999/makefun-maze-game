// Canvas rendering for Lantern Labyrinth: the hedge maze itself (floor tiles,
// leafy walls, the glowing exit gate, brass key, gems, the lantern keeper and
// their dotted trail) and the explorer's minimap that fills in as cells are
// discovered. Five levels, five garden themes.

import { cellKey } from './maze.js';

/** Per-level garden themes: floor, hedge and accent colours. */
export const THEMES = [
  { name: 'Emerald Hedge', size: 13, floorA: '#2e5d43', floorB: '#28523b', wall: '#173d29', wallTop: '#3f8f5f', accent: '#ffcf6e', path: '#d9c58f' },
  { name: 'Twilight Garden', size: 17, floorA: '#3d4a6b', floorB: '#354260', wall: '#232c47', wallTop: '#5a6fa8', accent: '#ffb3d9', path: '#cfd6f2' },
  { name: 'Autumn Thicket', size: 21, floorA: '#6b4630', floorB: '#5f3e2a', wall: '#40261a', wallTop: '#b06a35', accent: '#ffd97e', path: '#eed9ae' },
  { name: 'Frostwood', size: 25, floorA: '#39586b', floorB: '#314e60', wall: '#1d3547', wallTop: '#7fb6cc', accent: '#b8f1ff', path: '#e4f4fa' },
  { name: 'Violet Crypt', size: 29, floorA: '#4a3866', floorB: '#41305a', wall: '#2b1f42', wallTop: '#7d5fb0', accent: '#7ef0b2', path: '#e2d4f7' },
];

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/** Deterministic 0..1 hash of a cell, for stable decorative speckles. */
function cellHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Draw the whole maze scene into `ctx` (a square canvas of `size` pixels). */
export function drawMaze(ctx, size, state, now) {
  const { maze, theme } = state;
  const cell = size / maze.cols;
  const centre = (x, y) => ({ px: (x + 0.5) * cell, py: (y + 0.5) * cell });

  // Floor: chequered garden tiles with a few speckles and flowers.
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.fillRect(x * cell, y * cell, cell + 1, cell + 1);
      if (cellHash(x, y, 1) > 0.93) {
        ctx.fillStyle = theme.accent + '55';
        const fx = (x + 0.2 + cellHash(x, y, 2) * 0.6) * cell;
        const fy = (y + 0.2 + cellHash(x, y, 3) * 0.6) * cell;
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(2, cell * 0.05), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Start clearing.
  const startC = centre(maze.start.x, maze.start.y);
  ctx.fillStyle = '#ffffff22';
  ctx.beginPath();
  ctx.arc(startC.px, startC.py, cell * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `800 ${Math.max(11, cell * 0.27)}px "Segoe UI", system-ui, sans-serif`;
  const startLabel = '▶ START';
  const labelW = ctx.measureText(startLabel).width + cell * 0.34;
  ctx.fillStyle = '#0c2b1acc';
  roundedRect(ctx, cell * 0.08, cell * 0.62, labelW, Math.max(16, cell * 0.4), 7);
  ctx.fill();
  ctx.fillStyle = '#d9ffe8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(startLabel, cell * 0.08 + labelW / 2, cell * 0.62 + Math.max(16, cell * 0.4) / 2 + 1);

  // The worn path of where the keeper has walked: a soft connected trail.
  if (state.trail.length > 1) {
    ctx.strokeStyle = theme.path + '59';
    ctx.lineWidth = Math.max(3, cell * 0.2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    state.trail.forEach((step, index) => {
      const c = centre(step.x, step.y);
      if (index === 0) ctx.moveTo(c.px, c.py);
      else ctx.lineTo(c.px, c.py);
    });
    ctx.stroke();
  }

  // Hint path: a dashed golden thread toward the current goal.
  if (state.hintPath && state.hintPath.length > 1) {
    ctx.strokeStyle = '#ffcf6e';
    ctx.lineWidth = Math.max(3, cell * 0.11);
    ctx.setLineDash([cell * 0.22, cell * 0.16]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    state.hintPath.forEach((step, index) => {
      const c = centre(step.x, step.y);
      if (index === 0) ctx.moveTo(c.px, c.py);
      else ctx.lineTo(c.px, c.py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Gems: bobbing faceted diamonds.
  for (const gem of maze.gems) {
    if (gem.taken) continue;
    const c = centre(gem.x, gem.y);
    const bob = Math.sin(now / 420 + gem.x * 1.7 + gem.y) * cell * 0.05;
    drawGem(ctx, c.px, c.py + bob, cell * 0.3);
  }

  // The brass key, gently turning, with a halo so it reads at a glance.
  if (!state.hasKey) {
    const c = centre(maze.key.x, maze.key.y);
    const pulse = 0.5 + Math.sin(now / 380) * 0.14;
    const halo = ctx.createRadialGradient(c.px, c.py, 2, c.px, c.py, cell * pulse);
    halo.addColorStop(0, '#ffcf6e66');
    halo.addColorStop(1, '#ffcf6e00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(c.px, c.py, cell * pulse, 0, Math.PI * 2);
    ctx.fill();
    drawKey(ctx, c.px, c.py, cell * 0.34, Math.sin(now / 600) * 0.35);
  }

  // Hedge walls: thick leafy segments with a lighter top edge and leaf dots.
  const wallWidth = Math.max(5, cell * 0.2);
  ctx.lineCap = 'round';
  const segments = [];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const walls = maze.cells[y][x].walls;
      if (walls[0]) segments.push([x * cell, y * cell, (x + 1) * cell, y * cell]);
      if (walls[3]) segments.push([x * cell, y * cell, x * cell, (y + 1) * cell]);
      if (y === maze.rows - 1 && walls[2]) segments.push([x * cell, (y + 1) * cell, (x + 1) * cell, (y + 1) * cell]);
      if (x === maze.cols - 1 && walls[1]) segments.push([(x + 1) * cell, y * cell, (x + 1) * cell, (y + 1) * cell]);
    }
  }
  for (const pass of [
    { colour: theme.wall, width: wallWidth, offset: 0 },
    { colour: theme.wallTop, width: wallWidth * 0.55, offset: -wallWidth * 0.14 },
  ]) {
    ctx.strokeStyle = pass.colour;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      ctx.moveTo(x1, y1 + pass.offset);
      ctx.lineTo(x2, y2 + pass.offset);
    }
    ctx.stroke();
  }
  ctx.fillStyle = theme.wallTop + 'cc';
  for (const [x1, y1, x2, y2] of segments) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (cellHash(Math.round(mx / 7), Math.round(my / 7), 5) > 0.45) {
      ctx.beginPath();
      ctx.arc(mx, my - wallWidth * 0.12, wallWidth * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The exit gate: a glowing portal arch with an EXIT sign and a flag.
  drawExitGate(ctx, maze.exit, cell, state.hasKey, now);

  // Celebration particles.
  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(particle.px * cell, particle.py * cell, Math.max(2, cell * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The lantern keeper, with a warm pool of lantern light.
  drawKeeper(ctx, state.displayX, state.displayY, cell, state.facing, now);
}

/** A faceted cyan gem centred at (px, py) with half-size r. */
function drawGem(ctx, px, py, r) {
  ctx.save();
  ctx.translate(px, py);
  const gradient = ctx.createLinearGradient(0, -r, 0, r);
  gradient.addColorStop(0, '#b8f6ff');
  gradient.addColorStop(0.5, '#39c6e8');
  gradient.addColorStop(1, '#1677a8');
  ctx.fillStyle = gradient;
  ctx.strokeStyle = '#e6fbff';
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.78, -r * 0.18);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.78, -r * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, -r * 0.18);
  ctx.lineTo(r * 0.78, -r * 0.18);
  ctx.moveTo(0, -r);
  ctx.lineTo(0, r);
  ctx.strokeStyle = '#ffffff88';
  ctx.stroke();
  ctx.restore();
}

/** A brass key centred at (px, py), rotated by `angle`. */
function drawKey(ctx, px, py, r, angle) {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle - Math.PI / 4);
  ctx.strokeStyle = '#ffcf6e';
  ctx.fillStyle = '#ffcf6e';
  ctx.lineWidth = r * 0.34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-r * 0.55, 0, r * 0.52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.05, 0);
  ctx.lineTo(r * 1.05, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r * 0.68, 0);
  ctx.lineTo(r * 0.68, r * 0.55);
  ctx.moveTo(r * 1.02, 0);
  ctx.lineTo(r * 1.02, r * 0.72);
  ctx.stroke();
  ctx.restore();
}

/** The glowing exit portal in the exit cell, locked until the key is held. */
function drawExitGate(ctx, exit, cell, unlocked, now) {
  const px = (exit.x + 0.5) * cell;
  const py = (exit.y + 0.5) * cell;
  const glow = unlocked ? '#7ef0b2' : '#ffb35c';
  const pulse = 0.62 + Math.sin(now / 360) * 0.1;
  const halo = ctx.createRadialGradient(px, py, 2, px, py, cell * pulse);
  halo.addColorStop(0, glow + '77');
  halo.addColorStop(1, glow + '00');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, cell * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Stone arch.
  ctx.strokeStyle = '#e8e2cf';
  ctx.lineWidth = Math.max(4, cell * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(px, py + cell * 0.08, cell * 0.34, Math.PI, 0);
  ctx.moveTo(px - cell * 0.34, py + cell * 0.08);
  ctx.lineTo(px - cell * 0.34, py + cell * 0.42);
  ctx.moveTo(px + cell * 0.34, py + cell * 0.08);
  ctx.lineTo(px + cell * 0.34, py + cell * 0.42);
  ctx.stroke();

  // Portal swirl / padlock.
  ctx.fillStyle = glow + '55';
  ctx.beginPath();
  ctx.arc(px, py + cell * 0.1, cell * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `${Math.max(15, cell * 0.42)}px "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unlocked ? '⭐' : '🔒', px, py + cell * 0.12);

  // EXIT sign.
  const signW = cell * 0.92;
  const signH = Math.max(15, cell * 0.34);
  ctx.fillStyle = '#0c2b1a';
  roundedRect(ctx, px - signW / 2, py - cell * 0.52, signW, signH, 6);
  ctx.fill();
  ctx.strokeStyle = glow;
  ctx.lineWidth = 2;
  roundedRect(ctx, px - signW / 2, py - cell * 0.52, signW, signH, 6);
  ctx.stroke();
  ctx.fillStyle = '#d9ffe8';
  ctx.font = `800 ${Math.max(11, cell * 0.26)}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText('EXIT', px, py - cell * 0.52 + signH / 2 + 1);
}

/** The lantern keeper: hooded cloak, face, and a swinging lantern. */
function drawKeeper(ctx, gridX, gridY, cell, facing, now) {
  const px = (gridX + 0.5) * cell;
  const py = (gridY + 0.5) * cell;
  const r = cell * 0.34;

  const light = ctx.createRadialGradient(px, py, 2, px, py, cell * 1.35);
  light.addColorStop(0, '#ffd97e40');
  light.addColorStop(1, '#ffd97e00');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(px, py, cell * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Shadow.
  ctx.fillStyle = '#00000044';
  ctx.beginPath();
  ctx.ellipse(px, py + r * 0.92, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cloak.
  const cloak = ctx.createLinearGradient(px, py - r, px, py + r);
  cloak.addColorStop(0, '#2fa8a0');
  cloak.addColorStop(1, '#17635f');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(px, py - r * 1.05);
  ctx.quadraticCurveTo(px + r * 1.02, py - r * 0.25, px + r * 0.82, py + r * 0.95);
  ctx.quadraticCurveTo(px, py + r * 1.12, px - r * 0.82, py + r * 0.95);
  ctx.quadraticCurveTo(px - r * 1.02, py - r * 0.25, px, py - r * 1.05);
  ctx.fill();
  ctx.strokeStyle = '#0d3f3c';
  ctx.lineWidth = Math.max(2, cell * 0.045);
  ctx.stroke();

  // Hood and face, shifted a little toward the facing direction.
  const faceX = px + facing.dx * r * 0.16;
  const faceY = py - r * 0.34 + facing.dy * r * 0.1;
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(faceX, faceY, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#123f3c';
  ctx.lineWidth = Math.max(3, cell * 0.09);
  ctx.beginPath();
  ctx.arc(faceX, faceY - r * 0.06, r * 0.56, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.fillStyle = '#263238';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(faceX + side * r * 0.2, faceY - r * 0.02, Math.max(1.6, r * 0.075), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#b06a35';
  ctx.lineWidth = Math.max(1.6, cell * 0.035);
  ctx.beginPath();
  ctx.arc(faceX, faceY + r * 0.16, r * 0.2, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();

  // Scarf.
  ctx.strokeStyle = '#ffcf6e';
  ctx.lineWidth = Math.max(3, cell * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px - r * 0.45, py + r * 0.28);
  ctx.quadraticCurveTo(px, py + r * 0.46, px + r * 0.45, py + r * 0.28);
  ctx.stroke();

  // Lantern on a swinging arm.
  const swing = Math.sin(now / 300) * r * 0.12;
  const lanternX = px + r * 1.02 + swing;
  const lanternY = py + r * 0.42;
  ctx.strokeStyle = '#5d4037';
  ctx.lineWidth = Math.max(2, cell * 0.04);
  ctx.beginPath();
  ctx.moveTo(px + r * 0.55, py + r * 0.3);
  ctx.lineTo(lanternX, lanternY - r * 0.34);
  ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lanternX, lanternY, 1, lanternX, lanternY, r * 0.95);
  lampGlow.addColorStop(0, '#ffe9a8cc');
  lampGlow.addColorStop(1, '#ffe9a800');
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(lanternX, lanternY, r * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffdf8a';
  roundedRect(ctx, lanternX - r * 0.24, lanternY - r * 0.34, r * 0.48, r * 0.68, r * 0.14);
  ctx.fill();
  ctx.strokeStyle = '#6d4c1f';
  ctx.lineWidth = Math.max(2, cell * 0.04);
  roundedRect(ctx, lanternX - r * 0.24, lanternY - r * 0.34, r * 0.48, r * 0.68, r * 0.14);
  ctx.stroke();
}

/**
 * Draw the explorer's minimap: unexplored cells stay dark, explored cells
 * show their floor and hedge walls, and the player, key, gems and exit are
 * marked once discovered. The map visibly fills in as the maze is explored.
 */
export function drawMinimap(ctx, size, state) {
  const { maze, theme, explored } = state;
  const cell = size / maze.cols;
  ctx.fillStyle = '#08130d';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!explored.has(cellKey(x, y))) continue;
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.wallTop : theme.floorA;
      ctx.fillRect(x * cell, y * cell, cell + 1, cell + 1);
    }
  }

  // Trail on the map.
  if (state.trail.length > 1) {
    ctx.strokeStyle = theme.path;
    ctx.lineWidth = Math.max(2, cell * 0.3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    state.trail.forEach((step, index) => {
      const px = (step.x + 0.5) * cell;
      const py = (step.y + 0.5) * cell;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Hedge walls around explored cells.
  ctx.strokeStyle = theme.path;
  ctx.lineWidth = Math.max(1.4, cell * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!explored.has(cellKey(x, y))) continue;
      const walls = maze.cells[y][x].walls;
      if (walls[0]) { ctx.moveTo(x * cell, y * cell); ctx.lineTo((x + 1) * cell, y * cell); }
      if (walls[1]) { ctx.moveTo((x + 1) * cell, y * cell); ctx.lineTo((x + 1) * cell, (y + 1) * cell); }
      if (walls[2]) { ctx.moveTo(x * cell, (y + 1) * cell); ctx.lineTo((x + 1) * cell, (y + 1) * cell); }
      if (walls[3]) { ctx.moveTo(x * cell, y * cell); ctx.lineTo(x * cell, (y + 1) * cell); }
    }
  }
  ctx.stroke();

  const mark = (x, y, emoji, scale = 1) => {
    ctx.font = `${Math.max(13, cell * 1.15 * scale)}px "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, (x + 0.5) * cell, (y + 0.5) * cell);
  };
  for (const gem of maze.gems) {
    if (!gem.taken && explored.has(cellKey(gem.x, gem.y))) mark(gem.x, gem.y, '💎', 0.8);
  }
  if (!state.hasKey && explored.has(cellKey(maze.key.x, maze.key.y))) mark(maze.key.x, maze.key.y, '🗝️');
  if (explored.has(cellKey(maze.exit.x, maze.exit.y))) mark(maze.exit.x, maze.exit.y, '⭐', 1.1);
  else mark(maze.exit.x, maze.exit.y, '❔', 0.85);

  // Player: a bright ringed dot at the animated position.
  const px = (state.displayX + 0.5) * cell;
  const py = (state.displayY + 0.5) * cell;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17635f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(5, cell * 0.34), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffcf6e';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.4, cell * 0.17), 0, Math.PI * 2);
  ctx.fill();
}
