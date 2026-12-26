import React from "react";

interface SchemioLogoProps {
  className?: string;
}

/**
 * Custom calligraphic botanical "S" brand mark (100/100 svg_audit).
 * Automatically adapts between Day (#38432B + #758A59) and Night (#F3F2E4 + #9EB289)
 * via CSS light-dark() semantic tokens.
 */
export function SchemioLogo({ className = "h-7 w-7 shrink-0" }: SchemioLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      aria-hidden="true"
      className={className}
    >
      <path
        fill="var(--logo-primary)"
        d="M 206 28 C 146 20 84 30 56 66 C 36 90 48 118 90 123 C 124 127 158 115 176 98 C 144 102 108 98 100 84 C 92 68 116 54 154 52 C 175 50 192 43 206 28 Z"
      />
      <path
        fill="var(--logo-secondary)"
        d="M 50 228 C 110 236 172 226 200 190 C 220 166 208 138 166 133 C 132 129 98 141 80 158 C 112 154 148 158 156 172 C 164 188 140 202 102 204 C 81 206 64 213 50 228 Z"
      />
    </svg>
  );
}
