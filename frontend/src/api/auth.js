
import { API_BASE_URL } from "./config";

const TOKEN_KEY = "ishara_access_token";

function getApiErrorMessage(detail, fallback) {
  if (typeof detail === "string" && detail.trim()) return detail;

  if (Array.isArray(detail)) {
    const messages = detail.map((item) => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object" || typeof item.msg !== "string") {
        return "";
      }

      const location = Array.isArray(item.loc)
        ? item.loc.filter((part) => part !== "body").join(" → ")
        : "";
      return location ? `${location}: ${item.msg}` : item.msg;
    }).filter(Boolean);

    if (messages.length) return messages.join(" ");
  }

  if (detail && typeof detail === "object" && typeof detail.message === "string") {
    return detail.message;
  }

  return fallback;
}

function makeApiError(response, data, fallback) {
  const error = new Error(getApiErrorMessage(data.detail, fallback));
  error.status = response.status;
  if (data.detail && typeof data.detail === "object" && !Array.isArray(data.detail)) {
    error.code = data.detail.code;
    error.detail = data.detail;
  }
  return error;
}

async function sendAuthRequest(endpoint, payload) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    const error = new Error("Cannot connect to ISHARA AI. Please check your connection and try again.");
    error.code = "NETWORK";
    throw error;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw makeApiError(response, data, "The request failed. Please try again.");
  }

  return data;
}

// Create a new account
export function signupUser({ full_name, email, password }) {
  return sendAuthRequest("/api/auth/signup", {
    full_name,
    email,
    password,
  });
}

// Verify email using the token from the email link
export function verifyEmail(token) {
  return sendAuthRequest("/api/auth/verify-email", {
    token,
  });
}

// Login with email and password
export async function loginUser({ email, password }) {
  const data = await sendAuthRequest("/api/auth/login", {
    email,
    password,
  });

  if (data.access_token) {
    sessionStorage.setItem(TOKEN_KEY, data.access_token);
  }

  return data;
}

// Request password reset email
export function forgotPassword(email) {
  return sendAuthRequest("/api/auth/forgot-password", {
    email,
  });
}

// Set a new password using reset token
export function resetPassword({ token, new_password }) {
  return sendAuthRequest("/api/auth/reset-password", {
    token,
    new_password,
  });
}

export function getAccessToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function logoutUser() {
  sessionStorage.removeItem(TOKEN_KEY);
}

// Get currently authenticated user
export async function getCurrentUser() {
  const token = getAccessToken();

  if (!token) {
    return null;
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new Error(
      "Cannot connect to ISHARA AI. Please check that the backend is running."
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) {
      logoutUser();
      return null;
    }

    throw makeApiError(response, data, "Unable to verify your session.");
  }

  return data;
}

async function sendAuthenticatedRequest(endpoint, method, payload) {
  const token = getAccessToken();

  if (!token) {
    throw new Error("Your session has expired. Please log in again.");
  }

  let response;

  try {
    const headers = { Authorization: `Bearer ${token}` };
    const options = { method, headers };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }
    response = await fetch(`${API_BASE_URL}${endpoint}`, options);
  } catch {
    throw new Error(
      "Cannot connect to ISHARA AI. Please check that the backend is running."
    );
  }

  if (response.status === 401) {
    logoutUser();
    window.dispatchEvent(new Event("ishara:session-expired"));
  }

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw makeApiError(response, data, "The request failed. Please try again.");
  }

  return data;
}

export function resendMyPendingEmailConfirmation() {
  return sendAuthenticatedRequest("/api/auth/me/pending-email/resend", "POST");
}

export function cancelMyPendingEmailChange() {
  return sendAuthenticatedRequest("/api/auth/me/pending-email", "DELETE");
}

// Send a new account-verification email (always answers generically).
export function resendVerificationEmail(email) {
  return sendAuthRequest("/api/auth/resend-verification", { email });
}

// Update the signed-in user's name and (optionally) request an email change.
// A new email stays pending until it is confirmed from the inbox.
export function updateMyProfile({ full_name, email }) {
  return sendAuthenticatedRequest("/api/auth/me", "PUT", { full_name, email });
}

export async function changeMyPassword({ current_password, new_password }) {
  const data = await sendAuthenticatedRequest("/api/auth/me/password", "PATCH", {
    current_password,
    new_password,
  });
  // Changing the password ends every older session; keep this one signed in.
  if (data?.access_token) sessionStorage.setItem(TOKEN_KEY, data.access_token);
  return data;
}

// ---- Google Sign-In (ID token verified by the backend) ----

function storeSession(data) {
  if (data?.access_token) sessionStorage.setItem(TOKEN_KEY, data.access_token);
  return data;
}

/** True when the server has Google sign-in configured. */
export async function isGoogleSignInEnabled() {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/google/config`);
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data.enabled);
  } catch {
    return false;
  }
}

/** One-time nonce + public client ID. Throws code GOOGLE_NOT_CONFIGURED when off. */
export function createGoogleChallenge() {
  return sendAuthRequest("/api/auth/google/challenge", {});
}

export async function signInWithGoogle(credential) {
  return storeSession(await sendAuthRequest("/api/auth/google", { credential }));
}

export async function linkGoogleAccount({ link_ticket, password }) {
  return storeSession(await sendAuthRequest("/api/auth/google/link", { link_ticket, password }));
}
