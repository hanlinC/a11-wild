import { type ReactNode, useCallback, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface SlidingTabOption<T extends string> {
  id: T;
  label: ReactNode;
}

/**
 * Segmented tab bar using the transitions.dev `16-tabs-sliding` recipe.
 * Moves the active pill via CSS transform + width without animating the first paint.
 */
export function SlidingTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: readonly SlidingTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const mounted = useRef(false);

  const positionPill = useCallback((animate: boolean) => {
    const bar = barRef.current;
    const pill = pillRef.current;
    if (!bar || !pill) return;
    const active = bar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!active) return;
    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
      pill.style.width = `${active.offsetWidth}px`;
      void pill.offsetWidth;
      pill.style.transition = prev;
    } else {
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
      pill.style.width = `${active.offsetWidth}px`;
    }
  }, []);

  useLayoutEffect(() => {
    positionPill(mounted.current);
    mounted.current = true;
  }, [value, options.length, positionPill]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const onResize = () => positionPill(false);
    window.addEventListener("resize", onResize);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(onResize);
    observer?.observe(bar);
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [positionPill]);

  return (
    <div ref={barRef} role="tablist" aria-label={ariaLabel} className={cn("t-tabs", className)}>
      <span ref={pillRef} className="t-tabs-pill" aria-hidden="true" />
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="tab"
          aria-selected={value === opt.id}
          onClick={() => onChange(opt.id)}
          className="t-tab text-caption font-medium whitespace-nowrap"
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
