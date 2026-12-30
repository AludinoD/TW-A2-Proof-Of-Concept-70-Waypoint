import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { clearSession } from "./guard.js";
import {
  listEntries,
  deleteEntry,
  readCachedEntries,
  writeCachedEntries,
} from "./api.js";

const SETTINGS_KEY = "waypoint_settings_v1";
const ENTRIES_KEY = "waypoint_journal_entries_v1";
const MAX_AVATAR_BYTES = 1_200_000;

const DEFAULT_SETTINGS = {
  fullName: "John Doe",
  travelerName: "John Doe",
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
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      if (!merged.travelerName && merged.fullName) {
        merged.travelerName = merged.fullName;
      }
      return merged;
    }
  } catch {}
  return { ...DEFAULT_SETTINGS, theme: getSavedTheme() };
}

function saveSettingsObj(obj) {
  const normalized = {
    ...obj,
    travelerName: (obj.fullName || obj.travelerName || "").trim(),
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  return normalized;
}

function loadEntries() {
  const cached = readCachedEntries();
  if (Array.isArray(cached) && cached.length) return cached;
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
  const settings = loadSettings();
  settings.theme = next;
  saveSettingsObj(settings);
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

// Logout
document.getElementById("logout-link")?.addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {}
  clearSession();
  try {
    localStorage.removeItem(ENTRIES_KEY);
  } catch {}
  window.location.replace("login.html");
});

const sections = Array.from(navLinks)
  .map((link) => {
    const id =
      link.dataset.section || link.getAttribute("href")?.replace(/^#/, "");
    const el = id ? document.getElementById(id) : null;
    return el ? { id, el, link } : null;
  })
  .filter(Boolean);

function setActiveSection(id) {
  navLinks.forEach((link) => {
    const targetId =
      link.dataset.section || link.getAttribute("href")?.replace(/^#/, "");
    const active = targetId === id;
    link.classList.toggle("is-active", active);
    if (active) {
      link.setAttribute("aria-current", "true");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

if (sections.length && "IntersectionObserver" in window) {
  const visible = new Map();

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        visible.set(entry.target.id, entry);
      });

      const intersecting = sections
        .map((s) => visible.get(s.id))
        .filter((e) => e && e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

      if (intersecting.length) {
        setActiveSection(intersecting[0].target.id);
        return;
      }

      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 48;
      if (nearBottom) {
        setActiveSection(sections[sections.length - 1].id);
      }
    },
    {
      rootMargin: "-18% 0px -65% 0px",
      threshold: [0, 0.1],
    },
  );

  sections.forEach(({ el }) => observer.observe(el));
}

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
  const displayName = settings.fullName || settings.travelerName || "Traveller";
  if (avatarName) avatarName.textContent = displayName;
  if (avatarSince) avatarSince.textContent = settings.joinedLabel;
  if (!avatarCircle) return;
  if (settings.avatarDataUrl) {
    avatarCircle.innerHTML = `<img src="${settings.avatarDataUrl}" alt="${displayName}" />`;
  } else {
    const initial = displayName.trim().charAt(0).toUpperCase() || "T";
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
  if (file.size > MAX_AVATAR_BYTES) {
    showNotice("Profile photo is too large (max ~1.2 MB).");
    avatarInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const settings = loadSettings();
      settings.avatarDataUrl = String(reader.result || "");
      const saved = saveSettingsObj(settings);
      renderAvatar(saved);
      showNotice("Profile photo updated.");
    } catch {
      showNotice("Couldn't save profile photo to storage.");
    }
  };
  reader.readAsDataURL(file);
});

document.getElementById("profile-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const settings = loadSettings();
  settings.fullName = nameInput?.value.trim() || DEFAULT_SETTINGS.fullName;
  settings.travelerName = settings.fullName;
  settings.email = emailInput?.value.trim() || "";
  settings.bio = bioInput?.value.trim() || "";
  const saved = saveSettingsObj(settings);
  renderAvatar(saved);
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
    const saved = saveSettingsObj(settings);
    applyTheme(saved.theme, { animate: true, buttonEl: themeBtn });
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
document
  .getElementById("export-json-btn")
  ?.addEventListener("click", async () => {
    let entries = loadEntries();
    try {
      const remote = await listEntries();
      if (Array.isArray(remote)) entries = remote;
    } catch {}

    const payload = {
      exportedAt: new Date().toISOString(),
      settings: loadSettings(),
      entries,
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
        writeCachedEntries(parsed.entries);
        localStorage.setItem(ENTRIES_KEY, JSON.stringify(parsed.entries));
      }
      if (parsed.settings && typeof parsed.settings === "object") {
        saveSettingsObj({ ...DEFAULT_SETTINGS, ...parsed.settings });
        hydrate();
      }
      showNotice("Journal backup imported into cache.");
    } catch {
      showNotice("Invalid JSON backup file.");
    } finally {
      event.target.value = "";
    }
  });

// Delete journal data
const deleteBtn = document.getElementById("delete-journal-btn");
let confirmResetTimer = null;

deleteBtn?.addEventListener("click", async () => {
  const armed = deleteBtn.dataset.armed === "true";

  if (!armed) {
    deleteBtn.dataset.armed = "true";
    deleteBtn.textContent = "Confirm delete";
    deleteBtn.classList.add("is-armed");
    showNotice("Click again to permanently delete memories.");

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
  deleteBtn.textContent = "Deleting...";
  deleteBtn.disabled = true;
  deleteBtn.classList.remove("is-armed");

  const existing = loadEntries();
  writeCachedEntries([]);
  localStorage.removeItem(ENTRIES_KEY);

  let remoteFailed = 0;
  for (const entry of existing) {
    if (!entry?.id) continue;
    try {
      await deleteEntry(entry.id);
    } catch {
      remoteFailed += 1;
    }
  }

  deleteBtn.textContent = "Delete data";
  deleteBtn.disabled = false;

  if (remoteFailed) {
    showNotice(
      `Cleared local cache (${remoteFailed} database item${remoteFailed === 1 ? "" : "s"} couldn't be removed).`,
    );
  } else {
    showNotice("All journal memories deleted.");
  }
});

hydrate();
