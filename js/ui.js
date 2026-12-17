const THEME_KEY = "waypoint_theme";

const SUN_SVG = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5"></circle>
    <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"></path>
  </svg>
`;

const MOON_SVG = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.2 14.8A8.2 8.2 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11z"></path>
  </svg>
`;

export function getSavedTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function syncThemeIcon(buttonEl, theme) {
  if (!buttonEl) return;
  const isDark = theme === "dark";
  buttonEl.innerHTML = isDark ? SUN_SVG : MOON_SVG;
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";
  buttonEl.setAttribute("aria-label", label);
  buttonEl.setAttribute("title", label);
}

export function applyTheme(theme, { animate = true, buttonEl = null } = {}) {
  const normalized = theme === "dark" ? "dark" : "light";
  localStorage.setItem(THEME_KEY, normalized);

  const update = () => {
    document.documentElement.dataset.theme = normalized;
    syncThemeIcon(buttonEl, normalized);
  };

  if (animate && typeof document.startViewTransition === "function") {
    document.startViewTransition(update);
  } else {
    update();
  }
}

export function toggleTheme(buttonEl = null) {
  const next = getSavedTheme() === "dark" ? "light" : "dark";
  applyTheme(next, { animate: true, buttonEl });
  return next;
}

export function showNotice(message, duration = 2800) {
  let el = document.getElementById("waypoint-popover");
  if (!el) {
    el = document.createElement("div");
    el.id = "waypoint-popover";
    el.setAttribute("popover", "auto");
    el.className = "toast-popover";
    document.body.appendChild(el);
  }
  el.textContent = message;

  if (typeof el.showPopover === "function") {
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } catch {}
  }

  window.clearTimeout(showNotice._timer);
  showNotice._timer = window.setTimeout(() => {
    if (typeof el.hidePopover === "function" && el.matches(":popover-open")) {
      el.hidePopover();
    }
  }, duration);
}
