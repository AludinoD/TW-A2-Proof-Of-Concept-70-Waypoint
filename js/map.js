// js/map.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, readCachedEntries } from "./api.js";

const COUNTRY_CENTROIDS = {
  Japan: [35.6762, 139.6503],
  Italy: [41.9028, 12.4964],
  Greece: [37.9838, 23.7275],
  Canada: [45.4215, -75.6972],
  "United Arab Emirates": [25.2048, 55.2708],
  France: [48.8566, 2.3522],
  Spain: [40.4168, -3.7038],
};

const FALLBACK_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const BASE_LAYERS = {
  streets: {
    label: "Map",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
    darkFilter:
      "invert(0.92) hue-rotate(180deg) saturate(0.85) brightness(0.95)",
  },
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    darkFilter: "brightness(0.88) contrast(1.05)",
  },
};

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

function parseCoords(entry) {
  if (typeof entry?.coords === "string" && entry.coords.includes(",")) {
    const [latRaw, lngRaw] = entry.coords.split(",");
    const lat = Number(latRaw.trim());
    const lng = Number(lngRaw.trim());
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return [lat, lng];
    }
  }

  if (
    typeof entry?.lat === "number" &&
    typeof entry?.lng === "number" &&
    Number.isFinite(entry.lat) &&
    Number.isFinite(entry.lng)
  ) {
    return [entry.lat, entry.lng];
  }

  if (entry?.country && COUNTRY_CENTROIDS[entry.country]) {
    return { approx: true, latlng: COUNTRY_CENTROIDS[entry.country] };
  }
  return null;
}

const themeBtn = document.getElementById("theme-toggle");
const layerPicker = document.querySelector(".map-layer-picker");
const gmapsLocateBtn = document.getElementById("gmaps-locate-btn");

let map;
let tileLayer = null;
let labelsLayer = null;
let currentBaseKey = "streets";
const markersLayer = L.layerGroup();
const markerById = new Map();
let userLocationMarker = null;
let userAccuracyCircle = null;

function syncLayerFilter(theme = getSavedTheme()) {
  const spec = BASE_LAYERS[currentBaseKey] || BASE_LAYERS.streets;
  const pane = map?.getPane("tilePane");
  if (!pane) return;
  pane.style.setProperty(
    "--map-tile-filter",
    theme === "dark" ? spec.darkFilter : "none",
  );
}

function setMapLayer(key, theme = getSavedTheme()) {
  if (!map) return;
  const spec = BASE_LAYERS[key] || BASE_LAYERS.streets;
  currentBaseKey = key in BASE_LAYERS ? key : "streets";

  if (tileLayer) map.removeLayer(tileLayer);
  tileLayer = L.tileLayer(spec.url, {
    attribution: spec.attribution,
    maxZoom: 19,
  });

  if (currentBaseKey === "streets") {
    tileLayer.on("tileerror", () => {
      if (tileLayer && tileLayer._url !== FALLBACK_TILES) {
        tileLayer.setUrl(FALLBACK_TILES);
      }
    });
  }
  tileLayer.addTo(map);

  if (labelsLayer) {
    map.removeLayer(labelsLayer);
    labelsLayer = null;
  }

  if (currentBaseKey === "satellite") {
    labelsLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, pane: "overlayPane" },
    ).addTo(map);
  }

  syncLayerFilter(theme);

  layerPicker?.querySelectorAll("[data-layer]").forEach((btn) => {
    const active = btn.dataset.layer === currentBaseKey;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

layerPicker?.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-layer]");
  if (!btn) return;
  setMapLayer(btn.dataset.layer, getSavedTheme());
});

// Theme
const initialTheme = getSavedTheme();
applyTheme(initialTheme, { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  syncLayerFilter(next);
  showNotice(next === "dark" ? "Dark map enabled" : "Light map enabled");
});

