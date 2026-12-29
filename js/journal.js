// js/journal.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, updateEntry, deleteEntry } from "./api.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";
const GEO_CACHE_KEY = "waypoint_geocode_cache_v1";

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

function formatLatLng(latNum, lngNum) {
  const settings = loadSettings();
  const decimals =
    Number.isInteger(settings.precision) && settings.precision >= 1
      ? Math.min(settings.precision, 6)
      : 4;
  return `${Number(latNum).toFixed(decimals)}, ${Number(lngNum).toFixed(decimals)}`;
}

function normalizeTags(entry) {
  const raw = Array.isArray(entry?.tags) ? entry.tags : [];
  const tags = [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))];
  if (!tags.length && entry?.category && entry.category !== "Journal") {
    tags.push(String(entry.category).trim());
  }
  return tags;
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const title = entry.title || entry.headline || "";
  const location = entry.location || entry.place || "";
  const country = entry.country || "";
  const excerpt =
    entry.excerpt || entry.summary || entry.journalBody || entry.body || "";
  const journalBody = entry.journalBody || entry.body || "";
  const photos = [
    ...new Set(
      [
        entry.photo,
        entry.image,
        ...(Array.isArray(entry.photos) ? entry.photos : []),
      ].filter((src) => typeof src === "string" && src.trim()),
    ),
  ];
  const photo = photos[0] || "";
  const tags = normalizeTags(entry);

  if (!title && !location && !country && !excerpt && !photo && !tags.length) {
    return null;
  }

  return {
    ...entry,
    id: entry.id ?? entry._id ?? crypto.randomUUID?.() ?? String(Math.random()),
    title,
    location,
    country,
    coords: entry.coords || "",
    excerpt,
    journalBody,
    tags,
    category: entry.category || tags[0] || "",
    photos,
    photo,
  };
}

function loadCachedEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(raw)) {
      return raw.map(normalizeEntry).filter(Boolean);
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveCachedEntries(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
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

// State & DOM
const settings = loadSettings();
let entries = loadCachedEntries();

const gridEl =
  document.getElementById("journal-grid") ||
  document.getElementById("entries-grid");
const searchInput =
  document.getElementById("journal-search") ||
  document.getElementById("search-input");
const countrySelect =
  document.getElementById("journal-country") ||
  document.getElementById("country-filter");
const categorySelect = document.getElementById("category-filter");
const monthSelect = document.getElementById("month-filter");
const sortSelect = document.getElementById("sort-select");
const countEl =
  document.getElementById("results-count") ||
  document.getElementById("journal-count") ||
  document.getElementById("entry-count");
const emptyEl = document.getElementById("empty-state");

const filterToggleBtn = document.getElementById("filter-toggle-btn");
const filterSecondaryGrid = document.getElementById("filter-secondary-grid");
const filterBadge = document.getElementById("filter-count-badge");
const resetBtn = document.getElementById("reset-filters-btn");
const emptyResetBtn = document.getElementById("empty-reset-btn");

const editDialog = document.getElementById("edit-dialog");
const editForm = document.getElementById("edit-form");
const editIdInput = document.getElementById("edit-id");
const editTitleInput = document.getElementById("edit-title");
const editLocationInput = document.getElementById("edit-location");
const journalPlaceMenu = document.getElementById("journal-place-menu");
const editExcerptInput = document.getElementById("edit-excerpt");
const editTagsInput = document.getElementById("edit-tags-input");
const editTagChips = document.getElementById("edit-tag-chips");
const cancelEditBtn = document.getElementById("cancel-edit-btn");

let quickEditTags = [];
let quickEditCountry = "";
let quickEditCoords = "";

// Top-level Enter guard for single-line inputs in quick-edit dialog
editForm?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.tagName === "TEXTAREA") return;
  if (target.matches('button[type="submit"], input[type="submit"]')) return;
  e.preventDefault();
});

// Live geocoding for quick-edit modal
let placeTimer = null;
let activeSearchController = null;
let suggestionMap = new Map();
let activeSuggestionIndex = -1;

function closeJournalPlaceMenu() {
  activeSuggestionIndex = -1;
  if (!journalPlaceMenu) return;
  journalPlaceMenu.hidden = true;
  journalPlaceMenu.innerHTML = "";
  editLocationInput?.setAttribute("aria-expanded", "false");
}

