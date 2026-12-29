// js/memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, updateEntry, deleteEntry } from "./api.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";
const GEO_CACHE_KEY = "waypoint_geocode_cache_v1";
const PRESET_TAGS = ["Mountains", "Coast", "City", "Food & Culture"];

const MAX_PHOTOS = 30;
const MAX_ENTRY_PHOTO_BYTES = 10 * 1024 * 1024;

function loadGeoCache() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(GEO_CACHE_KEY) || "{}");
    return new Map(Object.entries(raw || {}));
  } catch {
    return new Map();
  }
}

function saveGeoCache(cache) {
  try {
    const entries = Array.from(cache.entries()).slice(-100);
    sessionStorage.setItem(
      GEO_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // ignore storage errors
  }
}

const geocodeCache = loadGeoCache();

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

function formatCoords(coords, precision = 4) {
  if (!coords) return "";
  const parts = String(coords)
    .split(",")
    .map((n) => Number(n.trim()));
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) {
    return String(coords);
  }
  const p = Math.min(Math.max(Number(precision) || 4, 0), 6);
  return `${parts[0].toFixed(p)}, ${parts[1].toFixed(p)}`;
}

function formatLatLng(latNum, lngNum) {
  const settings = loadSettings();
  const decimals =
    Number.isInteger(settings.precision) && settings.precision >= 1
      ? Math.min(settings.precision, 6)
      : 4;
  return `${Number(latNum).toFixed(decimals)}, ${Number(lngNum).toFixed(decimals)}`;
}

function getEntryPhotos(entry) {
  const list = [];
  if (Array.isArray(entry?.photos)) list.push(...entry.photos);
  if (entry?.photo) list.unshift(entry.photo);
  return [
    ...new Set(list.filter((src) => typeof src === "string" && src.trim())),
  ];
}

function getEntryTags(entry) {
  const raw = Array.isArray(entry?.tags) ? entry.tags : [];
  const cleaned = [
    ...new Set(raw.map((t) => String(t).trim()).filter(Boolean)),
  ];
  if (cleaned.length) return cleaned;
  if (entry?.category && entry.category !== "Journal")
    return [String(entry.category).trim()];
  return [];
}

function renderParagraphs(container, text, emptyFallback = "") {
  if (!container) return;
  const source = String(text || "").trim();
  if (!source) {
    container.textContent = emptyFallback;
    return;
  }
  const paragraphs = source
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  container.innerHTML = "";
  paragraphs.forEach((para) => {
    const p = document.createElement("p");
    para.split("\n").forEach((line, idx) => {
      if (idx > 0) p.appendChild(document.createElement("br"));
      p.appendChild(document.createTextNode(line));
    });
    container.appendChild(p);
  });
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(str = "") {
  return escapeHtml(str).replaceAll("'", "&#39;");
}

function dataUrlBytes(dataUrl = "") {
  const base64 = String(dataUrl).split(",")[1] || "";
  return Math.ceil((base64.length * 3) / 4);
}

function totalPhotoBytes(list = []) {
  return list.reduce((sum, src) => sum + dataUrlBytes(src), 0);
}

function fileToCompressedDataUrl(file, maxSide = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ""));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result || ""));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function mergeWithCachedEntries(remoteList) {
  let cached = [];
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(raw)) cached = raw;
  } catch {
    // ignore storage errors
  }
  const byId = new Map(cached.map((e) => [String(e.id ?? e._id), e]));

  return remoteList.map((item) => {
    const key = String(item.id ?? item._id);
    const local = byId.get(key);
    if (!local) return item;
    return {
      ...local,
      ...item,
      journalBody:
        item.journalBody !== undefined && item.journalBody !== ""
          ? item.journalBody
          : local.journalBody || "",
      excerpt:
        item.excerpt !== undefined && item.excerpt !== ""
          ? item.excerpt
          : local.excerpt || "",
      photos:
        Array.isArray(item.photos) && item.photos.length
          ? item.photos
          : Array.isArray(local.photos)
            ? local.photos
            : [],
      tags:
        Array.isArray(item.tags) && item.tags.length
          ? item.tags
          : Array.isArray(local.tags)
            ? local.tags
            : [],
    };
  });
}