// Mobile drawer
const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");
menuBtn?.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open));
  if (mobileDrawer) mobileDrawer.hidden = !open;
});

// Desktop rail collapse & reopen
const workspace = document.querySelector(".map-workspace");
const railToggleBtn = document.getElementById("rail-toggle-btn");
const railReopenBtn = document.getElementById("rail-reopen-btn");

function setRailCollapsed(collapsed) {
  workspace?.classList.toggle("is-rail-collapsed", collapsed);
  railToggleBtn?.setAttribute("aria-expanded", String(!collapsed));
  window.setTimeout(() => map?.invalidateSize(), 240);
}

railToggleBtn?.addEventListener("click", () => {
  const isCollapsed = workspace?.classList.contains("is-rail-collapsed");
  setRailCollapsed(!isCollapsed);
});

railReopenBtn?.addEventListener("click", () => {
  setRailCollapsed(false);
});

// Mobile bottom-sheet toggle
const mapRail = document.getElementById("map-rail");
const sheetHandle = document.getElementById("sheet-handle");
const mobilePlacesBtn = document.getElementById("mobile-places-btn");

function setSheetOpen(open) {
  mapRail?.classList.toggle("is-sheet-open", open);
  mobilePlacesBtn?.setAttribute("aria-expanded", String(open));
}

sheetHandle?.addEventListener("click", () => {
  const open = !mapRail?.classList.contains("is-sheet-open");
  setSheetOpen(open);
});

mobilePlacesBtn?.addEventListener("click", () => {
  const open = !mapRail?.classList.contains("is-sheet-open");
  setSheetOpen(open);
});

// Map init
map = L.map("leaflet-map", { zoomControl: true }).setView([28, 18], 2.4);
setMapLayer("streets", initialTheme);
markersLayer.addTo(map);

