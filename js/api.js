// js/api.js
const STORAGE_KEY = "waypoint_journal_entries_v1";
const API_BASE = "/api/entries";

export function readCachedEntries() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function writeCachedEntries(entries) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.warn("api.js: failed to cache entries", err);
  }
}

async function requestJson(url, options) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

export async function listEntries() {
  const cached = readCachedEntries();
  try {
    const data = await requestJson(API_BASE);
    const entries = Array.isArray(data) ? data : data?.entries;
    if (Array.isArray(entries)) {
      writeCachedEntries(entries);
      return entries;
    }
  } catch {}
  return cached;
}

export async function createEntry(entry) {
  const current = readCachedEntries();
  const draft = {
    ...entry,
    id: entry.id || crypto.randomUUID?.() || String(Date.now()),
  };
  writeCachedEntries([draft, ...current]);

  try {
    const saved = await requestJson(API_BASE, {
      method: "POST",
      body: JSON.stringify(draft),
    });
    const normalized = saved?.entry || saved || draft;
    const latest = readCachedEntries().filter(
      (item) => String(item.id) !== String(draft.id),
    );
    writeCachedEntries([normalized, ...latest]);
    return normalized;
  } catch {
    return draft;
  }
}

export async function updateEntry(id, patch) {
  const current = readCachedEntries();
  const next = current.map((item) =>
    String(item.id) === String(id) ? { ...item, ...patch } : item,
  );
  writeCachedEntries(next);

  try {
    const saved = await requestJson(`${API_BASE}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return (
      saved?.entry || saved || next.find((i) => String(i.id) === String(id))
    );
  } catch {
    return next.find((i) => String(i.id) === String(id));
  }
}

export async function deleteEntry(id) {
  const current = readCachedEntries();
  const next = current.filter((item) => String(item.id) !== String(id));
  writeCachedEntries(next);

  try {
    await requestJson(`${API_BASE}/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (err) {
    console.error("deleteEntry failed:", err);
    writeCachedEntries(current);
    throw err;
  }
}
