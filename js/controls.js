const KEY_ACTION_MAP = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "beat",
};

/**
 * Input handler decoupling keyboard and touch/pointer controls from game logic.
 */
export class ControlsManager {
  /**
   * @param {{onAction?: (action: string) => void}} [options]
   */
  constructor(options = {}) {
    this.onAction = options.onAction || (() => {});
    this.attached = false;
    this.touchButtons = [];

    this.boundKeyDown = (event) => this.#handleKeyDown(event);
    this.boundTouchClick = (event) => this.#handleTouchClick(event);
  }

  /**
   * Attach keyboard and touch button listeners.
   * @param {ParentNode} [root=document]
   */
  attach(root = document) {
    if (this.attached) return;
    this.attached = true;

    window.addEventListener("keydown", this.boundKeyDown);
    this.touchButtons = Array.from(root.querySelectorAll("[data-control]"));
    this.touchButtons.forEach((btn) => {
      btn.addEventListener("click", this.boundTouchClick);
    });
  }

  /**
   * Remove keyboard and touch button listeners.
   */
  detach() {
    if (!this.attached) return;
    this.attached = false;

    window.removeEventListener("keydown", this.boundKeyDown);
    this.touchButtons.forEach((btn) => {
      btn.removeEventListener("click", this.boundTouchClick);
    });
    this.touchButtons = [];
  }

  /**
   * @param {(action: string) => void} handler
   */
  setActionHandler(handler) {
    this.onAction = typeof handler === "function" ? handler : () => {};
  }

  #handleKeyDown(event) {
    const target = event.target;
    if (
      target &&
      typeof target.closest === "function" &&
      target.closest("input, textarea, select, [contenteditable='true']")
    ) {
      return;
    }

    const action = KEY_ACTION_MAP[event.code];
    if (!action) return;

    // Let focused buttons handle Space activation natively without hijacking the beat shortcut
    if (event.code === "Space" && target && target.tagName === "BUTTON") {
      return;
    }

    // Avoid scrolling the viewport when using arrow keys or Space
    event.preventDefault();
    if (event.repeat) return;

    this.onAction(action);
  }

  #handleTouchClick(event) {
    const action = event.currentTarget?.dataset?.control;
    if (action) {
      this.onAction(action);
    }
  }
}
