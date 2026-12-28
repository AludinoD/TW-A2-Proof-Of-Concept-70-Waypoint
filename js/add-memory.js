// js/add-memory.js
import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";
import { createEntry } from "./api.js";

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

const dateInput = document.getElementById("memory-date");
if (dateInput && !dateInput.value) {
  dateInput.value = new Date().toISOString().slice(0, 10);
}

// Photos + HTML5 Drag and Drop API (compressed to stay within storage/API limits)
let photos = [];
const dropzone = document.getElementById("dropzone");
const photoInput = document.getElementById("photo-input");
const photoTray = document.getElementById("photo-tray");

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

function renderPhotos() {
  if (!photoTray) return;
  if (!photos.length) {
    photoTray.hidden = true;
    photoTray.innerHTML = "";
    return;
  }

  photoTray.hidden = false;
  photoTray.innerHTML =
    photos
      .map(
        (src, idx) => `
      <div class="photo-thumb${idx === 0 ? " is-cover" : ""}" data-cover="${idx}" title="${idx === 0 ? "Cover photo" : "Set as cover"}">
        <img src="${src}" alt="Memory photo ${idx + 1}" />
        <button type="button" class="photo-remove" data-remove="${idx}" aria-label="Remove photo">×</button>
      </div>
    `,
      )
      .join("") +
    `<button type="button" class="photo-add-tile" id="tray-add-btn" aria-label="Add more photos">+</button>`;
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) =>
    f.type.startsWith("image/"),
  );
  if (!files.length) return;

  for (const file of files) {
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      if (dataUrl) {
        photos.push(dataUrl);
        renderPhotos();
      }
    } catch {
      showNotice(`Couldn't read ${file.name}.`);
    }
  }
}

photoInput?.addEventListener("change", (event) => {
  addFiles(event.target.files);
  photoInput.value = "";
});

let dragDepth = 0;

dropzone?.addEventListener("dragenter", (event) => {
  event.preventDefault();
  dragDepth += 1;
  dropzone.classList.add("is-dragover");
});

dropzone?.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
});

dropzone?.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropzone.classList.remove("is-dragover");
});

dropzone?.addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropzone.classList.remove("is-dragover");
  if (event.dataTransfer?.files?.length) {
    addFiles(event.dataTransfer.files);
  }
});

photoTray?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.id === "tray-add-btn") {
    photoInput?.click();
    return;
  }

  const removeIdx = target.dataset.remove;
  if (removeIdx !== undefined) {
    photos.splice(Number(removeIdx), 1);
    renderPhotos();
    return;
  }

  const thumb = target.closest("[data-cover]");
  if (thumb) {
    const idx = Number(thumb.getAttribute("data-cover"));
    if (idx > 0 && idx < photos.length) {
      const [selected] = photos.splice(idx, 1);
      photos.unshift(selected);
      renderPhotos();
      showNotice("Updated cover photo.");
    }
  }
});

// MediaDevices camera capture
const toggleCameraBtn = document.getElementById("toggle-camera-btn");
const cameraBox = document.getElementById("camera-box");
const cameraVideo = document.getElementById("camera-video");
const capturePhotoBtn = document.getElementById("capture-photo-btn");
const flipCameraBtn = document.getElementById("flip-camera-btn");
const stopCameraBtn = document.getElementById("stop-camera-btn");

let activeStream = null;
let facingMode = "environment";

function stopCamera() {
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
    activeStream = null;
  }
  if (cameraVideo) cameraVideo.srcObject = null;
  if (cameraBox) cameraBox.hidden = true;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showNotice("Camera is not available on this device.");
    return;
  }
  stopCamera();
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode },
      audio: false,
    });
    if (cameraVideo) cameraVideo.srcObject = activeStream;
    if (cameraBox) cameraBox.hidden = false;
  } catch {
    showNotice("Camera permission denied or unavailable.");
  }
}

toggleCameraBtn?.addEventListener("click", () => {
  if (cameraBox && !cameraBox.hidden) stopCamera();
  else startCamera();
});

flipCameraBtn?.addEventListener("click", () => {
  facingMode = facingMode === "environment" ? "user" : "environment";
  startCamera();
});

