import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  showNotice(next === "dark" ? "Dark mode enabled" : "Light mode enabled");
});

// Mobile drawer toggle
const menuBtn = document.getElementById("menu-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");

function setDrawerOpen(open) {
  if (!menuBtn || !mobileDrawer) return;
  menuBtn.setAttribute("aria-expanded", String(open));
  mobileDrawer.hidden = !open;
}

menuBtn?.addEventListener("click", () => {
  const expanded = menuBtn.getAttribute("aria-expanded") === "true";
  setDrawerOpen(!expanded);
});

mobileDrawer?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => setDrawerOpen(false));
});

const STORAGE_KEY = "waypoint_journal_entries_v1";

const SEED_ENTRIES = [
  {
    id: "fuji-dawn",
    title: "First Light Behind Mount Fuji",
    location: "Kawaguchiko",
    country: "Japan",
    date: "2026-10-26",
    category: "Mountains",
    excerpt:
      "Calm mist over the lake as the snow ridge caught the first pale rose glow.",
    photo:
      "https://images.unsplash.com/photo-1490806843957-31f4c9a91c65?auto=format&fit=crop&w=1000&q=80",
    alt: "Mount Fuji rising above calm morning waters and mist",
  },
  {
    id: "manarola-steps",
    title: "Harbor Steps in Manarola",
    location: "Cinque Terre",
    country: "Italy",
    date: "2026-09-22",
    category: "Coast",
    excerpt:
      "Salt breeze off the Ligurian Sea and late afternoon sun on pastel walls.",
    photo:
      "https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1000&q=80",
    alt: "Colorful coastal houses along a hillside in Cinque Terre",
  },
  {
    id: "moraine-lake",
    title: "Turquoise Waters at Moraine Lake",
    location: "Banff",
    country: "Canada",
    date: "2026-08-29",
    category: "Mountains",
    excerpt:
      "Glacial blue water framed by evergreens under crisp mountain air.",
    photo:
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1000&q=80",
    alt: "Turquoise alpine lake framed by pine forests and mountain peaks",
  },
  {
    id: "oia-golden-hour",
    title: "Golden Hour in Oia",
    location: "Santorini",
    country: "Greece",
    date: "2026-07-12",
    category: "Coast",
    excerpt:
      "Warm stone steps above the caldera while boats headed back into the bay.",
    photo:
      "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?auto=format&fit=crop&w=1000&q=80",
    alt: "Whitewashed cliffside buildings in Santorini overlooking blue sea",
  },
  {
    id: "amalfi-terrace",
    title: "Lemon Groves Above Amalfi",
    location: "Amalfi Coast",
    country: "Italy",
    date: "2026-06-18",
    category: "Food & Culture",
    excerpt: "Shaded stone paths overlooking terraced cliffs and quiet coves.",
    photo:
      "https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1000&q=80",
    alt: "Mediterranean coastal cliffs and town along the Amalfi Coast",
  },
  {
    id: "kyoto-lanthorns",
    title: "Evening Walk in Gion",
    location: "Kyoto",
    country: "Japan",
    date: "2026-05-04",
    category: "City",
    excerpt:
      "Wooden facades and soft lantern glow after an early spring shower.",
    photo:
      "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1000&q=80",
    alt: "Traditional streets and architecture in Kyoto at dusk",
  },
];

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_ENTRIES));
  return [...SEED_ENTRIES];
}

function saveEntries(entries) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

let entries = loadEntries();

const searchInput = document.getElementById("search-input");
const countryFilter = document.getElementById("country-filter");
const categoryFilter = document.getElementById("category-filter");
const monthFilter = document.getElementById("month-filter");
const sortSelect = document.getElementById("sort-select");
const resetFiltersBtn = document.getElementById("reset-filters-btn");
const emptyResetBtn = document.getElementById("empty-reset-btn");
const gridEl = document.getElementById("journal-grid");
const emptyStateEl = document.getElementById("empty-state");
const countEl = document.getElementById("results-count");

const filterToggleBtn = document.getElementById("filter-toggle-btn");
const filterSecondaryGrid = document.getElementById("filter-secondary-grid");
const filterCountBadge = document.getElementById("filter-count-badge");
const mobileFilterMq = window.matchMedia("(max-width: 760px)");

function syncSecondaryFiltersVisibility() {
  if (!filterSecondaryGrid || !filterToggleBtn) return;
  if (mobileFilterMq.matches) {
    const isExpanded = filterToggleBtn.getAttribute("aria-expanded") === "true";
    filterSecondaryGrid.hidden = !isExpanded;
  } else {
    filterSecondaryGrid.hidden = false;
  }
}

filterToggleBtn?.addEventListener("click", () => {
  const next = filterToggleBtn.getAttribute("aria-expanded") !== "true";
  filterToggleBtn.setAttribute("aria-expanded", String(next));
  syncSecondaryFiltersVisibility();
});

mobileFilterMq.addEventListener("change", syncSecondaryFiltersVisibility);
syncSecondaryFiltersVisibility();

function updateFilterBadge() {
  if (!filterCountBadge) return;
  let active = 0;
  if ((countryFilter?.value || "all") !== "all") active += 1;
  if ((categoryFilter?.value || "all") !== "all") active += 1;
  if ((monthFilter?.value || "all") !== "all") active += 1;
  if ((sortSelect?.value || "newest") !== "newest") active += 1;

  filterCountBadge.textContent = String(active);
  filterCountBadge.hidden = active === 0;
}

