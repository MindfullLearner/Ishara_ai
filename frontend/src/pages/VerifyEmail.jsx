import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import AuthFeedback from "../components/AuthFeedback";
import AuthLayout from "../components/AuthLayout";
import PrimaryButton from "../components/PrimaryButton";
import { CheckCircle2, MailCheck, XCircle } from "lucide-react";
import Spinner from "../components/ds/Spinner";
import { ISHARA_EASE, usePrefersReducedMotion } from "../components/ds/MotionPrimitives";
import { verifyEmail } from "../api/auth";

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";

  useEffect(() => {
    document.title = "Verify email — ISHARA AI";
  }, []);

  return <VerifyEmailStatus key={token} token={token} />;
}

function VerifyEmailStatus({ token }) {
  const reduced = usePrefersReducedMotion();
  const handledToken = useRef("");
  const mounted = useRef(false);
  const [result, setResult] = useState(() =>
    token
      ? { status: "loading", message: "" }
      : {
          status: "error",
          message: "This verification link is missing its token or has expired.",
        }
  );

  useEffect(() => {
    mounted.current = true;

    if (!token) {
      return () => {
        mounted.current = false;
      };
    }

    if (handledToken.current !== token) {
      handledToken.current = token;
      const requestedToken = token;
      verifyEmail(token)
        .then((response) => {
          if (mounted.current && handledToken.current === requestedToken) {
            setResult({
              status: "success",
              message:
                response.message || "Your email has been verified successfully.",
            });
          }
        })
        .catch((error) => {
          if (mounted.current && handledToken.current === requestedToken) {
            setResult({
              status: "error",
              message:
                error.message || "This verification link is invalid or expired.",
            });
          }
        });
    }

    return () => {
      mounted.current = false;
    };
  }, [token]);

  const isLoading = result.status === "loading";
  const isSuccess = result.status === "success";

  return (
    <AuthLayout>
      <motion.div
        className="ds-auth-card ish-auth-card ish-simple-auth-card ish-stack ish-stack--6"
        aria-live="polite"
        style={{ animation: "none" }}
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.34, ease: ISHARA_EASE }}
      >
        <header className="ds-auth-heading ish-mb-0">
          <span
            className={`ish-auth-icon-badge ${isSuccess ? "ish-auth-icon-badge--success" : !isLoading ? "ish-auth-icon-badge--error" : ""}`.trim()}
            aria-hidden="true"
          >
            {isLoading ? (
              <MailCheck size={24} strokeWidth={1.9} />
            ) : isSuccess ? (
              <CheckCircle2 size={24} strokeWidth={1.9} />
            ) : (
              <XCircle size={24} strokeWidth={1.9} />
            )}
          </span>
          <h1 className="ds-h2">
            {isLoading
              ? "Verify your email"
              : isSuccess
                ? "Email verified"
                : "Verification unsuccessful"}
          </h1>
          <p className="ds-body">
            {isLoading
              ? "We’re confirming your email address."
              : isSuccess
                ? "Your account is ready. You can now sign in."
                : "We couldn’t confirm this verification link."}
          </p>
        </header>

        {isLoading ? (
          <div role="status" className="ish-auth-status">
            <Spinner size="md" />
            <span>Verifying your email…</span>
          </div>
        ) : (
          <>
            <AuthFeedback variant={isSuccess ? "success" : "error"}>
              <p>{result.message}</p>
            </AuthFeedback>
            <PrimaryButton to="/login" fullWidth size="lg">
              Return to sign in
            </PrimaryButton>
          </>
        )}
      </motion.div>
    </AuthLayout>
  );
}
