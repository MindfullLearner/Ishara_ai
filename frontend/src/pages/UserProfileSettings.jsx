import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, Lock, LogOut, Pencil, SlidersHorizontal, UserRound } from "lucide-react";
import {
  cancelMyPendingEmailChange,
  changeMyPassword,
  getCurrentUser,
  logoutUser,
  resendMyPendingEmailConfirmation,
  updateMyProfile,
} from "../api/auth";
import AuthFeedback from "../components/AuthFeedback";
import FormField from "../components/FormField";
import PasswordField from "../components/PasswordField";
import Avatar from "../components/ds/Avatar";
import Button from "../components/ds/Button";
import ConfirmDialog from "../components/ds/ConfirmDialog";
import FormDialog from "../components/ds/FormDialog";
import { useToast } from "../components/ds/Toast";
import UserShell from "../components/ds/UserShell";
import { passwordError } from "../utils/passwordPolicy";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const DEFAULT_USER_PREFS = {
  largerText: false,
  reduceMotion: false,
};

function loadUserPreferences() {
  try {
    const stored = JSON.parse(localStorage.getItem("isharaUserSettings") || "{}");
    return {
      largerText: Boolean(stored.largerText ?? DEFAULT_USER_PREFS.largerText),
      reduceMotion: Boolean(stored.reduceMotion ?? DEFAULT_USER_PREFS.reduceMotion),
    };
  } catch {
    return DEFAULT_USER_PREFS;
  }
}

function validatePasswordChange({ current, next, confirm }, { requireCurrent = true } = {}) {
  const errors = {};
  if (requireCurrent && !current) errors.current = "Enter your current password.";
  const nextProblem = passwordError(next);
  if (nextProblem) errors.next = nextProblem;
  if (!confirm) errors.confirm = "Please confirm your new password.";
  else if (confirm !== next) errors.confirm = "Passwords do not match.";
  return errors;
}

