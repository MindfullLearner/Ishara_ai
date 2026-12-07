import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Eye,
  Keyboard,
  Lock,
  Menu,
  MonitorSmartphone,
  ShieldCheck,
  Upload,
  Video,
} from "lucide-react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import BottomSheet from "../components/ds/BottomSheet";
import Button from "../components/ds/Button";
import Logo from "../components/ds/Logo";
import Reveal from "../components/ds/Reveal";
import {
  ISHARA_CINEMATIC_EASE,
  MagneticHover,
  NavActiveIndicator,
  usePrefersReducedMotion,
} from "../components/ds/MotionPrimitives";
import HandConstellation from "../components/brand/HandConstellation";
import SigningDemo from "../components/landing/SigningDemo";

const NAV_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "get-started", label: "Get started" },
  { id: "accessibility", label: "Accessibility" },
];

const HERO_FLOW = [
  { label: "Ask" },
  { label: "Check" },
  { label: "Understand", status: "In development" },
  { label: "Answer in PSL", status: "Coming soon" },
];

const START_OPTIONS = [
  {
    key: "camera",
    icon: Video,
    title: "Ask with your camera",
    text: "Sign in front of your webcam with guides on screen, then watch the recording back before you send it.",
    points: ["Live framing guides for hands and upper body", "Feedback on light, framing and visibility", "Watch it back before sending"],
    cta: { label: "Start with the camera", to: "/signup", variant: "yellow" },
  },
  {
    key: "upload",
    icon: Upload,
    title: "Upload a recording",
    text: "Already have a clip of your question? Upload it, make sure it plays properly, then send it on.",
    points: ["MP4 · WebM · MOV", "Up to 100 MB, 1.5–60 seconds", "Playback check first"],
    cta: { label: "Sign in to upload", to: "/login", variant: "primary" },
  },
];

const QUALITIES = [
  {
    icon: Eye,
    title: "Easy to read",
    text: "High-contrast text, generous spacing and large touch targets on every screen size.",
  },
  {
    icon: Keyboard,
    title: "Keyboard and screen reader support",
    text: "Visible focus, a logical tab order and status updates that assistive technology can announce.",
  },
  {
    icon: MonitorSmartphone,
    title: "Phone or desktop",
    text: "Every page adapts from a phone to a large monitor, with the same features on both.",
  },
  {
    icon: ShieldCheck,
    title: "Clear about what is ready",
    text: "Your recordings stay in your account. Anything still in development is labelled, so you always know what works today.",
  },
];

const COMMITMENTS = [
  "PSL first",
  "No sound needed",
  "Phone or desktop",
  "Private by default",
  "Keyboard friendly",
  "Visible focus everywhere",
  "Reduced-motion aware",
];