// Geolocation (Google Maps-style)
function centerOnCurrentLocation(sourceBtn) {
  if (!navigator.geolocation) {
    showNotice("Geolocation isn't supported here.");
    return;
  }

  gmapsLocateBtn?.classList.add("is-locating");
  if (sourceBtn) sourceBtn.disabled = true;

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const latlng = [latitude, longitude];

      if (!userLocationMarker) {
        const dotIcon = L.divIcon({
          className: "",
          html: '<div class="user-location-dot"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });
        userLocationMarker = L.marker(latlng, {
          icon: dotIcon,
          interactive: false,
        }).addTo(map);
      } else {
        userLocationMarker.setLatLng(latlng);
      }

      const radius = Number.isFinite(accuracy)
        ? Math.min(Math.max(accuracy, 25), 1500)
        : 120;
      if (!userAccuracyCircle) {
        userAccuracyCircle = L.circle(latlng, {
          radius,
          color: "#1a73e8",
          weight: 1,
          fillColor: "#1a73e8",
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(map);
      } else {
        userAccuracyCircle.setLatLng(latlng).setRadius(radius);
      }

      map.flyTo(latlng, 15, { duration: 0.75 });
      gmapsLocateBtn?.classList.remove("is-locating");
      gmapsLocateBtn?.classList.add("is-active");
      if (sourceBtn) sourceBtn.disabled = false;
      showNotice("Centered on your current location.");
    },
    (err) => {
      gmapsLocateBtn?.classList.remove("is-locating");
      if (sourceBtn) sourceBtn.disabled = false;
      showNotice(
        err.code === 1
          ? "Location permission denied."
          : "Couldn't access your current location.",
      );
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
  );
}

gmapsLocateBtn?.addEventListener("click", () =>
  centerOnCurrentLocation(gmapsLocateBtn),
);

document.getElementById("locate-me-btn")?.addEventListener("click", (e) => {
  centerOnCurrentLocation(e.currentTarget);
});

// State & DOM
let entries = [];
const searchInput = document.getElementById("map-search");
const countrySelect = document.getElementById("map-country");
const pinListEl = document.getElementById("pin-list");
const pinCountEl = document.getElementById("pin-count");
const unpinnedNoteEl = document.getElementById("unpinned-note");
const inspectorEl = document.getElementById("pin-inspector");
const inspectorClose = document.getElementById("inspector-close");

let activeId = null;

function populateCountryFilter() {
  if (!countrySelect) return;
  const current = countrySelect.value;
  countrySelect.innerHTML = `<option value="">All countries</option>`;
  const countries = [
    ...new Set(entries.map((e) => e.country).filter(Boolean)),
  ].sort();
  countries.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    countrySelect.appendChild(opt);
  });
  if (current && countries.includes(current)) {
    countrySelect.value = current;
  }
}

function getFilteredEntries() {
  const q = (searchInput?.value || "").trim().toLowerCase();
  const country = countrySelect?.value || "";
  return entries.filter((e) => {
    const matchesCountry = !country || e.country === country;
    const hay =
      `${e.title || ""} ${e.location || ""} ${e.country || ""}`.toLowerCase();
    const matchesQuery = !q || hay.includes(q);
    return matchesCountry && matchesQuery;
  });
}

function openInspector(entry, latlng) {
  if (!inspectorEl) return;
  const img = document.getElementById("inspector-img");
  const meta = document.getElementById("inspector-meta");
  const title = document.getElementById("inspector-title");
  const excerpt = document.getElementById("inspector-excerpt");
  const journalLink = document.getElementById("inspector-journal-link");
  const addLink = document.getElementById("inspector-add-link");

  if (img) {
    img.src = entry.photo || entry.photos?.[0] || "";
    img.alt = entry.title || "Memory photo";
  }
  if (meta) {
    const coordText = latlng
      ? `${latlng[0].toFixed(2)}, ${latlng[1].toFixed(2)}`
      : "";
    meta.textContent = [entry.location || entry.country, entry.date, coordText]
      .filter(Boolean)
      .join(" · ");
  }
  if (title) title.textContent = entry.title || "Untitled memory";
  if (excerpt) excerpt.textContent = entry.excerpt || entry.journalBody || "";
  if (journalLink) {
    journalLink.href = `memory.html?id=${encodeURIComponent(entry.id || "")}`;
  }
  if (addLink && latlng) {
    const params = new URLSearchParams({
      lat: latlng[0].toFixed(4),
      lng: latlng[1].toFixed(4),
      place: entry.location || "",
    });
    addLink.href = `add-memory.html?${params.toString()}`;
  }
  inspectorEl.hidden = false;
}

function selectEntry(entry, { pan = true } = {}) {
  activeId = entry.id;
  document.querySelectorAll(".pin-item").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.id === String(entry.id));
  });

  markerById.forEach((marker, id) => {
    const el = marker.getElement()?.querySelector(".waypoint-pin");
    el?.classList.toggle("is-active", String(id) === String(entry.id));
  });

  if (window.matchMedia("(max-width: 900px)").matches) {
    setSheetOpen(false);
  }

  const parsed = parseCoords(entry);
  const latlng = Array.isArray(parsed) ? parsed : parsed?.latlng;
  if (latlng && pan) {
    map.flyTo(latlng, parsed?.approx ? 5 : 11, { duration: 0.65 });
  }
  openInspector(entry, latlng);
}

