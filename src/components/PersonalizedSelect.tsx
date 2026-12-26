"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface PersonalizedSelectProps {
  id: string;
  name: string;
  labelId: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder: string;
  leadingIcon?: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function PersonalizedSelect({
  id,
  name,
  labelId,
  value,
  onChange,
  options,
  placeholder,
  leadingIcon,
  searchable = false,
  searchPlaceholder = "Search…",
}: PersonalizedSelectProps) {
  const reduced = !!useReducedMotion();
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listboxId = useId();

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!searchable || !trimmed) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(trimmed) ||
        (opt.hint && opt.hint.toLowerCase().includes(trimmed))
    );
  }, [options, query, searchable]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  const openMenu = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setOpenUp(rect.bottom + 260 > window.innerHeight && rect.top > 260);
    }
    const idx = options.findIndex((opt) => opt.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
    if (searchable) {
      window.requestAnimationFrame(() => searchRef.current?.focus());
    }
  };

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    closeMenu(true);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closeMenu(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex((prev) => {
      if (filtered.length === 0) return 0;
      return Math.min(prev, filtered.length - 1);
    });
  }, [filtered.length, open]);

  useEffect(() => {
    if (!open) return;
    const node = optionRefs.current[activeIndex];
    if (node) {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  const handleKeyDown = (e: React.KeyboardEvent, inSearch = false) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev + 1) % filtered.length
      );
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0
          ? 0
          : (prev - 1 + filtered.length) % filtered.length
      );
      return;
    }

    if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
      return;
    }

    if (e.key === "Enter" || (!inSearch && e.key === " ")) {
      if (filtered[activeIndex]) {
        e.preventDefault();
        handleSelect(filtered[activeIndex].value);
      }
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <input type="hidden" name={name} value={value} />

      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-labelledby={labelId}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={(e) => handleKeyDown(e, false)}
        className="auth-input flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-full ps-4 pe-3.5 text-start text-[0.9375rem]"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {leadingIcon && (
            <span
              aria-hidden="true"
              className="shrink-0 text-[var(--color-text-secondary)]"
            >
              {leadingIcon}
            </span>
          )}
          <span
            className={`truncate ${
              selectedOption
                ? "font-medium text-[var(--color-text-heading)]"
                : "text-[var(--color-text-placeholder)]"
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.75}
          className={`h-4 w-4 shrink-0 text-[var(--color-text-secondary)] transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: openUp ? 4 : -4 }
            }
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: openUp ? 4 : -4 }
            }
            transition={{ duration: reduced ? 0.12 : 0.18, ease: EASE_OUT }}
            style={{
              transformOrigin: openUp ? "bottom center" : "top center",
            }}
            className={`absolute start-0 z-40 w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-popover)] p-1.5 shadow-[var(--shadow-popover)] backdrop-blur-xl ${
              openUp ? "bottom-full mb-2" : "top-full mt-2"
            }`}
          >
            {searchable && (
              <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-auth-pill)] px-3 py-1.5">
                <Search
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-placeholder)]"
                  strokeWidth={1.85}
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, true)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full min-w-0 bg-transparent text-[1rem] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-placeholder)] focus:outline-none sm:text-[0.875rem]"
                />
                {value && (
                  <button
                    type="button"
                    onClick={() => handleSelect("")}
                    aria-label="Clear selection"
                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                )}
              </div>
            )}

            <div
              id={listboxId}
              role="listbox"
              aria-labelledby={labelId}
              className="no-scrollbar max-h-56 space-y-0.5 overflow-y-auto overscroll-contain"
            >
              {filtered.length === 0 ? (
                <p className="px-3 py-2.5 text-center text-[0.8125rem] text-[var(--color-text-secondary)]">
                  No matches
                </p>
              ) : (
                filtered.map((opt, idx) => {
                  const selected = opt.value === value;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={`flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-start text-[0.875rem] transition-colors ${
                        selected
                          ? "bg-[color-mix(in_srgb,var(--color-accent-solid)_12%,transparent)] font-semibold text-[var(--color-text-heading)]"
                          : active
                            ? "bg-[var(--color-bg-surface-hover)] text-[var(--color-text-heading)]"
                            : "text-[var(--color-text-primary)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate">{opt.label}</span>
                        {opt.hint && (
                          <span className="shrink-0 text-[0.75rem] font-normal text-[var(--color-text-secondary)]">
                            {opt.hint}
                          </span>
                        )}
                      </span>
                      {selected && (
                        <Check
                          aria-hidden="true"
                          strokeWidth={2.25}
                          className="h-4 w-4 shrink-0 text-[var(--color-accent-solid)]"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