export default function UserProfileSettings({ user, onUserUpdated }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const fullName = user?.full_name?.trim() || "Name unavailable";
  const email = user?.email || "Email unavailable";
  const pendingEmail = user?.pending_email || "";
  const verified = typeof user?.is_verified === "boolean" ? user.is_verified : null;
  // Google-only accounts start without an ISHARA password (has_password === false).
  // Treat a missing flag as "has a password" so older responses keep the safer form.
  const hasPassword = user?.has_password !== false;

  // Profile editing
  const [isEditing, setIsEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.full_name?.trim() || "");
  const [emailDraft, setEmailDraft] = useState(user?.email || "");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null); // { variant, title, text }

  // Pending email actions
  const [pendingBusy, setPendingBusy] = useState("");

  // Password change
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [showPasswords, setShowPasswords] = useState({ current: false, next: false, confirm: false });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState(null);

  const [userPrefs, setUserPrefs] = useState(loadUserPreferences);

  function applyUser(nextUser) {
    if (nextUser && typeof onUserUpdated === "function") onUserUpdated(nextUser);
  }

  async function refreshUser() {
    try {
      applyUser(await getCurrentUser());
    } catch {
      // Keep the current view if the refresh fails.
    }
  }

  function handleToggleUserPref(key) {
    setUserPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("isharaUserSettings", JSON.stringify(next));
      } catch {
        // Ignore storage write issues
      }
      document.body.classList.toggle("ds-pref-larger-text", Boolean(next.largerText));
      document.body.classList.toggle("ds-pref-reduce-motion", Boolean(next.reduceMotion));
      window.dispatchEvent(new Event("ishara:user-prefs-updated"));
      return next;
    });
  }

  function beginEditing() {
    setNameDraft(user?.full_name?.trim() || "");
    setEmailDraft(pendingEmail || user?.email || "");
    setFieldErrors({});
    setFeedback(null);
    setIsEditing(true);
  }

  function cancelEditing() {
    if (saving) return;
    setFieldErrors({});
    setFeedback(null);
    setIsEditing(false);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (saving) return;

    const name = nameDraft.trim();
    const nextEmail = emailDraft.trim().toLowerCase();
    const errors = {};
    if (name.length < 2 || name.length > 100) errors.name = "Enter your full name (2–100 characters).";
    if (nextEmail.length > 254 || !EMAIL_PATTERN.test(nextEmail)) errors.email = "Enter a valid email address.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateMyProfile({ full_name: name, email: nextEmail });
      applyUser(updated);
      setIsEditing(false);
      if (updated?.pending_email && updated.pending_email !== pendingEmail) {
        toast.info(`Confirmation link sent to ${updated.pending_email}. Your current email keeps working until you open it.`);
      } else {
        toast.success("Profile updated");
      }
    } catch (error) {
      if (error.status === 503) {
        await refreshUser();
        setIsEditing(false);
        setFeedback({ variant: "warning", title: "Saved, but email not sent", text: error.message });
      } else if (error.status === 409) {
        setFieldErrors({ email: error.message || "This email address is already in use." });
      } else {
        setFeedback({ variant: "error", title: "Couldn’t save your changes", text: error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleResendPending() {
    if (pendingBusy) return;
    setPendingBusy("resend");
    setFeedback(null);
    try {
      const result = await resendMyPendingEmailConfirmation();
      toast.success(result.message || "Confirmation sent");
    } catch (error) {
      setFeedback({ variant: "error", title: "Couldn’t resend", text: error.message });
    } finally {
      setPendingBusy("");
    }
  }

  async function handleCancelPending() {
    if (pendingBusy) return;
    setPendingBusy("cancel");
    setFeedback(null);
    try {
      const updated = await cancelMyPendingEmailChange();
      applyUser(updated);
      toast.success("Email change cancelled");
    } catch (error) {
      setFeedback({ variant: "error", title: "Couldn’t cancel", text: error.message });
    } finally {
      setPendingBusy("");
    }
  }

  function updatePassword(field) {
    return (event) => {
      setPasswords((current) => ({ ...current, [field]: event.target.value }));
      setPasswordErrors((current) => ({ ...current, [field]: "" }));
      setPasswordFeedback(null);
    };
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (passwordSaving) return;
    const errors = validatePasswordChange(passwords, { requireCurrent: hasPassword });
    setPasswordErrors(errors);
    if (Object.keys(errors).length) return;

    setPasswordSaving(true);
    setPasswordFeedback(null);
    try {
      await changeMyPassword(
        hasPassword
          ? { current_password: passwords.current, new_password: passwords.next }
          : { new_password: passwords.next },
      );
      setPasswords({ current: "", next: "", confirm: "" });
      setShowPasswords({ current: false, next: false, confirm: false });
      setPasswordOpen(false);
      toast.success(
        hasPassword
          ? "Password changed. Other devices have been signed out."
          : "Password set. You can now sign in with Google or with your email and password."
      );
      // Picks up has_password (and keeps the shell in sync) with the new session.
      await refreshUser();
    } catch (error) {
      if (/current password/i.test(error.message || "")) {
        setPasswordErrors({ current: error.message });
      } else {
        setPasswordFeedback({ variant: "error", text: error.message || "Unable to change your password." });
      }
    } finally {
      setPasswordSaving(false);
    }
  }

  function openPasswordDialog() {
    setPasswords({ current: "", next: "", confirm: "" });
    setShowPasswords({ current: false, next: false, confirm: false });
    setPasswordErrors({});
    setPasswordFeedback(null);
    setPasswordOpen(true);
  }

  function closePasswordDialog() {
    if (passwordSaving) return;
    setPasswordOpen(false);
    setPasswords({ current: "", next: "", confirm: "" });
    setPasswordErrors({});
    setPasswordFeedback(null);
  }

  function handleLogout() {
    logoutUser();
    navigate("/login", { replace: true });
  }

  return (
    <UserShell user={user} onLogout={handleLogout} pageTitle="Profile & Settings">
      <div className="ish-flow ish-profile">
        <header className="ish-page-head">
          <h1 className="ds-h1">Profile</h1>
          <p className="ish-page-lead">Your details, password and preferences.</p>
        </header>

        <section className="ish-identity" aria-label="Account summary">
          <Avatar name={isEditing ? nameDraft || fullName : user?.full_name} size="lg" />
          <div className="ish-identity-copy">
            <p className="ish-identity-name">{isEditing ? nameDraft.trim() || fullName : fullName}</p>
            <p className="ish-identity-email">{email}</p>
            <div className="ish-cluster ish-identity-badges">
              {verified !== null && (
                <span className={`ish-status ${verified ? "ish-status--completed" : "ish-status--processing"}`}>
                  {verified ? "Email verified" : "Email not verified"}
                </span>
              )}
              {pendingEmail && <span className="ish-status ish-status--processing">Email change pending</span>}
            </div>
          </div>
          <Button variant="secondary" onClick={beginEditing} className="ish-identity-edit">
            <Pencil size={16} strokeWidth={2} aria-hidden="true" />
            <span>Edit</span>
          </Button>
        </section>

        {feedback && !isEditing && (
          <AuthFeedback variant={feedback.variant} title={feedback.title}>
            <p>{feedback.text}</p>
          </AuthFeedback>
        )}

        <section className="ish-panel" aria-labelledby="ish-details-title">
          <div className="ish-panel-head">
            <h2 id="ish-details-title" className="ish-section-title-sm">
              <UserRound size={18} strokeWidth={1.9} aria-hidden="true" />
              Personal details
            </h2>
          </div>

          <dl className="ish-detail-list">
                <div>
                  <dt>Full name</dt>
                  <dd>{fullName}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{email}</dd>
                </div>
              </dl>

          {pendingEmail && (
            <div className="ish-mt-4">
              <AuthFeedback variant="warning" title="Confirm your new email">
                <p>
                  We sent a link to <strong>{pendingEmail}</strong>. Until you open it, keep signing in with {email}.
                </p>
                <div className="ish-cluster ish-mt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleResendPending}
                    loading={pendingBusy === "resend"}
                    loadingLabel="Sending…"
                    disabled={Boolean(pendingBusy)}
                  >
                    Resend link
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCancelPending}
                    loading={pendingBusy === "cancel"}
                    loadingLabel="Cancelling…"
                    disabled={Boolean(pendingBusy)}
                  >
                    Cancel change
                  </Button>
                </div>
              </AuthFeedback>
            </div>
          )}
        </section>

        <FormDialog
          open={isEditing}
          onClose={cancelEditing}
          busy={saving}
          icon={Pencil}
          title="Edit personal details"
          description="Update your name or email address."
        >
          <form onSubmit={handleSave} noValidate className="ish-stack ish-stack--6" aria-busy={saving}>
                {feedback && (
                  <AuthFeedback variant={feedback.variant} title={feedback.title}>
                    <p>{feedback.text}</p>
                  </AuthFeedback>
                )}
                <div className="ish-profile-fields">
                  <FormField id="ish-profile-full-name" label="Full name" error={fieldErrors.name} errorId="ish-profile-name-error">
                    <input
                      className="ds-input"
                      id="ish-profile-full-name"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      maxLength={100}
                      value={nameDraft}
                      disabled={saving}
                      onChange={(event) => {
                        setNameDraft(event.target.value);
                        setFieldErrors((current) => ({ ...current, name: "" }));
                      }}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? "ish-profile-name-error" : undefined}
                    />
                  </FormField>

                  <FormField
                    id="ish-profile-email"
                    label="Email address"
                    helperText="A new email must be confirmed before it replaces your current one."
                    error={fieldErrors.email}
                    errorId="ish-profile-email-error"
                  >
                    <input
                      className="ds-input"
                      id="ish-profile-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={254}
                      value={emailDraft}
                      disabled={saving}
                      onChange={(event) => {
                        setEmailDraft(event.target.value);
                        setFieldErrors((current) => ({ ...current, email: "" }));
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? "ish-profile-email-error" : undefined}
                    />
                  </FormField>
                </div>

                <div className="ish-dialog-actions">
                  <Button variant="secondary" onClick={cancelEditing} disabled={saving}>
                    Cancel
                  </Button>
                  <Button variant="primary" type="submit" loading={saving} loadingLabel="Saving…">
                    Save changes
                  </Button>
                </div>
              </form>
        </FormDialog>

        <section className="ish-panel ish-password-panel" aria-labelledby="ish-password-title">
          <div className="ish-panel-head">
            <h2 id="ish-password-title" className="ish-section-title-sm">
              <Lock size={18} strokeWidth={1.9} aria-hidden="true" />
              Password
            </h2>
          </div>

          <p className="ish-password-status">
            {hasPassword
              ? "You can sign in with your email and password."
              : "You haven’t set an ISHARA password yet — you sign in with Google."}
          </p>

          <div className="ish-password-actions">
            <Button variant="secondary" onClick={openPasswordDialog}>
              <KeyRound size={16} strokeWidth={2} aria-hidden="true" />
              <span>{hasPassword ? "Change password" : "Set a password"}</span>
            </Button>
            <p className="ish-muted-line">
              {hasPassword ? "Forgot it?" : "Prefer email?"}{" "}
              <Link to="/forgot-password" className="ish-inline-link">
                {hasPassword ? "Reset by email" : "Get a set-password link"}
              </Link>
            </p>
          </div>
        </section>

        <FormDialog
          open={passwordOpen}
          onClose={closePasswordDialog}
          busy={passwordSaving}
          icon={KeyRound}
          title={hasPassword ? "Change password" : "Set an ISHARA password"}
          description={
            hasPassword
              ? "Enter your current password, then choose a new one. Other devices will be signed out."
              : "You sign in with Google and haven’t set an ISHARA password yet. Set one to also sign in with your email and password — Google sign-in keeps working."
          }
        >
          <form className="ish-stack ish-password-form" onSubmit={handlePasswordSubmit} noValidate aria-busy={passwordSaving}>
            {passwordFeedback?.variant === "error" && (
              <AuthFeedback variant="error">
                <p>{passwordFeedback.text}</p>
              </AuthFeedback>
            )}
            {!hasPassword && (
              <p className="ish-password-account">
                Account: <strong>{email}</strong>
              </p>
            )}
            {hasPassword && (
              <PasswordField
                id="ish-current-password"
                name="current_password"
                label="Current password"
                autoComplete="current-password"
                value={passwords.current}
                onChange={updatePassword("current")}
                showPassword={showPasswords.current}
                onToggleVisibility={() => setShowPasswords((s) => ({ ...s, current: !s.current }))}
                disabled={passwordSaving}
                error={passwordErrors.current}
                errorId="ish-current-password-error"
              />
            )}
            <PasswordField
              id="ish-new-password"
              name="new_password"
              label="New password"
              value={passwords.next}
              onChange={updatePassword("next")}
              showPassword={showPasswords.next}
              onToggleVisibility={() => setShowPasswords((s) => ({ ...s, next: !s.next }))}
              disabled={passwordSaving}
              error={passwordErrors.next}
              errorId="ish-new-password-error"
              policy
            />
            <PasswordField
              id="ish-confirm-password"
              name="confirm_password"
              label="Confirm new password"
              value={passwords.confirm}
              onChange={updatePassword("confirm")}
              showPassword={showPasswords.confirm}
              onToggleVisibility={() => setShowPasswords((s) => ({ ...s, confirm: !s.confirm }))}
              disabled={passwordSaving}
              error={passwordErrors.confirm}
              errorId="ish-confirm-password-error"
            />
            {hasPassword && (
              <p className="ish-muted-line">
                Don’t know your current password?{" "}
                <Link to="/forgot-password" className="ish-inline-link">
                  Reset it by email instead
                </Link>
              </p>
            )}
            <div className="ish-dialog-actions">
              <Button variant="secondary" onClick={closePasswordDialog} disabled={passwordSaving}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                loading={passwordSaving}
                loadingLabel={hasPassword ? "Updating…" : "Saving…"}
              >
                {hasPassword ? "Update password" : "Set password"}
              </Button>
            </div>
          </form>
        </FormDialog>

        <section className="ish-panel" aria-labelledby="ish-prefs-title">
          <div className="ish-panel-head">
            <h2 id="ish-prefs-title" className="ish-section-title-sm">
              <SlidersHorizontal size={18} strokeWidth={1.9} aria-hidden="true" />
              Preferences
            </h2>
          </div>
          <div className="ish-pref-list">
            {[
              { key: "largerText", title: "Larger text", text: "Bigger text across your workspace." },
              { key: "reduceMotion", title: "Reduce motion", text: "Calmer, still transitions." },
            ].map((pref) => (
              <div key={pref.key} className="ish-pref-row">
                <div>
                  <p className="ish-pref-title">{pref.title}</p>
                  <p className="ish-pref-text">{pref.text}</p>
                </div>
                <button
                  type="button"
                  className={`ds-switch ${userPrefs[pref.key] ? "is-on" : ""}`.trim()}
                  onClick={() => handleToggleUserPref(pref.key)}
                  role="switch"
                  aria-checked={userPrefs[pref.key]}
                  aria-label={pref.title}
                >
                  <span className="ds-switch-track" aria-hidden="true">
                    <span className="ds-switch-thumb" />
                  </span>
                  <span>{userPrefs[pref.key] ? "On" : "Off"}</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="ish-panel ish-panel--quiet" aria-labelledby="ish-session-title">
          <div className="ish-pref-row">
            <div>
              <h2 id="ish-session-title" className="ish-pref-title">
                Sign out
              </h2>
              <p className="ish-pref-text">End your session on this device.</p>
            </div>
            <Button variant="danger-outline" size="sm" onClick={() => setConfirmSignOut(true)}>
              <LogOut size={16} strokeWidth={2} aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmSignOut}
        tone="primary"
        title="Sign out of ISHARA AI?"
        description="You’ll need to sign in again to use your workspace."
        confirmLabel="Sign out"
        onConfirm={handleLogout}
        onCancel={() => setConfirmSignOut(false)}
      />
    </UserShell>
  );
}