const params = new URLSearchParams(window.location.search);
const targetId = params.get("id");
const settings = loadSettings();

let allEntries = [];
let currentEntry = null;
let activePhotoIndex = 0;
let draftPhotos = [];
let draftTags = [];
let draftCoords = "";

const metaEl = document.getElementById("memory-meta");
const titleEl = document.getElementById("memory-title");
const coordsEl = document.getElementById("memory-coords");
const tagsEl = document.getElementById("memory-tags");
const heroWrap = document.getElementById("memory-hero-wrap");
const heroImg = document.getElementById("memory-hero-img");
const zoomHeroBtn = document.getElementById("zoom-hero-btn");
const gallerySection = document.getElementById("memory-gallery-section");
const photoCountEl = document.getElementById("memory-photo-count");
const galleryEl = document.getElementById("memory-gallery");
const summaryBlock = document.getElementById("memory-summary-block");
const excerptEl = document.getElementById("memory-excerpt");
const bodyEl = document.getElementById("memory-body");
const mapLink = document.getElementById("memory-map-link");

function renderMemory(entry) {
  currentEntry = entry;
  if (!entry) {
    document.title = "Waypoint — Memory not found";
    if (titleEl) titleEl.textContent = "Memory not found";
    if (metaEl) metaEl.textContent = "";
    if (coordsEl) coordsEl.textContent = "";
    if (tagsEl) tagsEl.hidden = true;
    if (heroWrap) heroWrap.hidden = true;
    if (gallerySection) gallerySection.hidden = true;
    if (summaryBlock) summaryBlock.hidden = true;
    if (bodyEl) bodyEl.textContent = "This memory may have been removed.";
    return;
  }

  const photos = getEntryPhotos(entry);
  if (activePhotoIndex >= photos.length) activePhotoIndex = 0;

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

  const tags = getEntryTags(entry);
  if (tagsEl) {
    if (tags.length) {
      tagsEl.hidden = false;
      tagsEl.innerHTML = tags
        .map((tag) => `<span class="memory-tag-pill">${escapeHtml(tag)}</span>`)
        .join("");
    } else {
      tagsEl.hidden = true;
      tagsEl.innerHTML = "";
    }
  }

  if (photos.length && heroWrap && heroImg) {
    heroWrap.hidden = false;
    heroImg.src = photos[activePhotoIndex];
    heroImg.alt = entry.title || "Memory photo";
  } else if (heroWrap) {
    heroWrap.hidden = true;
  }

  if (gallerySection && galleryEl) {
    if (photos.length > 1) {
      gallerySection.hidden = false;
      if (photoCountEl) photoCountEl.textContent = `${photos.length} photos`;
      galleryEl.innerHTML = photos
        .map(
          (src, idx) => `
            <button
              type="button"
              class="gallery-thumb${idx === activePhotoIndex ? " is-active" : ""}"
              data-index="${idx}"
              aria-label="View photo ${idx + 1}">
              <img src="${escapeHtml(src)}" alt="Photo ${idx + 1} of ${escapeHtml(entry.title || "memory")}" />
              ${idx === 0 ? `<span class="gallery-cover-badge">Cover</span>` : ""}
            </button>
          `,
        )
        .join("");
    } else {
      gallerySection.hidden = true;
      galleryEl.innerHTML = "";
    }
  }

  const summaryText = String(entry.excerpt || "").trim();
  const fullJournalText = String(entry.journalBody ?? entry.body ?? "").trim();

  if (summaryBlock && excerptEl) {
    if (summaryText) {
      summaryBlock.hidden = false;
      excerptEl.textContent = summaryText;
    } else {
      summaryBlock.hidden = true;
      excerptEl.textContent = "";
    }
  }

  renderParagraphs(
    bodyEl,
    fullJournalText,
    "No full journal entry written yet.",
  );

  if (mapLink && entry.id) {
    mapLink.href = `map.html?focus=${encodeURIComponent(entry.id)}`;
  }
}

