import { useEffect, useRef, useState } from "react";
import AuthFeedback from "./AuthFeedback";
import PasswordField from "./PasswordField";
import PrimaryButton from "./PrimaryButton";
import {
  createGoogleChallenge,
  isGoogleSignInEnabled,
  linkGoogleAccount,
  signInWithGoogle,
} from "../api/auth";

const GIS_SRC = "https://accounts.google.com/gsi/client";
let gisPromise = null;

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GIS_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.google);
      script.onerror = () => {
        gisPromise = null;
        reject(new Error("Google sign-in couldn’t load. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return gisPromise;
}

/**
 * "Continue with Google" for the Login and Signup pages.
 *
 * Renders Google's official button (Google Identity Services) so the logo and
 * branding follow Google's guidelines. The ID token is sent to our backend,
 * which verifies it; nothing from the browser is trusted on its own.
 * Hidden entirely when the server has no Google client ID configured.
 */
export default function GoogleSignIn({ mode = "signin", onSignedIn }) {
  const buttonRef = useRef(null);
  const [state, setState] = useState("loading"); // loading | ready | verifying | unavailable | link
  const [error, setError] = useState("");
  const [link, setLink] = useState(null); // { ticket, email }
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [linking, setLinking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onSignedInRef = useRef(onSignedIn);
  onSignedInRef.current = onSignedIn;

  useEffect(() => {
    let cancelled = false;

    async function handleCredential(response) {
      if (cancelled || !response?.credential) return;
      setError("");
      setState("verifying");
      try {
        const result = await signInWithGoogle(response.credential);
        if (!cancelled) onSignedInRef.current?.(result);
      } catch (requestError) {
        if (cancelled) return;
        if (requestError.code === "GOOGLE_LINK_REQUIRED") {
          setLink({ ticket: requestError.detail.link_ticket, email: requestError.detail.email });
          setState("link");
          return;
        }
        setError(requestError.message || "Google sign-in failed. Please try again.");
        // Each Google button is bound to a one-time nonce: get a fresh one.
        setAttempt((n) => n + 1);
      }
    }

    async function setUp() {
      setState("loading");
      if (!(await isGoogleSignInEnabled())) {
        if (!cancelled) setState("unavailable");
        return;
      }
      try {
        const [{ client_id: clientId, nonce }, google] = await Promise.all([
          createGoogleChallenge(),
          loadGoogleIdentity(),
        ]);
        if (cancelled || !buttonRef.current) return;
        google.accounts.id.initialize({
          client_id: clientId,
          nonce,
          callback: handleCredential,
          ux_mode: "popup",
          auto_select: false,
          cancel_on_tap_outside: true,
          context: mode === "signup" ? "signup" : "signin",
        });
        buttonRef.current.innerHTML = "";
        google.accounts.id.renderButton(buttonRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: mode === "signup" ? "signup_with" : "continue_with",
          logo_alignment: "center",
          width: Math.min(400, Math.max(240, buttonRef.current.offsetWidth || 320)),
        });
        setState("ready");
      } catch (setupError) {
        if (cancelled) return;
        if (setupError.code === "GOOGLE_NOT_CONFIGURED") {
          setState("unavailable");
        } else {
          setError(setupError.message || "Google sign-in isn’t available right now.");
          setState("ready");
        }
      }
    }

    setUp();
    return () => {
      cancelled = true;
    };
  }, [mode, attempt]);

  async function handleLink(event) {
    event.preventDefault();
    if (!password || linking) return;
    setLinking(true);
    setError("");
    try {
      const result = await linkGoogleAccount({ link_ticket: link.ticket, password });
      onSignedInRef.current?.(result);
    } catch (requestError) {
      setError(requestError.message || "We couldn’t link Google. Please try again.");
      if (requestError.code === "LINK_TICKET_INVALID") {
        setLink(null);
        setAttempt((n) => n + 1);
      }
    } finally {
      setLinking(false);
    }
  }

  if (state === "unavailable") return null;

  if (state === "link" && link) {
    return (
      <div className="ish-google ish-google--link">
        <AuthFeedback variant="info" title="Link your Google account">
          <p>
            An ISHARA AI account already uses <strong>{link.email}</strong>. Enter its password once
            to confirm it’s yours, then you can use Google to sign in.
          </p>
        </AuthFeedback>
        <form className="ds-auth-form ds-auth-form--compact" onSubmit={handleLink} noValidate>
          {error && (
            <AuthFeedback variant="error">
              <p>{error}</p>
            </AuthFeedback>
          )}
          <PasswordField
            id="google-link-password"
            name="password"
            label="ISHARA AI password"
            autoComplete="current-password"
            placeholder="Your current password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showPassword={showPassword}
            onToggleVisibility={() => setShowPassword((v) => !v)}
            disabled={linking}
          />
          <PrimaryButton type="submit" fullWidth size="md" loading={linking} loadingLabel="Linking…">
            Link Google and sign in
          </PrimaryButton>
          <button
            type="button"
            className="ds-auth-forgot-link ds-auth-link-button"
            onClick={() => {
              setLink(null);
              setPassword("");
              setError("");
              setAttempt((n) => n + 1);
            }}
          >
            Cancel
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="ish-google" aria-busy={state !== "ready"}>
      <div className="ish-google__divider" role="separator">
        <span>or</span>
      </div>
      <div className="ish-google__button-wrap">
        <div ref={buttonRef} className="ish-google__button" hidden={state === "verifying"} />
        {state === "loading" && <div className="ish-google__placeholder" aria-hidden="true" />}
        {state === "verifying" && (
          <p className="ish-google__status" role="status">
            Signing in with Google…
          </p>
        )}
      </div>
      {error && (
        <p className="ds-field-error ish-google__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
