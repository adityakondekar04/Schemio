"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import {
  groupHistoryByDate,
  type CopilotHistoryItem,
  type HistoryGroupKey,
} from "./copilot-state";

interface HistorySidebarProps {
  lang: Lang;
  items: readonly CopilotHistoryItem[];
  activeSessionId: string | null;
  authenticated: boolean;
  loading: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onNewChat: () => void;
  onClose?: () => void;
}

const GROUP_LABEL_KEY: Record<
  HistoryGroupKey,
  "history.today" | "history.yesterday" | "history.earlier"
> = {
  today: "history.today",
  yesterday: "history.yesterday",
  earlier: "history.earlier",
};

/**
 * Quiet, borderless navigation rail inspired by Claude / Linear.
 * No competing card outlines — pure typography, subtle tinted hover,
 * spring active-row pill, and hover-reveal delete.
 */
export function HistorySidebar({
  lang,
  items,
  activeSessionId,
  authenticated,
  loading,
  onSelect,
  onDelete,
  onNewChat,
  onClose,
}: HistorySidebarProps) {
  const reduced = !!useReducedMotion();
  const [query, setQuery] = useState("");

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? items.filter((item) => item.title.toLowerCase().includes(q))
      : items;
    return groupHistoryByDate(filtered);
  }, [items, query]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-bg-rail)]">
      {/* Top action bar — quiet ghost trigger, no heavy outer box */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 px-2.5 pb-1.5 pt-2.5">
        <button
          type="button"
          onClick={onNewChat}
          className="schemio-btn flex h-9 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[0.8125rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
        >
          <Plus
            className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <span className="truncate">{t(lang, "copilot.newChat")}</span>
        </button>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, "history.close")}
            className="schemio-btn grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Soft recessed search field (no hard border) */}
      {authenticated && items.length >= 3 && (
        <div className="shrink-0 px-2.5 pb-2">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-[var(--color-text-placeholder)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(lang, "history.search")}
              aria-label={t(lang, "history.search")}
              className="h-8 w-full rounded-lg border border-transparent bg-[var(--color-bg-surface-hover)]/55 pe-2.5 ps-8 text-[0.75rem] text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] transition-colors focus:border-[var(--color-border-subtle)] focus:bg-[var(--color-bg-base)] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Session list */}
      <div className="schemio-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pb-4 pt-1">
        {loading && items.length === 0 ? (
          <div className="space-y-1.5 px-1 pt-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-9 animate-pulse rounded-lg bg-[var(--color-bg-surface-hover)]/60"
              />
            ))}
          </div>
        ) : !authenticated ? (
          <div className="mx-1 mt-2 space-y-2.5 px-2.5 py-2">
            <p className="text-[0.75rem] leading-[1.55] text-[var(--color-text-secondary)]">
              {t(lang, "history.signInPrompt")}
            </p>
            <Link
              href="/signin?next=/copilot"
              className="schemio-btn inline-flex min-h-8 items-center rounded-full bg-[var(--color-accent-solid)] px-3.5 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
            >
              {t(lang, "history.signInCta")}
            </Link>
          </div>
        ) : filteredGroups.length === 0 ? (
          <p className="px-3 pt-4 text-[0.75rem] leading-[1.5] text-[var(--color-text-placeholder)]">
            {t(lang, "history.empty")}
          </p>
        ) : (
          <div className="space-y-4 pt-1">
            {filteredGroups.map((group) => (
              <div key={group.key} className="space-y-0.5">
                <p className="px-2.5 pb-1 text-[0.6875rem] font-medium tracking-[0.01em] text-[var(--color-text-placeholder)]">
                  {t(lang, GROUP_LABEL_KEY[group.key])}
                </p>
                <ul className="space-y-0.5">
                  <AnimatePresence initial={false}>
                  {group.items.map((item) => {
                    const active = item.id === activeSessionId;
                    return (
                      <motion.li
                        key={item.id}
                        layout={!reduced}
                        initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, x: -8 }}
                        transition={{ duration: reduced ? 0.08 : 0.18, ease: [0.23, 1, 0.32, 1] }}
                        className="group relative overflow-hidden"
                      >
                        {active && (
                          <motion.span
                            layoutId="history-active-pill"
                            aria-hidden="true"
                            transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                            className="absolute inset-0 rounded-lg bg-[var(--color-bg-surface-hover)]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => onSelect(item.id)}
                          aria-current={active ? "true" : undefined}
                          className={`schemio-btn relative z-10 flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg py-1.5 pe-8 ps-2.5 text-start transition-colors ${
                            active
                              ? "text-[var(--color-text-heading)]"
                              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]/50 hover:text-[var(--color-text-heading)]"
                          }`}
                        >
                          <span className="line-clamp-1 w-full text-[0.8125rem] font-medium">
                            {item.title}
                          </span>
                          {(item.eligibleCount > 0 || item.status === "approved") && (
                            <span className="inline-flex items-center gap-2 text-[0.6875rem] text-[var(--color-text-placeholder)]">
                              {item.eligibleCount > 0 && (
                                <span className="inline-flex items-center gap-1 tabular-nums text-[var(--color-badge-eligible-text)]">
                                  <span
                                    aria-hidden="true"
                                    className="h-1.5 w-1.5 rounded-full bg-current"
                                  />
                                  <span>
                                    {t(lang, "history.eligibleBadge", {
                                      count: item.eligibleCount,
                                    })}
                                  </span>
                                </span>
                              )}
                              {item.status === "approved" && (
                                <span className="inline-flex items-center gap-0.5 text-[var(--color-accent-solid)]">
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  <span>{t(lang, "history.approved")}</span>
                                </span>
                              )}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onDelete(item.id);
                          }}
                          aria-label={t(lang, "history.delete")}
                          title={t(lang, "history.delete")}
                          className="schemio-btn absolute end-1 top-1/2 z-20 grid h-6 w-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-[var(--color-text-placeholder)] opacity-0 transition-opacity hover:bg-[var(--color-text-error)]/12 hover:text-[var(--color-text-error)] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-65"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </motion.li>
                    );
                  })}
                  </AnimatePresence>
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
