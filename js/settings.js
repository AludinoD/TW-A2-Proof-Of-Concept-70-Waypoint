import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const SETTINGS_KEY = "waypoint_settings_v1";
const ENTRIES_KEY = "waypoint_journal_entries_v1";

const DEFAULT_SETTINGS = {
  fullName: "John Doe",
  email: "John.Doe@example.com",
  bio: "",
  avatarDataUrl: "",
  joinedLabel: "Journalling since June 2026",
  homeBase: "",
  defaultCountry: "",
  dateFormat: "iso",
  theme: "light",
  precision: "2",
};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (saved && typeof saved === "object") {
      return { ...DEFAULT_SETTINGS, ...saved };
    }
  } catch {}
  return { ...DEFAULT_SETTINGS, theme: getSavedTheme() };
}

function saveSettingsObj(obj) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(obj));
}

function loadEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(ENTRIES_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

// Theme toggle
const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  const themeSelect = document.getElementById("setting-theme");
  if (themeSelect) themeSelect.value = next;
  showNotice(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
});

// Mobile drawer
const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");
menuBtn?.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open));
  if (mobileDrawer) mobileDrawer.hidden = !open;
});

// Left nav active state
const navLinks = document.querySelectorAll(".settings-nav-link[data-section]");
navLinks.forEach((link) => {
  link.addEventListener("click", () => {
    navLinks.forEach((l) => l.classList.remove("is-active"));
    link.classList.add("is-active");
  });
});

// DOM bindings
const nameInput = document.getElementById("setting-name");
const emailInput = document.getElementById("setting-email");
const bioInput = document.getElementById("setting-bio");
const avatarCircle = document.getElementById("avatar-circle");
const avatarName = document.getElementById("avatar-name");
const avatarSince = document.getElementById("avatar-since");
const avatarInput = document.getElementById("avatar-input");

const homeInput = document.getElementById("setting-home");
const countryInput = document.getElementById("setting-country");
const dateFormatSelect = document.getElementById("setting-date-format");
const themeSelect = document.getElementById("setting-theme");
const precisionSelect = document.getElementById("setting-precision");

function renderAvatar(settings) {
  if (avatarName) avatarName.textContent = settings.fullName || "Traveller";
  if (avatarSince) avatarSince.textContent = settings.joinedLabel;
  if (!avatarCircle) return;
  if (settings.avatarDataUrl) {
    avatarCircle.innerHTML = `<img src="${settings.avatarDataUrl}" alt="${settings.fullName || "Profile photo"}" />`;
  } else {
    const initial = (settings.fullName || "A").trim().charAt(0).toUpperCase();
    avatarCircle.textContent = initial;
  }
}

function hydrate() {
  const settings = loadSettings();
  if (nameInput) nameInput.value = settings.fullName;
  if (emailInput) emailInput.value = settings.email;
  if (bioInput) bioInput.value = settings.bio;
  if (homeInput) homeInput.value = settings.homeBase;
  if (countryInput) countryInput.value = settings.defaultCountry;
  if (dateFormatSelect) dateFormatSelect.value = settings.dateFormat;
  if (themeSelect) themeSelect.value = getSavedTheme();
  if (precisionSelect) precisionSelect.value = settings.precision;
  renderAvatar(settings);
}

avatarInput?.addEventListener("change", () => {
  const file = avatarInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const settings = loadSettings();
    settings.avatarDataUrl = String(reader.result || "");
    saveSettingsObj(settings);
    renderAvatar(settings);
    showNotice("Profile photo updated.");
  };
  reader.readAsDataURL(file);
});

document.getElementById("profile-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const settings = loadSettings();
  settings.fullName = nameInput?.value.trim() || "Alex Morgan";
  settings.email = emailInput?.value.trim() || "";
  settings.bio = bioInput?.value.trim() || "";
  saveSettingsObj(settings);
  renderAvatar(settings);
  showNotice("Personal information saved.");
});

themeSelect?.addEventListener("change", () => {
  applyTheme(themeSelect.value, { animate: true, buttonEl: themeBtn });
});

document
  .getElementById("preferences-form")
  ?.addEventListener("submit", (event) => {
    event.preventDefault();
    const settings = loadSettings();
    settings.homeBase = homeInput?.value.trim() || "";
    settings.defaultCountry = countryInput?.value.trim() || "";
    settings.dateFormat = dateFormatSelect?.value || "iso";
    settings.theme = themeSelect?.value || "light";
    settings.precision = precisionSelect?.value || "2";
    saveSettingsObj(settings);
    applyTheme(settings.theme, { animate: true, buttonEl: themeBtn });
    showNotice("Preferences saved.");
  });

document
  .getElementById("password-form")
  ?.addEventListener("submit", (event) => {
    event.preventDefault();
    const current = document.getElementById("current-password")?.value || "";
    const next = document.getElementById("new-password")?.value || "";
    const confirm = document.getElementById("confirm-password")?.value || "";

    if (!current || !next) {
      showNotice("Please fill in your current and new password.");
      return;
    }
    if (next !== confirm) {
      showNotice("New passwords do not match.");
      return;
    }
    event.target.reset();
    showNotice("Password update ready for backend sync.");
  });

// Export JSON
document.getElementById("export-json-btn")?.addEventListener("click", () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    entries: loadEntries(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `waypoint-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showNotice("Journal backup exported.");
});

// Import JSON
document
  .getElementById("import-json-input")
  ?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.entries)) {
        localStorage.setItem(ENTRIES_KEY, JSON.stringify(parsed.entries));
      }
      if (parsed.settings && typeof parsed.settings === "object") {
        saveSettingsObj({ ...DEFAULT_SETTINGS, ...parsed.settings });
        hydrate();
      }
      showNotice("Journal backup imported.");
    } catch {
      showNotice("Invalid JSON backup file.");
    } finally {
      event.target.value = "";
    }
  });

// Delete journal data
const deleteBtn = document.getElementById("delete-journal-btn");
let confirmResetTimer = null;

deleteBtn?.addEventListener("click", () => {
  const armed = deleteBtn.dataset.armed === "true";

  if (!armed) {
    deleteBtn.dataset.armed = "true";
    deleteBtn.textContent = "Confirm delete";
    deleteBtn.classList.add("is-armed");
    showNotice("Click again to permanently delete local memories.");

    window.clearTimeout(confirmResetTimer);
    confirmResetTimer = window.setTimeout(() => {
      deleteBtn.dataset.armed = "false";
      deleteBtn.textContent = "Delete data";
      deleteBtn.classList.remove("is-armed");
    }, 4500);
    return;
  }

  window.clearTimeout(confirmResetTimer);
  deleteBtn.dataset.armed = "false";
  deleteBtn.textContent = "Delete data";
  deleteBtn.classList.remove("is-armed");

  localStorage.removeItem(ENTRIES_KEY);
  showNotice("All local journal memories deleted.");
});

hydrate();
