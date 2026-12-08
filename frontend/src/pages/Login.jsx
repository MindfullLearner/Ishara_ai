import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthFeedback from "../components/AuthFeedback";
import AuthLayout from "../components/AuthLayout";
import FormField from "../components/FormField";
import PasswordField from "../components/PasswordField";
import PrimaryButton from "../components/PrimaryButton";
import { loginUser, resendVerificationEmail } from "../api/auth";
import GoogleSignIn from "../components/GoogleSignIn";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [accountSuspended, setAccountSuspended] = useState(false);
  const [resendState, setResendState] = useState({ status: "idle", message: "" });
  const submitting = useRef(false);

  async function handleResendVerification() {
    if (resendState.status === "sending") return;
    setResendState({ status: "sending", message: "" });
    try {
      const result = await resendVerificationEmail(email.trim());
      setResendState({
        status: "sent",
        message:
          result.message ||
          "If this account still needs verification, a new link is on its way.",
      });
    } catch (requestError) {
      setResendState({
        status: "error",
        message:
          requestError.message ||
          "We couldn’t send the email right now. Please try again in a few minutes.",
      });
    }
  }

  useEffect(() => {
    document.title = "Sign in — ISHARA AI";
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    setNeedsVerification(false);
    setAccountSuspended(false);
    setResendState({ status: "idle", message: "" });

    try {
      submitting.current = true;
      setLoading(true);
      const result = await loginUser({ email: email.trim(), password });
      navigate(result.user?.role === "admin" ? "/admin" : "/dashboard", {
        replace: true,
      });
    } catch (requestError) {
      const detail =
        requestError.message ||
        "The email or password is incorrect. Check your details and try again.";
      const isForbidden = requestError.status === 403;
      const isUnverified = isForbidden && /verif/i.test(detail);
      const isSuspended = isForbidden && /suspend/i.test(detail);

      setNeedsVerification(isUnverified);
      setAccountSuspended(isSuspended);
      setError(
        isSuspended
          ? "This account is suspended. Please contact an administrator."
          : detail
      );
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthLayout pageClassName="ish-login-page" urduCaption>
      <div className="ds-auth-form-inner ish-login-card">
        <header className="ds-auth-heading">
          <h1 className="ds-h2">Welcome back.</h1>
          <p className="ds-body">Sign in to continue your ISHARA AI journey.</p>
        </header>

        <form
          className="ds-auth-form"
          onSubmit={handleLogin}
          aria-busy={loading}
        >
          {error && (
            <AuthFeedback variant="error" title="We couldn’t sign you in.">
              <p>{error}</p>
              {needsVerification && (
                <>
                  <p>
                    Check your inbox (and spam folder) for the verification
                    email and open its link before signing in.
                  </p>
                  {resendState.status === "sent" ? (
                    <p className="ish-auth-inline-success" role="status">
                      {resendState.message}
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="ish-auth-inline-action"
                      onClick={handleResendVerification}
                      disabled={resendState.status === "sending"}
                    >
                      {resendState.status === "sending"
                        ? "Sending…"
                        : "Resend verification email"}
                    </button>
                  )}
                  {resendState.status === "error" && (
                    <p role="alert">{resendState.message}</p>
                  )}
                </>
              )}
              {accountSuspended && (
                <p>
                  Sign-in is disabled for this account. Contact an administrator
                  for help.
                </p>
              )}
            </AuthFeedback>
          )}

          <FormField id="login-email" label="Email address">
            <input
              className="ds-input"
              id="login-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              required
            />
          </FormField>

          <PasswordField
            id="login-password"
            name="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            showPassword={showPassword}
            onToggleVisibility={() => setShowPassword((visible) => !visible)}
            disabled={loading}
          />

          <div className="ds-auth-password-meta">
            <Link to="/forgot-password" className="ds-auth-forgot-link">
              Forgot password?
            </Link>
          </div>

          <PrimaryButton
            type="submit"
            fullWidth
            size="md"
            loading={loading}
            loadingLabel="Signing in…"
          >
            Sign in
          </PrimaryButton>
        </form>

        <GoogleSignIn
          mode="signin"
          onSignedIn={(result) =>
            navigate(result.user?.role === "admin" ? "/admin" : "/dashboard", { replace: true })
          }
        />

        <p className="ds-auth-footer-note">
          Don’t have an account? <Link to="/signup">Create account</Link>
        </p>

      </div>
    </AuthLayout>
  );
}
