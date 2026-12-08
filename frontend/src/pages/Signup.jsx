import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthFeedback from "../components/AuthFeedback";
import AuthLayout from "../components/AuthLayout";
import FormField from "../components/FormField";
import PasswordField from "../components/PasswordField";
import PrimaryButton from "../components/PrimaryButton";
import { resendVerificationEmail, signupUser } from "../api/auth";
import { passwordError } from "../utils/passwordPolicy";
import GoogleSignIn from "../components/GoogleSignIn";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateSignup({ fullName, email, password, confirmPassword }) {
  const errors = {};
  const cleanName = fullName.trim();
  const cleanEmail = email.trim();
  if (cleanName.length < 2 || cleanName.length > 100)
    errors.fullName = "Enter your full name (2–100 characters).";
  if (cleanEmail.length > 254 || !EMAIL_PATTERN.test(cleanEmail))
    errors.email = "Enter a valid email address.";
  const passwordProblem = passwordError(password);
  if (passwordProblem) errors.password = passwordProblem;
  if (!confirmPassword) errors.confirmPassword = "Please confirm your password.";
  else if (confirmPassword !== password)
    errors.confirmPassword = "Passwords do not match.";
  return errors;
}

export default function Signup() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [emailSent, setEmailSent] = useState(true);
  const [resendState, setResendState] = useState({ status: "idle", message: "" });
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    document.title = "Create account — ISHARA AI";
  }, []);

  async function handleSignup(event) {
    event.preventDefault();
    if (submitting.current) return;
    setSubmitError("");
    setSuccessMessage("");
    const nextErrors = validateSignup({
      fullName,
      email,
      password,
      confirmPassword,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    submitting.current = true;
    setLoading(true);
    try {
      const destination = email.trim();
      const response = await signupUser({
        full_name: fullName.trim(),
        email: destination,
        password,
      });
      setRegisteredEmail(response.email || destination);
      setEmailSent(response.email_sent !== false);
      setResendState({ status: "idle", message: "" });
      setSuccessMessage(
        response.message ||
          "Your account was created. A verification email was sent."
      );
    } catch (error) {
      setSubmitError(
        error.status === 409
          ? error.message ||
              "This email is already registered. Sign in, or use “Forgot password”."
          : error.message || "Unable to create your account. Please try again."
      );
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resendState.status === "sending") return;
    setResendState({ status: "sending", message: "" });
    try {
      const result = await resendVerificationEmail(registeredEmail);
      setResendState({ status: "sent", message: result.message || "A new link is on its way." });
      setEmailSent(true);
    } catch (error) {
      setResendState({
        status: "error",
        message: error.message || "We couldn’t send the email right now. Please try again shortly.",
      });
    }
  }

  function updateField(field, setter) {
    return (event) => {
      setter(event.target.value);
      setErrors((current) => ({ ...current, [field]: "" }));
      setSubmitError("");
    };
  }

  return (
    <AuthLayout pageClassName="ish-signup-page" urduCaption>
      <div className="ds-auth-form-inner ish-signup-card">
        <header className="ds-auth-heading">
          <h1 className="ds-h2">Create your account.</h1>
          <p className="ds-body">Start your ISHARA AI journey.</p>
        </header>

        {successMessage ? (
          <div className="ish-stack">
            <AuthFeedback
              variant={emailSent ? "success" : "warning"}
              title={emailSent ? "Check your inbox" : "Email not sent yet"}
            >
              <p>{successMessage}</p>
              <p>
                Email: <strong>{registeredEmail}</strong>
              </p>
              <p>
                  Open the link in the email to verify your account, then sign
                  in. Can’t find it? Check your Spam/Junk folder.
                </p>
            </AuthFeedback>
            <div className="ish-stack ish-stack--2">
                <PrimaryButton
                  variant="secondary"
                  fullWidth
                  onClick={handleResend}
                  loading={resendState.status === "sending"}
                  loadingLabel="Sending…"
                >
                  Resend verification email
                </PrimaryButton>
                {resendState.status === "sent" && (
                  <p className="ish-auth-inline-success" role="status">{resendState.message}</p>
                )}
                {resendState.status === "error" && (
                  <p className="ds-field-error" role="alert">{resendState.message}</p>
                )}
              </div>
            <p className="ds-auth-footer-note">
              Wrong email address?{" "}
              <button
                type="button"
                className="ds-auth-forgot-link ds-auth-link-button"
                onClick={() => {
                  setSuccessMessage("");
                  setRegisteredEmail("");
                  setEmail("");
                  setPassword("");
                  setConfirmPassword("");
                  setResendState({ status: "idle", message: "" });
                }}
              >
                Sign up again with the correct one
              </button>
            </p>
            <PrimaryButton to="/login" fullWidth size="md">
              Return to sign in
            </PrimaryButton>
          </div>
        ) : (
          <>
            <form
              className="ds-auth-form ds-auth-form--compact"
              onSubmit={handleSignup}
              noValidate
              aria-busy={loading}
            >
              {submitError && (
                <AuthFeedback variant="error">
                  <p>{submitError}</p>
                </AuthFeedback>
              )}

              <FormField
                id="signup-full-name"
                label="Full name"
                error={errors.fullName}
                errorId="signup-name-error"
              >
                <input
                  className="ds-input"
                  id="signup-full-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={100}
                  placeholder="Your full name"
                  value={fullName}
                  onChange={updateField("fullName", setFullName)}
                  disabled={loading}
                  aria-invalid={Boolean(errors.fullName)}
                  aria-describedby={
                    errors.fullName ? "signup-name-error" : undefined
                  }
                />
              </FormField>

              <FormField
                id="signup-email"
                label="Email address"
                error={errors.email}
                errorId="signup-email-error"
              >
                <input
                  className="ds-input"
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  placeholder="you@example.com"
                  value={email}
                  onChange={updateField("email", setEmail)}
                  disabled={loading}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={
                    errors.email ? "signup-email-error" : undefined
                  }
                />
              </FormField>

              <PasswordField
                id="signup-password"
                name="password"
                label="Password"
                placeholder="Create a password"
                value={password}
                onChange={updateField("password", setPassword)}
                showPassword={showPassword}
                onToggleVisibility={() =>
                  setShowPassword((visible) => !visible)
                }
                disabled={loading}
                error={errors.password}
                errorId="signup-password-error"
                policy
              />

              <PasswordField
                id="signup-confirm-password"
                name="confirm_password"
                label="Confirm password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={updateField("confirmPassword", setConfirmPassword)}
                showPassword={showConfirmPassword}
                onToggleVisibility={() =>
                  setShowConfirmPassword((visible) => !visible)
                }
                disabled={loading}
                error={errors.confirmPassword}
                errorId="signup-confirm-error"
              />

              <PrimaryButton
                type="submit"
                fullWidth
                size="md"
                loading={loading}
                loadingLabel="Creating account…"
              >
                Create account
              </PrimaryButton>
            </form>

            <GoogleSignIn
              mode="signup"
              onSignedIn={(result) =>
                navigate(result.user?.role === "admin" ? "/admin" : "/dashboard", { replace: true })
              }
            />

            <p className="ds-auth-footer-note">
              Already have an account? <Link to="/login">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
