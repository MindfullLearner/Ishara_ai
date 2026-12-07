import { useRef } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowLeft, Hand, Languages, PersonStanding, ScanFace } from "lucide-react";
import HandTrace from "./ds/HandTrace";
import IsharaConversation from "./brand/IsharaConversation";
import Logo from "./ds/Logo";
import { ISHARA_CINEMATIC_EASE, usePrefersReducedMotion } from "./ds/MotionPrimitives";
import FluidCanvas from "./fx/FluidCanvas";
import { brandGlowPreset } from "./fx/fluidPresets";

const FLOW = [
  { icon: Hand, title: "Sign in PSL", text: "Live camera or video upload" },
  { icon: ScanFace, title: "Recognition", text: "Landmarks + PSL model" },
  { icon: Languages, title: "Translate", text: "English + Urdu text" },
  { icon: PersonStanding, title: "PSL Avatar", text: "Signs replies back", soon: true },
];

export default function AuthLayout({
  children,
  pageClassName = "",
  layoutClassName = "",
  mainClassName = "",
}) {
  const reduced = usePrefersReducedMotion();
  const brandRef = useRef(null);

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
            initial={reduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.5, ease: ISHARA_CINEMATIC_EASE }}
          >
            {children}
          </motion.section>
        </main>

        <footer className="ish-auth-footer">
          <span>© 2026 ISHARA AI</span>
          <span aria-hidden="true">·</span>
          <span>Pakistan Sign Language platform</span>
        </footer>
      </div>

      <aside ref={brandRef} className="ish-auth-brand ds-on-dark" aria-label="About ISHARA AI">
        {!reduced && (
          <FluidCanvas
            className="ish-fluid--passive ish-auth-fluid"
            options={brandGlowPreset()}
            eventTargetRef={brandRef}
          />
        )}
        <div className="ish-auth-brand-trace" aria-hidden="true">
          <HandTrace variant="loop" animated={!reduced} />
        </div>

        <div className="ish-auth-brand-inner">
          <IsharaConversation
            tone="dark"
            size={200}
            stroke={1.3}
            animate={!reduced}
            className="ish-auth-brand-art"
          />
          <span className="ish-pill ish-pill--on-dark">
            <span className="ish-pill-dot" aria-hidden="true" />
            Pakistan Sign Language · AI
          </span>
          <p className="ish-auth-brand-title">
            Communication <span>without barriers.</span>
          </p>
          <p className="ish-auth-brand-lead">
            Sign naturally. ISHARA AI recognises your Pakistan Sign Language and
            turns it into English and Urdu text.
          </p>

          <ol className="ish-auth-flow" aria-label="How ISHARA AI works">
            {FLOW.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li
                  key={step.title}
                  className={step.soon ? "is-upcoming" : undefined}
                  initial={reduced ? false : { opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: reduced ? 0.01 : 0.5,
                    delay: reduced ? 0 : 0.2 + index * 0.08,
                    ease: ISHARA_CINEMATIC_EASE,
                  }}
                >
                  <span className="ish-auth-flow-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.9} />
                  </span>
                  <span className="ish-auth-flow-copy">
                    <strong>
                      {step.title}
                      {step.soon && <em>Soon</em>}
                    </strong>
                    <span>{step.text}</span>
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </div>
      </aside>
    </div>
  );
}
