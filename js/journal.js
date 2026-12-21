import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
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
    photo:
      "https://images.unsplash.com/photo-1543429258-0b363022a3e4?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "seed-kyoto",
    title: "Lanterns along Pontocho",
    location: "Nakagyo Ward, Kyoto",
    country: "Japan",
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

function loadEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(raw)) {
      const cleaned = raw.map(normalizeEntry).filter(Boolean);
      if (cleaned.length) return cleaned;
    }
  } catch {
    // ignore storage errors
  }
  return FALLBACK_ENTRIES;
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
const entries = loadEntries();

const gridEl =
  document.getElementById("journal-grid") ||
  document.getElementById("entries-grid");
const searchInput =
  document.getElementById("journal-search") ||
  document.getElementById("search-input");
const countrySelect =
  document.getElementById("journal-country") ||
  document.getElementById("country-filter");
const countEl =
  document.getElementById("journal-count") ||
  document.getElementById("entry-count");

if (countrySelect) {
  const countries = [
    ...new Set(entries.map((e) => e.country).filter(Boolean)),
  ].sort();
  countries.forEach((country) => {
    const opt = document.createElement("option");
    opt.value = country;
    opt.textContent = country;
    countrySelect.appendChild(opt);
  });
}

function renderEntries() {
  if (!gridEl) {
    console.warn("journal.js: missing #journal-grid / #entries-grid element");
    return;
  }

  const q = (searchInput?.value || "").trim().toLowerCase();
  const country = countrySelect?.value || "";
  const hasActiveFilter = Boolean(q || (country && country !== "all"));

  const filtered = entries.filter((entry) => {
    const matchesCountry =
      !country || country === "all" || entry.country === country;
    const hay =
      `${entry.title || ""} ${entry.location || ""} ${entry.country || ""} ${entry.category || ""} ${entry.excerpt || ""}`.toLowerCase();
    const matchesQuery = !q || hay.includes(q);
    return matchesCountry && matchesQuery;
  });

  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "memory" : "memories"} shown`;
  }

  const emptyEl = document.getElementById("empty-state");
  if (!filtered.length) {
    gridEl.innerHTML = "";
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  gridEl.innerHTML = filtered
    .map((entry) => {
      const href = `memory.html?id=${encodeURIComponent(entry.id || "")}`;
      const photo = entry.photo || entry.photos?.[0] || "";
      const dateText = formatDate(entry.date, settings.dateFormat);
      const placeText = [entry.location, entry.country]
        .filter(Boolean)
        .join(", ");

      return `
        <article class="entry-card" data-id="${escapeHtml(entry.id)}">
          <div class="entry-media">
            ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(entry.alt || entry.title || "Memory photo")}" loading="lazy" />` : ""}
            ${entry.category ? `<span class="entry-tag">${escapeHtml(entry.category)}</span>` : ""}
          </div>
          <div class="entry-body">
            <p class="entry-meta">${escapeHtml([placeText, dateText].filter(Boolean).join(" · "))}</p>
            <h2 class="entry-title">${escapeHtml(entry.title || "Untitled memory")}</h2>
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

searchInput?.addEventListener("input", renderEntries);
countrySelect?.addEventListener("change", renderEntries);

renderEntries();
