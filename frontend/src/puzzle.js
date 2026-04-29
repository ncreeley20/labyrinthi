/**
 * Puzzle data loading.
 *
 * Loads encrypted puzzle data from /puzzles_enc/ (XOR + base64, key in VITE_PUZZLE_KEY).
 * Validates the schema on load and throws a clear error on mismatch.
 */

const KEY = import.meta.env.VITE_PUZZLE_KEY;
if (!KEY) throw new Error("VITE_PUZZLE_KEY is not set");

let cachedData = null;

function xorDecode(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++)
    bytes[i] = bin.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length);
  return new TextDecoder().decode(bytes);
}

async function fetchEnc(name) {
  const resp = await fetch(`/puzzles_enc/${name}`);
  if (!resp.ok) throw new Error(`Failed to load ${name}`);
  return JSON.parse(xorDecode(await resp.text()));
}

export async function fetchManifest() {
  const data = await fetchEnc("index.dat");
  if (!Array.isArray(data.puzzles) || data.puzzles.length === 0) {
    throw new Error("Manifest contains no puzzles");
  }
  if (
    !Array.isArray(data.phrase) ||
    data.phrase.length !== data.puzzles.length
  ) {
    throw new Error(
      `Manifest "phrase" must be an array with one entry per puzzle (got ${data.phrase?.length} for ${data.puzzles.length} puzzles)`,
    );
  }
  for (let i = 0; i < data.phrase.length; i++) {
    if (typeof data.phrase[i] !== "string" || data.phrase[i].length === 0) {
      throw new Error(`Manifest "phrase"[${i}] must be a non-empty string`);
    }
  }
  return { puzzles: data.puzzles, phrase: data.phrase };
}

export async function fetchPuzzle(filename) {
  cachedData = await fetchEnc(filename.replace(/\.json$/, ".dat"));
}

export function loadPuzzle() {
  if (!cachedData) throw new Error("Call fetchPuzzle() before loadPuzzle()");
  const data = cachedData;

  // Schema validation — fail fast with clear messages.
  if (!data.maze || typeof data.maze.size !== "number") {
    throw new Error("puzzle: missing or invalid maze.size");
  }
  const size = data.maze.size;
  if (!Array.isArray(data.maze.grid) || data.maze.grid.length !== size) {
    throw new Error(
      `puzzle: maze.grid must have ${size} rows (got ${data.maze.grid?.length})`,
    );
  }
  for (let r = 0; r < size; r++) {
    if (
      typeof data.maze.grid[r] !== "string" ||
      data.maze.grid[r].length !== size
    ) {
      throw new Error(
        `puzzle: maze.grid[${r}] must be a string of length ${size}`,
      );
    }
  }

  const grid = data.maze.grid.map((row) => row.split(""));

  const checkCell = (name, pos) => {
    if (!Array.isArray(pos) || pos.length !== 2) {
      throw new Error(`puzzle: ${name} must be [row, col]`);
    }
    const [r, c] = pos;
    if (r < 0 || r >= size || c < 0 || c >= size) {
      throw new Error(`puzzle: ${name} ${JSON.stringify(pos)} out of bounds`);
    }
    if (grid[r][c] === "#") {
      throw new Error(
        `puzzle: ${name} ${JSON.stringify(pos)} is on a wall cell`,
      );
    }
  };
  checkCell("player_start", data.player_start);
  checkCell("monster_start", data.monster_start);
  checkCell("trap", data.trap);

  // Wall op bounds check
  const wallOps = data.wall_ops || [];
  for (let i = 0; i < wallOps.length; i++) {
    const op = wallOps[i];
    const allCells = [...(op.cells_from || []), ...(op.cells_to || [])];
    for (const [r, c] of allCells) {
      if (r < 0 || r >= size || c < 0 || c >= size) {
        throw new Error(
          `puzzle: wall_ops[${i}] cell ${JSON.stringify([r, c])} out of bounds`,
        );
      }
    }
  }

  return {
    grid,
    size,
    playerStart: data.player_start,
    monsterStart: data.monster_start,
    trap: data.trap,
    wallOps,
    solution: data.solution || null,
  };
}
