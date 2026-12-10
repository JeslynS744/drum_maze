/**
 * Discrete cell values used in 2D maze layout arrays.
 */
export const CELL_TYPES = Object.freeze({
  PATH: 0,
  WALL: 1,
  START: 2,
  EXIT: 3,
});

/**
 * Predefined 2D maze layouts per level.
 * Level 1: simpler layout with fewer turns and a clear route.
 * Level 2: larger layout with narrower pathways and additional turns.
 */
const MAZE_LAYOUTS = {
  "level-1": [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 2, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1],
    [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    [1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1],
    [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
    [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
    [1, 0, 0, 0, 0, 0, 0, 0, 1, 3, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  ],
  "level-2": [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 2, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    [1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1],
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
    [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    [1, 1, 1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1],
    [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1],
    [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  ],
};

/**
 * Grid-aligned patrol paths for moving blockers per level.
 * Each blocker patrols perpendicularly across a 1-cell intersection with safe waiting cells on both sides.
 */
const BLOCKER_PATROLS = {
  "level-1": [],
  "level-2": [
    {
      id: "blocker-1",
      start: { x: 7, y: 5 },
      minX: 5,
      maxX: 7,
      minY: 5,
      maxY: 5,
      dx: -1,
      dy: 0,
      stepIntervalMs: 1150,
      moveDurationMs: 720,
    },
    {
      id: "blocker-2",
      start: { x: 7, y: 7 },
      minX: 7,
      maxX: 7,
      minY: 7,
      maxY: 9,
      dx: 0,
      dy: 1,
      stepIntervalMs: 1100,
      moveDurationMs: 700,
    },
    {
      id: "blocker-3",
      start: { x: 9, y: 8 },
      minX: 9,
      maxX: 9,
      minY: 7,
      maxY: 9,
      dx: 0,
      dy: -1,
      stepIntervalMs: 1200,
      moveDurationMs: 740,
    },
  ],
};

/**
 * Pure 2D maze data model, separate from Canvas rendering logic.
 */
export class Maze {
  constructor(levelId = "level-1") {
    this.levelId = levelId;
    this.grid = [];
    this.rows = 0;
    this.cols = 0;
    this.start = null;
    this.exit = null;
    this.loadLevel(levelId);
  }

  /**
   * Load the predefined 2D grid for a given level ID and locate start/exit cells.
   * @param {string} [levelId]
   */
  loadLevel(levelId = this.levelId) {
    const template = MAZE_LAYOUTS[levelId] || MAZE_LAYOUTS["level-1"];
    this.levelId = MAZE_LAYOUTS[levelId] ? levelId : "level-1";
    this.grid = template.map((row) => [...row]);
    this.rows = this.grid.length;
    this.cols = this.grid[0]?.length || 0;
    this.start = this.#findCell(CELL_TYPES.START);
    this.exit = this.#findCell(CELL_TYPES.EXIT);

    if (!this.hasValidRoute()) {
      throw new Error(`Maze layout for "${this.levelId}" lacks a valid start-to-exit path.`);
    }
  }

  /**
   * Reset current level maze layout.
   * @param {string} [levelId]
   */
  reset(levelId = this.levelId) {
    this.loadLevel(levelId);
  }

  /**
   * Return the cell type at (row, col), or CELL_TYPES.WALL if out of bounds.
   * @param {number} row
   * @param {number} col
   */
  getCell(row, col) {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return CELL_TYPES.WALL;
    }
    return this.grid[row][col];
  }

  /**
   * Check whether a coordinate is walkable (PATH, START, or EXIT).
   * @param {number} row
   * @param {number} col
   */
  isWalkable(row, col) {
    return this.getCell(row, col) !== CELL_TYPES.WALL;
  }

  /**
   * Verify via breadth-first search that a valid start, exit, and clear path exist.
   * @returns {boolean}
   */
  hasValidRoute() {
    if (!this.start || !this.exit) return false;
    return this.findShortestPath().length > 0;
  }

  /**
   * Compute a shortest walkable path from start (or given cell) to exit using BFS.
   * @param {number} [fromRow]
   * @param {number} [fromCol]
   * @param {(x: number, y: number) => boolean} [isBlocked] Optional extra obstacle predicate
   * @returns {Array<{row: number, col: number}>}
   */
  findShortestPath(
    fromRow = this.start?.row,
    fromCol = this.start?.col,
    isBlocked = null
  ) {
    if (fromRow == null || fromCol == null || !this.exit) return [];

    const startCell = { row: fromRow, col: fromCol };
    const key = (r, c) => `${r},${c}`;
    const queue = [startCell];
    const parent = new Map([[key(startCell.row, startCell.col), null]]);
    const cellMap = new Map([[key(startCell.row, startCell.col), startCell]]);
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      const currKey = key(curr.row, curr.col);

      if (curr.row === this.exit.row && curr.col === this.exit.col) {
        const path = [];
        let traceKey = currKey;
        while (traceKey !== null) {
          path.push(cellMap.get(traceKey));
          traceKey = parent.get(traceKey) ?? null;
        }
        return path.reverse();
      }

      for (const [dr, dc] of dirs) {
        const nr = curr.row + dr;
        const nc = curr.col + dc;
        const nextKey = key(nr, nc);
        const blockedByDynamic = isBlocked ? isBlocked(nc, nr) : false;
        if (!parent.has(nextKey) && this.isWalkable(nr, nc) && !blockedByDynamic) {
          const nextCell = { row: nr, col: nc };
          parent.set(nextKey, currKey);
          cellMap.set(nextKey, nextCell);
          queue.push(nextCell);
        }
      }
    }

    return [];
  }

  /**
   * Return grid patrol definitions for moving blockers in the current level.
   */
  getBlockerConfigs() {
    const list = BLOCKER_PATROLS[this.levelId] || [];
    return list.map((cfg) => ({
      ...cfg,
      start: { ...cfg.start },
    }));
  }

  /**
   * Snapshot of the maze data for rendering without exposing internal mutation.
   */
  getState() {
    return {
      levelId: this.levelId,
      rows: this.rows,
      cols: this.cols,
      grid: this.grid.map((row) => [...row]),
      start: this.start ? { ...this.start } : null,
      exit: this.exit ? { ...this.exit } : null,
    };
  }

  #findCell(targetType) {
    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        if (this.grid[r][c] === targetType) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }
}

/**
 * Independent obstacle movement system for moving maze blockers.
 * Completely separate from player movement logic.
 */
export class ObstacleSystem {
  constructor() {
    this.blockers = [];
  }

  /**
   * Initialize blockers from the active maze layout with configurable speed scaling.
   * @param {Maze} maze
   * @param {number} [now=performance.now()]
   * @param {number} [speedScale=1]
   */
  reset(maze, now = performance.now(), speedScale = 1) {
    const scale = Number.isFinite(speedScale) && speedScale > 0 ? speedScale : 1;
    this.blockers = maze.getBlockerConfigs().map((cfg) => ({
      ...cfg,
      x: cfg.start.x,
      y: cfg.start.y,
      fromX: cfg.start.x,
      fromY: cfg.start.y,
      renderX: cfg.start.x,
      renderY: cfg.start.y,
      lastStepTime: now,
      stepIntervalMs: Math.max(360, Math.round(cfg.stepIntervalMs / scale)),
      moveDurationMs: Math.max(240, Math.round((cfg.moveDurationMs || 520) / scale)),
    }));
  }

  /**
   * Re-anchor blocker step timers after resuming from pause without snapping mid-cell renders.
   * @param {number} [now=performance.now()]
   */
  syncTimers(now = performance.now()) {
    this.blockers.forEach((b) => {
      b.fromX = b.x;
      b.fromY = b.y;
      b.renderX = b.x;
      b.renderY = b.y;
      b.lastStepTime = now;
    });
  }

  /**
   * Advance all blockers smoothly and step along predefined walkable patrol lanes.
   * Prevents blockers from entering walls and guards against large elapsed-time jumps after tab switches.
   * @param {number} now
   * @param {Maze} maze
   * @returns {boolean} True if any blocker changed grid cell this frame
   */
  update(now, maze) {
    let stepped = false;
    const safeNow = Number.isFinite(now) ? now : performance.now();

    for (const blocker of this.blockers) {
      if (safeNow < blocker.lastStepTime) {
        blocker.lastStepTime = safeNow;
      }
      const stepElapsed = safeNow - blocker.lastStepTime;
      const moveDuration = Math.max(1, blocker.moveDurationMs);
      const t = Math.min(1, stepElapsed / moveDuration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      blocker.renderX = blocker.fromX + (blocker.x - blocker.fromX) * eased;
      blocker.renderY = blocker.fromY + (blocker.y - blocker.fromY) * eased;

      if (stepElapsed >= blocker.stepIntervalMs) {
        let nextX = blocker.x + blocker.dx;
        let nextY = blocker.y + blocker.dy;

        const hitsBoundaryOrWall =
          nextX < blocker.minX ||
          nextX > blocker.maxX ||
          nextY < blocker.minY ||
          nextY > blocker.maxY ||
          !maze.isWalkable(nextY, nextX);

        if (hitsBoundaryOrWall) {
          blocker.dx = -blocker.dx;
          blocker.dy = -blocker.dy;
          nextX = blocker.x + blocker.dx;
          nextY = blocker.y + blocker.dy;
        }

        // Extra guard: only step if destination cell is walkable and within patrol range
        if (
          nextX >= blocker.minX &&
          nextX <= blocker.maxX &&
          nextY >= blocker.minY &&
          nextY <= blocker.maxY &&
          maze.isWalkable(nextY, nextX)
        ) {
          blocker.fromX = blocker.x;
          blocker.fromY = blocker.y;
          blocker.x = nextX;
          blocker.y = nextY;
          stepped = true;
        }
        blocker.lastStepTime = safeNow;
      }
    }

    return stepped;
  }

  /**
   * Check exact integer grid collision with any active blocker.
   * @param {number} x
   * @param {number} y
   */
  checkCollision(x, y) {
    return this.blockers.find((b) => b.x === x && b.y === y) || null;
  }

  /**
   * Check whether a cell lies on any moving blocker's patrol path.
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  isOnPatrolLane(x, y) {
    return this.blockers.some(
      (b) => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY
    );
  }

  /**
   * Predict whether a grid cell is occupied by a blocker now or on its very next step.
   * Used by cue generation so audio prompts never send the player straight into a blocker.
   * @param {number} x
   * @param {number} y
   * @param {Maze} maze
   * @returns {boolean}
   */
  isCellHazardous(x, y, maze) {
    for (const blocker of this.blockers) {
      if (blocker.x === x && blocker.y === y) {
        return true;
      }
      let nextX = blocker.x + blocker.dx;
      let nextY = blocker.y + blocker.dy;
      const outOfBounds =
        nextX < blocker.minX ||
        nextX > blocker.maxX ||
        nextY < blocker.minY ||
        nextY > blocker.maxY ||
        !maze.isWalkable(nextY, nextX);
      if (outOfBounds) {
        nextX = blocker.x - blocker.dx;
        nextY = blocker.y - blocker.dy;
      }
      if (nextX === x && nextY === y) {
        return true;
      }
    }
    return false;
  }

  /**
   * Immutable snapshot of all blockers and their patrol lanes for rendering.
   */
  getSnapshots() {
    return this.blockers.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      renderX: b.renderX,
      renderY: b.renderY,
      dx: b.dx,
      dy: b.dy,
      minX: b.minX,
      maxX: b.maxX,
      minY: b.minY,
      maxY: b.maxY,
      lastStepTime: b.lastStepTime,
    }));
  }
}
