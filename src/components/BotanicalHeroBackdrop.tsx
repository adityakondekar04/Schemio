import Image from "next/image";
import React from "react";

interface StarSpec {
  left: string;
  top: string;
  size: number;
  tint: string;
  duration: string;
  delay: string;
  glint?: boolean;
}

interface FireflySpec {
  left: string;
  bottom: string;
  size: number;
  orbit: "a" | "b" | "c";
  duration: string;
  delay: string;
  pulseDuration: string;
  pulseDelay: string;
}

const NIGHT_STARS: StarSpec[] = [
  { left: "4.5%", top: "7%", size: 2, tint: "#f6f7ec", duration: "4.6s", delay: "-1.2s" },
  { left: "8.2%", top: "14%", size: 2.5, tint: "#fff4d6", duration: "5.8s", delay: "-3.4s", glint: true },
  { left: "12.8%", top: "5.5%", size: 1.5, tint: "#dceae2", duration: "3.9s", delay: "-0.7s" },
  { left: "16.5%", top: "19%", size: 2, tint: "#f6f7ec", duration: "6.4s", delay: "-4.1s" },
  { left: "21.4%", top: "10.5%", size: 2.5, tint: "#e4f0e8", duration: "5.1s", delay: "-2.3s" },
  { left: "25.8%", top: "4.8%", size: 1.5, tint: "#f6f7ec", duration: "4.3s", delay: "-1.8s" },
  { left: "29.2%", top: "24%", size: 2, tint: "#fff3d1", duration: "6.9s", delay: "-5.2s" },
  { left: "34.5%", top: "12.5%", size: 3, tint: "#f9faef", duration: "5.5s", delay: "-0.9s", glint: true },
  { left: "38.8%", top: "7.2%", size: 1.5, tint: "#d9e8df", duration: "4.1s", delay: "-2.9s" },
  { left: "42.2%", top: "20.5%", size: 2, tint: "#f6f7ec", duration: "6.1s", delay: "-3.8s" },
  { left: "46.7%", top: "5.2%", size: 2, tint: "#fff4d6", duration: "4.9s", delay: "-1.5s" },
  { left: "50.4%", top: "15.8%", size: 2.5, tint: "#f6f7ec", duration: "5.7s", delay: "-4.6s", glint: true },
  { left: "54.8%", top: "8.4%", size: 1.5, tint: "#dceae2", duration: "3.8s", delay: "-0.4s" },
  { left: "58.6%", top: "26.5%", size: 2, tint: "#f6f7ec", duration: "6.6s", delay: "-5.5s" },
  { left: "62.5%", top: "11.8%", size: 2.5, tint: "#fff4d6", duration: "5.3s", delay: "-2.1s" },
  { left: "66.2%", top: "6.2%", size: 1.5, tint: "#e4f0e8", duration: "4.4s", delay: "-3.1s" },
  { left: "70.4%", top: "18.4%", size: 2, tint: "#f6f7ec", duration: "6.2s", delay: "-1.1s" },
  { left: "73.8%", top: "9.5%", size: 1.5, tint: "#dceae2", duration: "4.7s", delay: "-4.3s" },
  { left: "78.4%", top: "17.5%", size: 2, tint: "#f6f7ec", duration: "5.4s", delay: "-1.7s" },
  { left: "81.2%", top: "11.5%", size: 1.5, tint: "#dceae2", duration: "4.9s", delay: "-3.5s" },
  { left: "85.4%", top: "7.8%", size: 2.5, tint: "#f9faef", duration: "5.6s", delay: "-2.7s", glint: true },
  { left: "89.2%", top: "16.5%", size: 2, tint: "#fff4d6", duration: "4.8s", delay: "-0.6s" },
  { left: "93.6%", top: "11.2%", size: 2, tint: "#dceae2", duration: "6.3s", delay: "-3.9s" },
  { left: "96.2%", top: "22.5%", size: 1.5, tint: "#f6f7ec", duration: "4.2s", delay: "-1.9s" },
  { left: "6.8%", top: "29%", size: 1.5, tint: "#dceae2", duration: "5.9s", delay: "-4.8s" },
  { left: "14.2%", top: "34%", size: 2, tint: "#f6f7ec", duration: "6.8s", delay: "-2.4s" },
  { left: "23.5%", top: "31%", size: 1.5, tint: "#fff4d6", duration: "4.5s", delay: "-0.8s" },
  { left: "32.1%", top: "36%", size: 1.5, tint: "#dceae2", duration: "5.4s", delay: "-3.6s" },
  { left: "44.6%", top: "32%", size: 2, tint: "#f6f7ec", duration: "7.1s", delay: "-5.9s" },
  { left: "56.2%", top: "35%", size: 1.5, tint: "#e4f0e8", duration: "4.9s", delay: "-1.6s" },
  { left: "68.5%", top: "30%", size: 2, tint: "#fff4d6", duration: "6.0s", delay: "-4.2s" },
  { left: "86.8%", top: "32.5%", size: 2.5, tint: "#f9faef", duration: "5.2s", delay: "-2.0s", glint: true },
  { left: "91.4%", top: "37.5%", size: 1.5, tint: "#dceae2", duration: "4.0s", delay: "-3.3s" },
  { left: "18.8%", top: "42%", size: 1.5, tint: "#f6f7ec", duration: "6.5s", delay: "-5.1s" },
  { left: "48.2%", top: "44%", size: 1.5, tint: "#dceae2", duration: "5.8s", delay: "-1.4s" },
  { left: "74.5%", top: "41%", size: 2, tint: "#fff4d6", duration: "6.7s", delay: "-4.5s" },
  { left: "82.6%", top: "26.5%", size: 1.5, tint: "#f6f7ec", duration: "4.6s", delay: "-0.5s" },
  { left: "94.8%", top: "6.0%", size: 1.5, tint: "#fff4d6", duration: "5.1s", delay: "-2.8s" },
];

