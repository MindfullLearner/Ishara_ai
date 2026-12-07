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

const HERO_FLOW = ["Sign", "Track", "Translate", "Avatar"];

const START_OPTIONS = [
  {
    key: "camera",
    icon: Video,
    title: "Use the live camera",
    text: "Sign in front of your webcam with live framing guides, then review the recording before you submit it.",
    points: ["Unmirrored preview", "Framing guides for hands & upper body", "Review before sending"],
    cta: { label: "Start with the camera", to: "/signup", variant: "yellow" },
  },
  {
    key: "upload",
    icon: Upload,
    title: "Upload a video",
    text: "Already have a recording? Upload an MP4, WebM or AVI clip and check playback before it is processed.",
    points: ["MP4 · WebM · AVI", "Up to 250 MB", "Playback check first"],
    cta: { label: "Sign in to upload", to: "/login", variant: "primary" },
  },
];

const QUALITIES = [
  {
    icon: Eye,
    title: "Clear, readable interface",
    text: "High-contrast text, generous spacing and large touch targets on every screen size.",
  },
  {
    icon: Keyboard,
    title: "Keyboard & screen reader friendly",
    text: "Visible focus states, logical tab order and live status announcements throughout.",
  },
  {
    icon: MonitorSmartphone,
    title: "Works on any device",
    text: "Layouts adapt from phones to large desktop monitors without losing any feature.",
  },
  {
    icon: ShieldCheck,
    title: "Honest and private",
    text: "Your videos stay private to your account, and every status message tells you what is really happening.",
  },
];

const COMMITMENTS = [
  "No sound needed",
  "English & اردو",
  "Works on any device",
  "Private by default",
  "Keyboard friendly",
  "Visible focus everywhere",
  "Reduced-motion aware",
];

const LOOKS = [
  { key: "current", label: "Current" },
  { key: "a", label: "A · Ivory-led" },
  { key: "b", label: "B · Plum-led" },
  { key: "c", label: "C · Botanical" },
];

function readLook() {
  if (typeof window === "undefined") return "current";
  const value = new URLSearchParams(window.location.search).get("look");
  return LOOKS.some((item) => item.key === value) ? value : "current";
}

/** Design-review only: flips the landing between palette variations. */
function LookSwitcher({ look, onChange }) {
  return (
    <div className="lx-look-switcher" role="group" aria-label="Design preview: palette variation">
      <span className="lx-look-switcher-label">Design preview</span>
      {LOOKS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={look === item.key ? "is-active" : undefined}
          aria-pressed={look === item.key}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export default function Landing() {
  const heroRef = useRef(null);
  const [look, setLookState] = useState(readLook);
  const lightHero = look === "a" || look === "c";
  const lightFooter = look === "c";

  function setLook(next) {
    setLookState(next);
    const url = new URL(window.location.href);
    if (next === "current") url.searchParams.delete("look");
    else url.searchParams.set("look", next);
    window.history.replaceState(null, "", url);
  }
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
    document.title = "ISHARA AI — Communication Without Barriers";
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
    <div className={`ds-landing ds-landing-page lx-page lx-look-${look}`}>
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
                aria-label="Pakistan Sign Language AI: see how it works"
                onClick={(event) => {
                  event.preventDefault();
                  goToHowItWorks();
                }}
                {...heroIn(0.05, 12)}
              >
                <span className="lx-live-dot" aria-hidden="true" />
                Pakistan Sign Language · AI translation
              </motion.a>

              <motion.h1 id="hero-title" className="lx-hero-title" {...heroIn(0.14)}>
                <span className="lx-hero-title-line">Communication</span>{" "}
                <em className="lx-hero-title-accent">without barriers.</em>
              </motion.h1>

              <motion.p className="lx-hero-lead" {...heroIn(0.26)}>
                Sign in front of your camera or upload a clip. ISHARA AI tracks your hands, checks
                the recording and turns your Pakistan Sign Language into English and Urdu text.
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
                {HERO_FLOW.map((item, index) => {
                  const upcoming = index === HERO_FLOW.length - 1;
                  return (
                    <li key={item} className={upcoming ? "is-upcoming" : undefined}>
                      <span className="lx-hero-flow-index">0{index + 1}</span>
                      {item}
                      {upcoming && <span className="lx-soon">Soon</span>}
                    </li>
                  );
                })}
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
              Scroll to see it work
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
                  Two ways to <em>share</em> your signing
                </h2>
              </div>
              <p className="lx-lead">
                Choose whatever suits the moment — sign live in your browser or send a video you
                have already recorded.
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
                Built for Deaf &amp; <em>hard-of-hearing</em> people
              </h2>
              <p className="lx-access-statement">
                No sound needed. Every step is <em>shown</em>, never only heard.
              </p>
              <p className="lx-lead">
                ISHARA AI is made for the Deaf and hard-of-hearing community and the people they
                talk with. Accessibility is part of the design, not an afterthought.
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
                Say it in PSL.
              </h2>
              <p className="lx-closing-lead">
                Create an account to open your signing workspace and keep a private history of your
                translations.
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
              <p>Pakistan Sign Language communication platform.</p>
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

      <LookSwitcher look={look} onChange={setLook} />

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
