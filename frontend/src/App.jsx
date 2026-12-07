import { Suspense, cloneElement, lazy, useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { MotionConfig } from "motion/react";

const Landing = lazy(() => import("./pages/Landing"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Signup = lazy(() => import("./pages/Signup"));
const Login = lazy(() => import("./pages/Login"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const LiveCamera = lazy(() => import("./pages/LiveCamera"));
const UploadVideo = lazy(() => import("./pages/UploadVideo"));
const TranslationHistory = lazy(() => import("./pages/TranslationHistory"));
const UserProfileSettings = lazy(() => import("./pages/UserProfileSettings"));
const AdminLayout = lazy(() => import("./components/admin/AdminLayout"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
const AddUser = lazy(() => import("./pages/admin/AddUser"));
const EditUser = lazy(() => import("./pages/admin/EditUser"));
const PSLDictionary = lazy(() => import("./pages/admin/PSLDictionary"));
const AddPSLSign = lazy(() => import("./pages/admin/AddPSLSign"));
const EditPSLSign = lazy(() => import("./pages/admin/EditPSLSign"));
const KnowledgeBase = lazy(() => import("./pages/admin/KnowledgeBase"));
const AddArticle = lazy(() => import("./pages/admin/AddArticle"));
const EditArticle = lazy(() => import("./pages/admin/EditArticle"));
const SystemLogs = lazy(() => import("./pages/admin/SystemLogs"));
const ProcessingActivity = lazy(() => import("./pages/admin/ProcessingActivity"));
const ProfileSettings = lazy(() => import("./pages/admin/ProfileSettings"));
const VideoSubmissions = lazy(() => import("./pages/admin/VideoSubmissions"));
// DEV ONLY: signer motion importer for the greeting avatar (removed from production builds).
const AvatarImporter = import.meta.env.DEV ? lazy(() => import("./avatar/dev/AvatarImporter")) : null;
import { getCurrentUser } from "./api/auth";
import { peekBootSession } from "./api/session";
import SplashScreen from "./components/SplashScreen";
import { ToastProvider } from "./components/ds/Toast";
import AuthFeedback from "./components/AuthFeedback";
import AuthLayout from "./components/AuthLayout";
import PrimaryButton from "./components/PrimaryButton";
import Spinner from "./components/ds/Spinner";
import ErrorBoundary from "./components/ErrorBoundary";
import "./App.css";

const SPLASH_SEEN_KEY = "ishara_splash_seen";

function ProtectedRoute({ children, requiredRole }) {
  // Reuse the session check the splash screen already made on start-up.
  const [bootSession] = useState(peekBootSession);
  const [user, setUser] = useState(bootSession ? bootSession.user : null);
  const [checkingSession, setCheckingSession] = useState(!bootSession);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    if (bootSession) return undefined;
    let active = true;

    async function verifySession() {
      try {
        const currentUser = await getCurrentUser();

        if (active) {
          setUser(currentUser);
        }
      } catch {
        if (active) {
          setSessionError(
            "Unable to verify your session. Check that the backend is running and try again."
          );
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    verifySession();

    return () => {
      active = false;
    };
  }, [bootSession]);

  useEffect(() => {
    function handleSessionExpired() {
      setSessionError("");
      setUser(null);
      setCheckingSession(false);
    }

    window.addEventListener("ishara:session-expired", handleSessionExpired);
    return () => {
      window.removeEventListener("ishara:session-expired", handleSessionExpired);
    };
  }, []);

  if (checkingSession) {
    return (
      <AuthLayout>
        <div
          className="ds-auth-card"
          aria-live="polite"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: "var(--ds-space-4)",
          }}
        >
          <Spinner size="lg" />
          <h2 className="ds-h2">Checking your session</h2>
          <p className="ds-body" style={{ color: "var(--ds-text-secondary)" }}>
            Please wait while we securely load your account.
          </p>
        </div>
      </AuthLayout>
    );
  }

  if (sessionError) {
    return (
      <AuthLayout>
        <div
          className="ds-auth-card"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "var(--ds-space-4)",
          }}
        >
          <h2 className="ds-h2">We couldn’t verify your session</h2>
          <AuthFeedback variant="error">
            <p>{sessionError}</p>
          </AuthFeedback>
          <PrimaryButton fullWidth onClick={() => window.location.reload()}>
            Try again
          </PrimaryButton>
        </div>
      </AuthLayout>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRole && user.role !== requiredRole) {
    return <Navigate to="/dashboard" replace />;
  }

  return cloneElement(children, { user, onUserUpdated: setUser });
}

function AdminRoute({ children }) {
  return <ProtectedRoute requiredRole="admin">{children}</ProtectedRoute>;
}

function App() {
  // The opening splash plays once per browser session; later reloads and
  // deep links go straight to the page.
  const [showSplash, setShowSplash] = useState(() => {
    try {
      return window.sessionStorage.getItem(SPLASH_SEEN_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const handleSplashDone = useCallback(() => {
    try {
      window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
    } catch {
      /* storage unavailable: the splash simply plays again next load */
    }
    setShowSplash(false);
  }, []);
  const [adminReducedMotion, setAdminReducedMotion] = useState(() =>
    typeof document !== "undefined"
      ? document.body.classList.contains("ds-pref-reduce-motion")
      : false
  );

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return undefined;
    }

    const sync = () => {
      setAdminReducedMotion(
        document.body.classList.contains("ds-pref-reduce-motion")
      );
    };
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <ErrorBoundary>
    <MotionConfig reducedMotion={adminReducedMotion ? "always" : "user"}>
      {showSplash && <SplashScreen onDone={handleSplashDone} />}
      <ToastProvider>
      <BrowserRouter>
        <Suspense
          fallback={
            <div
              style={{
                minHeight: "100vh",
                display: "grid",
                placeItems: "center",
              }}
              aria-live="polite"
            >
              <Spinner size="lg" />
            </div>
          }
        >
        <Routes>
        <Route path="/" element={<Landing />} />

        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard/live-camera"
          element={
            <ProtectedRoute>
              <LiveCamera />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard/upload-video"
          element={
            <ProtectedRoute>
              <UploadVideo />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard/translation-history"
          element={
            <ProtectedRoute>
              <TranslationHistory />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard/profile-settings"
          element={
            <ProtectedRoute>
              <UserProfileSettings />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminLayout />
            </AdminRoute>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={<UserManagement />} />
          <Route path="users/add" element={<AddUser />} />
          <Route path="users/edit/:userId" element={<EditUser />} />
          <Route path="psl-dictionary" element={<PSLDictionary />} />
          <Route path="psl-dictionary/add" element={<AddPSLSign />} />
          <Route path="psl-dictionary/edit/:signId" element={<EditPSLSign />} />
          <Route path="knowledge-base" element={<KnowledgeBase />} />
          <Route path="knowledge-base/add" element={<AddArticle />} />
          <Route path="knowledge-base/edit/:articleId" element={<EditArticle />} />
          <Route path="system-logs" element={<SystemLogs />} />
          <Route path="processing-activity" element={<ProcessingActivity />} />
          <Route path="video-submissions" element={<VideoSubmissions />} />
          <Route path="profile-settings" element={<ProfileSettings />} />
        </Route>

        {AvatarImporter && <Route path="/dev/avatar-import" element={<AvatarImporter />} />}

        <Route path="*" element={<NotFound />} />
      </Routes>
        </Suspense>
    </BrowserRouter>
      </ToastProvider>
    </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