const NIGHT_FIREFLIES: FireflySpec[] = [
  { left: "4.8%", bottom: "13.5%", size: 7, orbit: "a", duration: "9.5s", delay: "-1.4s", pulseDuration: "4.2s", pulseDelay: "-0.8s" },
  { left: "8.6%", bottom: "8.2%", size: 6, orbit: "b", duration: "11.2s", delay: "-4.2s", pulseDuration: "5.1s", pulseDelay: "-2.1s" },
  { left: "11.4%", bottom: "16.8%", size: 8, orbit: "c", duration: "8.8s", delay: "-2.7s", pulseDuration: "3.9s", pulseDelay: "-1.5s" },
  { left: "15.2%", bottom: "6.5%", size: 7, orbit: "a", duration: "10.6s", delay: "-6.1s", pulseDuration: "4.8s", pulseDelay: "-3.2s" },
  { left: "18.5%", bottom: "11.8%", size: 6, orbit: "b", duration: "12.4s", delay: "-3.3s", pulseDuration: "5.4s", pulseDelay: "-0.4s" },
  { left: "22.8%", bottom: "5.2%", size: 8, orbit: "c", duration: "9.2s", delay: "-5.5s", pulseDuration: "4.1s", pulseDelay: "-2.6s" },
  { left: "26.4%", bottom: "14.2%", size: 5.5, orbit: "a", duration: "11.8s", delay: "-0.9s", pulseDuration: "5.0s", pulseDelay: "-1.9s" },
  { left: "31.5%", bottom: "7.8%", size: 6.5, orbit: "b", duration: "10.2s", delay: "-7.4s", pulseDuration: "4.5s", pulseDelay: "-3.7s" },
  { left: "38.2%", bottom: "4.6%", size: 5.5, orbit: "c", duration: "12.8s", delay: "-2.1s", pulseDuration: "5.6s", pulseDelay: "-1.1s" },
  { left: "46.5%", bottom: "6.8%", size: 6, orbit: "a", duration: "10.8s", delay: "-4.8s", pulseDuration: "4.7s", pulseDelay: "-2.9s" },
  { left: "58.4%", bottom: "5.4%", size: 5.5, orbit: "b", duration: "11.6s", delay: "-6.7s", pulseDuration: "5.2s", pulseDelay: "-0.6s" },
  { left: "69.5%", bottom: "8.4%", size: 7, orbit: "c", duration: "9.4s", delay: "-1.8s", pulseDuration: "4.3s", pulseDelay: "-2.3s" },
  { left: "74.2%", bottom: "14.6%", size: 8, orbit: "a", duration: "10.4s", delay: "-5.2s", pulseDuration: "4.0s", pulseDelay: "-1.2s" },
  { left: "78.8%", bottom: "9.8%", size: 6.5, orbit: "b", duration: "12.0s", delay: "-3.6s", pulseDuration: "5.3s", pulseDelay: "-3.4s" },
  { left: "83.6%", bottom: "17.4%", size: 7.5, orbit: "c", duration: "8.9s", delay: "-7.1s", pulseDuration: "4.4s", pulseDelay: "-0.9s" },
  { left: "88.4%", bottom: "11.2%", size: 6, orbit: "a", duration: "11.0s", delay: "-2.4s", pulseDuration: "4.9s", pulseDelay: "-2.7s" },
  { left: "92.8%", bottom: "15.2%", size: 7.5, orbit: "b", duration: "9.8s", delay: "-6.4s", pulseDuration: "4.1s", pulseDelay: "-1.7s" },
  { left: "96.2%", bottom: "8.6%", size: 6, orbit: "c", duration: "11.5s", delay: "-4.0s", pulseDuration: "5.0s", pulseDelay: "-3.1s" },
];