function populateCountryOptions() {
  if (!countryFilter) return;
  const current = countryFilter.value;
  const countries = [...new Set(entries.map((e) => e.country))].sort();
  countryFilter.innerHTML = `<option value="all">All countries</option>`;
  for (const country of countries) {
    const opt = document.createElement("option");
    opt.value = country;
    opt.textContent = country;
    countryFilter.appendChild(opt);
  }
  if (countries.includes(current)) countryFilter.value = current;
}

function formatDate(iso) {
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function renderEntries() {
  if (!gridEl || !emptyStateEl || !countEl) return;

  const q = (searchInput?.value || "").trim().toLowerCase();
  const country = countryFilter?.value || "all";
  const category = categoryFilter?.value || "all";
  const month = monthFilter?.value || "all";
  const sort = sortSelect?.value || "newest";

  const filtered = entries
    .filter((entry) => {
      if (country !== "all" && entry.country !== country) return false;
      if (category !== "all" && entry.category !== category) return false;
      if (month !== "all" && !entry.date.startsWith(month)) return false;
      if (q) {
        const hay =
          `${entry.title} ${entry.location} ${entry.country} ${entry.excerpt} ${entry.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) =>
      sort === "oldest"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date),
    );

  countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "memory" : "memories"} shown`;
  updateFilterBadge();

  if (!filtered.length) {
    gridEl.hidden = true;
    emptyStateEl.hidden = false;
    return;
  }

  emptyStateEl.hidden = true;
  gridEl.hidden = false;
  gridEl.innerHTML = "";

  for (const entry of filtered) {
    const article = document.createElement("article");
    article.className = "entry-card";

    article.innerHTML = `
      <div class="entry-media">
        <img src="${entry.photo}" alt="${entry.alt || entry.title}" loading="lazy" />
        <span class="entry-tag">${entry.category}</span>
      </div>
      <div class="entry-body">
        <div class="entry-meta">${entry.location}, ${entry.country} · ${formatDate(entry.date)}</div>
        <h2 class="entry-title">${entry.title}</h2>
        <p class="entry-excerpt">${entry.excerpt}</p>
        <div class="entry-actions">
          <a href="entry.html?id=${encodeURIComponent(entry.id)}" class="entry-open">Open memory →</a>
          <div class="entry-tools">
            <button type="button" class="tool-btn" data-edit="${entry.id}">Edit</button>
            <button type="button" class="tool-btn danger" data-delete="${entry.id}">Delete</button>
          </div>
        </div>
      </div>
    `;

    gridEl.appendChild(article);
  }
}

// Edit dialog logic
const editDialog = document.getElementById("edit-dialog");
const editForm = document.getElementById("edit-form");
const editIdInput = document.getElementById("edit-id");
const editTitleInput = document.getElementById("edit-title");
const editLocationInput = document.getElementById("edit-location");
const editExcerptInput = document.getElementById("edit-excerpt");
const cancelEditBtn = document.getElementById("cancel-edit-btn");

gridEl?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const editId = target.dataset.edit;
  if (editId) {
    const found = entries.find((e) => e.id === editId);
    if (!found || !editDialog) return;
    editIdInput.value = found.id;
    editTitleInput.value = found.title;
    editLocationInput.value = `${found.location}, ${found.country}`;
    editExcerptInput.value = found.excerpt;
    editDialog.showModal();
    return;
  }

  const deleteId = target.dataset.delete;
  if (deleteId) {
    const found = entries.find((e) => e.id === deleteId);
    if (!found) return;
    if (!window.confirm(`Delete "${found.title}" from your journal?`)) return;
    entries = entries.filter((e) => e.id !== deleteId);
    saveEntries(entries);
    populateCountryOptions();
    renderEntries();
    showNotice("Memory removed from journal.");
  }
});

editForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const id = editIdInput?.value;
  const idx = entries.findIndex((e) => e.id === id);
  if (idx === -1) return;

  const rawLoc = (editLocationInput?.value || "").trim();
  const [locPart, countryPart] = rawLoc.split(",").map((s) => s.trim());

  entries[idx] = {
    ...entries[idx],
    title: (editTitleInput?.value || entries[idx].title).trim(),
    location: locPart || entries[idx].location,
    country: countryPart || entries[idx].country,
    excerpt: (editExcerptInput?.value || entries[idx].excerpt).trim(),
  };

  saveEntries(entries);
  populateCountryOptions();
  renderEntries();
  editDialog?.close();
  showNotice("Memory updated.");
});

cancelEditBtn?.addEventListener("click", () => editDialog?.close());

function resetFilters() {
  if (searchInput) searchInput.value = "";
  if (countryFilter) countryFilter.value = "all";
  if (categoryFilter) categoryFilter.value = "all";
  if (monthFilter) monthFilter.value = "all";
  if (sortSelect) sortSelect.value = "newest";
  renderEntries();
}

[searchInput, countryFilter, categoryFilter, monthFilter, sortSelect].forEach(
  (el) => {
    el?.addEventListener("input", renderEntries);
    el?.addEventListener("change", renderEntries);
  },
);

resetFiltersBtn?.addEventListener("click", resetFilters);
emptyResetBtn?.addEventListener("click", resetFilters);

populateCountryOptions();
renderEntries();
