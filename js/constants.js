/**
 * Canonical movement directions and grid coordinate helpers shared across game logic and audio.
 */
export const VALID_DIRECTIONS = Object.freeze(["up", "down", "left", "right"]);

export const DIRECTION_DELTAS = Object.freeze({
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
});

export const DIRECTION_ARROWS = Object.freeze({
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
});