/**
 * Clean Day & Starlit Night painterly botanical landscape backdrop.
 * - Day: serene static painterly botanical valley.
 * - Night: subtle nocturnal aurora veil, mildly twinkling stars,
 *   a periodic falling star, and warm bottom fireflies gently looping in place.
 */
export function BotanicalHeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none bg-[var(--color-bg-canvas)]"
    >
      {/* Day Landscape */}
      <Image
        src="/hero-bg.png"
        alt=""
        fill
        priority
        fetchPriority="high"
        quality={92}
        sizes="100vw"
        className="object-cover object-bottom"
      />

      {/* Night Landscape (Starlit Nocturnal Valley — smooth crossfade) */}
      <Image
        src="/hero-bg-night.png"
        alt=""
        fill
        priority
        quality={92}
        sizes="100vw"
        className="hero-scene-night object-cover object-bottom"
      />

      {/* Night Atmospheric Motion Graphics */}
      <div className="hero-atmosphere-night absolute inset-0 overflow-hidden">
        {/* Subtle barely-noticeable nocturnal aurora / starlit veil */}
        <div className="night-aurora-a absolute -top-[10%] left-[-12%] h-[58%] w-[124%]" />
        <div className="night-aurora-b absolute top-[4%] left-[-8%] h-[50%] w-[116%]" />

        {/* Mildly blinking sky stars */}
        <div className="absolute inset-x-0 top-0 h-[56%]">
          {NIGHT_STARS.map((star, index) => (
            <span
              key={index}
              className={`night-star ${star.glint ? "night-star-glint" : ""}`}
              style={
                {
                  left: star.left,
                  top: star.top,
                  width: `${star.size}px`,
                  height: `${star.size}px`,
                  backgroundColor: star.tint,
                  color: star.tint,
                  "--twinkle-dur": star.duration,
                  "--twinkle-delay": star.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Periodic subtle falling star (shooting star) */}
        <div className="night-shooting-star-anchor absolute left-[64%] top-[9%]">
          <span className="night-shooting-star" />
        </div>

        {/* Gentle looping warm fireflies near the bottom foliage & grass */}
        <div className="absolute inset-x-0 bottom-0 h-[34%]">
          {NIGHT_FIREFLIES.map((fly, index) => (
            <span
              key={index}
              className={`night-firefly night-firefly-${fly.orbit}`}
              style={
                {
                  left: fly.left,
                  bottom: fly.bottom,
                  width: `${fly.size}px`,
                  height: `${fly.size}px`,
                  "--fly-dur": fly.duration,
                  "--fly-delay": fly.delay,
                  "--pulse-dur": fly.pulseDuration,
                  "--pulse-delay": fly.pulseDelay,
                } as React.CSSProperties
              }
            >
              <span className="night-firefly-core" />
            </span>
          ))}
        </div>
      </div>

      {/* Subtle top veil reinforcing typography contrast */}
      <div
        className="absolute inset-0 transition-opacity duration-200"
        style={{
          background:
            "linear-gradient(180deg, var(--hero-veil-top) 0%, var(--hero-veil-mid) 46%, var(--hero-veil-end) 76%)",
        }}
      />
    </div>
  );
}
