import { CELL_TYPES } from "./maze.js";

/**
 * UI and HTML5 Canvas rendering layer.
 * Kept separate from GameEngine so rendering and DOM updates stay decoupled from logic.
 */
export class UIManager {
  /**
   * @param {{game: import("./game.js").GameEngine, audio: import("./audio.js").AudioEngine}} deps
   */
  constructor({ game, audio }) {
    this.game = game;
    this.audio = audio;

    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;

    this.levelsGrid = document.getElementById("levels-grid");
    this.levelsNotice = document.getElementById("levels-notice");
    this.levelsProgressBadge = document.getElementById("levels-progress-badge");

    this.hudLevelNum = document.getElementById("hud-level-num");
    this.hudLevelName = document.getElementById("game-heading");
    this.hudLivesBox = document.getElementById("hud-lives-box");
    this.hudLives = document.getElementById("hud-lives");
    this.hudScoreBox = document.getElementById("hud-score-box");
    this.hudScore = document.getElementById("hud-score");
    this.hudTimerBox = document.getElementById("hud-timer-box");
    this.hudTimerLabel = document.getElementById("hud-timer-label");
    this.hudTimer = document.getElementById("hud-timer");
    this.pauseBtn = document.getElementById("btn-pause");
    this.resumeBtn = document.getElementById("btn-resume");
    this.pauseOverlay = document.getElementById("game-pause-overlay");
    this.completeOverlay = document.getElementById("game-complete-overlay");
    this.completeSummary = document.getElementById("complete-summary");
    this.nextLevelBtn = document.getElementById("btn-next-level");
    this.playAgainBtn = document.getElementById("btn-play-again");
    this.failedOverlay = document.getElementById("game-failed-overlay");
    this.failedTitle = document.getElementById("failed-title");
    this.failedReason = document.getElementById("failed-reason");
    this.failedScore = document.getElementById("failed-score");
    this.retryLevelBtn = document.getElementById("btn-retry-level");
    this.canvasFrame = this.canvas?.closest(".canvas-frame") || null;
    this.hudAudioToggleBtn = document.getElementById("hud-audio-toggle");
    this.hudCueBadge = document.getElementById("hud-cue-badge");
    this.hudCueArrow = document.getElementById("hud-cue-arrow");
    this.hudCueLabel = document.getElementById("hud-cue-label");
    this.replayCueBtn = document.getElementById("btn-replay-cue");
    this.touchToggleBtn = document.getElementById("btn-touch-toggle");
    this.gameBottomBar = document.getElementById("game-bottom-bar");
    this.gameDpad = document.getElementById("game-dpad");
    this.gameInstruction = document.getElementById("game-instruction");
    this.gameScreen = document.getElementById("screen-game");

    this.lastRenderedLives = null;
    this.lastRenderedScore = 0;
    this.lastLevelId = null;
    this.lastActionPulseTimestamp = 0;
    this.touchPadOverride = null;
    this.lifeShakeTimer = null;
    this.scorePopTimer = null;

    this.audioToggleBtn = document.getElementById("btn-audio-toggle");
    this.masterSoundInput = document.getElementById("setting-master-sound");
    this.masterStateLabel = document.getElementById("setting-master-state");
    this.cueVolumeInput = document.getElementById("setting-cue-volume");
    this.cueValueLabel = document.getElementById("setting-cue-value");
    this.sfxVolumeInput = document.getElementById("setting-sfx-volume");
    this.sfxValueLabel = document.getElementById("setting-sfx-value");
    this.resetSettingsBtn = document.getElementById("btn-reset-settings");
    this.settingsFeedback = document.getElementById("settings-feedback");
    this.howToScreen = document.getElementById("screen-how-to-play");

    this.rafId = null;
    this.canvasWidth = 0;
    this.canvasHeight = 0;
    this.canvasDpr = 1;
    this.cueTimers = new Map();
    this.feedbackTimer = null;
    this.noticeTimer = null;
    this.dpadTimer = null;
    this.onSelectLevel = () => {};

    this.boundResize = () => this.resizeCanvas();
  }

