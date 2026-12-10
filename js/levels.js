const PROGRESSION_STORAGE_KEY = "drumMaze.progression.v1";

/**
 * Canonical level definitions for Drum Maze.
 */
const LEVELS = [
  {
    id: "level-1",
    number: 1,
    name: "Level 1 – Rhythm Training",
    shortName: "Rhythm Training",
    description:
      "Learn the directional drum cues and navigate the maze at your own pace.",
    mode: "Training",
    bpm: 100,
    difficulty: "Easy",
    defaultUnlocked: true,
    unlockHint: "",
    timeLimitSeconds: null,
    maxLives: null,
    hideControlHints: false,
    blockerSpeedScale: 1,
    cueConfig: {
      listenLockMs: 320,
      nextCueDelayMs: 560,
      retryDelayMs: 680,
      moveDurationMs: 150,
      preferForward: true,
    },
  },
  {
    id: "level-2",
    number: 2,
    name: "Level 2 – Rhythm Challenge",
    shortName: "Rhythm Challenge",
    description:
      "Beat the 75s countdown while dodging moving blockers and faster cues.",
    mode: "Challenge",
    bpm: 130,
    difficulty: "Challenge",
    defaultUnlocked: false,
    unlockHint: "Complete Level 1 to unlock.",
    timeLimitSeconds: 75,
    maxLives: 3,
    hideControlHints: true,
    blockerSpeedScale: 1,
    cueConfig: {
      listenLockMs: 260,
      nextCueDelayMs: 220,
      retryDelayMs: 360,
      moveDurationMs: 110,
      preferForward: true,
    },
  },
];

function loadProgressionState() {
  const fallback = {
    unlockedIds: ["level-1"],
    completedIds: [],
  };

  try {
    const raw = window.localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);

    const unlocked = new Set(["level-1"]);
    if (Array.isArray(parsed.unlockedIds)) {
      parsed.unlockedIds.forEach((id) => {
        if (typeof id === "string") unlocked.add(id);
      });
    }

    const completed = new Set();
    if (Array.isArray(parsed.completedIds)) {
      parsed.completedIds.forEach((id) => {
        if (typeof id === "string") completed.add(id);
      });
    }

    // Ensure Level 2 unlocks whenever Level 1 has been completed.
    if (completed.has("level-1")) {
      unlocked.add("level-2");
    }

    return {
      unlockedIds: Array.from(unlocked),
      completedIds: Array.from(completed),
    };
  } catch {
    return fallback;
  }
}

function saveProgressionState(state) {
  try {
    window.localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

/**
 * Check whether a level is currently unlocked.
 * @param {string} levelId
 * @returns {boolean}
 */
export function isLevelUnlocked(levelId) {
  const level = LEVELS.find((entry) => entry.id === levelId);
  if (!level) return false;
  if (level.defaultUnlocked) return true;

  const state = loadProgressionState();
  return state.unlockedIds.includes(levelId);
}

/**
 * Mark a level as completed and unlock the subsequent level.
 * Persists progression in localStorage.
 * @param {string} levelId
 */
export function completeLevel(levelId) {
  const state = loadProgressionState();
  const unlocked = new Set(state.unlockedIds);
  const completed = new Set(state.completedIds);

  completed.add(levelId);
  if (levelId === "level-1") {
    unlocked.add("level-2");
  }

  const nextState = {
    unlockedIds: Array.from(unlocked),
    completedIds: Array.from(completed),
  };
  saveProgressionState(nextState);
  return nextState;
}

/**
 * Return shallow copies of all levels enriched with unlocked/completed flags.
 */
export function getLevels() {
  const state = loadProgressionState();
  return LEVELS.map((level) => ({
    ...level,
    unlocked: level.defaultUnlocked || state.unlockedIds.includes(level.id),
    completed: state.completedIds.includes(level.id),
  }));
}

/**
 * Find a level descriptor by ID, falling back to Level 1.
 * @param {string} id
 */
export function getLevelById(id) {
  const found = LEVELS.find((level) => level.id === id) || LEVELS[0];
  const state = loadProgressionState();
  return {
    ...found,
    unlocked: found.defaultUnlocked || state.unlockedIds.includes(found.id),
    completed: state.completedIds.includes(found.id),
  };
}