export default function Landing() {
  const heroRef = useRef(null);
  /* Botanical look ("look C"): light hero and light footer throughout. */
  const lightHero = true;
  const lightFooter = true;
  const reduced = usePrefersReducedMotion();
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { scrollY, scrollYProgress } = useScroll();
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroCopyY = useTransform(heroScrollProgress, [0, 1], [0, -60]);
  const heroVisualY = useTransform(heroScrollProgress, [0, 1], [0, 80]);
  const heroWordX = useTransform(heroScrollProgress, [0, 1], ["0%", "-12%"]);

  const updateScrollState = useCallback(() => {
    const heroHeight = heroRef.current?.offsetHeight || 560;
    const pastHero = window.scrollY > Math.max(heroHeight - 88, 280);
    setIsScrolled((prev) => (prev === pastHero ? prev : pastHero));

    const anchorY = window.innerHeight * 0.36;
    let current = "";
    for (const item of NAV_SECTIONS) {
      const el = document.getElementById(item.id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= anchorY && rect.bottom > 96) current = item.id;
    }
    setActiveSection((prev) => (prev === current ? prev : current));
  }, []);

  useMotionValueEvent(scrollY, "change", updateScrollState);

  useEffect(() => {
    document.title = "ISHARA AI — Learn it your way, in Pakistan Sign Language";
    updateScrollState();

    const hash = window.location.hash.replace("#", "");
    if (hash) {
      const target = document.getElementById(hash);
      if (target) {
        requestAnimationFrame(() => {
          target.scrollIntoView({ behavior: "auto", block: "start" });
          updateScrollState();
        });
      }
    }

    window.addEventListener("resize", updateScrollState, { passive: true });
    return () => window.removeEventListener("resize", updateScrollState);
  }, [updateScrollState]);

  const scrollToSection = useCallback(
    (sectionId) => {
      setMobileMenuOpen(false);
      if (sectionId === "hero-panel") {
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        return;
      }
      const target = document.getElementById(sectionId);
      if (!target) return;
      const headerEl = document.querySelector(".ds-landing-header");
      const headerOffset = headerEl ? headerEl.getBoundingClientRect().height : 72;
      const targetTop = target.getBoundingClientRect().top + window.pageYOffset;
      window.scrollTo({
        top: Math.max(0, targetTop - headerOffset + 1),
        behavior: reduced ? "auto" : "smooth",
      });
    },
    [reduced]
  );

  function handleNavClick(event, sectionId) {
    event.preventDefault();
    scrollToSection(sectionId);
  }

  function goToHowItWorks() {
    scrollToSection("how-it-works");
    document.getElementById("how-it-works-title")?.focus({ preventScroll: true });
  }

  const heroIn = (delay, y = 22) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.8, delay, ease: ISHARA_CINEMATIC_EASE },
        };

  return (
    <div className={`ds-landing ds-landing-page lx-page lx-look-c`}>
      <a className="ds-skip-link" href="#landing-main">
        Skip to main content
      </a>

      <header className={`ds-landing-header ${isScrolled || lightHero ? "is-scrolled" : "ds-on-dark"}`.trim()}>
        <div className="ds-landing-header-inner">
          <a
            href="#hero-panel"
            onClick={(event) => handleNavClick(event, "hero-panel")}
            className="ds-landing-logo-anchor"
            aria-label="ISHARA AI home"
          >
            <Logo surface={isScrolled || lightHero ? "light" : "dark"} />
          </a>

          <nav className="ds-landing-nav-desktop" aria-label="Landing navigation">
            {NAV_SECTIONS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={isActive ? "is-active" : undefined}
                  aria-current={isActive ? "true" : undefined}
                  onClick={(event) => handleNavClick(event, item.id)}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <NavActiveIndicator layoutId="landing-nav-active" className="ds-nav-active-pill" />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="ds-landing-header-actions">
            <Button variant={isScrolled || lightHero ? "tertiary" : "on-dark-tertiary"} size="sm" to="/login">
              Sign in
            </Button>
            <Button variant={isScrolled || lightHero ? "primary" : "yellow"} size="sm" to="/signup">
              Create account
            </Button>
          </div>

          <button
            type="button"
            className={`ds-icon-btn ${isScrolled || lightHero ? "" : "ds-icon-btn--on-dark"} ds-landing-menu-btn`.trim()}
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-haspopup="dialog"
          >
            <Menu size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <motion.div
          className="ds-landing-scroll-progress"
          aria-hidden="true"
          style={reduced ? { scaleX: 0 } : { scaleX: scrollYProgress }}
        />
      </header>

      <main id="landing-main" className="ds-landing-main" tabIndex={-1}>
        {/* ============ HERO ============ */}
        <section
          id="hero-panel"
          ref={heroRef}
          className={`lx-hero ${lightHero ? "" : "ds-on-dark"}`.trim()}
          aria-labelledby="hero-title"
        >
          <motion.p
            className="lx-hero-word"
            aria-hidden="true"
            style={reduced ? undefined : { x: heroWordX }}
          >
            ISHARA
          </motion.p>

          <div className="lx-shell lx-hero-grid">
            <motion.div className="lx-hero-copy" style={reduced ? undefined : { y: heroCopyY }}>
              <motion.a
                href="#how-it-works"
                className="lx-pill"
                aria-label="Everyday learning in Pakistan Sign Language: see how it works"
                onClick={(event) => {
                  event.preventDefault();
                  goToHowItWorks();
                }}
                {...heroIn(0.05, 12)}
              >
                <span className="lx-live-dot" aria-hidden="true" />
                Everyday learning in Pakistan Sign Language
              </motion.a>

              <motion.h1 id="hero-title" className="lx-hero-title" {...heroIn(0.14)}>
                <span className="lx-hero-title-line">
                  Learn it <br />
                  your way.
                </span>{" "}
                <em className="lx-hero-title-accent">
                  Understand <br />
                  through sign.
                </em>
              </motion.h1>

              <motion.p className="lx-hero-lead" {...heroIn(0.26)}>
                Explore everyday topics, ask questions in Pakistan Sign Language, and access practical
                guidance designed around the way you learn.
              </motion.p>

              <motion.div className="lx-hero-ctas" {...heroIn(0.36)}>
                <MagneticHover strength={0.18} radius={90}>
                  <Button variant={lightHero ? "primary" : "yellow"} size="hero" to="/signup">
                    <span>Create account</span>
                    <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                  </Button>
                </MagneticHover>
                <Button variant={lightHero ? "secondary" : "on-dark-secondary"} size="hero" onClick={goToHowItWorks}>
                  See how it works
                </Button>
              </motion.div>

              <motion.ol className="lx-hero-flow" aria-label="The ISHARA AI flow" {...heroIn(0.46)}>
                {HERO_FLOW.map((item, index) => (
                  <li key={item.label} className={item.status ? "is-upcoming" : undefined}>
                    <span className="lx-hero-flow-index">0{index + 1}</span>
                    {item.label}
                    {item.status && <span className="lx-soon">{item.status}</span>}
                  </li>
                ))}
              </motion.ol>
            </motion.div>

            <motion.div
              className="lx-hero-visual"
              style={reduced ? undefined : { y: heroVisualY }}
              {...(reduced
                ? {}
                : {
                    initial: { opacity: 0, scale: 0.94 },
                    animate: { opacity: 1, scale: 1 },
                    transition: { duration: 1.1, delay: 0.2, ease: ISHARA_CINEMATIC_EASE },
                  })}
            >
              <p className="lx-hero-urdu" lang="ur" dir="rtl" aria-hidden="true">
                اشارہ
              </p>
              <div className="lx-hero-orbit" aria-hidden="true" />
              <HandConstellation className="lx-hero-hand" showLabel pointerTargetRef={heroRef} />
              <p className="lx-hero-caption">
                <span lang="ur">اشارہ</span> <em>ishārā</em> — Urdu for “sign” or “gesture”
              </p>
            </motion.div>
          </div>

          <div className="lx-shell lx-hero-bottom">
            <button type="button" className="lx-scroll-cue" onClick={goToHowItWorks}>
              <span className="lx-scroll-cue-line" aria-hidden="true">
                <ArrowDown size={14} strokeWidth={2} />
              </span>
              Scroll to see how it works
            </button>
          </div>
        </section>

        {/* ============ HOW IT WORKS (scroll-driven) ============ */}
        <SigningDemo />

        {/* ============ GET STARTED ============ */}
        <section id="get-started" className="lx-section lx-start" aria-labelledby="get-started-title">
          <div className="lx-shell">
            <Reveal className="lx-section-head lx-section-head--split">
              <div>
                <span className="lx-eyebrow">Get started</span>
                <h2 id="get-started-title" className="lx-title">
                  Ask the way that <em>suits you</em>
                </h2>
              </div>
              <p className="lx-lead">
                Sign live in your browser, or upload a clip you recorded earlier. Either way, you see
                your recording before anything is sent.
              </p>
            </Reveal>

            <div className="lx-start-grid">
              {START_OPTIONS.map((option, index) => {
                const Icon = option.icon;
                const isCamera = option.key === "camera";
                return (
                  <Reveal
                    as="article"
                    key={option.key}
                    delay={index * 0.1}
                    className={`lx-start-card lx-start-card--${option.key} ${isCamera ? "ds-on-dark" : ""}`.trim()}
                  >
                    <span className="lx-start-num" aria-hidden="true">
                      0{index + 1}
                    </span>
                    {isCamera && (
                      <HandConstellation
                        className="lx-start-hand"
                        sequence={START_HAND_SEQUENCE}
                        hold={2200}
                        interactive={false}
                        drawIn={false}
                      />
                    )}
                    <div className="lx-start-body">
                      <span className="lx-icon-chip" aria-hidden="true">
                        <Icon size={20} strokeWidth={1.9} />
                      </span>
                      <h3 className="lx-start-title">{option.title}</h3>
                      <p className="lx-start-text">{option.text}</p>
                      <ul className="lx-check-list">
                        {option.points.map((point) => (
                          <li key={point}>
                            <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                            {point}
                          </li>
                        ))}
                      </ul>
                      <Button variant={option.cta.variant} size="lg" to={option.cta.to}>
                        <span>{option.cta.label}</span>
                        <ArrowRight size={17} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                      </Button>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* ============ ACCESSIBILITY ============ */}
        <section id="accessibility" className="lx-section lx-access" aria-labelledby="accessibility-title">
          <div className="lx-shell lx-access-grid">
            <Reveal className="lx-access-intro">
              <span className="lx-eyebrow">Accessibility</span>
              <h2 id="accessibility-title" className="lx-title">
                Made for Deaf and <em>hard-of-hearing</em> users
              </h2>
              <p className="lx-access-statement">
                Nothing depends on sound. Every step is <em>shown</em>, never only heard.
              </p>
              <p className="lx-lead">
                ISHARA is designed around Pakistan Sign Language and visual information. Instructions,
                progress and results always appear on screen, and you move through each page at your
                own pace.
              </p>
            </Reveal>

            <ol className="lx-access-list">
              {QUALITIES.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Reveal as="li" key={item.title} delay={index * 0.06} className="lx-access-row">
                    <span className="lx-access-num" aria-hidden="true">
                      0{index + 1}
                    </span>
                    <div>
                      <h3 className="lx-access-title">
                        <Icon size={18} strokeWidth={2} aria-hidden="true" />
                        {item.title}
                      </h3>
                      <p className="lx-access-text">{item.text}</p>
                    </div>
                  </Reveal>
                );
              })}
            </ol>
          </div>

          <div className={`lx-marquee ${reduced ? "is-static" : ""}`.trim()}>
            <ul className="lx-marquee-track" aria-label="Our accessibility commitments">
              {COMMITMENTS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {!reduced && (
              <ul className="lx-marquee-track" aria-hidden="true">
                {COMMITMENTS.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* ============ CLOSING CTA ============ */}
        <section className="lx-closing" aria-labelledby="closing-title">
          <div className="lx-shell lx-closing-inner">
            <Reveal>
              <span className="lx-pill lx-pill--on-live">
                <Lock size={14} strokeWidth={2} aria-hidden="true" />
                Private by default
              </span>
              <h2 id="closing-title" className="lx-closing-title">
                Ask in PSL.
              </h2>
              <p className="lx-closing-lead">
                Create an account to start asking your questions in PSL. Your recordings and results
                are kept in a private history in your account.
              </p>
              <div className="lx-closing-ctas">
                <Button variant="primary" size="lg" to="/signup" className="lx-btn-ink">
                  <span>Create account</span>
                  <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                </Button>
                <Button variant="on-dark-secondary" size="lg" to="/login" className="lx-btn-outline-light">
                  Sign in
                </Button>
              </div>
            </Reveal>
            <HandConstellation className="lx-closing-hand" pose="open" interactive={false} tone="live" />
          </div>
        </section>
      </main>

      <footer className={`lx-footer ${lightFooter ? "" : "ds-on-dark"}`.trim()}>
        <div className="lx-shell">
          <div className="lx-footer-top">
            <div className="lx-footer-brand">
              <Logo surface={lightFooter ? "light" : "dark"} />
              <p>Everyday learning and guidance in Pakistan Sign Language.</p>
            </div>
            <nav className="lx-footer-links" aria-label="Footer navigation">
              <Link to="/login">Sign in</Link>
              <Link to="/signup">Create account</Link>
              <Link to="/forgot-password">Forgot password</Link>
            </nav>
          </div>
          <p className="lx-footer-word" aria-hidden="true">
            ISHARA<span>.ai</span>
          </p>
          <div className="lx-footer-bottom">
            <p>© 2026 ISHARA AI</p>
            <p lang="ur" dir="rtl" className="lx-footer-urdu">
              اشارہ
            </p>
          </div>
        </div>
      </footer>


      <BottomSheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="ISHARA AI"
        ariaLabel="Landing navigation menu"
      >
        <div className="ish-stack ish-stack--2">
          {NAV_SECTIONS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="ds-menu-item"
              onClick={(event) => handleNavClick(event, item.id)}
            >
              {item.label}
            </a>
          ))}
          <hr className="ish-divider" />
          <Button variant="primary" fullWidth to="/signup" onClick={() => setMobileMenuOpen(false)}>
            Create account
          </Button>
          <Button variant="secondary" fullWidth to="/login" onClick={() => setMobileMenuOpen(false)}>
            Sign in
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}

const START_HAND_SEQUENCE = ["point", "two", "open"];
