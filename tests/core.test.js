import test from "node:test";
import assert from "node:assert/strict";

// Provide minimal in-memory window.localStorage shim for Node module tests
const memStorage = new Map();
if (typeof globalThis.window === "undefined") {
  globalThis.window = {
    localStorage: {
      getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
      setItem: (k, v) => memStorage.set(k, String(v)),
      removeItem: (k) => memStorage.delete(k),
    },
  };
}

import { Maze, ObstacleSystem } from "../js/maze.js";
import { Player } from "../js/player.js";
import { GameEngine } from "../js/game.js";
import { AudioEngine, DEFAULT_AUDIO_SETTINGS } from "../js/audio.js";
import { completeLevel, getLevelById, isLevelUnlocked } from "../js/levels.js";

test("Maze layouts expose valid BFS routes and enforce walls", () => {
  const level1 = new Maze("level-1");
  const level2 = new Maze("level-2");

  assert.ok(level1.findShortestPath().length > 1, "Level 1 should have a valid BFS route");
  assert.ok(level2.findShortestPath().length > 1, "Level 2 should have a valid BFS route");
  assert.equal(level1.isWalkable(0, 0), false, "Outer border must be a wall");
  assert.equal(level1.isWalkable(level1.start.row, level1.start.col), true);
});

test("Player enforces single-step cardinal moves and handles zero duration safely", () => {
  const player = new Player(1, 1);
  assert.equal(player.startMove(2, 2, "right", 100), false, "Diagonal movement must be rejected");
  assert.equal(player.startMove(2, 1, "right", 100), true, "Cardinal movement must succeed");
  assert.equal(player.startMove(3, 1, "right", 110), false, "Simultaneous movement while moving must be locked");

  player.moveDuration = 0;
  player.update(100);
  assert.equal(Number.isNaN(player.renderX), false, "Zero duration must not produce NaN coordinates");
});

test("ObstacleSystem blockers reverse cleanly at patrol bounds and never enter walls", () => {
  const maze = new Maze("level-2");
  const obstacles = new ObstacleSystem();
  obstacles.reset(maze, 1000);

  for (let i = 1; i <= 15; i += 1) {
    obstacles.update(1000 + i * 1250, maze);
    for (const blocker of obstacles.blockers) {
      assert.equal(maze.isWalkable(blocker.y, blocker.x), true, `${blocker.id} must stay walkable`);
      assert.ok(blocker.x >= blocker.minX && blocker.x <= blocker.maxX);
      assert.ok(blocker.y >= blocker.minY && blocker.y <= blocker.maxY);
    }
  }
});

test("GameEngine Level 2 3-life survival, timeout loss, and pause-during-finish", () => {
  const silentAudio = {
    playDirectionCue() {},
    playSfxChime() {},
    playMismatch() {},
    playLifeLost() {},
    playWin() {},
    playFail() {},
  };

  const game = new GameEngine({ audio: silentAudio });
  // Level 2 requires Level 1 completion first; verify locked state then complete Level 1
  assert.equal(game.selectLevel("level-1"), true);
  game.start();
  game.completeCurrentLevel();
  game.stop();

  assert.equal(game.selectLevel("level-2"), true);
  game.start();
  assert.equal(game.getSnapshot().lives, 3);

  // Trigger 3 wall hits using forced wall direction
  const startPos = game.getSnapshot().player;
  const wallDir = ["up", "down", "left", "right"].find((dir) => {
    const deltas = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const [dx, dy] = deltas[dir];
    return game.checkWallCollision(startPos.x + dx, startPos.y + dy);
  });
  assert.ok(wallDir, "Level 2 start should border at least one wall");

  for (let expectedLives = 2; expectedLives >= 0; expectedLives -= 1) {
    game.recoveryUntil = 0;
    game.cueState = "awaiting_input";
    game.expectedDirection = wallDir;
    game.handleInput(wallDir);
    assert.equal(game.getSnapshot().lives, expectedLives);
  }
  assert.equal(game.getSnapshot().status, "failed");

  // Restart restores all 3 lives, and countdown expiration triggers timeout failure
  game.start();
  assert.equal(game.getSnapshot().lives, 3);
  game.advanceClock(75000);
  assert.equal(game.getSnapshot().status, "failed");
  assert.equal(game.getSnapshot().failureCode, "timeout");

  // Pausing and resuming while finishing must still complete the level
  game.start();
  game.isFinishing = true;
  game.togglePause();
  game.togglePause();
  assert.equal(game.getSnapshot().status, "completed");
  game.stop();
});

test("AudioEngine clamps/resets settings and levels.js manages unlocks safely", () => {
  window.localStorage.removeItem("drumMaze.progression.v1");
  window.localStorage.removeItem("drumMaze.settings.v1");

  assert.equal(isLevelUnlocked("level-1"), true);
  assert.equal(isLevelUnlocked("level-2"), false);
  assert.equal(isLevelUnlocked("non-existent"), false);
  assert.equal(getLevelById("non-existent").id, "level-1");

  completeLevel("level-1");
  assert.equal(isLevelUnlocked("level-2"), true);

  const audio = new AudioEngine();
  audio.setCueVolume(1.5);
  audio.setSfxVolume(-0.4);
  audio.setMasterEnabled(false);

  assert.equal(audio.getCueVolume(), 1);
  assert.equal(audio.getSfxVolume(), 0);
  assert.equal(audio.isMasterEnabled(), false);
  assert.deepEqual(audio.resetSettings(), DEFAULT_AUDIO_SETTINGS);
});
