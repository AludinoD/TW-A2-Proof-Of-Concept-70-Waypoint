import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { createEntry } from "./api.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";
const GEO_CACHE_KEY = "waypoint_geocode_cache_v1";

const MAX_PHOTOS = 30;
const MAX_ENTRY_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB budget for photos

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
  } catch {}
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

// DOM refs
const form = document.getElementById("memory-form");
const titleInput = document.getElementById("memory-title");
const dateInput = document.getElementById("memory-date");
const placeInput = document.getElementById("memory-place");
const placeMenu = document.getElementById("place-menu");
const countrySelect = document.getElementById("memory-country");
const coordsInput = document.getElementById("memory-coords");
const coordsNote = document.getElementById("coords-note");
const locateBtn = document.getElementById("locate-btn");
const excerptInput = document.getElementById("memory-notes");
const bodyInput = document.getElementById("memory-journal");
const tagsInput = document.getElementById("tag-input");
const tagListEl = document.getElementById("tag-list");

const dropzone = document.getElementById("dropzone");
const photoInput = document.getElementById("photo-input");
const previewGrid = document.getElementById("photo-tray");

const toggleCameraBtn = document.getElementById("toggle-camera-btn");
const cameraBox = document.getElementById("camera-box");
const cameraVideo = document.getElementById("camera-video");
const capturePhotoBtn = document.getElementById("capture-photo-btn");
const flipCameraBtn = document.getElementById("flip-camera-btn");
const stopCameraBtn = document.getElementById("stop-camera-btn");

const submitBtn = form?.querySelector('button[type="submit"]');

// Prevent accidental Enter-key form submits in single-line inputs
form?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.tagName === "TEXTAREA") return;
  if (target.matches('button[type="submit"], input[type="submit"]')) return;
  e.preventDefault();
});

if (dateInput && !dateInput.value) {
  dateInput.value = new Date().toISOString().slice(0, 10);
}

let tagsState = [];
let photoDataUrls = [];
let placeTimer = null;
let activeSearchController = null;
let suggestionMap = new Map();
let activeSuggestionIndex = -1;
let cameraStream = null;
let facingMode = "environment";

function escapeAttr(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function loadCachedEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveCachedEntries(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

// Tags
function renderTags() {
  if (!tagListEl) return;
  tagListEl.innerHTML = tagsState
    .map(
      (tag, idx) => `
        <span class="tag-chip">
          <span>${escapeHtml(tag)}</span>
          <button type="button" data-remove-tag="${idx}" aria-label="Remove ${escapeAttr(tag)}">×</button>
        </span>
      `,
    )
    .join("");
}

function addTag(raw) {
  const clean = String(raw || "")
    .replace(/,/g, "")
    .trim();
  if (!clean) return;
  if (!tagsState.some((t) => t.toLowerCase() === clean.toLowerCase())) {
    tagsState.push(clean);
    renderTags();
  }
}

tagsInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    e.stopPropagation();
    addTag(tagsInput.value);
    tagsInput.value = "";
  }
});

tagListEl?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-remove-tag]");
  if (!btn) return;
  tagsState.splice(Number(btn.dataset.removeTag), 1);
  renderTags();
});

// Geocoding helpers
function formatCoords(latNum, lngNum) {
  const settings = loadSettings();
  const decimals =
    Number.isInteger(settings.precision) && settings.precision >= 1
      ? Math.min(settings.precision, 6)
      : 4;
  return `${Number(latNum).toFixed(decimals)}, ${Number(lngNum).toFixed(decimals)}`;
}

function setCountryValue(countryName) {
  if (!countrySelect || !countryName) return;
  const clean = String(countryName).trim();
  if (!clean) return;

  const existing = Array.from(countrySelect.options).find(
    (opt) => opt.value.toLowerCase() === clean.toLowerCase(),
  );
  if (existing) {
    countrySelect.value = existing.value;
    return;
  }

  const opt = document.createElement("option");
  opt.value = clean;
  opt.textContent = clean;
  countrySelect.appendChild(opt);
  countrySelect.value = clean;
}

