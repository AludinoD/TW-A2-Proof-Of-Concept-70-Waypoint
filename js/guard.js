// js/guard.js
const SESSION_KEY = "waypoint_session_v1";

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function getAuthHeaders() {
  const session = readSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {}
}

export async function requireAuth({ redirectTo = "login.html" } = {}) {
  const session = readSession();

  try {
    const res = await fetch("/api/auth/session", {
      credentials: "include",
      headers: getAuthHeaders(),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.user) {
        try {
          localStorage.setItem(
            SESSION_KEY,
            JSON.stringify({ ...(session || {}), user: data.user }),
          );
        } catch {}
        return data.user;
      }
    }
  } catch {
    if (session?.user) return session.user;
  }

  if (!session?.user) {
    const next = encodeURIComponent(
      window.location.pathname.split("/").pop() + window.location.search,
    );
    window.location.replace(`${redirectTo}?next=${next}`);
    return null;
  }

  return session.user;
}

// Auto-run guard on protected pages unless opted out
if (!document.body?.dataset.publicPage) {
  requireAuth();
}
