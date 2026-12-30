// js/api.js
import { getAuthHeaders, clearSession } from "./guard.js";

const CACHE_KEY = "waypoint_journal_entries_v1";
let redirectingOn401 = false;

export function readCachedEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function writeCachedEntries(entries) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Array.isArray(entries) ? entries : []),
    );
    return true;
  } catch {
    return false;
  }
}

async function apiRequest(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    clearSession();
    if (
      !redirectingOn401 &&
      !window.location.pathname.endsWith("/login.html")
    ) {
      redirectingOn401 = true;
      const next = encodeURIComponent(
        window.location.pathname.split("/").pop() + window.location.search,
      );
      window.location.replace(`login.html?next=${next}`);
    }
    throw new Error("Session expired. Please log in again.");
  }

  return res;
}

function normalizeEntry(doc) {
  if (!doc || typeof doc !== "object") return null;
  const id = doc.id ?? doc._id;
  const photos = Array.isArray(doc.photos)
    ? doc.photos
    : doc.photo
      ? [doc.photo]
      : [];
  return {
    ...doc,
    id: id ? String(id) : "",
    photos,
    photo: doc.photo || photos[0] || "",
    tags: Array.isArray(doc.tags) ? doc.tags : [],
  };
}

export async function listEntries() {
  const res = await apiRequest("/api/entries", { method: "GET" });
  if (!res.ok) throw new Error("Failed to load entries.");
  const data = await res.json();
  const list = Array.isArray(data) ? data : data?.entries || [];
  const normalized = list.map(normalizeEntry).filter(Boolean);
  writeCachedEntries(normalized);
  return normalized;
}

export async function createEntry(entry) {
  const res = await apiRequest("/api/entries", {
    method: "POST",
    body: JSON.stringify(entry),
  });
  if (!res.ok) throw new Error("Failed to create entry.");
  const data = await res.json();
  return normalizeEntry(data?.entry ?? data);
}

export async function updateEntry(id, patch) {
  const res = await apiRequest(`/api/entries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error("Failed to update entry.");
  const data = await res.json();
  return normalizeEntry(data?.entry ?? data);
}

export async function deleteEntry(id) {
  const res = await apiRequest(`/api/entries/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete entry.");
  return true;
}
