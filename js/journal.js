// js/journal.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, updateEntry, deleteEntry } from "./api.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";

const FALLBACK_ENTRIES = [
  {
    id: "seed-florence",
    title: "A slow morning in Florence",
    location: "Piazza del Duomo, Florence",
    country: "Italy",
    category: "City",
    date: "2026-09-14",
    coords: "43.7731, 11.2560",
    excerpt: "Espresso by the steps before the bells started ringing.",
    photo:
      "https://images.unsplash.com/photo-1543429258-0b363022a3e4?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "seed-kyoto",
    title: "Lanterns along Pontocho",
    location: "Nakagyo Ward, Kyoto",
    country: "Japan",
    category: "Food & Culture",
    date: "2026-10-03",
    coords: "35.0050, 135.7711",
    excerpt: "Light rain on the alley stones and warm broth.",
    photo:
      "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "seed-dubai",
    title: "Creek crossing at dusk",
    location: "Deira, Dubai",
    country: "United Arab Emirates",
    category: "Coast",
    date: "2026-11-22",
    coords: "25.2707, 55.3353",
    excerpt: "Abra wake turning copper as the call to prayer echoed.",
    photo:
      "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=900&q=80",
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

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const title = entry.title || entry.headline || "";
  const location = entry.location || entry.place || "";
  const country = entry.country || "";
  const excerpt =
    entry.excerpt || entry.summary || entry.journalBody || entry.body || "";
  const photo = entry.photo || entry.photos?.[0] || entry.image || "";

  if (!title && !location && !country && !excerpt && !photo) return null;

  return {
    ...entry,
    id: entry.id ?? entry._id ?? crypto.randomUUID?.() ?? String(Math.random()),
    title,
    location,
    country,
    excerpt,
    photo,
  };
}

function loadCachedEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(raw)) {
      const cleaned = raw.map(normalizeEntry).filter(Boolean);
      if (cleaned.length) return cleaned;
    }
  } catch {
    // ignore storage errors
  }
  return [...FALLBACK_ENTRIES];
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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
const editExcerptInput = document.getElementById("edit-excerpt");
const cancelEditBtn = document.getElementById("cancel-edit-btn");

function populateDynamicFilters() {
  if (countrySelect) {
    const existing = new Set([...countrySelect.options].map((o) => o.value));
    const countries = [
      ...new Set(entries.map((e) => e.country).filter(Boolean)),
    ].sort();
    countries.forEach((country) => {
      if (existing.has(country)) return;
      const opt = document.createElement("option");
      opt.value = country;
      opt.textContent = country;
      countrySelect.appendChild(opt);
    });
  }

  if (monthSelect) {
    const existing = new Set([...monthSelect.options].map((o) => o.value));
    const months = [
      ...new Set(
        entries
          .map((e) => (typeof e.date === "string" ? e.date.slice(0, 7) : ""))
          .filter((m) => /^\d{4}-\d{2}$/.test(m)),
      ),
    ]
      .sort()
      .reverse();

    months.forEach((ym) => {
      if (existing.has(ym)) return;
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

function renderEntries() {
  if (!gridEl) {
    console.warn("journal.js: missing #journal-grid / #entries-grid element");
    return;
  }

  const q = (searchInput?.value || "").trim().toLowerCase();
  const country = countrySelect?.value || "all";
  const category = categorySelect?.value || "all";
  const month = monthSelect?.value || "all";
  const sort = sortSelect?.value || "newest";

  updateFilterBadge();

  const filtered = entries
    .filter((entry) => {
      const matchesCountry = country === "all" || entry.country === country;
      const matchesCategory = category === "all" || entry.category === category;
      const matchesMonth =
        month === "all" || String(entry.date || "").startsWith(month);
      const hay =
        `${entry.title || ""} ${entry.location || ""} ${entry.country || ""} ${entry.category || ""} ${entry.excerpt || ""}`.toLowerCase();
      const matchesQuery = !q || hay.includes(q);
      return matchesCountry && matchesCategory && matchesMonth && matchesQuery;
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
      const photo = entry.photo || entry.photos?.[0] || "";
      const dateText = formatDate(entry.date, settings.dateFormat);
      const placeText = [entry.location, entry.country]
        .filter(Boolean)
        .join(", ");
      const title = escapeHtml(entry.title || "Untitled memory");

      return `
        <article class="entry-card" data-id="${escapeHtml(entry.id)}" data-href="${href}">
          <div class="entry-media">
            ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(entry.alt || entry.title || "Memory photo")}" loading="lazy" />` : ""}
            ${entry.category ? `<span class="entry-tag">${escapeHtml(entry.category)}</span>` : ""}
          </div>
          <div class="entry-body">
            <p class="entry-meta">${escapeHtml([placeText, dateText].filter(Boolean).join(" · "))}</p>
            <h2 class="entry-title">${title}</h2>
            ${entry.excerpt ? `<p class="entry-excerpt">${escapeHtml(entry.excerpt)}</p>` : ""}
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

// Mobile filter toggle
filterToggleBtn?.addEventListener("click", () => {
  const expanded = filterToggleBtn.getAttribute("aria-expanded") === "true";
  const next = !expanded;
  filterToggleBtn.setAttribute("aria-expanded", String(next));
  if (filterSecondaryGrid) filterSecondaryGrid.hidden = !next;
});

// Filters & reset
searchInput?.addEventListener("input", renderEntries);
countrySelect?.addEventListener("change", renderEntries);
categorySelect?.addEventListener("change", renderEntries);
monthSelect?.addEventListener("change", renderEntries);
sortSelect?.addEventListener("change", renderEntries);
resetBtn?.addEventListener("click", resetFilters);
emptyResetBtn?.addEventListener("click", resetFilters);

gridEl?.addEventListener("click", async (e) => {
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
      editIdInput.value = target.id;
      editTitleInput.value = target.title || "";
      editLocationInput.value = [target.location, target.country]
        .filter(Boolean)
        .join(", ");
      editExcerptInput.value = target.excerpt || "";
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

cancelEditBtn?.addEventListener("click", () => editDialog?.close());

editForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = editIdInput.value;
  const existing = entries.find((item) => String(item.id) === String(id));
  if (!existing) return;

  const rawLoc = editLocationInput.value.trim();
  const parts = rawLoc
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const country = parts.length > 1 ? parts.pop() : "";
  const location = parts.join(", ") || rawLoc;

  const patch = {
    title: editTitleInput.value.trim(),
    location,
    country: country || existing.country || "",
    excerpt: editExcerptInput.value.trim(),
  };

  const submitBtn = editForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const saved = await updateEntry(id, patch);
    const merged = normalizeEntry(saved || { ...existing, ...patch });
    entries = entries.map((item) =>
      String(item.id) === String(id) ? merged : item,
    );
    populateDynamicFilters();
    editDialog?.close();
    renderEntries();
    showNotice("Memory updated");
  } catch {
    showNotice("Couldn't update memory in database.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

async function initJournal() {
  populateDynamicFilters();
  renderEntries();

  const remote = await listEntries();
  if (Array.isArray(remote) && remote.length) {
    const cleaned = remote.map(normalizeEntry).filter(Boolean);
    if (cleaned.length) {
      entries = cleaned;
      populateDynamicFilters();
      renderEntries();
    }
  }
}

initJournal();
