import { motion } from "motion/react";
import { ISHARA_CINEMATIC_EASE, usePrefersReducedMotion } from "./MotionPrimitives";

/**
 * Scroll-reveal wrapper. Fades + lifts its children the first time they
 * enter the viewport. Renders instantly when the user prefers reduced motion.
 */
export default function Reveal({
  as = "div",
  delay = 0,
  y = 18,
  amount = 0.2,
  className = "",
  children,
  ...props
}) {
  const reduced = usePrefersReducedMotion();
  const Component = motion[as] || motion.div;

  if (reduced) {
    return (
      <Component className={className} {...props}>
        {children}
      </Component>
    );
  }

  return (
    <Component
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount }}
      transition={{ duration: 0.6, delay, ease: ISHARA_CINEMATIC_EASE }}
      {...props}
    >
      {children}
    </Component>
  );
}
