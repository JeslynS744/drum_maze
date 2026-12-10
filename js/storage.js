/**
 * Safe browser localStorage JSON helpers with graceful fallbacks when unavailable.
 * @param {string} key
 * @param {any} fallback
 * @returns {any}
 */
export function readStoredJson(key, fallback) {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Persist a JSON-serializable value into localStorage if available.
 * @param {string} key
 * @param {any} value
 */
export function writeStoredJson(key, value) {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private-browsing storage errors
  }
}
