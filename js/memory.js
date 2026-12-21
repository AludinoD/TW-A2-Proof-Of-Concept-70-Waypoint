// js/memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const ENTRIES_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";

const FALLBACK_ENTRIES = [
  {
    id: "seed-florence",
    title: "A slow morning in Florence",
    location: "Piazza del Duomo, Florence",
    country: "Italy",
    date: "2026-09-14",
    coords: "43.7731, 11.2560",
    excerpt: "Espresso by the steps before the bells started ringing.",
    journalBody:
      "Arrived before the tour groups filled the square. The marble was still cool, and a small cafe around the corner served a sharp double espresso that lasted the whole walk toward the river.",
    photo:
      "https://images.unsplash.com/photo-1543429258-0b363022a3e4?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "seed-kyoto",
    title: "Lanterns along Pontocho",
    location: "Nakagyo Ward, Kyoto",
    country: "Japan",
    date: "2026-10-03",
    coords: "35.0050, 135.7711",
    excerpt: "Light rain on the alley stones and warm broth.",
    journalBody:
      "Every lantern reflected twice in the wet flagstones. ducked into a six-seat counter for udon and listened to the rain tap against the wooden slats.",
    photo:
      "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "seed-dubai",
    title: "Creek crossing at dusk",
    location: "Deira, Dubai",
    country: "United Arab Emirates",
    date: "2026-11-22",
    coords: "25.2707, 55.3353",
    excerpt: "Abra wake turning copper as the call to prayer echoed.",
    journalBody:
      "Paid a couple of dirhams to cross with commuters as the sky shifted from slate blue to copper. Spice stalls were closing up on one side while lights flickered on across the water.",
    photo:
      "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=1200&q=80",
  },
];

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

function loadEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(ENTRIES_KEY) || "null");
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {
    // ignore storage errors
  }
  return FALLBACK_ENTRIES;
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

// Resolve memory from URL
const params = new URLSearchParams(window.location.search);
const entryId = params.get("id");
const settings = loadSettings();
const entries = loadEntries();
const entry =
  entries.find((e) => String(e.id) === String(entryId)) || entries[0];

const metaEl = document.getElementById("memory-meta");
const titleEl = document.getElementById("memory-title");
const coordsEl = document.getElementById("memory-coords");
const heroImg = document.getElementById("memory-hero-img");
const galleryEl = document.getElementById("memory-gallery");
const excerptEl = document.getElementById("memory-excerpt");
const bodyEl = document.getElementById("memory-body");
const mapLink = document.getElementById("memory-map-link");
const addHereLink = document.getElementById("memory-add-here");

if (entry) {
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

  if (heroImg && photos[0]) {
    heroImg.src = photos[0];
    heroImg.alt = entry.title || "Memory photo";
  }

  if (galleryEl && photos.length > 1) {
    galleryEl.hidden = false;
    galleryEl.innerHTML = photos
      .map(
        (src, i) =>
          `<img src="${src}" alt="Photo ${i + 1}" data-src="${src}" />`,
      )
      .join("");
    galleryEl.addEventListener("click", (e) => {
      const img = e.target.closest("img");
      if (!img || !heroImg) return;
      heroImg.src = img.dataset.src;
    });
  }

  if (excerptEl) excerptEl.textContent = entry.excerpt || "";
  if (bodyEl) bodyEl.textContent = entry.journalBody || entry.excerpt || "";

  if (mapLink && entry.id) {
    mapLink.href = `map.html?focus=${encodeURIComponent(entry.id)}`;
  }

  if (addHereLink && entry.coords) {
    const [lat, lng] = entry.coords.split(",").map((v) => v.trim());
    const q = new URLSearchParams({
      lat: lat || "",
      lng: lng || "",
      place: entry.location || "",
    });
    addHereLink.href = `add-memory.html?${q.toString()}`;
  }
}

// Two-click delete
const deleteBtn = document.getElementById("delete-memory-btn");
let armedTimer = null;

deleteBtn?.addEventListener("click", () => {
  if (!entry) return;
  const armed = deleteBtn.dataset.armed === "true";
  if (!armed) {
    deleteBtn.dataset.armed = "true";
    deleteBtn.textContent = "Confirm delete";
    deleteBtn.classList.add("is-armed");
    showNotice("Click again to delete this memory.");
    window.clearTimeout(armedTimer);
    armedTimer = window.setTimeout(() => {
      deleteBtn.dataset.armed = "false";
      deleteBtn.textContent = "Delete memory";
      deleteBtn.classList.remove("is-armed");
    }, 4500);
    return;
  }

  const remaining = loadEntries().filter(
    (e) => String(e.id) !== String(entry.id),
  );
  localStorage.setItem(ENTRIES_KEY, JSON.stringify(remaining));
  window.location.href = "journal.html";
});