function render({ emptyMessage = "No matching memories on the map." } = {}) {
  const filtered = getFilteredEntries();
  markersLayer.clearLayers();
  markerById.clear();

  const bounds = [];
  let exactCount = 0;
  let approxCount = 0;

  filtered.forEach((entry) => {
    const parsed = parseCoords(entry);
    if (!parsed) return;
    const isApprox = !Array.isArray(parsed);
    const latlng = isApprox ? parsed.latlng : parsed;
    if (isApprox) approxCount += 1;
    else exactCount += 1;

    bounds.push(latlng);

    const icon = L.divIcon({
      className: "",
      html: `<div class="waypoint-pin${String(entry.id) === String(activeId) ? " is-active" : ""}"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    const marker = L.marker(latlng, { icon }).addTo(markersLayer);
    marker.on("click", () => selectEntry(entry, { pan: true }));
    markerById.set(entry.id, marker);
  });

  if (pinCountEl) {
    pinCountEl.textContent = `${filtered.length} ${filtered.length === 1 ? "pin" : "pins"}`;
  }
  if (unpinnedNoteEl) {
    unpinnedNoteEl.textContent = approxCount
      ? `${exactCount} exact · ${approxCount} country`
      : "";
  }

  if (pinListEl) {
    if (!filtered.length) {
      pinListEl.innerHTML = `<li class="pin-empty">${escapeHtml(emptyMessage)}</li>`;
    } else {
      pinListEl.innerHTML = filtered
        .map((entry) => {
          const thumb = entry.photo || entry.photos?.[0] || "";
          const subText = [
            entry.location || entry.country || "Saved stop",
            entry.date,
          ]
            .filter(Boolean)
            .join(" · ");
          return `
            <li>
              <button type="button" class="pin-item${String(entry.id) === String(activeId) ? " is-active" : ""}" data-id="${escapeAttr(entry.id)}">
                <img class="pin-thumb" src="${escapeAttr(thumb)}" alt="" loading="lazy" />
                <div style="min-width:0">
                  <h2 class="pin-title">${escapeHtml(entry.title || "Untitled")}</h2>
                  <p class="pin-sub">${escapeHtml(subText)}</p>
                </div>
              </button>
            </li>
          `;
        })
        .join("");
    }
  }

  const focusId = new URLSearchParams(window.location.search).get("focus");
  if (focusId && !activeId) {
    const focused = entries.find((e) => String(e.id) === String(focusId));
    if (focused) {
      selectEntry(focused, { pan: true });
      return;
    }
  }

  if (bounds.length && !activeId) {
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 10 });
  }
}

pinListEl?.addEventListener("click", (event) => {
  const btn = event.target.closest(".pin-item");
  if (!btn) return;
  const entry = entries.find((e) => String(e.id) === String(btn.dataset.id));
  if (entry) selectEntry(entry, { pan: true });
});

searchInput?.addEventListener("input", () => {
  activeId = null;
  render();
});

countrySelect?.addEventListener("change", () => {
  activeId = null;
  render();
});

document.getElementById("fit-pins-btn")?.addEventListener("click", () => {
  const latlngs = [...markerById.values()].map((m) => m.getLatLng());
  if (latlngs.length)
    map.fitBounds(latlngs, { padding: [48, 48], maxZoom: 10 });
});

inspectorClose?.addEventListener("click", () => {
  if (inspectorEl) inspectorEl.hidden = true;
  activeId = null;
  render();
});

async function initMap() {
  const cached = readCachedEntries();
  if (cached.length) {
    entries = cached;
    populateCountryFilter();
    render();
  } else {
    render({ emptyMessage: "Loading memories..." });
  }

  const remote = await listEntries();
  if (Array.isArray(remote)) {
    const cachedById = new Map(
      cached.map((item) => [String(item.id ?? item._id), item]),
    );
    entries = remote.map((item) => {
      const local = cachedById.get(String(item.id ?? item._id));
      if (!local) return item;
      return {
        ...local,
        ...item,
        coords: item.coords || local.coords || "",
        photos:
          Array.isArray(item.photos) && item.photos.length
            ? item.photos
            : Array.isArray(local.photos)
              ? local.photos
              : [],
        photo: item.photo || local.photo || "",
      };
    });
    populateCountryFilter();
    render({
      emptyMessage: remote.length
        ? "No matching memories on the map."
        : "No memories pinned yet. Add one to see it here.",
    });
  }
  map.invalidateSize();
}

window.addEventListener("pageshow", () => {
  initMap();
});

initMap();