  /**
   * Bind DOM control events and initial UI state.
   * @param {Array<object>} levels
   * @param {(levelId: string) => void} onSelectLevel
   */
  init(levels, onSelectLevel) {
    this.onSelectLevel = typeof onSelectLevel === "function" ? onSelectLevel : () => {};
    this.renderLevels(levels, this.onSelectLevel);
    this.#bindAudioControls();
    this.#bindHowToPreview();
    this.updateHUD(this.game.getSnapshot());
    this.syncAudioUI();

    window.addEventListener("resize", this.boundResize);
    if (this.canvas?.parentElement && typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  /**
   * Populate the Level Select screen cards with locked/unlocked visual states.
   * @param {Array<object>} levels
   * @param {(levelId: string) => void} [onSelectLevel]
   */
  renderLevels(levels, onSelectLevel = this.onSelectLevel) {
    if (!this.levelsGrid) return;
    this.onSelectLevel = typeof onSelectLevel === "function" ? onSelectLevel : this.onSelectLevel;
    this.clearLevelNotice();
    this.levelsGrid.innerHTML = "";

    const unlockedCount = levels.filter((lvl) => lvl.unlocked).length;
    if (this.levelsProgressBadge) {
      this.levelsProgressBadge.textContent = `${unlockedCount} / ${levels.length} Unlocked`;
    }

    levels.forEach((level) => {
      const card = document.createElement("article");
      card.className = `level-card ${level.unlocked ? "is-unlocked" : "is-locked"}`;
      card.dataset.levelId = level.id;

      const topRow = document.createElement("div");
      topRow.className = "level-card-top";

      const statusPill = document.createElement("span");
      statusPill.className = `level-status-pill ${
        level.unlocked ? "level-status-available" : "level-status-locked"
      }`;
      statusPill.append(
        this.#createStatusIcon(level.unlocked),
        document.createTextNode(level.unlocked ? "AVAILABLE" : "LOCKED")
      );

      const meta = document.createElement("span");
      meta.className = "level-card-meta";
      meta.textContent = `${level.mode} • ${level.bpm} BPM`;
      topRow.append(statusPill, meta);

      const body = document.createElement("div");
      body.className = "level-card-body";

      const title = document.createElement("h3");
      title.className = "level-card-title";
      title.textContent = level.name;

      const desc = document.createElement("p");
      desc.className = "level-card-desc";
      desc.textContent = level.description;

      body.append(title, desc);

      if (!level.unlocked && level.unlockHint) {
        const lockBanner = document.createElement("div");
        lockBanner.className = "level-lock-banner";
        lockBanner.append(
          this.#createStatusIcon(false),
          document.createTextNode(level.unlockHint)
        );
        body.appendChild(lockBanner);
      }

      const actions = document.createElement("div");
      actions.className = "level-card-actions";

      if (level.unlocked) {
        const playBtn = document.createElement("button");
        playBtn.type = "button";
        playBtn.className = "btn btn-primary btn-arcade level-play-btn";
        playBtn.textContent = "PLAY LEVEL";
        playBtn.addEventListener("click", () => {
          this.audio.ensureContext();
          this.audio.playSfxChime();
          this.onSelectLevel(level.id);
        });
        actions.appendChild(playBtn);
      } else {
        const lockedBtn = document.createElement("button");
        lockedBtn.type = "button";
        lockedBtn.className = "btn btn-secondary level-locked-btn";
        lockedBtn.setAttribute("aria-disabled", "true");
        lockedBtn.textContent = "LOCKED";
        lockedBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          this.#handleLockedLevelClick(card, level);
        });
        card.addEventListener("click", () => {
          this.#handleLockedLevelClick(card, level);
        });
        actions.appendChild(lockedBtn);
      }

      card.append(topRow, body, actions);
      this.levelsGrid.appendChild(card);
    });
  }

  /**
   * Clear any visible level-lock notification banner.
   */
  clearLevelNotice() {
    if (!this.levelsNotice) return;
    this.levelsNotice.hidden = true;
    this.levelsNotice.textContent = "";
    if (this.noticeTimer) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
  }

