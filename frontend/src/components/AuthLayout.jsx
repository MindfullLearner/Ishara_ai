import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import Logo from "./ds/Logo";
import IsharaConversation from "./brand/IsharaConversation";
import { ISHARA_CINEMATIC_EASE, usePrefersReducedMotion } from "./ds/MotionPrimitives";

/**
 * Shared frame for the authentication screens.
 * Left: the form, centred in its column. Right (≥1024px): a framed green
 * stage with the approved ISHARA illustration and a short brand message,
 * echoing the hero card of the landing page.
 */
export default function AuthLayout({
  children,
  pageClassName = "",
  layoutClassName = "",
  mainClassName = "",
}) {
  const reduced = usePrefersReducedMotion();

  return (
    <div className={`ish-auth ${pageClassName} ${layoutClassName}`.trim()}>
      <div className="ish-auth-main">
        <header className="ish-auth-topbar">
          <Logo to="/" surface="light" ariaLabel="ISHARA AI home" />
          <Link to="/" className="ish-auth-back">
            <ArrowLeft size={16} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
            <span>Home</span>
          </Link>
        </header>

        <main className="ish-auth-content">
          <motion.section
            className={`ds-auth-form-pane ish-auth-panel ${mainClassName}`.trim()}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.45, ease: ISHARA_CINEMATIC_EASE }}
          >
            {children}
          </motion.section>
        </main>

        <footer className="ish-auth-footer">
          <span>© 2026 ISHARA AI</span>
          <span aria-hidden="true">·</span>
          <span>Pakistan Sign Language</span>
        </footer>
      </div>

      <aside className="ish-auth-brand" aria-label="About ISHARA AI">
        <figure className="ish-auth-stage">
          <span className="ish-auth-stage-orbit" aria-hidden="true" />
          <IsharaConversation
            tone="dark"
            size={320}
            stroke={1.5}
            animate={!reduced}
            title="Two people in conversation in sign language"
            className="ish-auth-stage-art"
          />
          <figcaption className="ish-auth-stage-caption">
            <span lang="ur">اشارہ</span> <em>ishārā</em> — Urdu for “sign” or “gesture”
          </figcaption>
        </figure>

        <div className="ish-auth-message">
          <span className="ish-auth-eyebrow">
            <span className="ish-auth-eyebrow-dot" aria-hidden="true" />
            Pakistan Sign Language
          </span>
          <p className="ish-auth-message-title">
            Ask in sign. <em>Learn in sign.</em>
          </p>
          <p className="ish-auth-message-text">
            Sign your question to the camera, and ISHARA guides you through the
            answer with a signing avatar, in the language you think in.
          </p>
        </div>
      </aside>
    </div>
  );
}
