import { CELL_TYPES, Maze, ObstacleSystem } from "./maze.js";
import { Player } from "./player.js";
import { completeLevel, getLevelById, isLevelUnlocked } from "./levels.js";

const DIRECTION_DELTAS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

const DIRECTION_ARROWS = {
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

const RECOVERY_DURATION_MS = 850;

const DEFAULT_CUE_CONFIG = {
  listenLockMs: 320,
  nextCueDelayMs: 560,
  retryDelayMs: 680,
  moveDurationMs: 150,
  preferForward: true,
};

/**
 * Core game state coordinator.
 * Synchronizes directional drum cues, grid movement, and exact grid collision
 * detection (walls, exit, and Level 2 moving blockers) independent of rendering.
 */
export class GameEngine {
  /**
   * @param {{audio?: import("./audio.js").AudioEngine, onStateChange?: (state: object) => void}} [options]
   */
  constructor(options = {}) {
    this.audio = options.audio || null;
    this.onStateChange = options.onStateChange || (() => {});

    this.maze = new Maze("level-1");
    this.player = new Player(this.maze.start.col, this.maze.start.row);
    this.obstacles = new ObstacleSystem();
    this.currentLevel = getLevelById("level-1");

    this.status = "idle";
    this.cueState = "idle";
    this.cueWaitRetries = 0;
    this.expectedDirection = null;
    this.cueFeedback = null;
    this.failureReason = null;
    this.failureCode = null;
    this.isFinishing = false;
    this.previousCell = null;
    this.wallWarning = null;
    this.moveTrail = null;

    this.score = 0;
    this.maxLives = null;
    this.lives = null;
    this.lastSafePos = { x: this.maze.start.col, y: this.maze.start.row };
    this.recoveryUntil = 0;
    this.lifeLostEvent = null;
    this.timeLimitSeconds = null;
    this.remainingSeconds = null;
    this.elapsedMs = 0;
    this.elapsedSeconds = 0;
    this.lastTickTime = 0;
    this.lastAction = null;
    this.pulseTimestamp = 0;
    this.correctPulseTimestamp = 0;
    this.incorrectPulseTimestamp = 0;
    this.failPulseTimestamp = 0;
    this.celebrationTimestamp = 0;
    this.scorePopEvent = null;
    this.cueSequence = 0;
    this.pendingTimers = new Set();
  }

  /**
   * Read-only access to active obstacle instances.
   */
  get blockers() {
    return this.obstacles.blockers;
  }

  /**
   * Select a level configuration and reset stage models if unlocked.
   * @param {string} levelId
   * @returns {boolean} True if level was unlocked and selected
   */
  selectLevel(levelId) {
    if (!isLevelUnlocked(levelId)) {
      return false;
    }
    this.#clearTimers();
    this.currentLevel = getLevelById(levelId);
    this.#resetStageState();
    this.#notify();
    return true;
  }

  /**
   * Mark the current level as completed and persist unlocked progression.
   */
  completeCurrentLevel() {
    completeLevel(this.currentLevel.id);
    this.currentLevel = getLevelById(this.currentLevel.id);
    this.#notify();
  }

  /**
   * Start the stage, spawn level blockers, and trigger the opening cue.
   */
  start() {
    this.#clearTimers();
    this.status = "ready";
    this.#resetStageState();
    this.lastTickTime = performance.now();
    this.#notify();

    this.#scheduleTimer(() => {
      if (this.status === "ready") {
        this.triggerNextCue();
      }
    }, 220);
  }

  /**
   * Toggle between active and paused states while keeping timers synchronized.
   */
  togglePause() {
    if (this.status === "ready") {
      this.#clearTimers();
      this.status = "paused";
      this.#notify();
    } else if (this.status === "paused") {
      const now = performance.now();
      this.status = "ready";
      this.lastTickTime = now;
      this.obstacles.syncTimers(now);
      if (this.cueState === "recovering" || this.cueState === "feedback" || !this.expectedDirection) {
        this.recoveryUntil = 0;
        this.triggerNextCue();
      } else {
        this.#playCueAndOpenInput(this.expectedDirection);
      }
    }
  }

  /**
   * Deactivate the game stage and cancel pending timers.
   */
  stop() {
    this.#clearTimers();
    this.status = "idle";
    this.cueState = "idle";
    this.cueWaitRetries = 0;
    this.expectedDirection = null;
    this.cueFeedback = null;
    this.failureReason = null;
    this.lastAction = null;
    this.#notify();
  }

  /**
   * Advance player movement, Level 2 moving blockers, and timer each frame.
   * @param {number} [now=performance.now()]
   */
  update(now = performance.now()) {
    if (this.status !== "ready") return;

    this.player.update(now);
    const blockerStepped = this.obstacles.update(now, this.maze);
    const isRecovering = this.cueState === "recovering" || now < this.recoveryUntil;
    if (
      blockerStepped &&
      !isRecovering &&
      !this.isFinishing &&
      this.checkBlockerCollision(this.player.x, this.player.y)
    ) {
      if (this.maxLives !== null) {
        this.#loseLife("Blocker hit! -1 Life", this.player.x, this.player.y, now);
      } else {
        this.#triggerFailure("You collided with a moving blocker!", "blocker", now);
      }
      if (this.status !== "ready") return;
    }

    if (this.lastTickTime > 0 && !this.isFinishing) {
      const dt = Math.max(0, Math.min(250, now - this.lastTickTime));
      this.advanceClock(dt, now);
    }
    this.lastTickTime = now;
  }

  /**
   * Advance elapsed and countdown clocks by `dtMs` and enforce timeout loss.
   * Separated for deterministic timing balance and verification.
   * @param {number} dtMs
   * @param {number} [now=performance.now()]
   */
  advanceClock(dtMs, now = performance.now()) {
    if (this.status !== "ready" || this.isFinishing) return;

    this.elapsedMs += Math.max(0, dtMs);
    const wholeSeconds = Math.floor(this.elapsedMs / 1000);
    let changed = false;

    if (wholeSeconds !== this.elapsedSeconds) {
      this.elapsedSeconds = wholeSeconds;
      changed = true;
    }

    if (this.timeLimitSeconds !== null) {
      const remainingMs = Math.max(0, this.timeLimitSeconds * 1000 - this.elapsedMs);
      const nextRemaining = Math.ceil(remainingMs / 1000);
      if (nextRemaining !== this.remainingSeconds) {
        this.remainingSeconds = nextRemaining;
        changed = true;
      }
      if (remainingMs <= 0) {
        this.remainingSeconds = 0;
        this.#triggerFailure("Time's up! The countdown reached zero.", "timeout", now);
        return;
      }
    }

    if (changed) {
      this.#notify();
    }
  }

  /**
   * Detect collision between a grid coordinate (x, y) and a maze wall or boundary.
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  checkWallCollision(x, y) {
    if (x < 0 || x >= this.maze.cols || y < 0 || y >= this.maze.rows) {
      return true;
    }
    return this.maze.getCell(y, x) === CELL_TYPES.WALL;
  }

  /**
   * Detect whether a grid coordinate (x, y) is the maze exit cell.
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  checkExitCollision(x, y) {
    if (!this.maze.exit) return false;
    return x === this.maze.exit.col && y === this.maze.exit.row;
  }

  /**
   * Detect collision between grid coordinate (x, y) and any moving blocker.
   * Uses exact integer grid positions.
   * @param {number} x
   * @param {number} y
   * @returns {object | null}
   */
  checkBlockerCollision(x, y) {
    return this.obstacles.checkCollision(x, y);
  }

  /**
   * Select a valid walkable direction from the player's current cell and play its drum cue.
   * @param {string} [forcedDirection] Optional direction override for deterministic testing
   * @returns {string | null}
   */
  triggerNextCue(forcedDirection = null) {
    if (this.status !== "ready") return null;

    const validDirections = this.getValidDirections();
    if (validDirections.length === 0) return null;

    let chosen = forcedDirection;
    if (!chosen || !validDirections.includes(chosen)) {
      const bestDir = this.#getBestExitDirection();
      const safeDirections = validDirections.filter((dir) => {
        const { dx, dy } = DIRECTION_DELTAS[dir];
        return !this.obstacles.isCellHazardous(
          this.player.x + dx,
          this.player.y + dy,
          this.maze
        );
      });

      const currentCellSafe = !this.obstacles.isCellHazardous(
        this.player.x,
        this.player.y,
        this.maze
      );

      if (bestDir && safeDirections.includes(bestDir)) {
        chosen = bestDir;
      } else if (bestDir && currentCellSafe && this.cueWaitRetries < 8) {
        // Player is in a safe spot while a blocker crosses ahead: hold briefly for safe passage
        this.cueWaitRetries += 1;
        this.cueState = "waiting";
        this.expectedDirection = null;
        this.cueFeedback = null;
        this.#notify();
        this.#scheduleTimer(() => {
          if (this.status === "ready") {
            this.triggerNextCue();
          }
        }, 240);
        return null;
      } else {
        const activePool = safeDirections.length > 0 ? safeDirections : validDirections;
        chosen = this.#pickBestDirectionFromPool(activePool);
      }
    }

    this.cueWaitRetries = 0;
    this.#playCueAndOpenInput(chosen);
    return chosen;
  }

  // Avoid immediately reversing onto the previous cell unless forced, and rank candidates by hazard-free BFS distance.
  #pickBestDirectionFromPool(pool) {
    if (pool.length <= 1) return pool[0];

    const nonBacktrack =
      this.previousCell && pool.length > 1
        ? pool.filter((dir) => {
            const { dx, dy } = DIRECTION_DELTAS[dir];
            return (
              this.player.x + dx !== this.previousCell.x ||
              this.player.y + dy !== this.previousCell.y
            );
          })
        : pool;
    const candidates = nonBacktrack.length > 0 ? nonBacktrack : pool;

    let bestChoice = candidates[0];
    let shortestLen = Infinity;
    const avoidHazard = (x, y) => this.obstacles.isCellHazardous(x, y, this.maze);

    for (const dir of candidates) {
      const { dx, dy } = DIRECTION_DELTAS[dir];
      let path = this.maze.findShortestPath(this.player.y + dy, this.player.x + dx, avoidHazard);
      if (path.length === 0) {
        path = this.maze.findShortestPath(this.player.y + dy, this.player.x + dx);
      }
      if (path.length > 0 && path.length < shortestLen) {
        shortestLen = path.length;
        bestChoice = dir;
      }
    }
    return bestChoice;
  }

  // Prefer a shortest path avoiding live and next-step blocker tiles; fall back to static maze topology if boxed in.
  #getBestExitDirection() {
    const avoidHazard = (x, y) => this.obstacles.isCellHazardous(x, y, this.maze);
    let path = this.maze.findShortestPath(this.player.y, this.player.x, avoidHazard);
    if (path.length < 2) {
      path = this.maze.findShortestPath(this.player.y, this.player.x);
    }
    if (path.length < 2) return null;
    const next = path[1];
    const dx = next.col - this.player.x;
    const dy = next.row - this.player.y;
    for (const [dir, delta] of Object.entries(DIRECTION_DELTAS)) {
      if (delta.dx === dx && delta.dy === dy) {
        return dir;
      }
    }
    return null;
  }

  /**
   * Replay the active directional cue sound without revealing the answer.
   * @returns {boolean}
   */
  replayCurrentCue() {
    if (this.status !== "ready" || this.cueState !== "awaiting_input" || !this.expectedDirection) {
      return false;
    }
    this.pulseTimestamp = performance.now();
    this.audio?.playDirectionCue(this.expectedDirection);
    this.#notify();
    return true;
  }

  /**
   * Process a directional input against the active drum cue and maze grid collisions.
   * @param {string} action
   * @returns {boolean} True if valid move occurred
   */
  handleInput(action) {
    if (this.status !== "ready") return false;
    if (!DIRECTION_DELTAS[action]) return false;

    const now = performance.now();
    this.player.update(now);

    if (this.cueState !== "awaiting_input" || this.player.isMoving || !this.expectedDirection) {
      return false;
    }

    const config = this.#getCueConfig();
    const expected = this.expectedDirection;
    const { dx, dy } = DIRECTION_DELTAS[action];
    const targetX = this.player.x + dx;
    const targetY = this.player.y + dy;

    this.cueState = "feedback";
    this.lastAction = action;
    this.pulseTimestamp = now;

    // 1. Check wall / boundary collision on the attempted grid cell
    if (this.checkWallCollision(targetX, targetY)) {
      this.player.triggerBump(action, now);
      this.incorrectPulseTimestamp = now;
      this.wallWarning = {
        x: targetX,
        y: targetY,
        timestamp: now,
        message: "Wall Blocked!",
      };

      if (this.maxLives !== null) {
        this.#loseLife("Wall hit! -1 Life", targetX, targetY, now, true);
        return false;
      }

      this.cueFeedback = {
        isCorrect: false,
        isWallWarning: true,
        message: "Wall Blocked!",
        direction: expected,
        arrow: DIRECTION_ARROWS[expected],
      };
      this.audio?.playMismatch();
      this.#notify();

      this.#scheduleTimer(() => {
        if (this.status === "ready") {
          this.triggerNextCue();
        }
      }, config.retryDelayMs);
      return false;
    }

    // 2. Check directional cue match
    if (action !== expected) {
      this.player.triggerBump(action, now);
      this.incorrectPulseTimestamp = now;
      this.cueFeedback = {
        isCorrect: false,
        isWallWarning: false,
        message: "Try Again",
        direction: expected,
        arrow: DIRECTION_ARROWS[expected],
      };
      this.audio?.playMismatch();
      this.#notify();

      this.#scheduleTimer(() => {
        if (this.status === "ready") {
          this.triggerNextCue();
        }
      }, config.retryDelayMs);
      return false;
    }

    // 3. Valid move: advance player to target cell and leave movement feedback trail
    this.moveTrail = {
      x: this.player.x,
      y: this.player.y,
      timestamp: now,
    };
    this.previousCell = { x: this.player.x, y: this.player.y };

    // 4. Check moving blocker collision at destination (Level 2)
    if (this.checkBlockerCollision(targetX, targetY)) {
      if (this.maxLives !== null) {
        this.#loseLife("Blocker hit! -1 Life", targetX, targetY, now);
      } else {
        this.#triggerFailure("You collided with a moving blocker!", "blocker", now);
      }
      return false;
    }

    this.player.startMove(targetX, targetY, action, now);
    if (!this.obstacles.isOnPatrolLane(targetX, targetY)) {
      this.lastSafePos = { x: targetX, y: targetY };
    }

    this.score += 100;
    this.correctPulseTimestamp = now;
    this.scorePopEvent = { x: targetX, y: targetY, points: 100, timestamp: now };
    this.cueFeedback = {
      isCorrect: true,
      isWallWarning: false,
      message: "Correct!",
      direction: expected,
      arrow: DIRECTION_ARROWS[expected],
    };
    this.audio?.playSfxChime();

    // 5. Check exit collision to trigger level completion before timer expires
    if (this.checkExitCollision(targetX, targetY)) {
      this.isFinishing = true;
      this.#notify();
      this.#scheduleTimer(() => {
        if (this.status === "ready") {
          this.#clearTimers();
          this.status = "completed";
          this.cueState = "completed";
          this.celebrationTimestamp = performance.now();
          const timeBonus = this.remainingSeconds ? this.remainingSeconds * 10 : 0;
          this.score += 500 + timeBonus;
          this.audio?.playWin();
          this.completeCurrentLevel();
        }
      }, config.moveDurationMs + 80);
    } else {
      this.#notify();
      this.#scheduleTimer(() => {
        if (this.status === "ready") {
          this.triggerNextCue();
        }
      }, config.moveDurationMs + config.nextCueDelayMs);
    }

    return true;
  }

  /**
   * Return all cardinal directions from the player's current cell that are not walls.
   * @returns {Array<"up" | "down" | "left" | "right">}
   */
  getValidDirections() {
    const valid = [];
    for (const [dir, { dx, dy }] of Object.entries(DIRECTION_DELTAS)) {
      if (!this.checkWallCollision(this.player.x + dx, this.player.y + dy)) {
        valid.push(dir);
      }
    }
    return valid;
  }

  /**
   * Immutable snapshot for UI and Canvas rendering.
   */
  getSnapshot() {
    const isCountdown = this.timeLimitSeconds !== null;
    return {
      status: this.status,
      cueState: this.cueState,
      level: { ...this.currentLevel },
      score: this.score,
      maxLives: this.maxLives,
      lives: this.lives,
      isRecovering: this.cueState === "recovering",
      lifeLostEvent: this.lifeLostEvent ? { ...this.lifeLostEvent } : null,
      isCountdown,
      timeLimitSeconds: this.timeLimitSeconds,
      remainingSeconds: this.remainingSeconds,
      elapsedSeconds: this.elapsedSeconds,
      displaySeconds: isCountdown ? this.remainingSeconds : this.elapsedSeconds,
      failureReason: this.failureReason,
      failureCode: this.failureCode,
      cueDisplay: this.#buildCueDisplay(),
      maze: this.maze.getState(),
      player: this.player.getState(),
      blockers: this.obstacles.getSnapshots(),
      wallWarning: this.wallWarning ? { ...this.wallWarning } : null,
      moveTrail: this.moveTrail ? { ...this.moveTrail } : null,
      lastAction: this.lastAction,
      pulseTimestamp: this.pulseTimestamp,
      correctPulseTimestamp: this.correctPulseTimestamp,
      incorrectPulseTimestamp: this.incorrectPulseTimestamp,
      failPulseTimestamp: this.failPulseTimestamp,
      celebrationTimestamp: this.celebrationTimestamp,
      scorePopEvent: this.scorePopEvent ? { ...this.scorePopEvent } : null,
    };
  }

  // Deduct at most one life per collision event via the recovering guard, then respawn safely off patrol lanes.
  #loseLife(reason, impactX, impactY, now = performance.now(), isWall = false) {
    if (this.status !== "ready" || this.cueState === "recovering" || now < this.recoveryUntil) {
      return;
    }

    this.lives = Math.max(0, (this.lives ?? 1) - 1);
    this.failPulseTimestamp = now;
    this.lifeLostEvent = {
      timestamp: now,
      reason,
      x: impactX,
      y: impactY,
      remainingLives: this.lives,
    };

    if (this.lives <= 0) {
      this.#triggerFailure("All 3 lives have been lost!", "lives", now);
      return;
    }

    this.#clearTimers();
    this.cueState = "recovering";
    this.recoveryUntil = now + RECOVERY_DURATION_MS;
    this.expectedDirection = null;
    this.cueFeedback = {
      isCorrect: false,
      isWallWarning: isWall,
      isLifeLost: true,
      message: `${reason} (${this.lives} ${this.lives === 1 ? "life" : "lives"} left)`,
      direction: null,
      arrow: "♥",
    };

    // Reset player to last safe off-lane position (or start cell if unavailable)
    const candidate = this.lastSafePos || { x: this.maze.start.col, y: this.maze.start.row };
    const safePos =
      !this.checkWallCollision(candidate.x, candidate.y) &&
      !this.obstacles.checkCollision(candidate.x, candidate.y) &&
      !this.obstacles.isOnPatrolLane(candidate.x, candidate.y)
        ? candidate
        : { x: this.maze.start.col, y: this.maze.start.row };
    this.player.reset(safePos.x, safePos.y);

    this.audio?.playLifeLost();
    this.#notify();

    this.#scheduleTimer(() => {
      if (this.status === "ready") {
        this.recoveryUntil = 0;
        this.triggerNextCue();
      }
    }, RECOVERY_DURATION_MS);
  }

  #triggerFailure(reason, code = "blocker", now = performance.now()) {
    this.#clearTimers();
    this.status = "failed";
    this.cueState = "failed";
    this.failureReason = reason;
    this.failureCode = code;
    this.failPulseTimestamp = now;
    this.audio?.playFail();
    this.#notify();
  }

  // Enforce a brief listening lock so the player hears the full drum pattern before input opens.
  #playCueAndOpenInput(direction) {
    this.#clearTimers();
    const config = this.#getCueConfig();
    const seq = ++this.cueSequence;

    this.expectedDirection = direction;
    this.cueFeedback = null;
    this.cueState = "listening";
    this.pulseTimestamp = performance.now();
    this.audio?.playDirectionCue(direction);
    this.#notify();

    this.#scheduleTimer(() => {
      if (this.status === "ready" && this.cueSequence === seq && this.cueState === "listening") {
        this.cueState = "awaiting_input";
        this.#notify();
      }
    }, config.listenLockMs);
  }

  #buildCueDisplay() {
    if (this.cueState === "waiting") {
      return {
        symbol: "⏳",
        text: "Blocker crossing — hold...",
        tone: "listening",
        canReplay: false,
      };
    }

    if (this.cueState === "listening") {
      return {
        symbol: "♫",
        text: "Listen carefully...",
        tone: "listening",
        canReplay: false,
      };
    }

    if (this.cueState === "awaiting_input") {
      return {
        symbol: "?",
        text: "Your turn — press matching key",
        tone: "awaiting",
        canReplay: true,
      };
    }

    if (this.cueState === "recovering" && this.cueFeedback) {
      return {
        symbol: "♥",
        text: this.cueFeedback.message,
        tone: "incorrect",
        isWallWarning: Boolean(this.cueFeedback.isWallWarning),
        canReplay: false,
      };
    }

    if (this.cueState === "feedback" && this.cueFeedback) {
      return {
        symbol: this.cueFeedback.arrow,
        text: this.cueFeedback.message,
        tone: this.cueFeedback.isCorrect ? "correct" : "incorrect",
        isWallWarning: Boolean(this.cueFeedback.isWallWarning),
        canReplay: false,
      };
    }

    if (this.status === "completed") {
      return {
        symbol: "★",
        text: "Level Complete!",
        tone: "correct",
        canReplay: false,
      };
    }

    if (this.status === "failed") {
      const failText =
        this.failureCode === "lives"
          ? "Game Over!"
          : this.failureCode === "timeout"
            ? "Time's Up!"
            : "Blocker Collision!";
      return {
        symbol: "✕",
        text: failText,
        tone: "incorrect",
        canReplay: false,
      };
    }

    return {
      symbol: "♫",
      text: "Awaiting Cue",
      tone: "idle",
      canReplay: false,
    };
  }

  #getCueConfig() {
    return {
      ...DEFAULT_CUE_CONFIG,
      ...(this.currentLevel?.cueConfig || {}),
    };
  }

  #scheduleTimer(fn, delayMs) {
    const id = setTimeout(() => {
      this.pendingTimers.delete(id);
      fn();
    }, delayMs);
    this.pendingTimers.add(id);
    return id;
  }

  #clearTimers() {
    this.pendingTimers.forEach((id) => clearTimeout(id));
    this.pendingTimers.clear();
  }

  #resetStageState() {
    this.#clearTimers();
    const config = this.#getCueConfig();
    const now = performance.now();
    this.maze.reset(this.currentLevel.id);
    this.player.moveDuration = config.moveDurationMs;
    this.player.reset(this.maze.start.col, this.maze.start.row);
    this.obstacles.reset(this.maze, now, this.currentLevel?.blockerSpeedScale || 1);

    const limit = this.currentLevel?.timeLimitSeconds;
    this.timeLimitSeconds = typeof limit === "number" && limit > 0 ? limit : null;
    this.remainingSeconds = this.timeLimitSeconds;

    const livesLimit = this.currentLevel?.maxLives;
    this.maxLives = typeof livesLimit === "number" && livesLimit > 0 ? livesLimit : null;
    this.lives = this.maxLives;
    this.lastSafePos = { x: this.maze.start.col, y: this.maze.start.row };
    this.recoveryUntil = 0;
    this.lifeLostEvent = null;

    this.cueState = "idle";
    this.cueWaitRetries = 0;
    this.expectedDirection = null;
    this.cueFeedback = null;
    this.failureReason = null;
    this.failureCode = null;
    this.isFinishing = false;
    this.previousCell = null;
    this.wallWarning = null;
    this.moveTrail = null;
    this.score = 0;
    this.elapsedMs = 0;
    this.elapsedSeconds = 0;
    this.lastTickTime = 0;
    this.lastAction = null;
    this.pulseTimestamp = 0;
    this.correctPulseTimestamp = 0;
    this.incorrectPulseTimestamp = 0;
    this.failPulseTimestamp = 0;
    this.celebrationTimestamp = 0;
    this.scorePopEvent = null;
  }

  #notify() {
    this.onStateChange(this.getSnapshot());
  }
}
