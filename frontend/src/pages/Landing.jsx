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
import { motion, useMotionValue, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import BottomSheet from "../components/ds/BottomSheet";
import Button from "../components/ds/Button";
import Logo from "../components/ds/Logo";
import Reveal from "../components/ds/Reveal";
import {
  ISHARA_CINEMATIC_EASE,
  NavActiveIndicator,
  usePrefersReducedMotion,
} from "../components/ds/MotionPrimitives";
import HeroMotionStage from "../components/landing/HeroMotionStage";
import HowItWorks from "../components/landing/HowItWorks";
import FluidCanvas from "../components/fx/FluidCanvas";
import { brandGlowPreset } from "../components/fx/fluidPresets";

const NAV_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "get-started", label: "Get started" },
  { id: "accessibility", label: "Accessibility" },
];

const HERO_FLOW = ["Sign", "Recognise", "Answer", "Avatar"];

const START_OPTIONS = [
  {
    key: "camera",
    icon: Video,
    title: "Use the live camera",
    text: "Sign in front of your webcam with live framing guides, then review the recording before you submit it.",
    points: ["Unmirrored preview", "Framing guides for hands & upper body", "Review before sending"],
    cta: { label: "Start with the camera", to: "/signup", variant: "primary" },
  },
  {
    key: "upload",
    icon: Upload,
    title: "Upload a video",
    text: "Already have a recording? Upload an MP4, WebM or AVI clip and check playback before it is processed.",
    points: ["MP4 · WebM · AVI", "Up to 250 MB", "Playback check first"],
    cta: { label: "Sign in to upload", to: "/login", variant: "secondary" },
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

export default function Landing() {
  const heroRef = useRef(null);
  const reduced = usePrefersReducedMotion();
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const heroPointerX = useMotionValue(0);
  const heroPointerY = useMotionValue(0);

  const { scrollY, scrollYProgress } = useScroll();
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroCopyY = useTransform(heroScrollProgress, [0, 1], [0, -36]);

  function handleHeroPointerMove(event) {
    if (reduced || !heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
    heroPointerX.set(Math.max(-1, Math.min(1, nx)));
    heroPointerY.set(Math.max(-1, Math.min(1, ny)));
  }

  function handleHeroPointerLeave() {
    heroPointerX.set(0);
    heroPointerY.set(0);
  }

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

  const heroIn = (delay) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.7, delay, ease: ISHARA_CINEMATIC_EASE },
        };

  return (
    <div className="ds-landing ds-landing-page ish-landing">
      <a className="ds-skip-link" href="#landing-main">
        Skip to main content
      </a>

      <header className={`ds-landing-header ${isScrolled ? "is-scrolled" : "ds-on-dark"}`.trim()}>
        <div className="ds-landing-header-inner">
          <a
            href="#hero-panel"
            onClick={(event) => handleNavClick(event, "hero-panel")}
            className="ds-landing-logo-anchor"
            aria-label="ISHARA AI home"
          >
            <Logo surface={isScrolled ? "light" : "dark"} />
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
            <Button variant={isScrolled ? "tertiary" : "on-dark-tertiary"} size="sm" to="/login">
              Sign in
            </Button>
            <Button variant={isScrolled ? "primary" : "yellow"} size="sm" to="/signup">
              Create account
            </Button>
          </div>

          <button
            type="button"
            className={`ds-icon-btn ${isScrolled ? "" : "ds-icon-btn--on-dark"} ds-landing-menu-btn`.trim()}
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
        {/* HERO */}
        <section
          id="hero-panel"
          ref={heroRef}
          className="ds-hero-band ds-on-dark ish-hero"
          aria-labelledby="hero-title"
          onPointerMove={handleHeroPointerMove}
          onPointerLeave={handleHeroPointerLeave}
        >
          {!reduced && (
            <FluidCanvas
              className="ish-fluid--passive ish-hero-fluid"
              options={brandGlowPreset()}
              eventTargetRef={heroRef}
            />
          )}
          <div className="ds-landing-shell ds-hero-shell">
            <div className="ds-hero-grid">
              <motion.div className="ish-hero-copy" style={reduced ? undefined : { y: heroCopyY }}>
                <motion.a
                  href="#how-it-works"
                  className="ish-pill ish-pill--on-dark ish-pill--link"
                  aria-label="Pakistan Sign Language AI assistant: see how it works"
                  onClick={(event) => {
                    event.preventDefault();
                    scrollToSection("how-it-works");
                    document.getElementById("how-it-works-title")?.focus({ preventScroll: true });
                  }}
                  {...heroIn(0.04)}
                  whileHover={reduced ? undefined : { y: -1.5, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
                  whileTap={reduced ? undefined : { scale: 0.975, transition: { duration: 0.08, ease: [0.16, 1, 0.3, 1] } }}
                >
                  <span className="ish-pill-dot" aria-hidden="true" />
                  Pakistan Sign Language · AI assistant
                </motion.a>

                <motion.h1 id="hero-title" className="ish-hero-title" {...heroIn(0.12)}>
                  Communication <span className="ish-hero-accent">without barriers.</span>
                </motion.h1>

                <motion.p className="ish-hero-lead" {...heroIn(0.22)}>
                  Sign in front of your camera or upload a clip. ISHARA AI
                  recognises your Pakistan Sign Language, understands what you
                  mean and replies — with a PSL avatar to sign the answer back
                  coming soon.
                </motion.p>

                <motion.div className="ish-hero-ctas" {...heroIn(0.32)}>
                  <Button variant="yellow" size="hero" to="/signup">
                    <span>Create account</span>
                    <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="on-dark-secondary"
                    size="hero"
                    onClick={() => scrollToSection("how-it-works")}
                  >
                    See how it works
                  </Button>
                </motion.div>

                <motion.ol className="ish-hero-flow" aria-label="The ISHARA AI flow" {...heroIn(0.42)}>
                  {HERO_FLOW.map((item, index) => (
                    <li key={item} className={index === HERO_FLOW.length - 1 ? "is-upcoming" : undefined}>
                      <span className="ish-hero-flow-index">{index + 1}</span>
                      {item}
                    </li>
                  ))}
                </motion.ol>
              </motion.div>

              <div className="ds-hero-visual-col">
                <HeroMotionStage
                  scrollProgress={heroScrollProgress}
                  pointerX={heroPointerX}
                  pointerY={heroPointerY}
                />
              </div>
            </div>

            <motion.div className="ish-hero-bottom" {...heroIn(0.56)}>
              <button
                type="button"
                className="ds-hero-scroll-link"
                onClick={() => scrollToSection("how-it-works")}
              >
                <span>Scroll to explore</span>
                <span className="ds-hero-scroll-line" aria-hidden="true">
                  <ArrowDown size={14} strokeWidth={2} />
                </span>
              </button>
            </motion.div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <HowItWorks />

        {/* GET STARTED */}
        <section id="get-started" className="ish-section ish-start" aria-labelledby="get-started-title">
          <div className="ish-shell">
            <Reveal className="ish-section-head">
              <span className="ish-eyebrow">Get started</span>
              <h2 id="get-started-title" className="ish-section-title">
                Two ways to share your signing
              </h2>
              <p className="ish-section-lead">
                Choose whatever suits the moment — sign live in your browser or
                send a video you have already recorded.
              </p>
            </Reveal>

            <div className="ish-start-grid">
              {START_OPTIONS.map((option, index) => {
                const Icon = option.icon;
                return (
                  <Reveal
                    as="article"
                    key={option.key}
                    delay={index * 0.08}
                    className={`ish-start-card ish-start-card--${option.key}`}
                  >
                    <div className="ish-start-card-top">
                      <span className="ish-icon-tile" aria-hidden="true">
                        <Icon size={22} strokeWidth={1.9} />
                      </span>
                      <span className="ish-start-index" aria-hidden="true">
                        0{index + 1}
                      </span>
                    </div>
                    <h3 className="ish-card-title">{option.title}</h3>
                    <p className="ish-card-text">{option.text}</p>
                    <ul className="ish-check-list">
                      {option.points.map((point) => (
                        <li key={point}>
                          <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                          {point}
                        </li>
                      ))}
                    </ul>
                    <div className="ish-start-card-action">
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

        {/* ACCESSIBILITY */}
        <section id="accessibility" className="ish-section ish-access" aria-labelledby="accessibility-title">
          <div className="ish-shell ish-access-layout">
            <Reveal className="ish-section-head ish-section-head--left">
              <span className="ish-eyebrow">Accessibility</span>
              <h2 id="accessibility-title" className="ish-section-title">
                Built to be easy for everyone
              </h2>
              <p className="ish-section-lead">
                ISHARA AI is made for the Deaf and hard-of-hearing community and
                the people they talk with. Accessibility is part of the design,
                not an afterthought.
              </p>
              <p className="ish-access-quote">
                “Every gesture carries meaning. Every conversation deserves
                clear space.”
              </p>
            </Reveal>

            <div className="ish-quality-grid">
              {QUALITIES.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Reveal as="article" key={item.title} delay={index * 0.06} className="ish-quality-card">
                    <span className="ish-icon-tile ish-icon-tile--soft" aria-hidden="true">
                      <Icon size={20} strokeWidth={1.9} />
                    </span>
                    <h3 className="ish-card-title ish-card-title--sm">{item.title}</h3>
                    <p className="ish-card-text">{item.text}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* CLOSING CTA */}
        <section className="ish-closing ds-on-dark" aria-labelledby="closing-title">
          <div className="ish-shell">
            <Reveal className="ish-closing-inner">
              <span className="ish-pill ish-pill--on-dark">
                <Lock size={14} strokeWidth={2} aria-hidden="true" />
                Private by default
              </span>
              <h2 id="closing-title" className="ish-closing-title">
                Ready to start the conversation?
              </h2>
              <p className="ish-closing-lead">
                Create an account to open your signing workspace and keep a
                history of your translations.
              </p>
              <div className="ish-hero-ctas ish-hero-ctas--center">
                <Button variant="yellow" size="lg" to="/signup">
                  <span>Create account</span>
                  <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                </Button>
                <Button variant="on-dark-secondary" size="lg" to="/login">
                  Sign in
                </Button>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="ish-footer">
        <div className="ish-shell ish-footer-inner">
          <div className="ish-footer-brand">
            <Logo surface="light" />
            <p>Pakistan Sign Language communication platform.</p>
          </div>
          <nav className="ish-footer-links" aria-label="Footer navigation">
            <Link to="/login">Sign in</Link>
            <Link to="/signup">Create account</Link>
            <Link to="/forgot-password">Forgot password</Link>
          </nav>
          <p className="ish-footer-copy">© 2026 ISHARA AI</p>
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
