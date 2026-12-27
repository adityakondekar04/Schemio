"use client";

import React from "react";
import { ExternalLink } from "lucide-react";

interface FormattedAssistantMessageProps {
  content: string;
}

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|https?:\/\/[^\s)<>]+)/g;

function renderInlineTokens(text: string): React.ReactNode[] {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold text-[var(--color-text-heading)]"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      const cleaned = part.replace(/[.,;:!?]+$/, "");
      const trailing = part.slice(cleaned.length);
      let label = cleaned;
      try {
        label = new URL(cleaned).hostname.replace(/^www\./, "");
      } catch {
        // Keep full URL if parsing fails
      }
      return (
        <React.Fragment key={idx}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 rounded-md bg-[var(--color-accent-solid)]/10 px-1.5 py-0.5 text-[0.8125rem] font-medium text-[var(--color-accent-solid)] no-underline hover:underline"
          >
            <span>{label}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

type Block =
  | { type: "paragraph"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] };

function parseBlocks(content: string): Block[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];

  let paragraphLines: string[] = [];
  let ulItems: string[] = [];
  let olItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", text: paragraphLines.join(" ") });
      paragraphLines = [];
    }
  };
  const flushUl = () => {
    if (ulItems.length > 0) {
      blocks.push({ type: "ul", items: ulItems });
      ulItems = [];
    }
  };
  const flushOl = () => {
    if (olItems.length > 0) {
      blocks.push({ type: "ol", items: olItems });
      olItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushUl();
      flushOl();
      continue;
    }

    const ulMatch = /^(?:[-*•])\s+(.+)$/.exec(line);
    if (ulMatch) {
      flushParagraph();
      flushOl();
      ulItems.push(ulMatch[1]!);
      continue;
    }

    const olMatch = /^\d+[.)]\s+(.+)$/.exec(line);
    if (olMatch) {
      flushParagraph();
      flushUl();
      olItems.push(olMatch[1]!);
      continue;
    }

    flushUl();
    flushOl();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushUl();
  flushOl();

  return blocks;
}

/**
 * Clean, safe React renderer for AI assistant responses:
 * formats paragraphs, bullet/numbered lists, bold highlights, and official portal links
 * without raw markdown symbols or unsafe HTML injection.
 */
export function FormattedAssistantMessage({
  content,
}: FormattedAssistantMessageProps) {
  const blocks = parseBlocks(content);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5 text-[0.9375rem] leading-[1.68] tracking-[-0.005em] text-[var(--color-text-primary)] break-words">
      {blocks.map((block, idx) => {
        if (block.type === "ul") {
          return (
            <ul key={idx} className="space-y-1.5 ps-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-accent-solid)]"
                  />
                  <span className="min-w-0 flex-1">{renderInlineTokens(item)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={idx} className="space-y-1.5 ps-0.5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--color-accent-solid)]/12 text-[0.6875rem] font-semibold text-[var(--color-accent-solid)] tabular-nums">
                    {itemIdx + 1}
                  </span>
                  <span className="min-w-0 flex-1">{renderInlineTokens(item)}</span>
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={idx} className="text-[var(--color-text-heading)]">
            {renderInlineTokens(block.text)}
          </p>
        );
      })}
    </div>
  );
}
