"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

const BRAND = "INFISKIES";
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#%&*+=<>/";

/** Hover "decode" effect: the letters scramble, then lock in from left to right. */
function useScramble(target: string) {
  const [text, setText] = useState(target);
  const timer = useRef<number | null>(null);

  const run = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    let frame = 0;
    timer.current = window.setInterval(() => {
      frame++;
      const locked = Math.floor(frame / 2);
      setText(
        target
          .split("")
          .map((c, i) => (i < locked ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join(""),
      );
      if (locked >= target.length && timer.current) {
        window.clearInterval(timer.current);
        timer.current = null;
      }
    }, 40);
  }, [target]);

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return [text, run] as const;
}

/** Infinity path (a figure-eight crossing at the centre). */
const INFINITY =
  "M50 25 C42 14 32 8 22 8 C12 8 6 16 6 25 C6 34 12 42 22 42 C32 42 42 36 50 25 C58 14 68 8 78 8 C88 8 94 16 94 25 C94 34 88 42 78 42 C68 42 58 36 50 25 Z";

/** Animated mark: the outline draws in, the fill breathes, and a comet of light loops the path. */
function InfinityMark() {
  const id = useId();
  return (
    <svg viewBox="0 0 100 50" aria-hidden className="ifx-mark h-[1.45em] w-[2.9em] shrink-0 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0%" stopColor="#d6336c" />
          <stop offset="55%" stopColor="#ff6a8b" />
          <stop offset="100%" stopColor="#ffb020" />
        </linearGradient>
      </defs>
      <path className="ifx-mark-fill" d={INFINITY} fill={`url(#${id})`} />
      <motion.path
        d={INFINITY}
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth={7}
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.6, delay: 0.4, ease: [0.65, 0, 0.35, 1] }}
      />
      <path className="ifx-mark-comet" d={INFINITY} pathLength={100} fill="none" strokeWidth={4} strokeLinecap="round" />
    </svg>
  );
}

/** "Powered by Infiskies" credit for the navbar. */
export function PoweredByInfiskies({ className = "" }: { className?: string }) {
  const [text, scramble] = useScramble(BRAND);
  return (
    <a
      href="https://infiskies.com"
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={scramble}
      onFocus={scramble}
      className={`ifx group inline-flex w-fit items-center gap-1 whitespace-nowrap text-[0.5rem] font-bold uppercase tracking-[0.26em] sm:text-[0.56rem] sm:tracking-[0.28em] ${className}`}
      aria-label="Powered by Infiskies"
    >
      <span aria-hidden className="text-ink/50 transition-colors duration-300 group-hover:text-ink/80">
        Powered by
      </span>
      <InfinityMark />
      <span aria-hidden className="relative inline-flex font-extrabold">
        {text.split("").map((c, i) => (
          <span key={i} className="ifx-letter" style={{ animationDelay: `${i * 0.11}s` }}>
            {c}
          </span>
        ))}
        <span className="ifx-underline" />
      </span>
    </a>
  );
}