function applyLocation({ place, country, coords, updatePlace = false }) {
  if (updatePlace && placeInput && place) {
    placeInput.value = place;
  }
  if (country) {
    setCountryValue(country);
  }
  if (coords && coordsInput) {
    coordsInput.value = coords;
  }
  if (coords && coordsNote) {
    coordsNote.textContent = country
      ? `Pinned: ${coords} (${country})`
      : `Pinned: ${coords}`;
  }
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
      coords: formatCoords(hit.lat, hit.lon),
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
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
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
  } catch {}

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

function closePlaceMenu() {
  activeSuggestionIndex = -1;
  if (!placeMenu) return;
  placeMenu.hidden = true;
  placeMenu.innerHTML = "";
  placeInput?.setAttribute("aria-expanded", "false");
}

function renderSuggestions(results) {
  suggestionMap = new Map(results.map((r) => [r.label, r]));
  activeSuggestionIndex = -1;

  if (!placeMenu) return;
  if (!results.length) {
    closePlaceMenu();
    return;
  }

  placeMenu.innerHTML = results
    .map(
      (r, idx) => `
        <button
          type="button"
          class="place-option${idx === 0 ? " is-active" : ""}"
          role="option"
          aria-selected="${idx === 0 ? "true" : "false"}"
          data-place-idx="${idx}"
          data-label="${escapeAttr(r.label)}">
          <span class="place-option-title">${escapeHtml(r.place)}</span>
          <span class="place-option-meta">${escapeHtml([r.country, r.coords].filter(Boolean).join(" · "))}</span>
        </button>
      `,
    )
    .join("");
  activeSuggestionIndex = 0;
  placeMenu.hidden = false;
  placeInput?.setAttribute("aria-expanded", "true");
}

function selectSuggestionByLabel(label) {
  const picked = suggestionMap.get(label);
  if (!picked) return;
  applyLocation({
    place: picked.place,
    country: picked.country,
    coords: picked.coords,
    updatePlace: true,
  });
  closePlaceMenu();
}