function applyQuickEditLocation({
  place,
  country,
  coords,
  updatePlace = false,
}) {
  if (updatePlace && editLocationInput && place) {
    editLocationInput.value = country ? `${place}, ${country}` : place;
  }
  if (country) quickEditCountry = country;
  if (coords) quickEditCoords = coords;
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

function renderJournalSuggestions(results) {
  suggestionMap = new Map(results.map((r) => [r.label, r]));
  activeSuggestionIndex = -1;

  if (!journalPlaceMenu) return;
  if (!results.length) {
    closeJournalPlaceMenu();
    return;
  }

  journalPlaceMenu.innerHTML = results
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
  journalPlaceMenu.hidden = false;
  editLocationInput?.setAttribute("aria-expanded", "true");
}

function selectJournalSuggestionByLabel(label) {
  const picked = suggestionMap.get(label);
  if (!picked) return;
  applyQuickEditLocation({
    place: picked.place,
    country: picked.country,
    coords: picked.coords,
    updatePlace: true,
  });
  closeJournalPlaceMenu();
}

async function runJournalPlaceLookup({ autoApplyTop = false } = {}) {
  const query = (editLocationInput?.value || "").trim();
  if (query.length < 3) {
    closeJournalPlaceMenu();
    return;
  }

  activeSearchController?.abort();
  const controller = new AbortController();
  activeSearchController = controller;

  try {
    const results = await searchPlacesLive(query, controller.signal);
    if (controller.signal.aborted) return;
    renderJournalSuggestions(results);
    if (autoApplyTop && results[0]) {
      applyQuickEditLocation({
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

journalPlaceMenu?.addEventListener("mousedown", (e) => {
  const opt = e.target.closest(".place-option[data-label]");
  if (!opt) return;
  e.preventDefault();
  selectJournalSuggestionByLabel(opt.dataset.label);
});

editLocationInput?.addEventListener("input", () => {
  window.clearTimeout(placeTimer);
  placeTimer = window.setTimeout(() => {
    runJournalPlaceLookup({ autoApplyTop: false });
  }, 450);
});

editLocationInput?.addEventListener("keydown", (e) => {
  if (journalPlaceMenu?.hidden) return;
  const options = Array.from(
    journalPlaceMenu.querySelectorAll(".place-option"),
  );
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
      selectJournalSuggestionByLabel(targetOption.dataset.label);
    }
    return;
  } else if (e.key === "Escape") {
    closeJournalPlaceMenu();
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

editLocationInput?.addEventListener("blur", () => {
  window.setTimeout(closeJournalPlaceMenu, 140);
});

editLocationInput?.addEventListener("change", () => {
  window.clearTimeout(placeTimer);
  runJournalPlaceLookup({ autoApplyTop: true });
});

function renderQuickEditTags() {
  if (!editTagChips) return;
  editTagChips.innerHTML = quickEditTags
    .map(
      (tag, idx) => `
        <span class="quick-tag-chip">
          <span>${escapeHtml(tag)}</span>
          <button type="button" data-remove-quick-tag="${idx}" aria-label="Remove ${escapeHtml(tag)}">×</button>
        </span>
      `,
    )
    .join("");
}

function addQuickEditTag(raw) {
  const clean = String(raw || "")
    .replace(/,/g, "")
    .trim();
  if (!clean) return;
  if (!quickEditTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
    quickEditTags.push(clean);
    renderQuickEditTags();
  }
}

editTagsInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    e.stopPropagation();
    addQuickEditTag(editTagsInput.value);
    editTagsInput.value = "";
  }
});

editTagChips?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-remove-quick-tag]");
  if (!btn) return;
  quickEditTags.splice(Number(btn.dataset.removeQuickTag), 1);
  renderQuickEditTags();
});

function syncSelectOptions(selectEl, values, currentValue) {
  if (!selectEl) return;
  const firstOpt = selectEl.options[0];
  const placeholderValue = firstOpt ? firstOpt.value : "all";
  const placeholderLabel = firstOpt ? firstOpt.textContent : "All";

  const sorted = [...new Set(values.filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

  selectEl.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = placeholderValue;
  allOpt.textContent = placeholderLabel;
  selectEl.appendChild(allOpt);

  sorted.forEach((val) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  });

  if (
    currentValue &&
    (currentValue === placeholderValue || sorted.includes(currentValue))
  ) {
    selectEl.value = currentValue;
  } else {
    selectEl.value = placeholderValue;
  }
}

function populateDynamicFilters() {
  syncSelectOptions(
    countrySelect,
    entries.map((e) => e.country),
    countrySelect?.value,
  );

  const allTags = entries.flatMap((e) => [
    ...(Array.isArray(e.tags) ? e.tags : []),
    e.category || "",
  ]);
  syncSelectOptions(categorySelect, allTags, categorySelect?.value);

  if (monthSelect) {
    const currentMonth = monthSelect.value;
    const months = [
      ...new Set(
        entries
          .map((e) => (typeof e.date === "string" ? e.date.slice(0, 7) : ""))
          .filter((m) => /^\d{4}-\d{2}$/.test(m)),
      ),
    ]
      .sort()
      .reverse();

    const firstOpt = monthSelect.options[0];
    monthSelect.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = firstOpt?.value || "all";
    allOpt.textContent = firstOpt?.textContent || "All dates";
    monthSelect.appendChild(allOpt);

    months.forEach((ym) => {
      const [y, m] = ym.split("-");
      const label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(
        "en-US",
        { month: "short", year: "numeric" },
      );
      const opt = document.createElement("option");
      opt.value = ym;
      opt.textContent = label;
      monthSelect.appendChild(opt);
    });

    monthSelect.value =
      currentMonth && (currentMonth === "all" || months.includes(currentMonth))
        ? currentMonth
        : "all";
  }
}

function updateFilterBadge() {
  if (!filterBadge) return;
  let active = 0;
  if ((searchInput?.value || "").trim()) active += 1;
  if (countrySelect?.value && countrySelect.value !== "all") active += 1;
  if (categorySelect?.value && categorySelect.value !== "all") active += 1;
  if (monthSelect?.value && monthSelect.value !== "all") active += 1;

  filterBadge.textContent = String(active);
  filterBadge.hidden = active === 0;
}

function resetFilters() {
  if (searchInput) searchInput.value = "";
  if (countrySelect) countrySelect.value = "all";
  if (categorySelect) categorySelect.value = "all";
  if (monthSelect) monthSelect.value = "all";
  if (sortSelect) sortSelect.value = "newest";
  renderEntries();
}

function matchesSelectedTag(entry, selectedTag) {
  if (!selectedTag || selectedTag === "all") return true;
  const target = selectedTag.toLowerCase();
  const tags = Array.isArray(entry.tags) ? entry.tags : [];
  return (
    tags.some((t) => String(t).toLowerCase() === target) ||
    String(entry.category || "").toLowerCase() === target
  );
}

function renderEntries() {
  if (!gridEl) return;

  const q = (searchInput?.value || "").trim().toLowerCase();
  const country = countrySelect?.value || "all";
  const tagFilter = categorySelect?.value || "all";
  const month = monthSelect?.value || "all";
  const sort = sortSelect?.value || "newest";

  updateFilterBadge();

  const filtered = entries
    .filter((entry) => {
      const matchesCountry = country === "all" || entry.country === country;
      const matchesTag = matchesSelectedTag(entry, tagFilter);
      const matchesMonth =
        month === "all" || String(entry.date || "").startsWith(month);
      const tagText = Array.isArray(entry.tags) ? entry.tags.join(" ") : "";
      const hay =
        `${entry.title || ""} ${entry.location || ""} ${entry.country || ""} ${entry.category || ""} ${tagText} ${entry.excerpt || ""}`.toLowerCase();
      const matchesQuery = !q || hay.includes(q);
      return matchesCountry && matchesTag && matchesMonth && matchesQuery;
    })
    .sort((a, b) => {
      const da = String(a.date || "");
      const db = String(b.date || "");
      return sort === "oldest" ? da.localeCompare(db) : db.localeCompare(da);
    });

  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "memory" : "memories"} shown`;
  }

  if (!filtered.length) {
    gridEl.innerHTML = "";
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  gridEl.innerHTML = filtered
    .map((entry) => {
      const id = encodeURIComponent(entry.id || "");
      const href = `memory.html?id=${id}`;
      const photos = [
        ...new Set(
          [
            entry.photo,
            ...(Array.isArray(entry.photos) ? entry.photos : []),
          ].filter((src) => typeof src === "string" && src.trim()),
        ),
      ];
      const coverPhoto = photos[0] || "";
      const thumbsHtml =
        photos.length > 1
          ? `<div class="entry-thumbs" aria-label="Uploaded photos">${photos
              .map(
                (src, idx) => `
                  <button
                    type="button"
                    class="entry-thumb-btn${idx === 0 ? " is-active" : ""}"
                    data-thumb-src="${escapeHtml(src)}"
                    aria-label="Preview photo ${idx + 1}">
                    <img src="${escapeHtml(src)}" alt="Photo ${idx + 1}" loading="lazy" />
                  </button>
                `,
              )
              .join("")}</div>`
          : "";

      const dateText = formatDate(entry.date, settings.dateFormat);
      const placeText = [entry.location, entry.country]
        .filter(Boolean)
        .join(", ");
      const title = escapeHtml(entry.title || "Untitled memory");
      const tagsList =
        Array.isArray(entry.tags) && entry.tags.length
          ? entry.tags
          : entry.category
            ? [entry.category]
            : [];
      const tagsRowHtml = tagsList.length
        ? `<div class="entry-tags" aria-label="Tags">${tagsList
            .map((tag) => `<span class="entry-tag">${escapeHtml(tag)}</span>`)
            .join("")}</div>`
        : "";

      return `
        <article class="entry-card" data-id="${escapeHtml(entry.id)}" data-href="${href}">
          <div class="entry-media">
            ${coverPhoto ? `<img src="${escapeHtml(coverPhoto)}" alt="${escapeHtml(entry.alt || entry.title || "Memory photo")}" loading="lazy" />` : ""}
          </div>
          ${thumbsHtml}
          <div class="entry-body">
            <p class="entry-meta">${escapeHtml([placeText, dateText].filter(Boolean).join(" · "))}</p>
            <h2 class="entry-title">${title}</h2>
            ${entry.excerpt ? `<p class="entry-excerpt">${escapeHtml(entry.excerpt)}</p>` : ""}
            ${tagsRowHtml}
            <div class="entry-actions">
              <a class="entry-open" href="${href}">Open memory →</a>
              <div class="entry-tools">
                <button type="button" class="tool-btn" data-action="edit" data-id="${escapeHtml(entry.id)}">Edit</button>
                <button type="button" class="tool-btn danger" data-action="delete" data-id="${escapeHtml(entry.id)}">Delete</button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

filterToggleBtn?.addEventListener("click", () => {
  const expanded = filterToggleBtn.getAttribute("aria-expanded") === "true";
  const next = !expanded;
  filterToggleBtn.setAttribute("aria-expanded", String(next));
  if (filterSecondaryGrid) filterSecondaryGrid.hidden = !next;
});

let searchTimer = null;
searchInput?.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(renderEntries, 180);
});
searchInput?.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && searchInput.value) {
    searchInput.value = "";
    renderEntries();
  }
});
countrySelect?.addEventListener("change", renderEntries);
categorySelect?.addEventListener("change", renderEntries);
monthSelect?.addEventListener("change", renderEntries);
sortSelect?.addEventListener("change", renderEntries);
resetBtn?.addEventListener("click", resetFilters);
emptyResetBtn?.addEventListener("click", resetFilters);

