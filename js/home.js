// js/home.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, readCachedEntries } from "./api.js";

const SETTINGS_KEY = "waypoint_settings_v1";

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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

function formatShortTag(dateStr) {
  if (!dateStr) return "ENTRY";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateStr).slice(0, 10);
  return d
    .toLocaleDateString("en-US", { month: "short", day: "2-digit" })
    .toUpperCase();
}

function parseCoords(coordsStr) {
  if (typeof coordsStr !== "string" || !coordsStr.includes(",")) return null;
  const [latR, lngR] = coordsStr.split(",");
  const lat = Number(latR.trim());
  const lng = Number(lngR.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

function getPhoto(entry) {
  if (Array.isArray(entry?.photos) && entry.photos.length) {
    return entry.photos[0];
  }
  return entry?.photo || "";
}

function sortRecent(list) {
  return [...list].sort((a, b) => {
    const da = String(a?.date || "");
    const db = String(b?.date || "");
    if (da !== db) return db.localeCompare(da);
    return String(b?.id || "").localeCompare(String(a?.id || ""));
  });
}

// Theme & mobile drawer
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

const settings = loadSettings();
const welcomeEl = document.getElementById("welcome-heading");
if (welcomeEl && settings.travelerName) {
  welcomeEl.innerHTML = `Welcome back, <em>${escapeHtml(settings.travelerName)}.</em>`;
}

const syncBtn = document.getElementById("sync-status-btn");
const syncLabel = document.getElementById("sync-status-label");

function setSyncState(state, text) {
  syncBtn?.classList.toggle("is-offline", state === "offline");
  if (syncLabel) syncLabel.textContent = text;
}

// DOM targets
const featuredCard = document.getElementById("featured-card");
const statMemoriesEl = document.getElementById("stat-memories");
const statPlacesEl = document.getElementById("stat-places");
const miniMapCanvas = document.getElementById("mini-map-canvas");
const recentGridEl = document.getElementById("recent-grid");
const activityListEl = document.getElementById("activity-list");

function renderFeatured(entry, { loading = false } = {}) {
  if (!featuredCard) return;

  if (!entry) {
    featuredCard.innerHTML = `
      <div class="featured-body home-empty-card">
        <div class="entry-meta">Featured Memory</div>
        <h2>${loading ? "Loading your journal…" : "No memories yet"}</h2>
        <p>${
          loading
            ? "Fetching entries from your journal cache and database."
            : "Your latest journal entry will appear here once you add a memory."
        }</p>
        <div class="featured-foot">
          <a href="add-memory.html" class="text-link">Add your first memory →</a>
          <a href="journal.html" class="text-link">Go to My Journal</a>
        </div>
      </div>
    `;
    return;
  }

  const photo = getPhoto(entry);
  const dateText = formatDate(entry.date, settings.dateFormat);
  const coords = parseCoords(entry.coords);
  const coordText = coords
    ? `${coords[0].toFixed(2)}, ${coords[1].toFixed(2)}`
    : "";
  const meta = [
    "Featured Memory",
    entry.location || entry.country,
    dateText,
    coordText,
  ]
    .filter(Boolean)
    .join(" · ");
  const id = encodeURIComponent(entry.id || "");

  featuredCard.innerHTML = `
    ${
      photo
        ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(entry.title || "Memory photo")}" />`
        : ""
    }
    <div class="featured-body">
      <div class="entry-meta">${escapeHtml(meta)}</div>
      <h2>${escapeHtml(entry.title || "Untitled memory")}</h2>
      <p>${escapeHtml(entry.excerpt || entry.journalBody || "")}</p>
      <div class="featured-foot">
        <a href="memory.html?id=${id}" class="text-link">Read full entry →</a>
        ${
          coords
            ? `<a href="map.html?focus=${id}" class="text-link">View on map</a>`
            : `<a href="add-memory.html" class="text-link">Capture another moment</a>`
        }
      </div>
    </div>
  `;
}

function renderMiniMapPins(sortedEntries) {
  if (!miniMapCanvas) return;
  const pinned = sortedEntries.filter((e) => parseCoords(e.coords)).slice(0, 3);

  if (!pinned.length) {
    miniMapCanvas.innerHTML = `<p class="home-muted">No pinned coordinates yet.</p>`;
    return;
  }

  miniMapCanvas.innerHTML = pinned
    .map((entry) => {
      const [lat, lng] = parseCoords(entry.coords);
      const label = `${lat.toFixed(2)}, ${lng.toFixed(2)} · ${entry.location || entry.title || "Stop"}`;
      return `
        <a class="mini-pin" href="map.html?focus=${encodeURIComponent(entry.id || "")}">
          ● ${escapeHtml(label)}
        </a>
      `;
    })
    .join("");
}

function renderRecentGrid(sortedEntries, { loading = false } = {}) {
  if (!recentGridEl) return;
  const items = sortedEntries.slice(0, 3);

  if (!items.length) {
    recentGridEl.innerHTML = `
      <div class="home-empty-panel">
        <p>${loading ? "Loading recent memories…" : "No recent memories to show yet."}</p>
        <a href="add-memory.html" class="btn btn-secondary">New Memory</a>
      </div>
    `;
    return;
  }

  recentGridEl.innerHTML = items
    .map((entry) => {
      const photo = getPhoto(entry);
      const place = [entry.location, entry.country].filter(Boolean).join(", ");
      const dateText = formatDate(entry.date, settings.dateFormat);
      const meta = [place, dateText].filter(Boolean).join(" · ");
      const href = `memory.html?id=${encodeURIComponent(entry.id || "")}`;

      return `
        <a class="memory-tile" href="${href}">
          ${
            photo
              ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(entry.title || "Memory photo")}" loading="lazy" />`
              : `<div class="memory-tile-placeholder" aria-hidden="true"></div>`
          }
          <div class="memory-tile-body">
            <div class="entry-meta">${escapeHtml(meta || "Saved memory")}</div>
            <h3>${escapeHtml(entry.title || "Untitled memory")}</h3>
            <p>${escapeHtml(entry.excerpt || entry.journalBody || "")}</p>
          </div>
        </a>
      `;
    })
    .join("");
}

function renderActivity(sortedEntries) {
  if (!activityListEl) return;
  const recent = sortedEntries.slice(0, 3);

  if (!recent.length) {
    activityListEl.innerHTML = `<li class="home-muted">No journal activity yet.</li>`;
    return;
  }

  activityListEl.innerHTML = recent
    .map((entry) => {
      const tag = formatShortTag(entry.date);
      const place = entry.location || entry.country || "saved stop";
      return `<li><span>${escapeHtml(tag)}</span> ${escapeHtml(entry.title || "Untitled")} · ${escapeHtml(place)}</li>`;
    })
    .join("");
}

function renderHome(entries, { loading = false } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const sorted = sortRecent(list);

  const uniquePlaces = new Set(
    list
      .map((e) => (e?.location || e?.country || "").trim().toLowerCase())
      .filter(Boolean),
  );

  if (statMemoriesEl) statMemoriesEl.textContent = String(list.length);
  if (statPlacesEl) statPlacesEl.textContent = String(uniquePlaces.size);

  renderFeatured(sorted[0] || null, { loading });
  renderMiniMapPins(sorted);
  renderRecentGrid(sorted, { loading });
  renderActivity(sorted);
}

async function hydrateHome() {
  const cached = readCachedEntries();
  if (cached.length) {
    renderHome(cached);
    setSyncState("online", "Cached · Syncing…");
  } else {
    renderHome([], { loading: true });
    setSyncState("online", "Syncing…");
  }

  try {
    const remote = await listEntries();
    if (Array.isArray(remote)) {
      renderHome(remote, { loading: false });
      setSyncState("online", "Online · Synced");
      return;
    }
  } catch {}

  renderHome(cached, { loading: false });
  setSyncState("offline", "Offline · Cache");
}

syncBtn?.addEventListener("click", () => {
  showNotice("Refreshing journal…");
  hydrateHome();
});

hydrateHome();