galleryEl?.addEventListener("click", (e) => {
  const thumb = e.target.closest(".gallery-thumb");
  if (!thumb) return;
  activePhotoIndex = Number(thumb.dataset.index) || 0;
  renderMemory(currentEntry);
});

// Lightbox
const lightbox = document.getElementById("photo-lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCaption = document.getElementById("lightbox-caption");
const closeLightboxBtn = document.getElementById("close-lightbox-btn");

zoomHeroBtn?.addEventListener("click", () => {
  const photos = getEntryPhotos(currentEntry);
  const src = photos[activePhotoIndex];
  if (!src || !lightbox || !lightboxImg) return;
  lightboxImg.src = src;
  lightboxImg.alt = currentEntry?.title || "Memory photo";
  if (lightboxCaption) {
    lightboxCaption.textContent = `${currentEntry?.title || "Memory"} · ${activePhotoIndex + 1} of ${photos.length}`;
  }
  lightbox.showModal();
});

closeLightboxBtn?.addEventListener("click", () => lightbox?.close());

// Full Edit Dialog
const editBtn = document.getElementById("edit-memory-btn");
const editDialog = document.getElementById("memory-edit-dialog");
const closeDialogXBtn = document.getElementById("close-dialog-x-btn");
const editForm = document.getElementById("memory-edit-form");
const cancelEditBtn = document.getElementById("cancel-memory-edit-btn");
const saveEditBtn = document.getElementById("save-memory-edit-btn");
const editTitle = document.getElementById("edit-title");
const editDate = document.getElementById("edit-date");
const editLocation = document.getElementById("edit-location");
const editPlaceMenu = document.getElementById("edit-place-menu");
const editCountry = document.getElementById("edit-country");
const editLocateBtn = document.getElementById("edit-locate-btn");
const editCoordsNote = document.getElementById("edit-coords-note");
const editTagChips = document.getElementById("edit-tag-chips");
const editTagInput = document.getElementById("edit-tag-input");
const editPresetTags = document.getElementById("edit-preset-tags");
const editExcerpt = document.getElementById("edit-excerpt");
const editJournalBody = document.getElementById("edit-journal-body");
const editPhotoFiles = document.getElementById("edit-photo-files");
const editPhotoUrl = document.getElementById("edit-photo-url");
const editAddUrlBtn = document.getElementById("edit-add-url-btn");
const editPhotoList = document.getElementById("edit-photo-list");

// Top-level Enter guard for single-line inputs in the edit dialog
editForm?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.tagName === "TEXTAREA") return;
  if (target.matches('button[type="submit"], input[type="submit"]')) return;
  e.preventDefault();
});

// Live geocoding for edit modal
let placeTimer = null;
let activeSearchController = null;
let suggestionMap = new Map();
let activeSuggestionIndex = -1;

function setEditCountryValue(countryName) {
  if (!editCountry || !countryName) return;
  const clean = String(countryName).trim();
  if (!clean) return;

  if (editCountry.tagName === "SELECT") {
    const existing = Array.from(editCountry.options).find(
      (opt) => opt.value.toLowerCase() === clean.toLowerCase(),
    );
    if (existing) {
      editCountry.value = existing.value;
      return;
    }
    const opt = document.createElement("option");
    opt.value = clean;
    opt.textContent = clean;
    editCountry.appendChild(opt);
    editCountry.value = clean;
  } else {
    editCountry.value = clean;
  }
}

function updateCoordsNote(coords, country) {
  if (!editCoordsNote) return;
  if (!coords) {
    editCoordsNote.textContent =
      "Type a place to pin coordinates automatically.";
    return;
  }
  editCoordsNote.textContent = country
    ? `Pinned: ${coords} (${country})`
    : `Pinned: ${coords}`;
}