capturePhotoBtn?.addEventListener("click", () => {
  if (!cameraVideo || !cameraVideo.videoWidth) return;
  const maxSide = 1400;
  const scale = Math.min(
    1,
    maxSide / Math.max(cameraVideo.videoWidth, cameraVideo.videoHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cameraVideo.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(cameraVideo.videoHeight * scale));
  canvas
    .getContext("2d")
    ?.drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);
  photos.push(canvas.toDataURL("image/jpeg", 0.82));
  renderPhotos();
  showNotice("Photo captured.");
});

stopCameraBtn?.addEventListener("click", stopCamera);
window.addEventListener("pagehide", stopCamera);

// Tags (Enter / comma to add)
const tagInput = document.getElementById("tag-input");
const tagList = document.getElementById("tag-list");
let tags = ["Slow days"];

function renderTags() {
  if (!tagList) return;
  tagList.innerHTML = tags
    .map(
      (tag, idx) => `
      <span class="tag-chip">
        <span>${tag}</span>
        <button type="button" data-remove-tag="${idx}" aria-label="Remove ${tag}">×</button>
      </span>
    `,
    )
    .join("");
}

function addTag(raw) {
  const clean = raw.replace(/,/g, "").trim();
  if (!clean || tags.some((t) => t.toLowerCase() === clean.toLowerCase()))
    return;
  tags.push(clean);
  renderTags();
}

tagInput?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addTag(tagInput.value);
    tagInput.value = "";
  }
});

tagList?.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-remove-tag]");
  if (!btn) return;
  tags.splice(Number(btn.dataset.removeTag), 1);
  renderTags();
});

renderTags();

// Geolocation API
const locateBtn = document.getElementById("locate-btn");
const coordsInput = document.getElementById("memory-coords");
const coordsNote = document.getElementById("coords-note");

locateBtn?.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showNotice("Geolocation isn't supported in this browser.");
    return;
  }
  locateBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude.toFixed(4);
      const lng = pos.coords.longitude.toFixed(4);
      if (coordsInput) coordsInput.value = `${lat}, ${lng}`;
      if (coordsNote) coordsNote.textContent = `Pinned: ${lat}° N, ${lng}° E`;
      locateBtn.disabled = false;
      showNotice("Location attached.");
    },
    () => {
      locateBtn.disabled = false;
      showNotice("Couldn't get location — you can still save without it.");
    },
    { enableHighAccuracy: true, timeout: 10000 },
  );
});

// Save memory
const form = document.getElementById("memory-form");
const submitBtn = form?.querySelector('button[type="submit"]');

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const titleEl = document.getElementById("memory-title");
  const title = titleEl?.value.trim() || "";
  if (!title) {
    titleEl?.focus();
    showNotice("Add a memory title first.");
    return;
  }

  const notes = document.getElementById("memory-notes")?.value.trim() || "";
  const journalBody =
    document.getElementById("memory-journal")?.value.trim() || "";
  const place =
    document.getElementById("memory-place")?.value.trim() || "Saved stop";
  const country =
    document.getElementById("memory-country")?.value || "Unsorted";
  const date = dateInput?.value || new Date().toISOString().slice(0, 10);
  const coords = coordsInput?.value.trim() || "";
  const category = tags[0] || "Journal";
  const uploadedPhotos = [...photos];

  const entry = {
    id: `mem-${Date.now()}`,
    title,
    location: place,
    country,
    date,
    category,
    tags: [...tags],
    coords,
    excerpt: notes || journalBody.slice(0, 140) || "Saved without notes.",
    journalBody,
    photos: uploadedPhotos,
    photo:
      uploadedPhotos[0] ||
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1000&q=80",
    alt: title,
  };

  if (submitBtn) submitBtn.disabled = true;

  try {
    await createEntry(entry);
    stopCamera();
    showNotice("Memory saved.");
    window.setTimeout(() => {
      window.location.href = "journal.html";
    }, 500);
  } catch {
    showNotice("Couldn't save memory right now. Please try again.");
    if (submitBtn) submitBtn.disabled = false;
  }
});
