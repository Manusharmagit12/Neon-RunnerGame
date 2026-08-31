import { useEffect, useRef } from "react";
import type { Game } from "../game/engine";

function Pill({
  color,
  label,
  barRef,
  wrapRef,
}: {
  color: string;
  label: string;
  barRef: React.RefObject<HTMLDivElement | null>;
  wrapRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={wrapRef}
      className="flex items-center gap-2 rounded-full border px-2.5 py-1 opacity-0 transition-opacity duration-200"
      style={{
        borderColor: `${color}66`,
        background: `linear-gradient(90deg, ${color}22, transparent)`,
        boxShadow: `0 0 14px -4px ${color}`,
      }}
    >
      <span
        className="font-display text-[10px] font-800 tracking-widest"
        style={{ color, fontWeight: 800 }}
      >
        {label}
      </span>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/10 sm:w-20">
        <div ref={barRef} className="h-full rounded-full" style={{ width: "0%", background: color }} />
      </div>
    </div>
  );
}

export default function HUD({
  game,
  muted,
  onToggleMute,
  onPause,
}: {
  game: Game;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
}) {
  const scoreRef = useRef<HTMLDivElement>(null);
  const coinRef = useRef<HTMLDivElement>(null);
  const distRef = useRef<HTMLDivElement>(null);
  const multRef = useRef<HTMLDivElement>(null);
  const comboRef = useRef<HTMLDivElement>(null);
  const multWrapRef = useRef<HTMLDivElement>(null);
  const shieldBar = useRef<HTMLDivElement>(null);
  const shieldWrap = useRef<HTMLDivElement>(null);
  const magnetBar = useRef<HTMLDivElement>(null);
  const magnetWrap = useRef<HTMLDivElement>(null);
  const boostBar = useRef<HTMLDivElement>(null);
  const boostWrap = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    let lastCoins = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = game.stats;
      if (scoreRef.current) scoreRef.current.textContent = Math.floor(s.score).toLocaleString();
      if (distRef.current) distRef.current.textContent = `${Math.floor(s.dist)}m`;
      if (coinRef.current) {
        coinRef.current.textContent = String(s.coins);
        if (s.coins !== lastCoins) {
          if (lastCoins >= 0) {
            const el = coinRef.current.parentElement;
            if (el) {
              el.classList.remove("score-pop");
              void el.offsetWidth;
              el.classList.add("score-pop");
            }
          }
          lastCoins = s.coins;
        }
      }
      if (multRef.current && multWrapRef.current) {
        const on = s.mult > 1;
        multWrapRef.current.style.opacity = on ? "1" : "0.35";
        multRef.current.textContent = `x${s.mult}`;
        multRef.current.style.color = s.mult >= 4 ? "#ffd23f" : s.mult >= 2 ? "#ff8ac4" : "#9fb2d8";
      }
      if (comboRef.current) comboRef.current.style.width = `${(s.combo * 100).toFixed(0)}%`;
      if (speedRef.current) speedRef.current.style.width = `${(s.speedPct * 100).toFixed(1)}%`;
      if (shieldBar.current && shieldWrap.current) {
        shieldWrap.current.style.opacity = s.shield > 0 ? "1" : "0";
        shieldBar.current.style.width = `${(s.shield * 100).toFixed(0)}%`;
      }
      if (magnetBar.current && magnetWrap.current) {
        magnetWrap.current.style.opacity = s.magnet > 0 ? "1" : "0";
        magnetBar.current.style.width = `${(s.magnet * 100).toFixed(0)}%`;
      }
      if (boostBar.current && boostWrap.current) {
        boostWrap.current.style.opacity = s.boost > 0 ? "1" : "0";
        boostBar.current.style.width = `${(s.boost * 100).toFixed(0)}%`;
      }
      if (fpsRef.current) fpsRef.current.textContent = `${s.fps}`;
      return;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game]);

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {/* speed meter */}
      <div className="absolute left-0 right-0 top-0 h-[3px] bg-white/5">
        <div
          ref={speedRef}
          className="h-full transition-[width] duration-150"
          style={{
            width: "0%",
            background: "linear-gradient(90deg,#22e0ff,#8b5cf6 55%,#ff2e88)",
            boxShadow: "0 0 12px rgba(255,46,136,0.8)",
          }}
        />
      </div>

      <div className="flex items-start justify-between p-3 sm:p-5">
        {/* score block */}
        <div className="anim-in">
          <div className="font-display text-[10px] tracking-[0.3em] text-cyan-200/70">SCORE</div>
          <div
            ref={scoreRef}
            className="font-display neon-text text-3xl leading-none font-black text-white sm:text-5xl"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            0
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div
              ref={multWrapRef}
              className="rounded-md border border-white/15 bg-black/35 px-1.5 py-0.5 transition-opacity"
            >
              <div ref={multRef} className="font-display text-xs font-black sm:text-sm">
                x1
              </div>
            </div>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10 sm:w-24">
              <div
                ref={comboRef}
                className="h-full"
                style={{
                  width: "0%",
                  background: "linear-gradient(90deg,#ffd23f,#ff2e88)",
                  boxShadow: "0 0 10px rgba(255,210,63,0.8)",
                }}
              />
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-1.5">
            <Pill color="#c4b5fd" label="SHIELD" barRef={shieldBar} wrapRef={shieldWrap} />
            <Pill color="#7df9ff" label="MAGNET" barRef={magnetBar} wrapRef={magnetWrap} />
            <Pill color="#ffb03a" label="BOOST" barRef={boostBar} wrapRef={boostWrap} />
          </div>
        </div>

        {/* right cluster */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                onPause();
              }}
              className="btn-neon pointer-events-auto grid h-9 w-9 place-items-center rounded-xl text-cyan-100 sm:h-10 sm:w-10"
              aria-label="Pause"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleMute();
              }}
              className="btn-neon pointer-events-auto grid h-9 w-9 place-items-center rounded-xl text-cyan-100 sm:h-10 sm:w-10"
              aria-label="Toggle sound"
            >
              {muted ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5 6 9H3v6h3l5 4V5z" />
                  <path d="m16 9 5 6M21 9l-5 6" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5 6 9H3v6h3l5 4V5z" />
                  <path d="M16 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" />
                </svg>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-amber-300/30 bg-black/40 px-3 py-1.5">
            <span className="text-base leading-none">🪙</span>
            <div
              ref={coinRef}
              className="font-display text-lg leading-none font-black text-amber-200 sm:text-2xl"
              style={{ fontVariantNumeric: "tabular-nums", textShadow: "0 0 12px rgba(255,210,63,0.7)" }}
            >
              0
            </div>
          </div>
          <div
            ref={distRef}
            className="font-display text-xs tracking-widest text-cyan-200/80 sm:text-sm"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            0m
          </div>
          <span ref={fpsRef} className="font-display text-[9px] tracking-widest text-white/25">
            60
          </span>
        </div>
      </div>
    </div>
  );
}