function applyEditLocation({ place, country, coords, updatePlace = false }) {
  if (updatePlace && editLocation && place) {
    editLocation.value = place;
  }
  if (country) {
    setEditCountryValue(country);
  }
  if (coords) {
    draftCoords = coords;
  }
  updateCoordsNote(draftCoords, country || editCountry?.value || "");
}

async function searchPlacesLive(query, signal) {
  const normalized = query.trim().toLowerCase();
  const key = `search:${normalized}`;
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];

  const data = await res.json();
  const results = (Array.isArray(data) ? data : []).map((hit) => {
    const label = String(hit.display_name || query).trim();
    const shortPlace = label.split(",").slice(0, 2).join(", ").trim() || query;
    return {
      label,
      place: shortPlace,
      country: hit.address?.country || "",
      coords: formatLatLng(hit.lat, hit.lon),
    };
  });

  geocodeCache.set(key, results);
  saveGeoCache(geocodeCache);
  return results;
}

async function reverseGeocodeLive(lat, lng) {
  const key = `rev:${Number(lat).toFixed(3)},${Number(lng).toFixed(3)}`;
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;

  const data = await res.json();
  const addr = data?.address || {};
  const result = {
    country: addr.country || "",
    place:
      addr.city ||
      addr.town ||
      addr.village ||
      addr.suburb ||
      addr.county ||
      "",
  };
  if (result.country) {
    geocodeCache.set(key, result);
    saveGeoCache(geocodeCache);
  }
  return result;
}

async function reverseGeocodeWithFallback(lat, lng) {
  try {
    const nom = await reverseGeocodeLive(lat, lng);
    if (nom?.country) return nom;
  } catch {
    // fallback
  }

  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;

  const data = await res.json();
  const country = String(data?.countryName || "")
    .replace(/\s*\(the\)\s*$/i, "")
    .trim();
  const place =
    data?.city || data?.locality || data?.principalSubdivision || "";
  const result = { country, place };
  if (country) {
    geocodeCache.set(
      `rev:${Number(lat).toFixed(3)},${Number(lng).toFixed(3)}`,
      result,
    );
    saveGeoCache(geocodeCache);
  }
  return result;
}

function closeEditPlaceMenu() {
  activeSuggestionIndex = -1;
  if (!editPlaceMenu) return;
  editPlaceMenu.hidden = true;
  editPlaceMenu.innerHTML = "";
  editLocation?.setAttribute("aria-expanded", "false");
}

function renderEditSuggestions(results) {
  suggestionMap = new Map(results.map((r) => [r.label, r]));
  activeSuggestionIndex = -1;

  if (!editPlaceMenu) return;
  if (!results.length) {
    closeEditPlaceMenu();
    return;
  }

  editPlaceMenu.innerHTML = results
    .map(
      (r, idx) => `
        <button
          type="button"
          class="place-option${idx === 0 ? " is-active" : ""}"
          role="option"
          aria-selected="${idx === 0 ? "true" : "false"}"
          data-label="${escapeAttr(r.label)}">
          <span class="place-option-title">${escapeHtml(r.place)}</span>
          <span class="place-option-meta">${escapeHtml([r.country, r.coords].filter(Boolean).join(" · "))}</span>
        </button>
      `,
    )
    .join("");
  activeSuggestionIndex = 0;
  editPlaceMenu.hidden = false;
  editLocation?.setAttribute("aria-expanded", "true");
}

function selectEditSuggestionByLabel(label) {
  const picked = suggestionMap.get(label);
  if (!picked) return;
  applyEditLocation({
    place: picked.place,
    country: picked.country,
    coords: picked.coords,
    updatePlace: true,
  });
  closeEditPlaceMenu();
}

