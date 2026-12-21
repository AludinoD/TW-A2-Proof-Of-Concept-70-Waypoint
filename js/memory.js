// js/memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, deleteEntry, readCachedEntries } from "./api.js";

const SETTINGS_KEY = "waypoint_settings_v1";

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function formatDate(dateStr, format) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (format === "dmy") {
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  if (format === "mdy") {
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    });
  }
  return dateStr;
}

function formatCoords(coordsStr, precision) {
  if (!coordsStr || !coordsStr.includes(",")) return "";
  const [latR, lngR] = coordsStr.split(",");
  const lat = Number(latR.trim());
  const lng = Number(lngR.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return coordsStr;
  const p = precision === "4" ? 4 : 2;
  return `${lat.toFixed(p)}, ${lng.toFixed(p)}`;
}

function loadCachedEntries() {
  return readCachedEntries();
}

// Theme & drawer
const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });
themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  showNotice(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
});

const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");
menuBtn?.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open));
  if (mobileDrawer) mobileDrawer.hidden = !open;
});

// DOM references
const params = new URLSearchParams(window.location.search);
const entryId = params.get("id");
const settings = loadSettings();

const metaEl = document.getElementById("memory-meta");
const titleEl = document.getElementById("memory-title");
const coordsEl = document.getElementById("memory-coords");
const heroImg = document.getElementById("memory-hero-img");
const galleryEl = document.getElementById("memory-gallery");
const excerptEl = document.getElementById("memory-excerpt");
const bodyEl = document.getElementById("memory-body");
const mapLink = document.getElementById("memory-map-link");
const addHereLink = document.getElementById("memory-add-here");

const deleteBtn = document.getElementById("delete-memory-btn");
let armedTimer = null;
let activeEntry = null;
let galleryBound = false;

function resetDeleteButton() {
  if (!deleteBtn) return;
  deleteBtn.dataset.armed = "false";
  deleteBtn.disabled = !activeEntry;
  deleteBtn.textContent = "Delete memory";
  deleteBtn.classList.remove("is-armed");
}

function resolveEntry(list) {
  if (!Array.isArray(list) || !list.length || !entryId) return null;
  return list.find((e) => String(e.id) === String(entryId)) || null;
}

function renderEmptyState(message = "Memory not found.") {
  activeEntry = null;
  document.title = "Waypoint — Memory";
  if (metaEl) metaEl.textContent = "";
  if (titleEl) titleEl.textContent = message;
  if (coordsEl) coordsEl.textContent = "";
  if (heroImg) {
    heroImg.removeAttribute("src");
    heroImg.alt = "";
  }
  if (galleryEl) {
    galleryEl.hidden = true;
    galleryEl.innerHTML = "";
  }
  if (excerptEl) excerptEl.textContent = "";
  if (bodyEl) bodyEl.textContent = "";
  if (mapLink) mapLink.removeAttribute("href");
  if (addHereLink) addHereLink.removeAttribute("href");
  resetDeleteButton();
}

function renderMemory(entry) {
  activeEntry = entry;
  if (!entry) {
    renderEmptyState(entryId ? "Memory not found." : "No memory selected.");
    return;
  }

  document.title = `Waypoint — ${entry.title || "Memory"}`;
  const formattedDate = formatDate(entry.date, settings.dateFormat);
  const metaParts = [entry.location, entry.country, formattedDate].filter(
    Boolean,
  );
  if (metaEl) metaEl.textContent = metaParts.join(" · ");
  if (titleEl) titleEl.textContent = entry.title || "Untitled memory";

  const coordsText = formatCoords(entry.coords, settings.precision);
  if (coordsEl)
    coordsEl.textContent = coordsText ? `Coordinates: ${coordsText}` : "";

  const photos =
    Array.isArray(entry.photos) && entry.photos.length
      ? entry.photos
      : [entry.photo].filter(Boolean);

  if (heroImg) {
    if (photos[0]) {
      heroImg.src = photos[0];
      heroImg.alt = entry.title || "Memory photo";
    } else {
      heroImg.removeAttribute("src");
      heroImg.alt = "";
    }
  }

  if (galleryEl) {
    if (photos.length > 1) {
      galleryEl.hidden = false;
      galleryEl.innerHTML = photos
        .map(
          (src, i) =>
            `<img src="${src}" alt="Photo ${i + 1}" data-src="${src}" />`,
        )
        .join("");

      if (!galleryBound) {
        galleryEl.addEventListener("click", (e) => {
          const img = e.target.closest("img");
          if (!img || !heroImg) return;
          heroImg.src = img.dataset.src;
        });
        galleryBound = true;
      }
    } else {
      galleryEl.hidden = true;
      galleryEl.innerHTML = "";
    }
  }

  if (excerptEl) excerptEl.textContent = entry.excerpt || "";
  if (bodyEl) bodyEl.textContent = entry.journalBody || entry.excerpt || "";

  if (mapLink && entry.id) {
    mapLink.href = `map.html?focus=${encodeURIComponent(entry.id)}`;
  } else {
    mapLink?.removeAttribute("href");
  }

  if (addHereLink && entry.coords) {
    const [lat, lng] = entry.coords.split(",").map((v) => v.trim());
    const q = new URLSearchParams({
      lat: lat || "",
      lng: lng || "",
      place: entry.location || "",
    });
    addHereLink.href = `add-memory.html?${q.toString()}`;
  } else {
    addHereLink?.removeAttribute("href");
  }

  resetDeleteButton();
}

// Two-click delete
deleteBtn?.addEventListener("click", async () => {
  if (!activeEntry) return;
  const armed = deleteBtn.dataset.armed === "true";
  if (!armed) {
    deleteBtn.dataset.armed = "true";
    deleteBtn.textContent = "Confirm delete";
    deleteBtn.classList.add("is-armed");
    showNotice("Click again to delete this memory.");
    window.clearTimeout(armedTimer);
    armedTimer = window.setTimeout(resetDeleteButton, 4500);
    return;
  }

  window.clearTimeout(armedTimer);
  deleteBtn.disabled = true;
  deleteBtn.textContent = "Deleting...";

  try {
    await deleteEntry(activeEntry.id);
    showNotice("Memory deleted");
    window.location.href = "journal.html";
  } catch {
    resetDeleteButton();
    showNotice("Couldn't delete memory from database.");
  }
});

async function initMemory() {
  const cachedMatch = resolveEntry(loadCachedEntries());
  if (cachedMatch) {
    renderMemory(cachedMatch);
  } else {
    renderEmptyState(entryId ? "Loading memory..." : "No memory selected.");
  }

  const remote = await listEntries();
  const remoteMatch = resolveEntry(remote);
  if (remoteMatch) {
    renderMemory(remoteMatch);
  } else if (!cachedMatch) {
    renderEmptyState(entryId ? "Memory not found." : "No memory selected.");
  }
}

initMemory();
