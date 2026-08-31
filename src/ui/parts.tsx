import type { ReactNode } from "react";
import type { ScoreEntry } from "../game/scores";

export function NeonButton({
  children,
  onClick,
  variant = "primary",
  className = "",
  hint,
}: {
  children: ReactNode;
  onClick: () => void;
  variant?: "primary" | "ghost" | "pink";
  className?: string;
  hint?: string;
}) {
  const styles =
    variant === "primary"
      ? "text-white"
      : variant === "pink"
        ? "text-pink-100 border-pink-400/60"
        : "text-cyan-100/90 border-white/15 bg-white/5 shadow-none";
  return (
    <button
      onPointerDown={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`btn-neon font-display pointer-events-auto relative rounded-xl px-5 py-3 text-sm font-black tracking-widest uppercase ${styles} ${className}`}
    >
      {children}
      {hint && (
        <span className="ml-2 hidden rounded border border-white/20 px-1.5 py-0.5 text-[9px] tracking-normal opacity-60 sm:inline">
          {hint}
        </span>
      )}
    </button>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <span className="inline-grid min-w-[1.7rem] place-items-center rounded-md border border-white/20 bg-white/10 px-1.5 py-0.5 font-display text-[10px] font-bold text-cyan-100">
      {children}
    </span>
  );
}

export function Leaderboard({
  scores,
  highlight,
  compact = false,
}: {
  scores: ScoreEntry[];
  highlight?: number;
  compact?: boolean;
}) {
  const medals = ["🥇", "🥈", "🥉"];
  if (!scores.length) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-white/40">
        No runs yet — set the first record!
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {scores.map((s, i) => {
        const hot = highlight !== undefined && s.date === highlight;
        return (
          <div
            key={`${s.date}-${i}`}
            className={`flex items-center gap-3 rounded-lg px-2.5 py-1.5 transition-colors ${
              hot
                ? "border border-amber-300/50 bg-amber-300/10"
                : i < 3
                  ? "bg-white/[0.06]"
                  : "bg-white/[0.02]"
            }`}
          >
            <span className="w-5 text-center text-xs">{medals[i] ?? <span className="text-white/35">{i + 1}</span>}</span>
            <span
              className={`font-display flex-1 truncate text-xs font-bold tracking-wider ${hot ? "text-amber-200" : "text-white/85"}`}
            >
              {s.name}
            </span>
            {!compact && (
              <span className="hidden text-[11px] text-amber-200/60 sm:inline">🪙 {s.coins}</span>
            )}
            {!compact && (
              <span className="hidden w-14 text-right text-[11px] text-cyan-200/60 sm:inline">{s.dist}m</span>
            )}
            <span
              className="font-display w-20 text-right text-sm font-black text-white"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {s.score.toLocaleString()}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function TitleLogo({ small = false }: { small?: boolean }) {
  return (
    <div className="relative">
      <h1
        className={`font-display font-black tracking-tight ${small ? "text-3xl" : "text-[2.6rem] leading-none sm:text-6xl"}`}
        style={{
          background: "linear-gradient(180deg,#ffffff 10%,#7df9ff 45%,#ff2e88 95%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          filter: "drop-shadow(0 0 18px rgba(255,46,136,0.55)) drop-shadow(0 3px 0 rgba(0,0,0,0.5))",
        }}
      >
        NEON RUSH
      </h1>
      <div
        className={`retro-grid pointer-events-none absolute inset-x-0 ${small ? "top-8 h-6" : "top-14 h-12"} opacity-40`}
      />
    </div>
  );
}