async function runEditPlaceLookup({ autoApplyTop = false } = {}) {
  const query = (editLocation?.value || "").trim();
  if (query.length < 3) {
    closeEditPlaceMenu();
    return;
  }

  const exact = suggestionMap.get(query);
  if (exact) {
    applyEditLocation({
      place: exact.place,
      country: exact.country,
      coords: exact.coords,
      updatePlace: false,
    });
    closeEditPlaceMenu();
    return;
  }

  activeSearchController?.abort();
  const controller = new AbortController();
  activeSearchController = controller;

  try {
    const results = await searchPlacesLive(query, controller.signal);
    if (controller.signal.aborted) return;
    renderEditSuggestions(results);
    if (autoApplyTop && results[0]) {
      applyEditLocation({
        country: results[0].country,
        coords: results[0].coords,
        updatePlace: false,
      });
    }
  } catch (err) {
    if (err?.name !== "AbortError") {
      // ignore transient network errors
    }
  }
}

editPlaceMenu?.addEventListener("mousedown", (e) => {
  const opt = e.target.closest(".place-option[data-label]");
  if (!opt) return;
  e.preventDefault();
  selectEditSuggestionByLabel(opt.dataset.label);
});

editLocation?.addEventListener("input", () => {
  const current = editLocation.value.trim();
  const picked = suggestionMap.get(current);
  if (picked) {
    applyEditLocation({
      place: picked.place,
      country: picked.country,
      coords: picked.coords,
      updatePlace: false,
    });
    closeEditPlaceMenu();
    return;
  }
  window.clearTimeout(placeTimer);
  placeTimer = window.setTimeout(() => {
    runEditPlaceLookup({ autoApplyTop: false });
  }, 450);
});

editLocation?.addEventListener("keydown", (e) => {
  if (editPlaceMenu?.hidden) return;
  const options = Array.from(editPlaceMenu.querySelectorAll(".place-option"));
  if (!options.length) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeSuggestionIndex = (activeSuggestionIndex + 1) % options.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeSuggestionIndex =
      (activeSuggestionIndex - 1 + options.length) % options.length;
  } else if (e.key === "Enter") {
    e.preventDefault();
    e.stopPropagation();
    const targetOption =
      options[activeSuggestionIndex >= 0 ? activeSuggestionIndex : 0];
    if (targetOption?.dataset.label) {
      selectEditSuggestionByLabel(targetOption.dataset.label);
    }
    return;
  } else if (e.key === "Escape") {
    closeEditPlaceMenu();
    return;
  } else {
    return;
  }

  options.forEach((el, i) => {
    const active = i === activeSuggestionIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", String(active));
  });
});

editLocation?.addEventListener("blur", () => {
  window.setTimeout(closeEditPlaceMenu, 140);
});

editLocation?.addEventListener("change", () => {
  window.clearTimeout(placeTimer);
  runEditPlaceLookup({ autoApplyTop: true });
});

editLocateBtn?.addEventListener("click", () => {
  if (!window.isSecureContext) {
    showNotice("Current location requires HTTPS or localhost.");
    return;
  }
  if (!navigator.geolocation) {
    showNotice("Geolocation isn't supported in this browser.");
    return;
  }

  editLocateBtn.disabled = true;
  if (editCoordsNote) editCoordsNote.textContent = "Locating...";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const coords = formatLatLng(pos.coords.latitude, pos.coords.longitude);
      draftCoords = coords;
      updateCoordsNote(coords, editCountry?.value || "");

      try {
        const rev = await reverseGeocodeWithFallback(
          pos.coords.latitude,
          pos.coords.longitude,
        );
        if (rev?.country) setEditCountryValue(rev.country);
        if (editLocation && !editLocation.value.trim() && rev?.place) {
          editLocation.value = rev.place;
        }
        updateCoordsNote(coords, rev?.country || editCountry?.value || "");
        showNotice(
          rev?.country
            ? `Location set to ${rev.country}.`
            : "Coordinates pinned.",
        );
      } catch {
        showNotice("Coordinates pinned, but country lookup failed.");
      } finally {
        editLocateBtn.disabled = false;
      }
    },
    () => {
      editLocateBtn.disabled = false;
      showNotice("Couldn't read current location.");
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
  );
});

function getAvailablePresetTags() {
  const fromEntries = allEntries.flatMap((e) => [
    ...(Array.isArray(e.tags) ? e.tags : []),
    e.category || "",
  ]);
  return [
    ...new Set(
      [...PRESET_TAGS, ...fromEntries]
        .map((t) => String(t).trim())
        .filter((t) => t && t !== "Journal"),
    ),
  ];
}

