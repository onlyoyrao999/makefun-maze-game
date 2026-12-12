// Screenshot scenes behind ?shot=play|hard|win|start (see shots.json).
// Each scene plays the real game forward with an autopilot that follows true
// paths through the maze (detouring for a gem, fetching the brass key, then
// heading for the exit), so a screenshot is a frame a real run passes
// through, and the same seed always gives the same frame.

import { solvePath } from './maze.js';

/** Walk the keeper along `path` instantly, updating trail/map/pickups. */
function walkPath(game, path, steps) {
  const limit = Math.min(steps, path.length - 1);
  for (let i = 1; i <= limit; i += 1) {
    game.teleportStep(path[i].x, path[i].y);
  }
  return limit;
}

/** Walk from wherever the keeper stands to cell `goal` (or part-way). */
function walkTo(game, goal, fraction = 1) {
  const path = solvePath(game.state.maze, game.state.player, goal);
  if (!path) return;
  walkPath(game, path, Math.floor((path.length - 1) * fraction));
}

/** Detour to collect the `count` nearest remaining gems. */
function collectNearestGems(game, count) {
  for (let n = 0; n < count; n += 1) {
    let best = null;
    for (const gem of game.state.maze.gems) {
      if (gem.taken) continue;
      const path = solvePath(game.state.maze, game.state.player, gem);
      if (path && (!best || path.length < best.length)) best = path;
    }
    if (!best) return;
    walkPath(game, best, best.length - 1);
  }
}

/**
 * Stage a screenshot scene on the live game object.
 * - play:  level 1, a gem collected, part-way to the key, map filling in.
 * - hard:  level 4 (Frostwood), key in hand, golden hint thread showing.
 * - win:   level 2 just escaped, win screen with stars and stats.
 * - start: level 1 title screen over a fresh maze.
 */
export function stageShot(name, game, seed) {
  if (name === 'start') {
    game.newGame(0, seed);
    game.showTitle(true);
    return;
  }
  if (name === 'hard') {
    game.newGame(3, seed);
    game.showTitle(false);
    collectNearestGems(game, 1);
    walkTo(game, game.state.maze.key);
    walkTo(game, game.state.maze.exit, 0.45);
    game.setClock(96.4);
    game.showHint();
    return;
  }
  if (name === 'win') {
    game.newGame(1, seed);
    game.showTitle(false);
    collectNearestGems(game, 2);
    walkTo(game, game.state.maze.key);
    const toExit = solvePath(game.state.maze, game.state.player, game.state.maze.exit);
    walkPath(game, toExit, toExit.length - 2);
    game.setClock(74.2);
    walkPath(game, toExit.slice(-2), 1); // stepping on the exit wins
    return;
  }
  // Default: 'play' — mid-run on level 1, heading for the key.
  game.newGame(0, seed);
  game.showTitle(false);
  collectNearestGems(game, 1);
  walkTo(game, game.state.maze.key, 0.55);
  game.setClock(47.3);
}
