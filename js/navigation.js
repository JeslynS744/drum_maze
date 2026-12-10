/**
 * Single-Page Application screen router.
 * Switches between declarative `[data-screen]` sections and notifies lifecycle hooks.
 */
export class NavigationManager {
  /**
   * @param {{initialScreen?: string, onScreenChange?: (next: string, prev: string | null) => void}} [options]
   */
  constructor(options = {}) {
    this.screens = new Map();
    this.currentScreen = null;
    this.initialScreen = options.initialScreen || "home";
    this.onScreenChange = options.onScreenChange || (() => {});
    this.transitionTimer = null;
  }

  /**
   * Discover screens and bind `[data-nav]` buttons.
   * @param {ParentNode} [root=document]
   */
  init(root = document) {
    const screenElements = root.querySelectorAll("[data-screen]");
    screenElements.forEach((el) => {
      const id = el.dataset.screen;
      if (id) {
        this.screens.set(id, el);
      }
    });

    const navButtons = root.querySelectorAll("[data-nav]");
    navButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.classList.add("is-clicked");
        window.setTimeout(() => btn.classList.remove("is-clicked"), 150);

        const target = btn.dataset.nav;
        if (target) {
          this.navigateTo(target);
        }
      });
    });

    const hashScreen = window.location.hash.replace(/^#/, "");
    const startScreen = this.screens.has(hashScreen) ? hashScreen : this.initialScreen;
    this.navigateTo(startScreen);
  }

  /**
   * Transition smoothly to the given screen ID.
   * @param {string} screenId
   */
  navigateTo(screenId) {
    if (!this.screens.has(screenId)) {
      return;
    }

    const previous = this.currentScreen;
    if (previous === screenId) {
      return;
    }

    if (this.transitionTimer) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
      this.screens.forEach((el) => el.classList.remove("is-leaving"));
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const prevEl = previous ? this.screens.get(previous) : null;
    const nextEl = this.screens.get(screenId);

    const activateNext = () => {
      this.screens.forEach((el, id) => {
        const isTarget = id === screenId;
        el.classList.remove("is-leaving");
        el.classList.toggle("is-active", isTarget);
        el.hidden = !isTarget;
      });
      this.currentScreen = screenId;
      this.onScreenChange(screenId, previous);
    };

    if (!prevEl || prefersReducedMotion) {
      activateNext();
      return;
    }

    prevEl.classList.add("is-leaving");
    this.transitionTimer = window.setTimeout(() => {
      this.transitionTimer = null;
      if (nextEl) {
        activateNext();
      }
    }, 115);
  }
}
