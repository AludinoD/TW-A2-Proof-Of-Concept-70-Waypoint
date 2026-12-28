// js/memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, updateEntry, deleteEntry } from "./api.js";

const STORAGE_KEY = "waypoint_journal_entries_v1";
const SETTINGS_KEY = "waypoint_settings_v1";
const PRESET_TAGS = ["Mountains", "Coast", "City", "Food & Culture"];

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
const editCountry = document.getElementById("edit-country");
const editTagChips = document.getElementById("edit-tag-chips");
const editTagInput = document.getElementById("edit-tag-input");
const editPresetTags = document.getElementById("edit-preset-tags");
const editExcerpt = document.getElementById("edit-excerpt");
const editJournalBody = document.getElementById("edit-journal-body");
const editPhotoFiles = document.getElementById("edit-photo-files");
const editPhotoUrl = document.getElementById("edit-photo-url");
const editAddUrlBtn = document.getElementById("edit-add-url-btn");
const editPhotoList = document.getElementById("edit-photo-list");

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
  const cleaned = String(raw || "").trim();
  if (!cleaned) return;
  if (!draftTags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
    draftTags.push(cleaned);
    renderTagComposer();
  }
}

editTagInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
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
  editTitle.value = currentEntry.title || "";
  editDate.value = currentEntry.date || new Date().toISOString().slice(0, 10);
  editLocation.value = currentEntry.location || "";
  editCountry.value = currentEntry.country || "";
  draftTags = [...getEntryTags(currentEntry)];
  if (editTagInput) editTagInput.value = "";
  renderTagComposer();

  editExcerpt.value = currentEntry.excerpt || "";
  editJournalBody.value = currentEntry.journalBody ?? currentEntry.body ?? "";
  draftPhotos = [...getEntryPhotos(currentEntry)];
  renderEditPhotos();
  editDialog.showModal();
});

closeDialogXBtn?.addEventListener("click", () => editDialog?.close());
cancelEditBtn?.addEventListener("click", () => editDialog?.close());

editPhotoFiles?.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []).filter((f) =>
    f.type.startsWith("image/"),
  );
  for (const file of files) {
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      if (dataUrl) {
        draftPhotos.push(dataUrl);
        renderEditPhotos();
      }
    } catch {
      showNotice(`Couldn't read ${file.name}.`);
    }
  }
  editPhotoFiles.value = "";
});

editAddUrlBtn?.addEventListener("click", () => {
  const url = editPhotoUrl?.value.trim();
  if (!url) return;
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
    country: editCountry.value.trim(),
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