function renderTagComposer() {
  if (editTagChips) {
    editTagChips.innerHTML = draftTags
      .map(
        (tag, i) => `
          <span class="tag-chip">
            <span>${escapeHtml(tag)}</span>
            <button type="button" data-remove-tag="${i}" aria-label="Remove ${escapeHtml(tag)}">×</button>
          </span>
        `,
      )
      .join("");
  }

  if (editPresetTags) {
    const presets = getAvailablePresetTags();
    editPresetTags.innerHTML = presets
      .map((tag) => {
        const selected = draftTags.some(
          (t) => t.toLowerCase() === tag.toLowerCase(),
        );
        return `
          <button
            type="button"
            class="preset-tag-btn${selected ? " is-selected" : ""}"
            data-preset-tag="${escapeHtml(tag)}">
            ${escapeHtml(tag)}
          </button>
        `;
      })
      .join("");
  }
}

function addDraftTag(raw) {
  const cleaned = String(raw || "")
    .replace(/,/g, "")
    .trim();
  if (!cleaned) return;
  if (!draftTags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
    draftTags.push(cleaned);
    renderTagComposer();
  }
}

editTagInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    e.stopPropagation();
    addDraftTag(editTagInput.value);
    editTagInput.value = "";
  }
});

editTagChips?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-remove-tag]");
  if (!btn) return;
  draftTags.splice(Number(btn.dataset.removeTag), 1);
  renderTagComposer();
});

editPresetTags?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-preset-tag]");
  if (!btn) return;
  const tag = btn.dataset.presetTag;
  const existsIdx = draftTags.findIndex(
    (t) => t.toLowerCase() === tag.toLowerCase(),
  );
  if (existsIdx >= 0) {
    draftTags.splice(existsIdx, 1);
  } else {
    draftTags.push(tag);
  }
  renderTagComposer();
});

function renderEditPhotos() {
  if (!editPhotoList) return;
  if (!draftPhotos.length) {
    editPhotoList.innerHTML = `<p class="memory-photo-count">No photos attached.</p>`;
    return;
  }
  editPhotoList.innerHTML = draftPhotos
    .map(
      (src, idx) => `
        <div class="edit-photo-card">
          <img src="${escapeHtml(src)}" alt="Draft photo ${idx + 1}" />
          <div class="edit-photo-bar">
            <button type="button" data-cover="${idx}" class="${idx === 0 ? "is-cover" : ""}">
              ${idx === 0 ? "Cover" : "Set cover"}
            </button>
            <button type="button" data-remove="${idx}">Remove</button>
          </div>
        </div>
      `,
    )
    .join("");
}

editBtn?.addEventListener("click", () => {
  if (!currentEntry || !editDialog) return;
  closeEditPlaceMenu();
  editTitle.value = currentEntry.title || "";
  editDate.value = currentEntry.date || new Date().toISOString().slice(0, 10);
  editLocation.value = currentEntry.location || "";
  setEditCountryValue(currentEntry.country || "");
  draftCoords = currentEntry.coords || "";
  updateCoordsNote(draftCoords, currentEntry.country || "");

  draftTags = [...getEntryTags(currentEntry)];
  if (editTagInput) editTagInput.value = "";
  renderTagComposer();

  editExcerpt.value = currentEntry.excerpt || "";
  editJournalBody.value = currentEntry.journalBody ?? currentEntry.body ?? "";
  draftPhotos = [...getEntryPhotos(currentEntry)];
  renderEditPhotos();
  editDialog.showModal();
});

closeDialogXBtn?.addEventListener("click", () => {
  closeEditPlaceMenu();
  editDialog?.close();
});
cancelEditBtn?.addEventListener("click", () => {
  closeEditPlaceMenu();
  editDialog?.close();
});

