// maze.js — procedural maze generation and grid pathfinding for Lantern Maze.
// A maze is a grid of cells; each cell carries a wall bitmask. The cell grid
// is then expanded into a tile grid (walls become solid tiles) that the rest
// of the game moves and collides on.

export const WALL_N = 1;
export const WALL_E = 2;
export const WALL_S = 4;
export const WALL_W = 8;

const DIRS = [
  { dx: 0, dy: -1, wall: WALL_N, opposite: WALL_S },
  { dx: 1, dy: 0, wall: WALL_E, opposite: WALL_W },
  { dx: 0, dy: 1, wall: WALL_S, opposite: WALL_N },
  { dx: -1, dy: 0, wall: WALL_W, opposite: WALL_E },
];

// Small deterministic PRNG so a seed always builds the same maze.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Recursive-backtracker maze, then "braided": a fraction of dead ends get an
// extra opening so the maze has loops and alternate escape routes.
export function generateMaze(cols, rows, rng, braidRatio = 0.16) {
  const cells = new Array(cols * rows).fill(WALL_N | WALL_E | WALL_S | WALL_W);
  const visited = new Uint8Array(cols * rows);
  const stack = [0];
  visited[0] = 1;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const cx = current % cols;
    const cy = Math.floor(current / cols);
    const options = [];
    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!visited[ny * cols + nx]) options.push({ dir, nx, ny });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    cells[current] &= ~pick.dir.wall;
    cells[pick.ny * cols + pick.nx] &= ~pick.dir.opposite;
    visited[pick.ny * cols + pick.nx] = 1;
    stack.push(pick.ny * cols + pick.nx);
  }
  // Braid: open one extra wall on some dead-end cells.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const walls = cells[idx];
      const wallCount =
        ((walls & WALL_N) ? 1 : 0) + ((walls & WALL_E) ? 1 : 0) +
        ((walls & WALL_S) ? 1 : 0) + ((walls & WALL_W) ? 1 : 0);
      if (wallCount !== 3 || rng() > braidRatio) continue;
      const closed = DIRS.filter((dir) => {
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        return nx >= 0 && ny >= 0 && nx < cols && ny < rows && (walls & dir.wall);
      });
      if (closed.length === 0) continue;
      const dir = closed[Math.floor(rng() * closed.length)];
      cells[idx] &= ~dir.wall;
      cells[(y + dir.dy) * cols + (x + dir.dx)] &= ~dir.opposite;
    }
  }
  return { cols, rows, cells };
}

// Expand cells into tiles: tile (2x+1, 2y+1) is a cell centre, the tiles
// between centres are passages or walls. 1 = solid wall, 0 = open floor.
export function mazeToTiles(maze) {
  const width = maze.cols * 2 + 1;
  const height = maze.rows * 2 + 1;
  const tiles = new Uint8Array(width * height).fill(1);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const tx = x * 2 + 1;
      const ty = y * 2 + 1;
      tiles[ty * width + tx] = 0;
      const walls = maze.cells[y * maze.cols + x];
      if (!(walls & WALL_E) && x + 1 < maze.cols) tiles[ty * width + tx + 1] = 0;
      if (!(walls & WALL_S) && y + 1 < maze.rows) tiles[(ty + 1) * width + tx] = 0;
    }
  }
  return { width, height, tiles };
}

export function isFloor(grid, tx, ty) {
  return (
    tx >= 0 && ty >= 0 && tx < grid.width && ty < grid.height &&
    grid.tiles[ty * grid.width + tx] === 0
  );
}

// Breadth-first distances over floor tiles from one tile. -1 = unreachable.
export function bfsDistances(grid, startX, startY) {
  const dist = new Int32Array(grid.width * grid.height).fill(-1);
  if (!isFloor(grid, startX, startY)) return dist;
  const queue = [startY * grid.width + startX];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head];
    const x = idx % grid.width;
    const y = Math.floor(idx / grid.width);
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (!isFloor(grid, nx, ny)) continue;
      const nIdx = ny * grid.width + nx;
      if (dist[nIdx] !== -1) continue;
      dist[nIdx] = dist[idx] + 1;
      queue.push(nIdx);
    }
  }
  return dist;
}

// Shortest floor-tile path from start to goal (inclusive), or null.
export function bfsPath(grid, startX, startY, goalX, goalY) {
  if (!isFloor(grid, startX, startY) || !isFloor(grid, goalX, goalY)) return null;
  const prev = new Int32Array(grid.width * grid.height).fill(-2);
  const start = startY * grid.width + startX;
  const goal = goalY * grid.width + goalX;
  prev[start] = -1;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head];
    if (idx === goal) break;
    const x = idx % grid.width;
    const y = Math.floor(idx / grid.width);
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (!isFloor(grid, nx, ny)) continue;
      const nIdx = ny * grid.width + nx;
      if (prev[nIdx] !== -2) continue;
      prev[nIdx] = idx;
      queue.push(nIdx);
    }
  }
  if (prev[goal] === -2) return null;
  const path = [];
  for (let idx = goal; idx !== -1; idx = prev[idx]) {
    path.push({ x: idx % grid.width, y: Math.floor(idx / grid.width) });
  }
  path.reverse();
  return path;
}

// Cell centres sorted by walking distance from a tile, farthest first.
// Used to place the exit, keys and guards where they are worth finding.
export function farCellCentres(grid, fromX, fromY) {
  const dist = bfsDistances(grid, fromX, fromY);
  const centres = [];
  for (let y = 1; y < grid.height; y += 2) {
    for (let x = 1; x < grid.width; x += 2) {
      const d = dist[y * grid.width + x];
      if (d > 0) centres.push({ x, y, dist: d });
    }
  }
  centres.sort((a, b) => b.dist - a.dist);
  return centres;
}

// Straight-line sight check between two points in tile coordinates,
// sampled finely enough that a wall corner cannot be skipped over.
export function hasLineOfSight(grid, x0, y0, x1, y1) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor(x0 + (x1 - x0) * t);
    const ty = Math.floor(y0 + (y1 - y0) * t);
    if (!isFloor(grid, tx, ty)) return false;
  }
  return true;
}