  /**
   * Sync HUD labels, pause overlay, cue indicator, and active dpad highlight.
   * @param {ReturnType<import("./game.js").GameEngine["getSnapshot"]>} snapshot
   */
  updateHUD(snapshot) {
    if (this.hudLevelNum) {
      this.hudLevelNum.textContent = `LVL ${snapshot.level.number || 1}`;
    }
    if (this.hudLevelName) {
      this.hudLevelName.textContent = snapshot.level.name;
    }
    if (snapshot.level.id !== this.lastLevelId) {
      this.lastLevelId = snapshot.level.id;
      this.touchPadOverride = null;
    }

    const hideHints = Boolean(snapshot.level.hideControlHints);
    const showDpad = this.touchPadOverride !== null ? this.touchPadOverride : !hideHints;
    if (this.gameDpad) {
      this.gameDpad.hidden = !showDpad;
    }
    if (this.touchToggleBtn) {
      this.touchToggleBtn.setAttribute("aria-pressed", String(showDpad));
      this.touchToggleBtn.classList.toggle("is-active", showDpad);
    }
    if (this.gameBottomBar) {
      this.gameBottomBar.classList.toggle("is-hints-hidden", !showDpad);
    }
    if (this.gameInstruction) {
      this.gameInstruction.innerHTML = hideHints
        ? "Listen to the drum cues and <strong>avoid walls &amp; moving blockers</strong>. Control hints are hidden!"
        : "Listen for the drum cue and use <strong>Arrow keys</strong> or <strong>WASD</strong> to reach the glowing exit.";
    }
    this.#renderLivesHUD(snapshot.lives, snapshot.maxLives);
    if (this.hudScore) {
      const nextScore = snapshot.score ?? 0;
      this.hudScore.textContent = String(nextScore);
      if (nextScore > this.lastRenderedScore && this.hudScoreBox) {
        this.hudScoreBox.classList.add("is-score-pop");
        if (this.scorePopTimer) {
          window.clearTimeout(this.scorePopTimer);
        }
        this.scorePopTimer = window.setTimeout(() => {
          this.hudScoreBox?.classList.remove("is-score-pop");
          this.scorePopTimer = null;
        }, 220);
      }
      this.lastRenderedScore = nextScore;
    }
    if (this.hudTimer) {
      const displaySec = Math.max(0, Math.floor(snapshot.displaySeconds ?? 0));
      const mins = String(Math.floor(displaySec / 60)).padStart(2, "0");
      const secs = String(displaySec % 60).padStart(2, "0");
      this.hudTimer.textContent = `${mins}:${secs}`;
    }
    if (this.hudTimerLabel) {
      this.hudTimerLabel.textContent = snapshot.isCountdown ? "TIME LEFT" : "TIME";
    }
    if (this.hudTimerBox) {
      const isCountdown = Boolean(snapshot.isCountdown);
      const rem = snapshot.remainingSeconds ?? 999;
      this.hudTimerBox.classList.toggle("is-countdown", isCountdown);
      this.hudTimerBox.classList.toggle("is-warning", isCountdown && rem <= 15 && rem > 8);
      this.hudTimerBox.classList.toggle("is-urgent", isCountdown && rem <= 8);
    }

    const isPaused = snapshot.status === "paused";
    const isCompleted = snapshot.status === "completed";
    const isFailed = snapshot.status === "failed";
    if (this.pauseBtn) {
      this.pauseBtn.textContent = isPaused ? "RESUME" : "PAUSE";
      this.pauseBtn.setAttribute("aria-pressed", String(isPaused));
      this.pauseBtn.disabled = isCompleted || isFailed;
    }
    if (this.pauseOverlay) {
      this.pauseOverlay.hidden = !isPaused;
    }
    if (this.completeOverlay) {
      this.completeOverlay.hidden = !isCompleted;
      if (isCompleted && this.completeSummary) {
        const total = Math.max(0, Math.floor(snapshot.elapsedSeconds ?? 0));
        const mins = String(Math.floor(total / 60)).padStart(2, "0");
        const secs = String(total % 60).padStart(2, "0");
        this.completeSummary.textContent = `Score: ${snapshot.score} • Time: ${mins}:${secs}`;
      }
      if (this.nextLevelBtn) {
        this.nextLevelBtn.hidden = snapshot.level.id !== "level-1";
      }
    }
    if (this.failedOverlay) {
      this.failedOverlay.hidden = !isFailed;
      if (isFailed) {
        if (this.failedTitle) {
          this.failedTitle.textContent =
            snapshot.failureCode === "timeout" ? "TIME'S UP!" : "GAME OVER";
        }
        if (this.failedReason && snapshot.failureReason) {
          this.failedReason.textContent = snapshot.failureReason;
        }
        if (this.failedScore) {
          this.failedScore.textContent = `Final Score: ${snapshot.score ?? 0}`;
        }
        if (this.retryLevelBtn) {
          this.retryLevelBtn.textContent =
            snapshot.level.id === "level-2" ? "RETRY LEVEL 2" : "RETRY LEVEL";
        }
      }
    }

    const cueDisplay = snapshot.cueDisplay;
    if (this.canvasFrame) {
      this.canvasFrame.classList.toggle("is-wall-warning", Boolean(cueDisplay?.isWallWarning));
      this.canvasFrame.classList.toggle("is-life-lost", Boolean(snapshot.isRecovering));
    }
    if (this.hudCueArrow && this.hudCueLabel && cueDisplay) {
      this.hudCueArrow.textContent = cueDisplay.symbol;
      this.hudCueLabel.textContent = cueDisplay.text;

      if (this.hudCueBadge) {
        this.hudCueBadge.classList.remove("is-listening", "is-awaiting", "is-correct", "is-incorrect");
        if (cueDisplay.tone !== "idle") {
          this.hudCueBadge.classList.add(`is-${cueDisplay.tone}`);
        }
      }

      this.hudCueLabel.classList.remove("is-correct", "is-incorrect");
      if (cueDisplay.tone === "correct" || cueDisplay.tone === "incorrect") {
        this.hudCueLabel.classList.add(`is-${cueDisplay.tone}`);
      }
    }

    if (this.replayCueBtn && cueDisplay) {
      this.replayCueBtn.disabled = !cueDisplay.canReplay;
    }

    if (snapshot.pulseTimestamp === 0) {
      this.lastActionPulseTimestamp = 0;
    }

    const dirArrows = { up: "↑", down: "↓", left: "←", right: "→" };
    if (
      snapshot.cueState === "feedback" &&
      snapshot.lastAction &&
      dirArrows[snapshot.lastAction] &&
      snapshot.pulseTimestamp > this.lastActionPulseTimestamp
    ) {
      this.lastActionPulseTimestamp = snapshot.pulseTimestamp;
      this.#pulseGameControls(snapshot.lastAction);
    }
  }

  /**
   * Sync audio UI controls with AudioEngine state.
   */
  syncAudioUI() {
    const masterEnabled = this.audio.isMasterEnabled();
    const muted = !masterEnabled;
    const cuePercent = Math.round(this.audio.getCueVolume() * 100);
    const sfxPercent = Math.round(this.audio.getSfxVolume() * 100);

    [this.audioToggleBtn, this.hudAudioToggleBtn].forEach((btn) => {
      if (!btn) return;
      btn.textContent = muted ? "Sound: Off" : "Sound: On";
      btn.setAttribute("aria-pressed", String(muted));
    });

    if (this.masterSoundInput) {
      this.masterSoundInput.checked = masterEnabled;
    }
    if (this.masterStateLabel) {
      this.masterStateLabel.textContent = masterEnabled ? "ON" : "OFF";
    }

    if (this.cueVolumeInput) {
      this.cueVolumeInput.value = String(cuePercent);
      this.cueVolumeInput.style.setProperty("--slider-pct", `${cuePercent}%`);
      this.cueVolumeInput.closest(".setting-row")?.classList.toggle("is-dimmed", muted);
    }
    if (this.cueValueLabel) {
      this.cueValueLabel.textContent = `${cuePercent}%`;
    }

    if (this.sfxVolumeInput) {
      this.sfxVolumeInput.value = String(sfxPercent);
      this.sfxVolumeInput.style.setProperty("--slider-pct", `${sfxPercent}%`);
      this.sfxVolumeInput.closest(".setting-row")?.classList.toggle("is-dimmed", muted);
    }
    if (this.sfxValueLabel) {
      this.sfxValueLabel.textContent = `${sfxPercent}%`;
    }
  }