editPhotoFiles?.addEventListener("change", async (e) => {
  const remaining = Math.max(0, MAX_PHOTOS - draftPhotos.length);
  const files = Array.from(e.target.files || [])
    .filter((f) => f.type.startsWith("image/"))
    .slice(0, remaining);

  let currentBytes = totalPhotoBytes(draftPhotos);
  let hitBudget = false;

  for (const file of files) {
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      const nextBytes = dataUrlBytes(dataUrl);
      if (currentBytes + nextBytes > MAX_ENTRY_PHOTO_BYTES) {
        hitBudget = true;
        break;
      }
      draftPhotos.push(dataUrl);
      currentBytes += nextBytes;
    } catch {
      showNotice(`Couldn't read ${file.name}.`);
    }
  }
  if (hitBudget) {
    showNotice("Reached the 10 MB photo budget for this entry.");
  }
  renderEditPhotos();
  editPhotoFiles.value = "";
});

editAddUrlBtn?.addEventListener("click", () => {
  const url = editPhotoUrl?.value.trim();
  if (!url) return;
  if (draftPhotos.length >= MAX_PHOTOS) {
    showNotice(`Maximum of ${MAX_PHOTOS} photos reached.`);
    return;
  }
  draftPhotos.push(url);
  editPhotoUrl.value = "";
  renderEditPhotos();
});

editPhotoList?.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.remove !== undefined) {
    draftPhotos.splice(Number(btn.dataset.remove), 1);
    renderEditPhotos();
    return;
  }
  if (btn.dataset.cover !== undefined) {
    const idx = Number(btn.dataset.cover);
    if (idx > 0 && idx < draftPhotos.length) {
      const [picked] = draftPhotos.splice(idx, 1);
      draftPhotos.unshift(picked);
      renderEditPhotos();
    }
  }
});

function syncEntriesCache(entriesList) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entriesList));
  } catch {}
}

editForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentEntry) return;

  if (editTagInput?.value.trim()) {
    addDraftTag(editTagInput.value);
    editTagInput.value = "";
  }

  const uniqueTags = [...draftTags];
  const excerpt = editExcerpt.value.trim();
  const journalBody = editJournalBody.value.trim();

  const patch = {
    title: editTitle.value.trim() || "Untitled memory",
    date: editDate.value || currentEntry.date,
    location: editLocation.value.trim(),
    country: (editCountry?.value || "").trim(),
    coords: draftCoords,
    tags: uniqueTags,
    category: uniqueTags[0] || "Journal",
    excerpt,
    journalBody,
    photos: [...draftPhotos],
    photo: draftPhotos[0] || "",
  };

  if (saveEditBtn) saveEditBtn.disabled = true;
  try {
    const saved = await updateEntry(currentEntry.id, patch);
    const merged = {
      ...currentEntry,
      ...(saved && typeof saved === "object" ? saved : {}),
      ...patch,
    };
    allEntries = allEntries.map((item) =>
      String(item.id) === String(merged.id) ? merged : item,
    );
    syncEntriesCache(allEntries);
    activePhotoIndex = 0;
    renderMemory(merged);
    closeEditPlaceMenu();
    editDialog?.close();
    showNotice("Memory updated");
  } catch {
    showNotice("Couldn't save changes (check photo size or storage).");
  } finally {
    if (saveEditBtn) saveEditBtn.disabled = false;
  }
});

// Two-click delete
const deleteBtn = document.getElementById("delete-memory-btn");
let armedTimer = null;

deleteBtn?.addEventListener("click", async () => {
  if (!currentEntry) return;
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

  deleteBtn.disabled = true;
  try {
    await deleteEntry(currentEntry.id);
    window.location.href = "journal.html";
  } catch {
    deleteBtn.disabled = false;
    showNotice("Couldn't delete memory.");
  }
});

async function initMemory() {
  const remote = await listEntries();
  allEntries = Array.isArray(remote) ? mergeWithCachedEntries(remote) : [];
  const found =
    allEntries.find((item) => String(item.id) === String(targetId)) ||
    allEntries[0] ||
    null;
  renderMemory(found);
}

initMemory();
