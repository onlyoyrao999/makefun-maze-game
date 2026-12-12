// Maze generation and pathfinding for Lantern Labyrinth.
//
// A maze is a grid of cells; each cell records which of its four walls stand.
// generateMaze grows one with a randomised depth-first walk (a "recursive
// backtracker"), then knocks through a few extra walls ("braiding") so the
// maze has loops and more than one route to the exit. The brass key is hidden
// in a far dead end, gems in other dead ends, and the exit gate sits in the
// far corner. Everything is driven by a seeded random generator so a given
// seed always grows the same maze.

/** Deterministic pseudo-random generator (mulberry32) from an integer seed. */
export function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Direction table: index 0..3 is north, east, south, west. `wall` is the slot
// in a cell's walls array; `opposite` is the neighbour's matching slot.
export const DIRECTIONS = [
  { dx: 0, dy: -1, wall: 0, opposite: 2 },
  { dx: 1, dy: 0, wall: 1, opposite: 3 },
  { dx: 0, dy: 1, wall: 2, opposite: 0 },
  { dx: -1, dy: 0, wall: 3, opposite: 1 },
];

export const cellKey = (x, y) => x + ',' + y;

/**
 * Grow a maze of cols x rows cells from `seed`.
 * Returns { cols, rows, cells, start, exit, key, gems, solutionLength } where
 * cells[y][x] = { x, y, walls: [north, east, south, west] }.
 */
export function generateMaze(cols, rows, seed) {
  const random = seededRandom(seed);
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    const row = [];
    for (let x = 0; x < cols; x += 1) row.push({ x, y, walls: [true, true, true, true] });
    cells.push(row);
  }

  // Randomised depth-first walk: carve a spanning tree of passages.
  const visited = new Set([cellKey(0, 0)]);
  const stack = [{ x: 0, y: 0 }];
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited.has(cellKey(nx, ny))) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(random() * options.length)];
    cells[current.y][current.x].walls[pick.dir.wall] = false;
    cells[pick.ny][pick.nx].walls[pick.dir.opposite] = false;
    visited.add(cellKey(pick.nx, pick.ny));
    stack.push({ x: pick.nx, y: pick.ny });
  }

  // Braid: remove some dead-end walls so there are loops and shortcuts.
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const cell = cells[y][x];
      const standing = cell.walls.filter(Boolean).length;
      if (standing < 3 || random() > 0.45) continue;
      const removable = DIRECTIONS.filter((dir) => {
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        return cell.walls[dir.wall] && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
      });
      if (removable.length === 0) continue;
      const dir = removable[Math.floor(random() * removable.length)];
      cell.walls[dir.wall] = false;
      cells[y + dir.dy][x + dir.dx].walls[dir.opposite] = false;
    }
  }

  const start = { x: 0, y: 0 };
  const exit = { x: cols - 1, y: rows - 1 };
  const maze = { cols, rows, cells, start, exit, key: null, gems: [], solutionLength: 0 };

  // Hide the key in a far-away dead end, gems in other dead ends.
  const distances = distanceMap(maze, start);
  const deadEnds = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const standing = cells[y][x].walls.filter(Boolean).length;
      if (standing === 3 && !(x === start.x && y === start.y) && !(x === exit.x && y === exit.y)) {
        deadEnds.push({ x, y, distance: distances.get(cellKey(x, y)) ?? 0 });
      }
    }
  }
  deadEnds.sort((a, b) => b.distance - a.distance);
  const farPool = deadEnds.slice(0, Math.max(3, Math.ceil(deadEnds.length / 2)));
  const keyCell = farPool[Math.floor(random() * farPool.length)] ?? { x: cols - 1, y: 0 };
  maze.key = { x: keyCell.x, y: keyCell.y };

  const shuffled = deadEnds
    .filter((c) => !(c.x === maze.key.x && c.y === maze.key.y))
    .sort(() => random() - 0.5);
  maze.gems = shuffled.slice(0, 5).map((c) => ({ x: c.x, y: c.y, taken: false }));
  // Small mazes may have fewer than five dead ends: scatter the rest anywhere far.
  let guard = 0;
  while (maze.gems.length < 5 && guard < 500) {
    guard += 1;
    const x = Math.floor(random() * cols);
    const y = Math.floor(random() * rows);
    const clash =
      (x === start.x && y === start.y) || (x === exit.x && y === exit.y) ||
      (x === maze.key.x && y === maze.key.y) ||
      maze.gems.some((g) => g.x === x && g.y === y);
    if (!clash) maze.gems.push({ x, y, taken: false });
  }

  // Par for the star rating: start -> key -> exit, shortest way.
  const toKey = solvePath(maze, start, maze.key);
  const toExit = solvePath(maze, maze.key, exit);
  maze.solutionLength = (toKey ? toKey.length - 1 : 0) + (toExit ? toExit.length - 1 : 0);
  return maze;
}

/** Breadth-first distances from `from` to every reachable cell. */
export function distanceMap(maze, from) {
  const distances = new Map([[cellKey(from.x, from.y), 0]]);
  const queue = [{ x: from.x, y: from.y }];
  while (queue.length > 0) {
    const current = queue.shift();
    const here = distances.get(cellKey(current.x, current.y));
    for (const next of openNeighbours(maze, current.x, current.y)) {
      if (!distances.has(cellKey(next.x, next.y))) {
        distances.set(cellKey(next.x, next.y), here + 1);
        queue.push(next);
      }
    }
  }
  return distances;
}

/** Cells reachable from (x, y) in one step (no wall between). */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[y][x];
  const result = [];
  for (const dir of DIRECTIONS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows) result.push({ x: nx, y: ny });
  }
  return result;
}

/** Can the player step from (x, y) by (dx, dy)? True when no wall blocks. */
export function canStep(maze, x, y, dx, dy) {
  const dir = DIRECTIONS.find((d) => d.dx === dx && d.dy === dy);
  if (!dir || maze.cells[y][x].walls[dir.wall]) return false;
  const nx = x + dx;
  const ny = y + dy;
  return nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows;
}

/** Shortest path from `from` to `to` as a list of cells, or null. */
export function solvePath(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  const cameFrom = new Map([[cellKey(from.x, from.y), null]]);
  const queue = [{ x: from.x, y: from.y }];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const key = cellKey(next.x, next.y);
      if (cameFrom.has(key)) continue;
      cameFrom.set(key, current);
      if (next.x === to.x && next.y === to.y) {
        const path = [next];
        let step = current;
        while (step) {
          path.unshift(step);
          step = cameFrom.get(cellKey(step.x, step.y));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}