gridEl?.addEventListener("click", async (e) => {
  const thumbBtn = e.target.closest(".entry-thumb-btn");
  if (thumbBtn) {
    e.preventDefault();
    e.stopPropagation();
    const card = thumbBtn.closest(".entry-card");
    const img = card?.querySelector(".entry-media img");
    if (img && thumbBtn.dataset.thumbSrc) {
      img.src = thumbBtn.dataset.thumbSrc;
    }
    card
      ?.querySelectorAll(".entry-thumb-btn")
      .forEach((b) => b.classList.toggle("is-active", b === thumbBtn));
    return;
  }

  const btn = e.target.closest("button[data-action]");
  if (btn) {
    e.preventDefault();
    e.stopPropagation();

    const { action, id } = btn.dataset;
    const target = entries.find((item) => String(item.id) === String(id));
    if (!target) return;

    if (action === "delete") {
      btn.disabled = true;
      try {
        await deleteEntry(id);
        entries = entries.filter((item) => String(item.id) !== String(id));
        saveCachedEntries(entries);
        populateDynamicFilters();
        renderEntries();
        showNotice("Memory deleted");
      } catch {
        btn.disabled = false;
        showNotice("Couldn't delete memory from database.");
      }
      return;
    }

    if (action === "edit" && editDialog) {
      closeJournalPlaceMenu();
      editIdInput.value = target.id;
      editTitleInput.value = target.title || "";
      quickEditCountry = target.country || "";
      quickEditCoords = target.coords || "";
      editLocationInput.value = [target.location, target.country]
        .filter(Boolean)
        .join(", ");
      editExcerptInput.value = target.excerpt || "";
      quickEditTags = normalizeTags(target);
      if (editTagsInput) editTagsInput.value = "";
      renderQuickEditTags();
      editDialog.showModal();
    }
    return;
  }

  if (e.target.closest("a")) return;
  if (window.getSelection()?.toString()) return;

  const card = e.target.closest(".entry-card[data-href]");
  if (!card) return;

  window.location.href = card.dataset.href;
});

