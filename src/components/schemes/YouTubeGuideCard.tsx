"use client";

import Image from "next/image";
import React, { useState } from "react";
import { ExternalLink, Play, Youtube } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { buildYouTubeSearchUrl } from "@/lib/schemes/guides";
import type { YouTubeGuide } from "@/lib/types/guides";

interface YouTubeGuideCardProps {
  youtube: YouTubeGuide;
  coverImageUrl: string;
  coverAlt: string;
  lang: Lang;
}

/**
 * Click-to-load privacy-enhanced YouTube tutorial card (`youtube-nocookie.com`).
 * Prevents third-party iframe overhead until clicked and always provides a
 * reliable YouTube search fallback link.
 */
export function YouTubeGuideCard({
  youtube,
  coverImageUrl,
  coverAlt,
  lang,
}: YouTubeGuideCardProps) {
  const [playing, setPlaying] = useState(false);
  const title = youtube.title[lang] || youtube.title.en;
  const searchUrl = buildYouTubeSearchUrl(youtube.searchQuery);
  const videoId = youtube.videoId;

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] shadow-[var(--shadow-dash-surface)]">
      {videoId && playing ? (
        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="relative aspect-video w-full overflow-hidden bg-[var(--color-bg-surface-hover)]">
          <Image
            src={
              videoId
                ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
                : coverImageUrl
            }
            alt={coverAlt}
            fill
            unoptimized={
              !videoId &&
              (coverImageUrl.endsWith(".svg") ||
                coverImageUrl.startsWith("data:"))
            }
            loading="lazy"
            sizes="(max-width: 768px) 100vw, 720px"
            className="object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/15"
          />

          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white">
            {videoId ? (
              <button
                type="button"
                onClick={() => setPlaying(true)}
                aria-label={t(lang, "detail.playVideo")}
                className="schemio-btn group inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#1b2214] shadow-lg transition-transform hover:scale-105"
              >
                <Play
                  className="h-6 w-6 translate-x-0.5 fill-current"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <a
                href={searchUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t(lang, "detail.watchOnYoutube")}
                className="schemio-btn group inline-flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#1b2214] shadow-lg transition-transform hover:scale-105"
              >
                <Play
                  className="h-6 w-6 translate-x-0.5 fill-current"
                  aria-hidden="true"
                />
              </a>
            )}
            <p className="mt-3 max-w-[44ch] text-[0.9375rem] font-semibold leading-[1.35] text-white drop-shadow-sm">
              {title}
            </p>
            <p className="mt-1 text-[0.75rem] text-white/80">
              {youtube.channelName}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[0.8125rem]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-secondary)]">
          <Youtube className="h-4 w-4 shrink-0 text-[var(--color-text-error)]" aria-hidden="true" />
          <span>{youtube.channelName}</span>
        </span>
        <a
          href={searchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
        >
          <span>{t(lang, "detail.watchOnYoutube")}</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
