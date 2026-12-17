import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  showNotice(next === "dark" ? "Dark mode enabled" : "Light mode enabled");
});

// Mobile drawer toggle
const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");

function setDrawerOpen(open) {
  if (!menuBtn || !mobileDrawer) return;
  menuBtn.setAttribute("aria-expanded", String(open));
  mobileDrawer.hidden = !open;
}

menuBtn?.addEventListener("click", () => {
  const expanded = menuBtn.getAttribute("aria-expanded") === "true";
  setDrawerOpen(!expanded);
});

mobileDrawer?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => setDrawerOpen(false));
});

// Personalize welcome line from preview session if available
const welcomeHeading = document.getElementById("welcome-heading");
try {
  const raw = localStorage.getItem("waypoint_preview_user");
  if (raw && welcomeHeading) {
    const user = JSON.parse(raw);
    const firstName = (user.name || user.email?.split("@")[0] || "")
      .trim()
      .split(/\s+/)[0];
    if (firstName) {
      welcomeHeading.textContent = `Welcome back, ${firstName}`;
    }
  }
} catch {}

// Connection / sync status indicator
const syncPill = document.getElementById("sync-status-btn");
const syncLabel = document.getElementById("sync-status-label");

function updateConnectionStatus() {
  const online = navigator.onLine;
  syncPill?.classList.toggle("is-offline", !online);
  if (syncLabel) {
    syncLabel.textContent = online
      ? "Online · Synced"
      : "Offline · Saved locally";
  }
}

updateConnectionStatus();
window.addEventListener("online", () => {
  updateConnectionStatus();
  showNotice("Back online — ready to sync memories.");
});
window.addEventListener("offline", () => {
  updateConnectionStatus();
  showNotice("You are offline — new entries save locally.");
});

syncPill?.addEventListener("click", () => {
  showNotice(
    navigator.onLine
      ? "All journal entries are up to date."
      : "Offline mode active — entries queue until connection returns.",
  );
});

// Mini map pin click feedback
document.querySelectorAll(".mini-pin").forEach((pin) => {
  pin.addEventListener("click", () => {
    showNotice(pin.dataset.note || "Saved location pin");
  });
});
