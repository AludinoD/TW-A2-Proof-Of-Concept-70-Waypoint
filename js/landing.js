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

// Sample pin click feedback inside map preview
document.querySelectorAll(".pin-btn").forEach((pin) => {
  pin.addEventListener("click", () => {
    showNotice(pin.dataset.note || "Saved location pin");
  });
});