async function runPlaceLookup({ autoApplyTop = false } = {}) {
  const query = (placeInput?.value || "").trim();
  if (query.length < 3) {
    closePlaceMenu();
    return;
  }

  const exact = suggestionMap.get(query);
  if (exact) {
    applyLocation({
      place: exact.place,
      country: exact.country,
      coords: exact.coords,
      updatePlace: false,
    });
    closePlaceMenu();
    return;
  }

  activeSearchController?.abort();
  const controller = new AbortController();
  activeSearchController = controller;

  try {
    const results = await searchPlacesLive(query, controller.signal);
    if (controller.signal.aborted) return;

    renderSuggestions(results);

    if (autoApplyTop && results[0]) {
      applyLocation({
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

placeMenu?.addEventListener("mousedown", (e) => {
  const opt = e.target.closest(".place-option[data-label]");
  if (!opt) return;
  e.preventDefault();
  selectSuggestionByLabel(opt.dataset.label);
});

placeInput?.addEventListener("input", () => {
  const current = placeInput.value.trim();
  const picked = suggestionMap.get(current);
  if (picked) {
    applyLocation({
      place: picked.place,
      country: picked.country,
      coords: picked.coords,
      updatePlace: false,
    });
    closePlaceMenu();
    return;
  }

  window.clearTimeout(placeTimer);
  placeTimer = window.setTimeout(() => {
    runPlaceLookup({ autoApplyTop: false });
  }, 450);
});

placeInput?.addEventListener("keydown", (e) => {
  if (placeMenu?.hidden) return;
  const options = Array.from(placeMenu.querySelectorAll(".place-option"));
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
      selectSuggestionByLabel(targetOption.dataset.label);
    }
    return;
  } else if (e.key === "Escape") {
    closePlaceMenu();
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

placeInput?.addEventListener("blur", () => {
  window.setTimeout(closePlaceMenu, 140);
});

placeInput?.addEventListener("change", () => {
  window.clearTimeout(placeTimer);
  runPlaceLookup({ autoApplyTop: true });
});

// Current location + live reverse geocoding
locateBtn?.addEventListener("click", () => {
  if (!window.isSecureContext) {
    showNotice("Current location requires HTTPS or localhost.");
    return;
  }
  if (!navigator.geolocation) {
    showNotice("Geolocation isn't supported in this browser.");
    return;
  }

  locateBtn.disabled = true;
  if (coordsNote) coordsNote.textContent = "Locating...";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const latNum = pos.coords.latitude;
      const lngNum = pos.coords.longitude;
      const coords = formatCoords(latNum, lngNum);

      applyLocation({ coords });

      try {
        const rev = await reverseGeocodeWithFallback(latNum, lngNum);
        if (rev?.country) {
          setCountryValue(rev.country);
        }
        if (placeInput && !placeInput.value.trim() && rev?.place) {
          placeInput.value = rev.place;
        }
        if (coordsNote) {
          coordsNote.textContent = rev?.country
            ? `Pinned: ${coords} (${rev.country})`
            : `Pinned: ${coords}`;
        }
        showNotice(
          rev?.country
            ? `Location set to ${rev.country}.`
            : "Coordinates pinned.",
        );
      } catch {
        showNotice("Coordinates pinned, but country lookup failed.");
      } finally {
        locateBtn.disabled = false;
      }
    },
    (err) => {
      locateBtn.disabled = false;
      const msg =
        err.code === err.PERMISSION_DENIED
          ? "Location permission denied."
          : err.code === err.TIMEOUT
            ? "Location request timed out. Try again."
            : "Couldn't read current location.";
      if (coordsNote) coordsNote.textContent = msg;
      showNotice(msg);
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
  );
});

// Photo compression, 10 MB budget & preview
function dataUrlBytes(dataUrl = "") {
  const base64 = String(dataUrl).split(",")[1] || "";
  return Math.ceil((base64.length * 3) / 4);
}

function totalPhotoBytes(list = photoDataUrls) {
  return list.reduce((sum, src) => sum + dataUrlBytes(src), 0);
}

function compressImageFile(file, maxSide = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function renderPhotoPreviews() {
  if (!previewGrid) return;
  if (!photoDataUrls.length) {
    previewGrid.hidden = true;
    previewGrid.innerHTML = "";
    return;
  }

  previewGrid.hidden = false;
  previewGrid.innerHTML =
    photoDataUrls
      .map(
        (src, idx) => `
          <div
            class="photo-thumb${idx === 0 ? " is-cover" : ""}"
            data-cover="${idx}"
            title="${idx === 0 ? "Cover photo" : "Click to set as cover"}">
            <img src="${escapeAttr(src)}" alt="Preview ${idx + 1}" />
            <button
              type="button"
              class="photo-remove"
              data-remove-photo="${idx}"
              aria-label="Remove photo ${idx + 1}">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18"></path>
              </svg>
            </button>
          </div>
        `,
      )
      .join("") +
    (photoDataUrls.length < MAX_PHOTOS
      ? `<button type="button" class="photo-add-tile" id="tray-add-btn" aria-label="Add more photos">
           <svg viewBox="0 0 24 24" aria-hidden="true">
             <path d="M12 5v14M5 12h14"></path>
           </svg>
         </button>`
      : "");
}

async function addFilesToTray(fileList) {
  const remainingSlots = Math.max(0, MAX_PHOTOS - photoDataUrls.length);
  const files = Array.from(fileList || []).slice(0, remainingSlots);
  if (!files.length) return;

  let currentBytes = totalPhotoBytes();
  let hitBudget = false;

  for (const file of files) {
    try {
      const compressed = await compressImageFile(file);
      const nextBytes = dataUrlBytes(compressed);
      if (currentBytes + nextBytes > MAX_ENTRY_PHOTO_BYTES) {
        hitBudget = true;
        break;
      }
      photoDataUrls.push(compressed);
      currentBytes += nextBytes;
    } catch {
      showNotice(`Skipped ${file.name} (couldn't process image).`);
    }
  }

  if (hitBudget) {
    showNotice("Reached the 10 MB photo budget for this entry.");
  }

  renderPhotoPreviews();
}

photoInput?.addEventListener("change", async () => {
  await addFilesToTray(photoInput.files);
  photoInput.value = "";
});

dropzone?.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("is-dragover");
});

dropzone?.addEventListener("dragleave", () => {
  dropzone.classList.remove("is-dragover");
});

dropzone?.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropzone.classList.remove("is-dragover");
  await addFilesToTray(e.dataTransfer?.files);
});

previewGrid?.addEventListener("click", (e) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.closest("#tray-add-btn")) {
    photoInput?.click();
    return;
  }

  const removeBtn = target.closest("button[data-remove-photo]");
  if (removeBtn) {
    const idx = Number(removeBtn.getAttribute("data-remove-photo"));
    if (!Number.isNaN(idx)) {
      photoDataUrls.splice(idx, 1);
      renderPhotoPreviews();
    }
    return;
  }

  const thumb = target.closest(".photo-thumb[data-cover]");
  if (thumb) {
    const idx = Number(thumb.getAttribute("data-cover"));
    if (!Number.isNaN(idx) && idx > 0 && idx < photoDataUrls.length) {
      const [selected] = photoDataUrls.splice(idx, 1);
      photoDataUrls.unshift(selected);
      renderPhotoPreviews();
      showNotice("Updated cover photo.");
    }
  }
});

