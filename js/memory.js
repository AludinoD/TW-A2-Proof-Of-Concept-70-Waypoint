// js/memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { listEntries, updateEntry, deleteEntry } from "./api.js";

const SETTINGS_KEY = "waypoint_settings_v1";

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
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n)))
    return String(coords);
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
  const cleaned = raw.map((t) => String(t).trim()).filter(Boolean);
  if (cleaned.length) return [...new Set(cleaned)];
  if (entry?.category && entry.category !== "Journal") return [entry.category];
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

const params = new URLSearchParams(window.location.search);
const targetId = params.get("id");
const settings = loadSettings();

let currentEntry = null;
let activePhotoIndex = 0;
let draftPhotos = [];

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
const addHereLink = document.getElementById("memory-add-here");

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
        .map(
          (tag) =>
            `<span class="memory-tag-pill">${tag.replaceAll("<", "&lt;")}</span>`,
        )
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
              <img src="${src}" alt="Photo ${idx + 1} of ${entry.title || "memory"}" />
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
  const fullJournalText = String(entry.journalBody || entry.body || "").trim();

  if (summaryBlock && excerptEl) {
    if (summaryText && summaryText !== fullJournalText) {
      summaryBlock.hidden = false;
      excerptEl.textContent = summaryText;
    } else {
      summaryBlock.hidden = true;
    }
  }

  renderParagraphs(
    bodyEl,
    fullJournalText || summaryText,
    "No journal entry written yet.",
  );

  if (mapLink && entry.id) {
    mapLink.href = `map.html?focus=${encodeURIComponent(entry.id)}`;
  }

  if (addHereLink) {
    const q = new URLSearchParams();
    if (entry.coords) {
      const [lat, lng] = String(entry.coords)
        .split(",")
        .map((v) => v.trim());
      if (lat) q.set("lat", lat);
      if (lng) q.set("lng", lng);
    }
    if (entry.location) q.set("place", entry.location);
    addHereLink.href = q.toString()
      ? `add-memory.html?${q.toString()}`
      : "add-memory.html";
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
const closeLightboxBtn = document.getElementById("close-lightbox-btn");

zoomHeroBtn?.addEventListener("click", () => {
  const photos = getEntryPhotos(currentEntry);
  const src = photos[activePhotoIndex];
  if (!src || !lightbox || !lightboxImg) return;
  lightboxImg.src = src;
  lightboxImg.alt = currentEntry?.title || "Memory photo";
  lightbox.showModal();
});

closeLightboxBtn?.addEventListener("click", () => lightbox?.close());

// Full Edit Dialog
const editBtn = document.getElementById("edit-memory-btn");
const editDialog = document.getElementById("memory-edit-dialog");
const editForm = document.getElementById("memory-edit-form");
const cancelEditBtn = document.getElementById("cancel-memory-edit-btn");
const saveEditBtn = document.getElementById("save-memory-edit-btn");
const editTitle = document.getElementById("edit-title");
const editDate = document.getElementById("edit-date");
const editLocation = document.getElementById("edit-location");
const editCountry = document.getElementById("edit-country");
const editTags = document.getElementById("edit-tags");
const editExcerpt = document.getElementById("edit-excerpt");
const editJournalBody = document.getElementById("edit-journal-body");
const editPhotoFiles = document.getElementById("edit-photo-files");
const editPhotoUrl = document.getElementById("edit-photo-url");
const editAddUrlBtn = document.getElementById("edit-add-url-btn");
const editPhotoList = document.getElementById("edit-photo-list");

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
          <img src="${src}" alt="Draft photo ${idx + 1}" />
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
  editTags.value = getEntryTags(currentEntry).join(", ");
  editExcerpt.value = currentEntry.excerpt || "";
  editJournalBody.value = currentEntry.journalBody || currentEntry.body || "";
  draftPhotos = [...getEntryPhotos(currentEntry)];
  renderEditPhotos();
  editDialog.showModal();
});

cancelEditBtn?.addEventListener("click", () => editDialog?.close());

editPhotoFiles?.addEventListener("change", (e) => {
  const files = Array.from(e.target.files || []).filter((f) =>
    f.type.startsWith("image/"),
  );
  files.forEach((file) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        draftPhotos.push(reader.result);
        renderEditPhotos();
      }
    };
    reader.readAsDataURL(file);
  });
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

editForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentEntry) return;

  const tags = editTags.value
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const uniqueTags = [...new Set(tags)];
  const journalBody = editJournalBody.value.trim();
  const excerpt =
    editExcerpt.value.trim() ||
    journalBody.slice(0, 140) ||
    currentEntry.excerpt ||
    "";

  const patch = {
    title: editTitle.value.trim() || "Untitled memory",
    date: editDate.value || currentEntry.date,
    location: editLocation.value.trim(),
    country: editCountry.value.trim(),
    tags: uniqueTags,
    category: uniqueTags[0] || currentEntry.category || "Journal",
    excerpt,
    journalBody,
    photos: [...draftPhotos],
    photo: draftPhotos[0] || "",
  };

  if (saveEditBtn) saveEditBtn.disabled = true;
  try {
    const saved = await updateEntry(currentEntry.id, patch);
    activePhotoIndex = 0;
    renderMemory(saved || { ...currentEntry, ...patch });
    editDialog?.close();
    showNotice("Memory updated");
  } catch {
    showNotice("Couldn't save changes.");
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
  const entries = await listEntries();
  const found =
    entries.find((item) => String(item.id) === String(targetId)) ||
    entries[0] ||
    null;
  renderMemory(found);
}

initMemory();
