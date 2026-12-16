"use client";

import { m, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Scroll-in reveal for homepage/marketing sections.
 *
 * Reduced motion: on the server `useReducedMotion()` is null, so the hidden `initial` state is rendered
 * as an inline `opacity:0` style. If the client then resolves "reduce motion" and nothing animates, that
 * inline style stays and the section is invisible for those users (the same trap PageTransition
 * documents). So for reduced motion the element goes straight to its resting state (`animate`, zero
 * duration, no scroll trigger), and the `[data-reveal]` rule in app/globals.css keeps it visible even
 * before hydration. Everyone else keeps the normal fade/slide-in on scroll, unchanged.
 */
export function Reveal({
  children,
  delay = 0,
  y = 24,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <m.div
      data-reveal=""
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y }}
      animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </m.div>
  );
}
