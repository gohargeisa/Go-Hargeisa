"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { EAT_TAB_CHANGED_EVENT, EAT_TAB_EVENT, type EatTab } from "@/lib/i18n/home-nav-messages";

export interface HomeSectionChip {
  key: string;
  label: string;
  /** Element id to scroll to; null = top of the page ("All"). */
  targetId: string | null;
  /** For the restaurants / cafés chips: which tab of the combined section to open. */
  tab?: EatTab;
}

/** Header (h-20 = 80px) + this bar (~60px) + a little air: where a section counts as "reached". */
const STICKY_OFFSET = 148;

/**
 * Sticky, horizontally scrollable section chips under the site header. Only chips whose section
 * is actually on the page are passed in (the page decides), so a chip never points at nothing.
 * The chip for the section in view is highlighted while scrolling (scroll position, not
 * IntersectionObserver, so the result is deterministic for tall and short sections alike).
 */
export function HomeSectionNav({ chips, ariaLabel }: { chips: HomeSectionChip[]; ariaLabel: string }) {
  const reduceMotion = useReducedMotion();
  const [activeKey, setActiveKey] = useState(chips[0]?.key ?? "");
  const eatTab = useRef<EatTab>("restaurants");
  const listRef = useRef<HTMLDivElement>(null);

  const computeActive = useCallback(() => {
    let current = chips[0]?.key ?? "";
    let currentTop = -Infinity;
    for (const chip of chips) {
      if (!chip.targetId) continue;
      const el = document.getElementById(chip.targetId);
      if (!el) continue;
      const top = el.getBoundingClientRect().top;
      if (top - STICKY_OFFSET <= 1 && top > currentTop) {
        // Several chips share the restaurants & cafés section: pick the one for the open tab.
        if (chip.tab && chip.tab !== eatTab.current) continue;
        current = chip.key;
        currentTop = top;
      }
    }
    // At the very bottom the last section may never reach the offset: treat it as reached.
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom) {
      const last = [...chips].reverse().find((c) => c.targetId && document.getElementById(c.targetId) && (!c.tab || c.tab === eatTab.current));
      if (last) current = last.key;
    }
    setActiveKey(current);
  }, [chips]);

  useEffect(() => {
    computeActive();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(computeActive);
    };
    const onTabChanged = (e: Event) => {
      eatTab.current = (e as CustomEvent<EatTab>).detail;
      computeActive();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener(EAT_TAB_CHANGED_EVENT, onTabChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener(EAT_TAB_CHANGED_EVENT, onTabChanged);
    };
  }, [computeActive]);

  // Keep the highlighted chip visible inside the horizontal strip (phones).
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>(`[data-chip="${activeKey}"]`);
    if (!list || !chip) return;
    const listBox = list.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    if (chipBox.left < listBox.left || chipBox.right > listBox.right) {
      list.scrollBy({ left: chipBox.left - listBox.left - (listBox.width - chipBox.width) / 2, behavior: reduceMotion ? "auto" : "smooth" });
    }
  }, [activeKey, reduceMotion]);

  function onSelect(chip: HomeSectionChip) {
    if (chip.tab) {
      eatTab.current = chip.tab;
      window.dispatchEvent(new CustomEvent<EatTab>(EAT_TAB_EVENT, { detail: chip.tab }));
    }
    const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";
    if (!chip.targetId) {
      window.scrollTo({ top: 0, behavior });
    } else {
      const el = document.getElementById(chip.targetId);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - STICKY_OFFSET + 12, behavior });
    }
    setActiveKey(chip.key);
  }

  if (chips.length < 2) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className="sticky top-[calc(5rem+env(safe-area-inset-top))] z-40 border-b border-ink/8 bg-white/90 backdrop-blur-xl dark:border-white/10 dark:bg-ink/85"
    >
      <div
        ref={listRef}
        className="container-px mx-auto flex items-center gap-2 overflow-x-auto py-3 scrollbar-none md:justify-center"
      >
        {chips.map((chip) => {
          const active = chip.key === activeKey;
          return (
            <button
              key={chip.key}
              type="button"
              data-chip={chip.key}
              onClick={() => onSelect(chip)}
              aria-current={active ? "true" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-all duration-300 ease-premium active:scale-95 ${
                active
                  ? "border-primary-700 bg-primary-700 text-white shadow-[0_8px_20px_rgba(245,158,11,0.28)]"
                  : "border-ink/10 bg-white text-ink/75 hover:border-primary/40 hover:text-primary-700 dark:border-white/15 dark:bg-white/5 dark:text-sand/80"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
