// Preloads the code for the page the visitor opened, so it is ready when the
// splash screen fades out. Specifiers match the lazy() imports in App.jsx,
// so the bundler reuses the same chunk.
const ROUTES = [
  [/^\/$/, () => import("../pages/Landing")],
  [/^\/login\/?$/, () => import("../pages/Login")],
  [/^\/signup\/?$/, () => import("../pages/Signup")],
  [/^\/verify-email\/?$/, () => import("../pages/VerifyEmail")],
  [/^\/forgot-password\/?$/, () => import("../pages/ForgotPassword")],
  [/^\/reset-password\/?$/, () => import("../pages/ResetPassword")],
  [/^\/dashboard\/?$/, () => import("../pages/Dashboard")],
  [/^\/dashboard\/live-camera\/?$/, () => import("../pages/LiveCamera")],
  [/^\/dashboard\/upload-video\/?$/, () => import("../pages/UploadVideo")],
  [/^\/dashboard\/translation-history\/?$/, () => import("../pages/TranslationHistory")],
  [/^\/dashboard\/profile-settings\/?$/, () => import("../pages/UserProfileSettings")],
  [/^\/admin(\/.*)?$/, () => import("../components/admin/AdminLayout")],
];

export function preloadRoute(pathname) {
  const match = ROUTES.find(([pattern]) => pattern.test(pathname));
  return match ? match[1]() : import("../pages/NotFound");
}
