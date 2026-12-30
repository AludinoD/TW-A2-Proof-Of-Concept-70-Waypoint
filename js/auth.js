import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const SESSION_KEY = "waypoint_session_v1";
const CACHE_KEY = "waypoint_journal_entries_v1";
const GOOGLE_CLIENT_ID =
  "1074837680876-339sh8d7p9t8n3c3cih9j0udtoqd9ina.apps.googleusercontent.com";

const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });
themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  showNotice(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
});

// Show/hide password toggles
document.querySelectorAll(".password-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.target || "");
    if (!input) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", String(show));
  });
});

function setError(id, msg = "") {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  const inputId = id.replace(/-error$/, "");
  const input = document.getElementById(inputId);
  if (input) {
    if (msg) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }
}

function getSafeNextUrl() {
  const params = new URLSearchParams(window.location.search);
  const next = params.get("next") || "";
  if (!next || next.startsWith("http") || next.startsWith("//")) {
    return "home.html";
  }
  return next;
}

async function postAuth(endpoint, payload) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new Error(data.error || data.message || "Authentication failed.");
  }
  return data;
}

function saveSessionAndRedirect(data, fallbackUser = {}) {
  const user =
    data?.user && typeof data.user === "object" ? data.user : fallbackUser;
  const session = {
    user,
    token: data?.token || null,
    signedInAt: Date.now(),
  };
  try {
    const prev = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    const prevId = prev?.user?.id ? String(prev.user.id) : "";
    const nextId = user?.id ? String(user.id) : "";
    if (prevId && nextId && prevId !== nextId) {
      localStorage.removeItem(CACHE_KEY);
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {}
  window.location.href = getSafeNextUrl();
}

// Login
const loginForm = document.getElementById("login-form");
loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email")?.value.trim() || "";
  const password = document.getElementById("login-password")?.value || "";

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const pwOk = password.length >= 6;
  setError("login-email-error", emailOk ? "" : "Enter a valid email address.");
  setError("login-password-error", pwOk ? "" : "Enter your password.");
  if (!emailOk || !pwOk) return;

  const submitBtn = loginForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const data = await postAuth("/api/auth/login", { email, password });
    showNotice("Welcome back.");
    saveSessionAndRedirect(data, { email, provider: "password" });
  } catch (err) {
    showNotice(err?.message || "Couldn't sign in.");
    setError("login-password-error", err?.message || "Invalid credentials.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// Register
const registerForm = document.getElementById("register-form");
registerForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nameInput =
    document.getElementById("reg-name") ||
    document.getElementById("register-name") ||
    document.getElementById("register-username");
  const emailInput =
    document.getElementById("reg-email") ||
    document.getElementById("register-email");
  const passwordInput =
    document.getElementById("reg-password") ||
    document.getElementById("register-password");
  const confirmInput =
    document.getElementById("reg-confirm") ||
    document.getElementById("register-confirm") ||
    document.getElementById("register-confirm-password");

  const name = nameInput?.value.trim() || "";
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";
  const confirm = confirmInput?.value || "";

  const nameErrorId = document.getElementById("reg-name-error")
    ? "reg-name-error"
    : "register-name-error";
  const emailErrorId = document.getElementById("reg-email-error")
    ? "reg-email-error"
    : "register-email-error";
  const passwordErrorId = document.getElementById("reg-password-error")
    ? "reg-password-error"
    : "register-password-error";
  const confirmErrorId = document.getElementById("reg-confirm-error")
    ? "reg-confirm-error"
    : "register-confirm-error";

  const nameOk = name.length >= 2;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const pwOk = password.length >= 8;
  const matchOk = password === confirm;

  setError(nameErrorId, nameOk ? "" : "Enter your name.");
  setError(emailErrorId, emailOk ? "" : "Enter a valid email address.");
  setError(passwordErrorId, pwOk ? "" : "Use at least 8 characters.");
  setError(confirmErrorId, matchOk ? "" : "Passwords do not match.");
  if (!nameOk || !emailOk || !pwOk || !matchOk) return;

  const submitBtn = registerForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const data = await postAuth("/api/auth/register", {
      name,
      email,
      password,
    });
    showNotice("Account created.");
    saveSessionAndRedirect(data, { name, email, provider: "password" });
  } catch (err) {
    showNotice(err?.message || "Couldn't create account.");
    setError(emailErrorId, err?.message || "Registration failed.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// Forgot password
const resetBox = document.getElementById("reset-box");
document
  .getElementById("forgot-password-btn")
  ?.addEventListener("click", () => {
    if (!resetBox) return;
    resetBox.hidden = false;
    const loginEmail =
      document.getElementById("login-email")?.value.trim() || "";
    const resetEmail = document.getElementById("reset-email");
    if (resetEmail && loginEmail && !resetEmail.value) {
      resetEmail.value = loginEmail;
    }
    resetEmail?.focus();
  });

document.getElementById("cancel-reset-btn")?.addEventListener("click", () => {
  if (resetBox) resetBox.hidden = true;
  setError("reset-email-error", "");
});

document.getElementById("reset-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("reset-email")?.value.trim() || "";
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  setError("reset-email-error", emailOk ? "" : "Enter a valid email address.");
  if (!emailOk) return;

  try {
    await postAuth("/api/auth/forgot-password", { email });
    showNotice("If an account exists, a reset link has been sent.");
    if (resetBox) resetBox.hidden = true;
  } catch (err) {
    showNotice(err?.message || "Couldn't send reset link.");
  }
});

// Google Sign-In (GIS)
async function handleGoogleCredential(response) {
  const credential = response?.credential;
  if (!credential) {
    showNotice("No Google credential received.");
    return;
  }
  try {
    const data = await postAuth("/api/auth/google", { credential });
    showNotice("Signed in with Google.");
    saveSessionAndRedirect(data, { provider: "google" });
  } catch (err) {
    showNotice(err?.message || "Google sign-in failed.");
  }
}

function initGoogleAuth() {
  if (!window.google?.accounts?.id) return;
  window.google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: handleGoogleCredential,
  });

  window.google.accounts.id.renderButton(container, {
    theme: "filled_black",
    size: "large",
    shape: "pill",
    width: container.clientWidth || 320,
    text: "continue_with",
  });

  const container = document.getElementById("google-auth-btn");
  if (container) {
    window.google.accounts.id.renderButton(container, {
      theme: "outline",
      size: "large",
      width: container.offsetWidth || 320,
      text: "continue_with",
    });
  }
}

window.addEventListener("load", initGoogleAuth);