cancelEditBtn?.addEventListener("click", () => {
  closeJournalPlaceMenu();
  editDialog?.close();
});

editForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = editIdInput.value;
  const existing = entries.find((item) => String(item.id) === String(id));
  if (!existing) return;

  if (editTagsInput?.value.trim()) {
    addQuickEditTag(editTagsInput.value);
    editTagsInput.value = "";
  }

  const rawLoc = editLocationInput.value.trim();
  const parts = rawLoc
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const parsedCountry = parts.length > 1 ? parts.pop() : "";
  const location = parts.join(", ") || rawLoc;
  const nextTags = [...quickEditTags];

  const patch = {
    title: editTitleInput.value.trim(),
    location,
    country: quickEditCountry || parsedCountry || existing.country || "",
    coords: quickEditCoords || existing.coords || "",
    excerpt: editExcerptInput.value.trim(),
    tags: nextTags,
    category: nextTags[0] || "Journal",
  };

  const submitBtn = editForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const saved = await updateEntry(id, patch);
    const merged = normalizeEntry({
      ...existing,
      ...(saved && typeof saved === "object" ? saved : {}),
      ...patch,
    });
    entries = entries.map((item) =>
      String(item.id) === String(id) ? merged : item,
    );
    saveCachedEntries(entries);
    populateDynamicFilters();
    closeJournalPlaceMenu();
    editDialog?.close();
    renderEntries();
    showNotice("Memory updated");
  } catch {
    showNotice("Couldn't update memory in database.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

async function refreshJournal({ useCacheFirst = true } = {}) {
  if (useCacheFirst) {
    entries = loadCachedEntries();
    populateDynamicFilters();
    renderEntries();
  }

  const remote = await listEntries();
  if (Array.isArray(remote)) {
    const cachedById = new Map(
      loadCachedEntries().map((item) => [String(item.id ?? item._id), item]),
    );

    entries = remote
      .map((item) => {
        const key = String(item?.id ?? item?._id ?? "");
        const cached = cachedById.get(key);
        const hasRemoteTags = Array.isArray(item?.tags);
        const hasRemotePhotos =
          Array.isArray(item?.photos) && item.photos.length;

        const merged = {
          ...(cached || {}),
          ...(item || {}),
          coords: item?.coords || cached?.coords || "",
          journalBody:
            item?.journalBody !== undefined && item?.journalBody !== ""
              ? item.journalBody
              : cached?.journalBody || "",
          photos: hasRemotePhotos ? item.photos : (cached?.photos ?? []),
          tags: hasRemoteTags ? item.tags : (cached?.tags ?? []),
          category:
            item?.category !== undefined
              ? item.category
              : (hasRemoteTags ? item.tags[0] : cached?.category) || "",
        };

        return normalizeEntry(merged);
      })
      .filter(Boolean);

    saveCachedEntries(entries);
    populateDynamicFilters();
    renderEntries();
  }
}

window.addEventListener("pageshow", () => {
  refreshJournal({ useCacheFirst: true });
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refreshJournal({ useCacheFirst: true });
  }
});

refreshJournal({ useCacheFirst: true });