  /**
   * Resize the Canvas backing buffer for crisp high-DPI rendering.
   */
  resizeCanvas() {
    if (!this.canvas || !this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scaledWidth = Math.floor(rect.width * dpr);
    const scaledHeight = Math.floor(rect.height * dpr);

    if (
      this.canvas.width === scaledWidth &&
      this.canvas.height === scaledHeight &&
      this.canvasDpr === dpr &&
      this.canvasWidth === rect.width &&
      this.canvasHeight === rect.height
    ) {
      return;
    }

    this.canvasWidth = rect.width;
    this.canvasHeight = rect.height;
    this.canvasDpr = dpr;

    this.canvas.width = scaledWidth;
    this.canvas.height = scaledHeight;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Start the Canvas render loop for the game screen.
   */
  startCanvasLoop() {
    this.resizeCanvas();
    if (this.rafId !== null) return;

    const renderFrame = (now) => {
      this.game.update(now);
      this.#drawStageFoundation(now);
      this.rafId = window.requestAnimationFrame(renderFrame);
    };
    this.rafId = window.requestAnimationFrame(renderFrame);
  }

  /**
   * Stop the Canvas render loop when leaving the game screen.
   */
  stopCanvasLoop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  #bindAudioControls() {
    [this.audioToggleBtn, this.hudAudioToggleBtn].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        this.audio.ensureContext();
        const nextEnabled = !this.audio.isMasterEnabled();
        this.audio.setMasterEnabled(nextEnabled);
        if (nextEnabled) {
          this.audio.playSfxChime();
        }
        this.syncAudioUI();
        this.#flashSettingsFeedback(nextEnabled ? "Sound: ON" : "Sound: OFF");
      });
    });

    [this.pauseBtn, this.resumeBtn].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.playHiHat();
        this.game.togglePause();
      });
    });

    if (this.masterSoundInput) {
      this.masterSoundInput.addEventListener("change", (event) => {
        this.audio.ensureContext();
        const enabled = Boolean(event.target.checked);
        this.audio.setMasterEnabled(enabled);
        if (enabled) {
          this.audio.playSfxChime();
        }
        this.syncAudioUI();
        this.#flashSettingsFeedback(enabled ? "Sound: ON" : "Sound: OFF");
      });
    }

    if (this.cueVolumeInput) {
      this.cueVolumeInput.addEventListener("input", (event) => {
        this.audio.ensureContext();
        const pct = Number(event.target.value);
        this.audio.setCueVolume(pct / 100);
        this.syncAudioUI();
        this.#flashSettingsFeedback(`Cue ${pct}%`);
      });

      this.cueVolumeInput.addEventListener("change", () => {
        this.audio.ensureContext();
        this.audio.playDirectionCue("up");
      });
    }

    if (this.replayCueBtn) {
      this.replayCueBtn.addEventListener("click", () => {
        this.audio.ensureContext();
        this.game.replayCurrentCue();
      });
    }

    if (this.touchToggleBtn) {
      this.touchToggleBtn.addEventListener("click", () => {
        const snapshot = this.game.getSnapshot();
        const currentlyShown =
          this.touchPadOverride !== null
            ? this.touchPadOverride
            : !Boolean(snapshot.level.hideControlHints);
        this.touchPadOverride = !currentlyShown;
        this.audio.ensureContext();
        this.audio.playHiHat();
        this.updateHUD(snapshot);
      });
    }

    if (this.playAgainBtn) {
      this.playAgainBtn.addEventListener("click", () => {
        this.audio.ensureContext();
        this.game.start();
      });
    }

    if (this.retryLevelBtn) {
      this.retryLevelBtn.addEventListener("click", () => {
        this.audio.ensureContext();
        this.game.start();
      });
    }

    if (this.nextLevelBtn) {
      this.nextLevelBtn.addEventListener("click", () => {
        this.audio.ensureContext();
        if (this.game.selectLevel("level-2")) {
          this.game.start();
        }
      });
    }

    if (this.sfxVolumeInput) {
      this.sfxVolumeInput.addEventListener("input", (event) => {
        this.audio.ensureContext();
        const pct = Number(event.target.value);
        this.audio.setSfxVolume(pct / 100);
        this.syncAudioUI();
        this.#flashSettingsFeedback(`SFX ${pct}%`);
      });

      this.sfxVolumeInput.addEventListener("change", () => {
        this.audio.ensureContext();
        this.audio.playSfxChime();
      });
    }

    if (this.resetSettingsBtn) {
      this.resetSettingsBtn.addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.resetSettings();
        this.syncAudioUI();
        this.audio.playSfxChime();
        this.#flashSettingsFeedback("Reset to defaults");
      });
    }
  }

  #pulseGameControls(direction) {
    if (this.hudCueBadge) {
      this.hudCueBadge.classList.add("is-pulsing");
    }
    const buttons = this.gameScreen
      ? this.gameScreen.querySelectorAll(`[data-control="${direction}"]`)
      : [];
    buttons.forEach((btn) => btn.classList.add("is-active-dir"));

    if (this.dpadTimer) {
      window.clearTimeout(this.dpadTimer);
    }
    this.dpadTimer = window.setTimeout(() => {
      this.hudCueBadge?.classList.remove("is-pulsing");
      this.gameScreen
        ?.querySelectorAll(".dpad-btn.is-active-dir")
        .forEach((btn) => btn.classList.remove("is-active-dir"));
      this.dpadTimer = null;
    }, 180);
  }

  #flashSettingsFeedback(message) {
    if (!this.settingsFeedback) return;
    this.settingsFeedback.textContent = message;
    this.settingsFeedback.classList.add("is-flash");

    if (this.feedbackTimer) {
      window.clearTimeout(this.feedbackTimer);
    }
    this.feedbackTimer = window.setTimeout(() => {
      this.settingsFeedback.classList.remove("is-flash");
      this.settingsFeedback.textContent = "Saved";
      this.feedbackTimer = null;
    }, 1100);
  }

  /**
   * Play and visually highlight a directional drum cue on the How to Play screen.
   * @param {string} direction
   */
  previewDirectionCue(direction) {
    if (!["up", "down", "left", "right"].includes(direction)) return;

    this.audio.ensureContext();
    this.audio.playDirectionCue(direction);

    if (!this.howToScreen) return;
    const targets = this.howToScreen.querySelectorAll(`[data-cue="${direction}"]`);
    targets.forEach((el) => el.classList.add("is-playing"));

    const existingTimer = this.cueTimers.get(direction);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }

    const timer = window.setTimeout(() => {
      targets.forEach((el) => el.classList.remove("is-playing"));
      this.cueTimers.delete(direction);
    }, 180);
    this.cueTimers.set(direction, timer);
  }

  #bindHowToPreview() {
    if (!this.howToScreen) return;
    const cueButtons = this.howToScreen.querySelectorAll("[data-cue]");
    cueButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const direction = btn.dataset.cue;
        if (direction) {
          this.previewDirectionCue(direction);
        }
      });
    });
  }

  #handleLockedLevelClick(card, level) {
    this.audio.ensureContext();
    this.audio.playHiHat();

    card.classList.remove("is-shaking");
    void card.offsetWidth;
    card.classList.add("is-shaking");

    if (this.levelsNotice) {
      this.levelsNotice.innerHTML = "";
      this.levelsNotice.append(
        this.#createStatusIcon(false),
        document.createTextNode(
          `${level.name} is locked. Please complete Level 1 first to unlock it.`
        )
      );
      this.levelsNotice.hidden = false;

      if (this.noticeTimer) {
        window.clearTimeout(this.noticeTimer);
      }
      this.noticeTimer = window.setTimeout(() => {
        this.clearLevelNotice();
      }, 3600);
    }
  }

  #createStatusIcon(unlocked) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("level-status-icon");

    const body = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    body.setAttribute("x", "4");
    body.setAttribute("y", "9");
    body.setAttribute("width", "12");
    body.setAttribute("height", "8");
    body.setAttribute("rx", "2");
    body.setAttribute("stroke", "currentColor");
    body.setAttribute("stroke-width", "1.8");

    const shackle = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shackle.setAttribute(
      "d",
      unlocked ? "M7 9V6.5a3 3 0 0 1 5.6-1.5" : "M7 9V6.5a3 3 0 0 1 6 0V9"
    );
    shackle.setAttribute("stroke", "currentColor");
    shackle.setAttribute("stroke-width", "1.8");
    shackle.setAttribute("stroke-linecap", "round");

    svg.append(body, shackle);
    return svg;
  }

  /**
   * Render the maze walls, pathways, player character, and glowing exit on Canvas
   * while preserving square cell proportions across resizes.
   * @param {number} now
   */
  #drawStageFoundation(now) {
    if (!this.ctx || !this.canvasWidth || !this.canvasHeight) return;

    const ctx = this.ctx;
    const w = this.canvasWidth;
    const h = this.canvasHeight;
    const snapshot = this.game.getSnapshot();
    const { rows, cols, grid, exit } = snapshot.maze;
    const player = snapshot.player;

    // Dark contrasting canvas backdrop
    ctx.fillStyle = "#101426";
    ctx.fillRect(0, 0, w, h);

    if (!grid || !rows || !cols) return;

    // Preserve square maze proportions regardless of canvas aspect ratio
    const padding = Math.max(12, Math.min(w, h) * 0.05);
    const cellSize = Math.floor(Math.min((w - padding * 2) / cols, (h - padding * 2) / rows));
    if (cellSize <= 0) return;

    const mazeW = cellSize * cols;
    const mazeH = cellSize * rows;
    const originX = Math.floor((w - mazeW) / 2);
    const originY = Math.floor((h - mazeH) / 2);

    // Outer maze frame glow
    ctx.fillStyle = "#12162b";
    ctx.beginPath();
    ctx.roundRect(originX - 4, originY - 4, mazeW + 8, mazeH + 8, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(118, 87, 213, 0.58)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const beatElapsed = snapshot.pulseTimestamp ? Math.max(0, now - snapshot.pulseTimestamp) : 9999;
    const beatGlow = Math.max(0, Math.min(1, 1 - beatElapsed / 280));

    // Draw maze cells using consistent arcade wall and pathway styling
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = originX + c * cellSize;
        const y = originY + r * cellSize;
        const cellType = grid[r][c];

        if (cellType === CELL_TYPES.WALL) {
          this.#drawWallCell(ctx, x, y, cellSize);
        } else {
          this.#drawPathCell(ctx, x, y, cellSize, r, c, beatGlow);
          if (cellType === CELL_TYPES.START) {
            this.#drawStartMarker(ctx, x, y, cellSize);
          }
        }
      }
    }

    // Draw subtle movement trail feedback on previous cell
    if (snapshot.moveTrail) {
      this.#drawMoveTrail(ctx, originX, originY, cellSize, snapshot.moveTrail, now);
    }

    // Draw wall collision warning flash on blocked cell
    if (snapshot.wallWarning) {
      this.#drawWallWarning(ctx, originX, originY, cellSize, snapshot.wallWarning, now);
    }

    // Draw animated Exit / Goal beacon
    if (exit) {
      const ex = originX + (exit.col + 0.5) * cellSize;
      const ey = originY + (exit.row + 0.5) * cellSize;
      this.#drawExitBeacon(ctx, ex, ey, cellSize, now);
    }

    // Draw Level 2 patrol track rails & moving blockers
    if (Array.isArray(snapshot.blockers) && snapshot.blockers.length > 0) {
      this.#drawPatrolRails(ctx, originX, originY, cellSize, snapshot.blockers);
      snapshot.blockers.forEach((blocker) => {
        this.#drawBlockerSprite(ctx, originX, originY, cellSize, blocker, now);
      });
    }

    // Draw animated directional Drum-Hero Player sprite
    if (player) {
      this.#drawPlayerSprite(
        ctx,
        originX,
        originY,
        cellSize,
        player,
        snapshot.pulseTimestamp,
        snapshot.correctPulseTimestamp,
        snapshot.incorrectPulseTimestamp,
        snapshot.isRecovering,
        now
      );
    }

    // Draw floating "+100" score pop on correct move
    if (snapshot.scorePopEvent) {
      this.#drawScorePop(ctx, originX, originY, cellSize, snapshot.scorePopEvent, now);
    }

    // Draw life-lost impact shockwave & -1 life callout
    if (snapshot.lifeLostEvent) {
      this.#drawLifeLostEffect(ctx, originX, originY, cellSize, snapshot.lifeLostEvent, now);
    }

    // Draw celebratory particles on level completion
    if (snapshot.celebrationTimestamp && exit) {
      this.#drawCelebrationParticles(
        ctx,
        originX + (exit.col + 0.5) * cellSize,
        originY + (exit.row + 0.5) * cellSize,
        cellSize,
        snapshot.celebrationTimestamp,
        now
      );
    }
  }

  #drawMoveTrail(ctx, originX, originY, cellSize, trail, now) {
    const elapsed = now - trail.timestamp;
    if (elapsed < 0 || elapsed > 360) return;

    const alpha = 1 - elapsed / 360;
    const cx = originX + (trail.x + 0.5) * cellSize;
    const cy = originY + (trail.y + 0.5) * cellSize;
    const r = cellSize * (0.18 + (1 - alpha) * 0.18);

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(54, 226, 180, ${(alpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  #drawWallWarning(ctx, originX, originY, cellSize, warning, now) {
    const elapsed = now - warning.timestamp;
    if (elapsed < 0 || elapsed > 360) return;
    if (warning.x < 0 || warning.y < 0) return;

    const alpha = 1 - elapsed / 360;
    const x = originX + warning.x * cellSize;
    const y = originY + warning.y * cellSize;

    ctx.fillStyle = `rgba(255, 107, 122, ${(alpha * 0.45).toFixed(3)})`;
    ctx.fillRect(x, y, cellSize, cellSize);
    ctx.strokeStyle = `rgba(255, 107, 122, ${(alpha * 0.95).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
  }

  #drawPatrolRails(ctx, originX, originY, cellSize, blockers) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 79, 109, 0.28)";
    ctx.lineWidth = Math.max(2, cellSize * 0.09);
    ctx.lineCap = "round";
    ctx.setLineDash([4, 6]);

    blockers.forEach((b) => {
      const x1 = originX + (b.minX + 0.5) * cellSize;
      const y1 = originY + (b.minY + 0.5) * cellSize;
      const x2 = originX + (b.maxX + 0.5) * cellSize;
      const y2 = originY + (b.maxY + 0.5) * cellSize;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });
    ctx.restore();
  }

  #drawExitBeacon(ctx, ex, ey, cellSize, now) {
    const exitPulse = 0.5 + 0.5 * Math.sin(now * 0.005);
    const glowRadius = cellSize * (0.48 + exitPulse * 0.14);

    const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, glowRadius);
    glow.addColorStop(0, "rgba(255, 247, 232, 0.95)");
    glow.addColorStop(0.45, "rgba(255, 149, 102, 0.52)");
    glow.addColorStop(1, "rgba(255, 149, 102, 0)");

    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Rotating outer dashed orbital ring
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(now * 0.0018);
    ctx.strokeStyle = "rgba(255, 149, 102, 0.72)";
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, cellSize * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Gently spinning star core
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.sin(now * 0.0025) * 0.25);
    this.#drawStar(ctx, 0, 0, 5, cellSize * (0.28 + exitPulse * 0.03), cellSize * 0.13);
    ctx.fillStyle = "#fff7e8";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#ff9566";
    ctx.stroke();
    ctx.restore();
  }

  #drawScorePop(ctx, originX, originY, cellSize, pop, now) {
    const elapsed = now - pop.timestamp;
    if (elapsed < 0 || elapsed > 520) return;

    const progress = elapsed / 520;
    const alpha = 1 - progress;
    const cx = originX + (pop.x + 0.5) * cellSize;
    const cy = originY + (pop.y + 0.2) * cellSize - progress * cellSize * 0.45;

    ctx.save();
    ctx.fillStyle = `rgba(54, 226, 180, ${alpha.toFixed(3)})`;
    ctx.font = `800 ${Math.max(11, Math.round(cellSize * 0.28))}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`+${pop.points}`, cx, cy);
    ctx.restore();
  }

  #drawCelebrationParticles(ctx, cx, cy, cellSize, startTs, now) {
    const elapsed = now - startTs;
    if (elapsed < 0 || elapsed > 1200) return;

    const progress = elapsed / 1200;
    const alpha = 1 - progress;
    const colors = ["#ff9566", "#fff7e8", "#7657d5", "#36e2b4"];
    const count = 10;

    ctx.save();
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + progress * 1.1;
      const dist = cellSize * (0.25 + progress * 1.45);
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, cellSize * 0.08 * (1 - progress * 0.4)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  #drawBlockerSprite(ctx, originX, originY, cellSize, blocker, now) {
    const bx = originX + (blocker.renderX + 0.5) * cellSize;
    const by = originY + (blocker.renderY + 0.5) * cellSize;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
    const size = cellSize * 0.6;
    const half = size / 2;

    // Danger aura
    ctx.beginPath();
    ctx.arc(bx, by, cellSize * (0.39 + pulse * 0.06), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 79, 109, 0.24)";
    ctx.fill();

    // Rotating dashed hazard ring
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-now * 0.0035);
    ctx.strokeStyle = "rgba(255, 171, 133, 0.55)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, cellSize * 0.37, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Hazard block body
    ctx.fillStyle = "#ff4f6d";
    ctx.strokeStyle = "#fff7e8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx - half, by - half, size, size, Math.max(4, size * 0.26));
    ctx.fill();
    ctx.stroke();

    // Inner hazard X
    const xPad = size * 0.23;
    ctx.strokeStyle = "#151a30";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx - xPad, by - xPad);
    ctx.lineTo(bx + xPad, by + xPad);
    ctx.moveTo(bx + xPad, by - xPad);
    ctx.lineTo(bx - xPad, by + xPad);
    ctx.stroke();

    // Animated directional chevron indicating patrol heading
    const chevBob = Math.sin(now * 0.01) * cellSize * 0.025;
    const chevDist = half + cellSize * 0.09 + chevBob;
    const chevSize = Math.max(3, cellSize * 0.085);
    const cx = bx + blocker.dx * chevDist;
    const cy = by + blocker.dy * chevDist;
    ctx.fillStyle = "#ffab85";
    ctx.beginPath();
    if (blocker.dx !== 0) {
      const tipX = cx + blocker.dx * chevSize;
      ctx.moveTo(tipX, cy);
      ctx.lineTo(cx - blocker.dx * chevSize * 0.4, cy - chevSize);
      ctx.lineTo(cx - blocker.dx * chevSize * 0.4, cy + chevSize);
    } else if (blocker.dy !== 0) {
      const tipY = cy + blocker.dy * chevSize;
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx - chevSize, cy - blocker.dy * chevSize * 0.4);
      ctx.lineTo(cx + chevSize, cy - blocker.dy * chevSize * 0.4);
    }
    ctx.closePath();
    ctx.fill();
  }

  #drawLifeLostEffect(ctx, originX, originY, cellSize, event, now) {
    const elapsed = now - event.timestamp;
    if (elapsed < 0 || elapsed > 760) return;

    const progress = elapsed / 760;
    const alpha = 1 - progress;
    const cx = originX + (event.x + 0.5) * cellSize;
    const cy = originY + (event.y + 0.5) * cellSize;

    // Expanding crimson shockwave ring
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * (0.3 + progress * 0.65), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 94, 120, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Floating "-1 ♥" indicator
    ctx.save();
    ctx.fillStyle = `rgba(255, 247, 232, ${alpha.toFixed(3)})`;
    ctx.strokeStyle = `rgba(255, 79, 109, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.font = `800 ${Math.max(12, Math.round(cellSize * 0.34))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const floatY = cy - cellSize * (0.25 + progress * 0.45);
    ctx.strokeText("-1 ♥", cx, floatY);
    ctx.fillText("-1 ♥", cx, floatY);
    ctx.restore();
  }

  #renderLivesHUD(lives, maxLives) {
    if (!this.hudLivesBox || !this.hudLives) return;

    if (typeof maxLives !== "number" || maxLives <= 0) {
      this.hudLivesBox.hidden = true;
      this.hudLives.innerHTML = "";
      this.lastRenderedLives = null;
      return;
    }

    this.hudLivesBox.hidden = false;
    const currentLives = Math.max(0, Number(lives ?? maxLives));
    this.hudLives.setAttribute("aria-label", `${currentLives} of ${maxLives} lives remaining`);

    if (this.lastRenderedLives !== null && currentLives < this.lastRenderedLives) {
      this.hudLivesBox.classList.remove("is-losing");
      void this.hudLivesBox.offsetWidth;
      this.hudLivesBox.classList.add("is-losing");
      if (this.lifeShakeTimer) {
        window.clearTimeout(this.lifeShakeTimer);
      }
      this.lifeShakeTimer = window.setTimeout(() => {
        this.hudLivesBox?.classList.remove("is-losing");
        this.lifeShakeTimer = null;
      }, 340);
    }
    this.lastRenderedLives = currentLives;

    this.hudLives.innerHTML = "";
    for (let i = 0; i < maxLives; i += 1) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.classList.add("life-heart", i < currentLives ? "is-active" : "is-lost");

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute(
        "d",
        "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
      );
      path.setAttribute("fill", i < currentLives ? "currentColor" : "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "2");

      svg.appendChild(path);
      this.hudLives.appendChild(svg);
    }
  }

  #drawPlayerSprite(
    ctx,
    originX,
    originY,
    cellSize,
    player,
    pulseTimestamp,
    correctPulseTimestamp,
    incorrectPulseTimestamp,
    isRecovering,
    now
  ) {
    // Recovery blink effect while invulnerable/recovering
    if (isRecovering && Math.floor(now / 95) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.45;
    } else {
      ctx.save();
    }
    let px = originX + (player.renderX + 0.5) * cellSize;
    let py = originY + (player.renderY + 0.5) * cellSize;

    // Subtle wall-bump recoil offset
    if (player.bumpDir) {
      const bumpElapsed = Math.max(0, now - player.bumpStartTime);
      const bumpProgress = Math.min(1, bumpElapsed / (player.bumpDuration || 160));
      const bumpOffset = Math.sin(bumpProgress * Math.PI) * cellSize * 0.12;
      if (player.bumpDir === "up") py -= bumpOffset;
      if (player.bumpDir === "down") py += bumpOffset;
      if (player.bumpDir === "left") px -= bumpOffset;
      if (player.bumpDir === "right") px += bumpOffset;
    }

    // Idle bob + stride bounce during movement
    const idleBob = Math.sin(now * 0.005) * cellSize * 0.025;
    const strideBounce = player.isMoving ? -Math.abs(Math.sin(now * 0.035)) * cellSize * 0.07 : 0;
    const cy = py + idleBob + strideBounce;

    const correctElapsed = correctPulseTimestamp ? Math.max(0, now - correctPulseTimestamp) : 9999;
    const correctPulse = Math.max(0, Math.min(1, 1 - correctElapsed / 360));
    if (correctPulse > 0) {
      ctx.beginPath();
      ctx.arc(px, cy, Math.max(1, cellSize * (0.36 + (1 - correctPulse) * 0.34)), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(54, 226, 180, ${correctPulse.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    const incorrectElapsed = incorrectPulseTimestamp ? Math.max(0, now - incorrectPulseTimestamp) : 9999;
    const incorrectPulse = Math.max(0, Math.min(1, 1 - incorrectElapsed / 300));
    if (incorrectPulse > 0) {
      ctx.beginPath();
      ctx.arc(px, cy, Math.max(1, cellSize * (0.35 + (1 - incorrectPulse) * 0.25)), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 107, 122, ${incorrectPulse.toFixed(3)})`;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }

    const elapsed = pulseTimestamp ? Math.max(0, now - pulseTimestamp) : 9999;
    const beatPulse = Math.max(0, Math.min(1, 1 - elapsed / 280));

    if (beatPulse > 0) {
      ctx.beginPath();
      ctx.arc(px, cy, Math.max(1, cellSize * (0.34 + (1 - beatPulse) * 0.25)), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 149, 102, ${beatPulse.toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    const r = cellSize * (0.31 + beatPulse * 0.03);

    // Soft character aura
    ctx.beginPath();
    ctx.arc(px, cy, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(118, 87, 213, 0.38)";
    ctx.fill();

    // Little drumstick crests on top of the character
    ctx.strokeStyle = "#fff7e8";
    ctx.lineWidth = Math.max(1.8, r * 0.14);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - r * 0.5, cy - r * 0.72);
    ctx.lineTo(px - r * 0.76, cy - r * 1.12);
    ctx.moveTo(px + r * 0.5, cy - r * 0.72);
    ctx.lineTo(px + r * 0.76, cy - r * 1.12);
    ctx.stroke();

    ctx.fillStyle = "#ff9566";
    ctx.beginPath();
    ctx.arc(px - r * 0.78, cy - r * 1.14, Math.max(1.8, r * 0.14), 0, Math.PI * 2);
    ctx.arc(px + r * 0.78, cy - r * 1.14, Math.max(1.8, r * 0.14), 0, Math.PI * 2);
    ctx.fill();

    // Drum-spirit body (purple shell + coral rim)
    ctx.beginPath();
    ctx.arc(px, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#7657d5";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ff9566";
    ctx.stroke();

    // Inner bright drumhead face
    ctx.beginPath();
    ctx.arc(px, cy - r * 0.06, r * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = "#fff7e8";
    ctx.fill();

    // Directional eyes oriented toward player.facing
    const lookMap = {
      up: { ox: 0, oy: -r * 0.18 },
      down: { ox: 0, oy: r * 0.14 },
      left: { ox: -r * 0.18, oy: 0 },
      right: { ox: r * 0.18, oy: 0 },
    };
    const look = lookMap[player.facing] || lookMap.down;
    const eyeSpread = r * 0.24;
    const eyeRadius = Math.max(1.8, r * 0.13);

    if (isRecovering) {
      // Dizzy X eyes during recovery
      ctx.strokeStyle = "#ff4f6d";
      ctx.lineWidth = Math.max(1.5, r * 0.11);
      [-eyeSpread, eyeSpread].forEach((dx) => {
        const ex = px + look.ox + dx;
        const ey = cy - r * 0.05 + look.oy;
        const s = eyeRadius * 0.9;
        ctx.beginPath();
        ctx.moveTo(ex - s, ey - s);
        ctx.lineTo(ex + s, ey + s);
        ctx.moveTo(ex + s, ey - s);
        ctx.lineTo(ex - s, ey + s);
        ctx.stroke();
      });
    } else {
      ctx.fillStyle = "#151a30";
      ctx.beginPath();
      ctx.arc(px + look.ox - eyeSpread, cy - r * 0.05 + look.oy, eyeRadius, 0, Math.PI * 2);
      ctx.arc(px + look.ox + eyeSpread, cy - r * 0.05 + look.oy, eyeRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  #drawWallCell(ctx, x, y, size) {
    const pad = 0.75;
    const w = size - pad * 2;
    const radius = Math.max(2, size * 0.14);

    ctx.fillStyle = "#161b34";
    ctx.fillRect(x, y, size, size);

    ctx.fillStyle = "#29325d";
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad, w, w, radius);
    ctx.fill();

    // Top highlight bevel
    ctx.fillStyle = "#45518c";
    ctx.beginPath();
    ctx.roundRect(x + pad + 1, y + pad + 1, w - 2, Math.max(2, w * 0.18), [radius, radius, 2, 2]);
    ctx.fill();

    // Subtle arcade block inner inset
    const inset = Math.max(3, size * 0.24);
    if (size > inset * 2 + 2) {
      ctx.strokeStyle = "rgba(176, 166, 219, 0.18)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    }
  }

  #drawPathCell(ctx, x, y, size, r = 0, c = 0, beatGlow = 0) {
    ctx.fillStyle = (r + c) % 2 === 0 ? "#141a31" : "#11162b";
    ctx.fillRect(x, y, size, size);

    ctx.strokeStyle = "rgba(176, 166, 219, 0.05)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

    // Subtle rhythmic floor dot reacting softly to drum beats
    const dotAlpha = 0.12 + beatGlow * 0.16;
    ctx.fillStyle = `rgba(176, 166, 219, ${dotAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, Math.max(1.4, size * 0.065), 0, Math.PI * 2);
    ctx.fill();
  }

  #drawStartMarker(ctx, x, y, size) {
    const cx = x + size / 2;
    const cy = y + size / 2;

    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(118, 87, 213, 0.24)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(140, 112, 232, 0.7)";
    ctx.stroke();
  }

  #drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < spikes; i += 1) {
      ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
      rot += step;
    }
    ctx.closePath();
  }
}
