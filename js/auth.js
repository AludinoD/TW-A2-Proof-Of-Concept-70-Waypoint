import { applyTheme, getSavedTheme, toggleTheme, showNotice } from "./ui.js";

const themeBtn = document.getElementById("theme-toggle");
applyTheme(getSavedTheme(), { animate: false, buttonEl: themeBtn });

themeBtn?.addEventListener("click", () => {
  const next = toggleTheme(themeBtn);
  showNotice(next === "dark" ? "Dark mode enabled" : "Light mode enabled");
});

// Password visibility toggles
document.querySelectorAll(".password-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.target || "");
    if (!input) return;
    const showing = input.type === "password";
    input.type = showing ? "text" : "password";
    btn.setAttribute("aria-label", showing ? "Hide password" : "Show password");
    btn.setAttribute("aria-pressed", String(showing));
  });
});

function setFieldError(inputEl, errorEl, message) {
  if (!inputEl || !errorEl) return;
  errorEl.textContent = message || "";
  if (message) inputEl.setAttribute("aria-invalid", "true");
  else inputEl.removeAttribute("aria-invalid");
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function validatePasswordStrength(password) {
  if (password.length < 8) return "At least 8 characters required.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return "";
}

// Login page handlers
const loginForm = document.getElementById("login-form");
const forgotBtn = document.getElementById("forgot-password-btn");
const cancelResetBtn = document.getElementById("cancel-reset-btn");
const resetBox = document.getElementById("reset-box");
const resetForm = document.getElementById("reset-form");

forgotBtn?.addEventListener("click", () => {
  if (!resetBox) return;
  resetBox.hidden = false;
  document.getElementById("reset-email")?.focus();
});

cancelResetBtn?.addEventListener("click", () => {
  if (resetBox) resetBox.hidden = true;
});

resetForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.getElementById("reset-email");
  const err = document.getElementById("reset-email-error");
  if (!isValidEmail(input?.value || "")) {
    setFieldError(input, err, "Enter the email linked to your account.");
    return;
  }
  setFieldError(input, err, "");
  showNotice("If an account exists for that email, a reset link will be sent.");
  if (resetBox) resetBox.hidden = true;
});

loginForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const emailInput = document.getElementById("login-email");
  const passInput = document.getElementById("login-password");
  const emailErr = document.getElementById("login-email-error");
  const passErr = document.getElementById("login-password-error");

  let valid = true;
  if (!isValidEmail(emailInput?.value || "")) {
    setFieldError(emailInput, emailErr, "Enter a valid email address.");
    valid = false;
  } else {
    setFieldError(emailInput, emailErr, "");
  }

  if (!passInput?.value) {
    setFieldError(passInput, passErr, "Enter your password.");
    valid = false;
  } else {
    setFieldError(passInput, passErr, "");
  }

  if (!valid) return;

  localStorage.setItem(
    "waypoint_preview_user",
    JSON.stringify({
      email: emailInput.value.trim(),
      signedInAt: new Date().toISOString(),
    }),
  );
  showNotice("Signed in. Redirecting to your journal...");
  window.setTimeout(() => (window.location.href = "home.html"), 600);
});

// Register page handler
const registerForm = document.getElementById("register-form");
registerForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const nameInput = document.getElementById("reg-name");
  const emailInput = document.getElementById("reg-email");
  const passInput = document.getElementById("reg-password");
  const confirmInput = document.getElementById("reg-confirm");

  let valid = true;
  if ((nameInput?.value.trim().length || 0) < 2) {
    setFieldError(
      nameInput,
      document.getElementById("reg-name-error"),
      "Enter at least 2 characters.",
    );
    valid = false;
  } else {
    setFieldError(nameInput, document.getElementById("reg-name-error"), "");
  }

  if (!isValidEmail(emailInput?.value || "")) {
    setFieldError(
      emailInput,
      document.getElementById("reg-email-error"),
      "Enter a valid email address.",
    );
    valid = false;
  } else {
    setFieldError(emailInput, document.getElementById("reg-email-error"), "");
  }

  const strengthMsg = validatePasswordStrength(passInput?.value || "");
  if (strengthMsg) {
    setFieldError(
      passInput,
      document.getElementById("reg-password-error"),
      strengthMsg,
    );
    valid = false;
  } else {
    setFieldError(passInput, document.getElementById("reg-password-error"), "");
  }

  if (!confirmInput?.value || passInput.value !== confirmInput.value) {
    setFieldError(
      confirmInput,
      document.getElementById("reg-confirm-error"),
      "Passwords do not match.",
    );
    valid = false;
  } else {
    setFieldError(
      confirmInput,
      document.getElementById("reg-confirm-error"),
      "",
    );
  }

  if (!valid) return;

  localStorage.setItem(
    "waypoint_preview_user",
    JSON.stringify({
      name: nameInput.value.trim(),
      email: emailInput.value.trim(),
      signedInAt: new Date().toISOString(),
    }),
  );
  showNotice("Account created. Opening your dashboard...");
  window.setTimeout(() => (window.location.href = "home.html"), 600);
});

// Google sign-in placeholder hook
document.getElementById("google-auth-btn")?.addEventListener("click", () => {
  showNotice("Google Sign-In connects in the backend step (/api/auth/google).");
});
