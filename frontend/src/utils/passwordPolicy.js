// The same five rules the backend enforces (backend/schemas.py PASSWORD_RULES).
export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (v) => v.length >= 8 },
  { id: "upper", label: "One uppercase letter (A-Z)", test: (v) => /[A-Z]/.test(v) },
  { id: "lower", label: "One lowercase letter (a-z)", test: (v) => /[a-z]/.test(v) },
  { id: "number", label: "One number (0-9)", test: (v) => /[0-9]/.test(v) },
  { id: "special", label: "One special character (e.g. ! @ # $ %)", test: (v) => /[^A-Za-z0-9\s]/.test(v) },
];

export const PASSWORD_MAX_LENGTH = 128;

export function unmetPasswordRules(value = "") {
  return PASSWORD_RULES.filter((rule) => !rule.test(value));
}

/** Validation message for a new password, or "" when it passes. */
export function passwordError(value = "") {
  if (!value) return "Enter a password.";
  if (value.length > PASSWORD_MAX_LENGTH) return `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  const missing = unmetPasswordRules(value);
  if (!missing.length) return "";
  return `Your password still needs: ${missing.map((rule) => rule.label.toLowerCase()).join(", ")}.`;
}

/**
 * Strength from 0 (empty) to 4 (strong). All five rules are required; length
 * beyond the minimum and character variety push a valid password higher.
 */
export function passwordStrength(value = "") {
  if (!value) return { score: 0, label: "" };
  const met = PASSWORD_RULES.length - unmetPasswordRules(value).length;
  if (met < PASSWORD_RULES.length) {
    return { score: met <= 2 ? 1 : 2, label: met <= 2 ? "Weak" : "Fair" };
  }
  const longEnough = value.length >= 12;
  const veryLong = value.length >= 16;
  const repeated = /(.)\1{2,}/.test(value);
  if ((veryLong || (longEnough && /[^A-Za-z0-9\s].*[^A-Za-z0-9\s]/.test(value))) && !repeated) {
    return { score: 4, label: "Strong" };
  }
  return { score: 3, label: "Good" };
}
