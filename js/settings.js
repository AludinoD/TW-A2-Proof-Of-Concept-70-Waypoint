import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { clearSession, getAuthHeaders } from "./guard.js";
import {
  listEntries,
  deleteEntry,
  readCachedEntries,
  writeCachedEntries,
} from "./api.js";

const SETTINGS_KEY = "waypoint_settings_v1";
const ENTRIES_KEY = "waypoint_journal_entries_v1";
const SESSION_KEY = "waypoint_session_v1";
const MAX_AVATAR_BYTES = 1_200_000;

let currentUser = null;

function formatJoinedLabel(createdAt) {
  if (!createdAt) return "Journalling member";
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return "Journalling member";
  const month = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  return `Journalling since ${month} ${d.getUTCFullYear()}`;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function syncSessionCache(user) {
  try {
    const prev = JSON.parse(localStorage.getItem(SESSION_KEY) || "null") || {};
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...prev, user }));
  } catch {}
}

// Theme toggle (persists to DB)
const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", async () => {
  const next = toggleTheme(themeBtn);
  const themeSelect = document.getElementById("setting-theme");
  if (themeSelect) themeSelect.value = next;
  showNotice(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
  try {
    const { user } = await apiJson("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify({
        preferences: { ...(currentUser?.preferences || {}), theme: next },
      }),
    });
    currentUser = user;
    syncSessionCache(user);
  } catch {}
});

// Mobile drawer
const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");
menuBtn?.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open));
  if (mobileDrawer) mobileDrawer.hidden = !open;
});

// Logout
document.getElementById("logout-link")?.addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  } catch {}
  clearSession();
  try {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(ENTRIES_KEY);
  } catch {}
  window.location.replace("login.html");
});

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
const syncSubtitle = document.getElementById("sync-subtitle");

function renderUser(user) {
  const displayName = user.name || "Traveller";
  if (avatarName) avatarName.textContent = displayName;
  if (avatarSince) avatarSince.textContent = formatJoinedLabel(user.createdAt);
  if (avatarCircle) {
    if (user.avatarDataUrl) {
      const img = document.createElement("img");
      img.src = user.avatarDataUrl;
      img.alt = displayName;
      avatarCircle.replaceChildren(img);
    } else {
      avatarCircle.textContent =
        displayName.trim().charAt(0).toUpperCase() || "T";
    }
  }
  if (nameInput) nameInput.value = user.name || "";
  if (emailInput) emailInput.value = user.email || "";
  if (bioInput) bioInput.value = user.bio || "";

  const prefs = user.preferences || {};
  if (homeInput) homeInput.value = prefs.homeBase || "";
  if (countryInput) countryInput.value = prefs.defaultCountry || "";
  if (dateFormatSelect) dateFormatSelect.value = prefs.dateFormat || "iso";
  if (precisionSelect) precisionSelect.value = prefs.precision || "2";
  const theme = prefs.theme || getSavedTheme();
  if (themeSelect) themeSelect.value = theme;
  applyTheme(theme, { animate: false, buttonEl: themeBtn });
  if (syncSubtitle) syncSubtitle.textContent = "Synced with cloud account";
}

async function hydrateFromBackend() {
  try {
    const { user } = await apiJson("/api/auth/profile", { method: "GET" });
    currentUser = user;
    syncSessionCache(user);
    renderUser(user);
  } catch (err) {
    showNotice(err?.message || "Couldn't load account settings.");
  }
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
  reader.onload = async () => {
    try {
      const { user } = await apiJson("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ avatarDataUrl: String(reader.result || "") }),
      });
      currentUser = user;
      syncSessionCache(user);
      renderUser(user);
      showNotice("Profile photo saved to account.");
    } catch (err) {
      showNotice(err?.message || "Couldn't save profile photo.");
    }
  };
  reader.readAsDataURL(file);
});

document
  .getElementById("profile-form")
  ?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const { user } = await apiJson("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: nameInput?.value.trim() || "",
          email: emailInput?.value.trim() || "",
          bio: bioInput?.value.trim() || "",
        }),
      });
      currentUser = user;
      syncSessionCache(user);
      renderUser(user);
      showNotice("Personal information saved.");
    } catch (err) {
      showNotice(err?.message || "Couldn't save profile.");
    }
  });

document
  .getElementById("preferences-form")
  ?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const preferences = {
        homeBase: homeInput?.value.trim() || "",
        defaultCountry: countryInput?.value.trim() || "",
        dateFormat: dateFormatSelect?.value || "iso",
        theme: themeSelect?.value || "light",
        precision: precisionSelect?.value || "2",
      };
      const { user } = await apiJson("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ preferences }),
      });
      currentUser = user;
      syncSessionCache(user);
      renderUser(user);
      showNotice("Preferences saved.");
    } catch (err) {
      showNotice(err?.message || "Couldn't save preferences.");
    }
  });

document
  .getElementById("password-form")
  ?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const currentPassword =
      document.getElementById("current-password")?.value || "";
    const newPassword = document.getElementById("new-password")?.value || "";
    const confirm = document.getElementById("confirm-password")?.value || "";

    if (!currentPassword || newPassword.length < 8) {
      showNotice("Enter current password and a new password (8+ chars).");
      return;
    }
    if (newPassword !== confirm) {
      showNotice("New passwords do not match.");
      return;
    }

    try {
      await apiJson("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      event.target.reset();
      showNotice("Password updated.");
    } catch (err) {
      showNotice(err?.message || "Couldn't update password.");
    }
  });

// Export JSON (from MongoDB)
document
  .getElementById("export-json-btn")
  ?.addEventListener("click", async () => {
    try {
      const entries = await listEntries();
      const payload = {
        exportedAt: new Date().toISOString(),
        user: currentUser,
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
    } catch (err) {
      showNotice(err?.message || "Export failed.");
    }
  });

// Import JSON (into MongoDB, then refresh cache)
document
  .getElementById("import-json-input")
  ?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.entries) && parsed.entries.length) {
        await apiJson("/api/entries/import", {
          method: "POST",
          body: JSON.stringify({ entries: parsed.entries }),
        });
        await listEntries();
      }
      if (parsed.settings && typeof parsed.settings === "object") {
        const { user } = await apiJson("/api/auth/profile", {
          method: "PATCH",
          body: JSON.stringify({
            bio: parsed.settings.bio,
            preferences: {
              homeBase: parsed.settings.homeBase,
              defaultCountry: parsed.settings.defaultCountry,
              dateFormat: parsed.settings.dateFormat,
              theme: parsed.settings.theme,
              precision: parsed.settings.precision,
            },
          }),
        });
        currentUser = user;
        syncSessionCache(user);
        renderUser(user);
      }
      showNotice("Journal backup imported to your account.");
    } catch (err) {
      showNotice(err?.message || "Invalid JSON backup file.");
    } finally {
      event.target.value = "";
    }
  });

// Delete journal data (MongoDB first, then clear cache)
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

  let remoteFailed = 0;
  try {
    const entries = await listEntries();
    for (const entry of entries) {
      if (!entry?.id) continue;
      try {
        await deleteEntry(entry.id);
      } catch {
        remoteFailed += 1;
      }
    }
  } catch {
    remoteFailed += 1;
  }

  writeCachedEntries([]);
  localStorage.removeItem(ENTRIES_KEY);
  deleteBtn.textContent = "Delete data";
  deleteBtn.disabled = false;

  if (remoteFailed) {
    showNotice(`Some memories couldn't be removed (${remoteFailed} failed).`);
  } else {
    showNotice("All journal memories deleted.");
  }
});

hydrateFromBackend();