// Camera controls
function stopCamera() {
  cameraStream?.getTracks().forEach((t) => t.stop());
  cameraStream = null;
  if (cameraBox) cameraBox.hidden = true;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showNotice("Camera isn't supported in this browser.");
    return;
  }
  stopCamera();
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode },
      audio: false,
    });
    if (cameraVideo) {
      cameraVideo.srcObject = cameraStream;
      await cameraVideo.play().catch(() => {});
    }
    if (cameraBox) cameraBox.hidden = false;
  } catch {
    showNotice("Couldn't open camera.");
  }
}

toggleCameraBtn?.addEventListener("click", () => {
  if (cameraBox && !cameraBox.hidden) {
    stopCamera();
  } else {
    startCamera();
  }
});

flipCameraBtn?.addEventListener("click", () => {
  facingMode = facingMode === "environment" ? "user" : "environment";
  startCamera();
});

stopCameraBtn?.addEventListener("click", stopCamera);

capturePhotoBtn?.addEventListener("click", async () => {
  if (!cameraVideo) return;
  if (photoDataUrls.length >= MAX_PHOTOS) {
    showNotice(`Maximum of ${MAX_PHOTOS} photos reached.`);
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = cameraVideo.videoWidth || 1280;
  canvas.height = cameraVideo.videoHeight || 720;
  canvas.getContext("2d")?.drawImage(cameraVideo, 0, 0);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
  if (totalPhotoBytes() + dataUrlBytes(dataUrl) > MAX_ENTRY_PHOTO_BYTES) {
    showNotice("Reached the 10 MB photo budget for this entry.");
    return;
  }
  photoDataUrls.push(dataUrl);
  renderPhotoPreviews();
});

window.addEventListener("pagehide", stopCamera);

// Form submit
form?.addEventListener("submit", async (e) => {
  e.preventDefault();
  stopCamera();

  if (tagsInput?.value.trim()) {
    addTag(tagsInput.value);
    tagsInput.value = "";
  }

  const tags = [...tagsState];
  const entry = {
    id: crypto.randomUUID?.() || String(Date.now()),
    title: (titleInput?.value || "").trim(),
    date: dateInput?.value || new Date().toISOString().slice(0, 10),
    location: (placeInput?.value || "").trim(),
    country: (countrySelect?.value || "").trim(),
    coords: (coordsInput?.value || "").trim(),
    excerpt: (excerptInput?.value || "").trim(),
    journalBody: (bodyInput?.value || "").trim(),
    tags,
    category: tags[0] || "Journal",
    photos: [...photoDataUrls],
    photo: photoDataUrls[0] || "",
  };

  if (submitBtn) submitBtn.disabled = true;

  try {
    const saved = await createEntry(entry);
    const finalEntry = {
      ...entry,
      ...(saved && typeof saved === "object" ? saved : {}),
      id: saved?.id ?? saved?._id ?? entry.id,
      tags: Array.isArray(saved?.tags) ? saved.tags : entry.tags,
      photos:
        Array.isArray(saved?.photos) && saved.photos.length
          ? saved.photos
          : entry.photos,
    };
    finalEntry.photo = finalEntry.photos[0] || finalEntry.photo || "";

    const currentCache = loadCachedEntries().filter(
      (item) => String(item?.id ?? item?._id) !== String(finalEntry.id),
    );
    const cachedOk = saveCachedEntries([finalEntry, ...currentCache]);
    if (!cachedOk) {
      showNotice("Saved to database, but local photo cache is full.");
    } else {
      showNotice("Memory saved.");
    }

    window.location.href = `memory.html?id=${encodeURIComponent(finalEntry.id)}`;
  } catch {
    showNotice("Couldn't save memory to database.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});
