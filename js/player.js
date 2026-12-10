const DEFAULT_MOVE_DURATION_MS = 140;
const BUMP_DURATION_MS = 160;

/**
 * Grid-based player model with smooth cell-to-cell interpolation
 * and movement locking to prevent overlapping diagonal/simultaneous steps.
 */
export class Player {
  /**
   * @param {number} [x=1] Initial grid column
   * @param {number} [y=1] Initial grid row
   */
  constructor(x = 1, y = 1) {
    this.moveDuration = DEFAULT_MOVE_DURATION_MS;
    this.reset(x, y);
  }

  /**
   * Reset player grid and visual coordinates to (x, y).
   * @param {number} [x=1]
   * @param {number} [y=1]
   */
  reset(x = 1, y = 1) {
    this.x = x;
    this.y = y;
    this.fromX = x;
    this.fromY = y;
    this.renderX = x;
    this.renderY = y;
    this.isMoving = false;
    this.moveStartTime = 0;
    this.facing = "down";
    this.bumpDir = null;
    this.bumpStartTime = 0;
  }

  /**
   * Begin a single-cell cardinal move from current (x, y) to (targetX, targetY).
   * @param {number} targetX
   * @param {number} targetY
   * @param {"up" | "down" | "left" | "right"} direction
   * @param {number} [now=performance.now()]
   * @returns {boolean}
   */
  startMove(targetX, targetY, direction, now = performance.now()) {
    if (this.isMoving) return false;

    const dx = targetX - this.x;
    const dy = targetY - this.y;
    // Enforce strictly single-step orthogonal movement (no diagonals)
    if (Math.abs(dx) + Math.abs(dy) !== 1) {
      return false;
    }

    this.fromX = this.x;
    this.fromY = this.y;
    this.x = targetX;
    this.y = targetY;
    this.facing = direction;
    this.isMoving = true;
    this.moveStartTime = now;
    this.bumpDir = null;
    return true;
  }

  /**
   * Trigger a non-moving wall/boundary bump feedback in the attempted direction.
   * @param {"up" | "down" | "left" | "right"} direction
   * @param {number} [now=performance.now()]
   */
  triggerBump(direction, now = performance.now()) {
    if (this.isMoving) return;
    this.facing = direction;
    this.bumpDir = direction;
    this.bumpStartTime = now;
  }

  /**
   * Advance smooth cubic ease-out cell transition and bump feedback decay.
   * Guards against zero or negative moveDuration values.
   * @param {number} [now=performance.now()]
   */
  update(now = performance.now()) {
    const safeNow = Number.isFinite(now) ? now : performance.now();
    if (this.isMoving) {
      const duration = Math.max(1, Number(this.moveDuration) || DEFAULT_MOVE_DURATION_MS);
      const elapsed = Math.max(0, safeNow - this.moveStartTime);
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);

      this.renderX = this.fromX + (this.x - this.fromX) * eased;
      this.renderY = this.fromY + (this.y - this.fromY) * eased;

      if (t >= 1) {
        this.renderX = this.x;
        this.renderY = this.y;
        this.fromX = this.x;
        this.fromY = this.y;
        this.isMoving = false;
      }
    } else {
      this.renderX = this.x;
      this.renderY = this.y;
    }

    if (this.bumpDir && safeNow - this.bumpStartTime >= BUMP_DURATION_MS) {
      this.bumpDir = null;
    }
  }

  /**
   * Immutable snapshot of player state for rendering.
   */
  getState() {
    return {
      x: this.x,
      y: this.y,
      col: this.x,
      row: this.y,
      renderX: this.renderX,
      renderY: this.renderY,
      isMoving: this.isMoving,
      facing: this.facing,
      bumpDir: this.bumpDir,
      bumpStartTime: this.bumpStartTime,
      bumpDuration: BUMP_DURATION_MS,
    };
  }
}
