import { Leaderboard, NeonButton, Key, TitleLogo } from "./parts";
import type { ScoreEntry } from "../game/scores";
import type { RunResult } from "../game/engine";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto p-3 [touch-action:pan-y] sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#07041a]/85 via-[#0b0526]/60 to-[#07041a]/90" />
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            "radial-gradient(ellipse at 50% 30%, rgba(255,46,136,0.25), transparent 60%), radial-gradient(ellipse at 50% 90%, rgba(34,224,255,0.18), transparent 60%)",
        }}
      />
      <div className="anim-in relative w-full max-w-lg">{children}</div>
    </div>
  );
}

/* ---------------- START ---------------- */
export function StartScreen({
  onPlay,
  scores,
  muted,
  onToggleMute,
}: {
  onPlay: () => void;
  scores: ScoreEntry[];
  muted: boolean;
  onToggleMute: () => void;
}) {
  const best = scores.length ? scores[0].score : 0;
  return (
    <Shell>
      <div className="panel flex flex-col items-center gap-4 rounded-3xl p-5 sm:p-7">
        <TitleLogo />
        <p className="-mt-2 text-center text-xs tracking-[0.35em] text-cyan-200/70 uppercase">
          Endless Subway Runner
        </p>

        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          className="btn-neon font-display pointer-events-auto w-full rounded-2xl px-8 py-4 text-xl font-black tracking-[0.2em] text-white anim-pulse-soft"
        >
          ▶ PLAY
        </button>
        <div className="-mt-2 text-center text-[11px] text-white/45">
          Tap / <Key>Space</Key> to start · swipe or use arrow keys
        </div>

        <div className="grid w-full grid-cols-2 gap-2 text-left">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="font-display mb-2 text-[10px] tracking-[0.25em] text-pink-200/80">KEYBOARD</div>
            <ul className="space-y-1 text-[11px] text-white/70">
              <li>
                <Key>←</Key> <Key>→</Key> switch lane
              </li>
              <li>
                <Key>↑</Key>/<Key>Space</Key> jump
              </li>
              <li>
                <Key>↓</Key> slide / fast-fall
              </li>
              <li>
                <Key>P</Key> pause · <Key>R</Key> restart
              </li>
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="font-display mb-2 text-[10px] tracking-[0.25em] text-cyan-200/80">TOUCH</div>
            <ul className="space-y-1 text-[11px] text-white/70">
              <li>⬅ ➡ swipe to change lane</li>
              <li>⬆ swipe up or tap to jump</li>
              <li>⬇ swipe down to slide</li>
              <li>grab 🪙 for combo multipliers</li>
            </ul>
          </div>
        </div>

        <div className="w-full">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-display text-[10px] tracking-[0.25em] text-amber-200/80">TOP RUNS</span>
            <span className="font-display text-[10px] tracking-widest text-white/40">
              BEST {best.toLocaleString()}
            </span>
          </div>
          <Leaderboard scores={scores.slice(0, 3)} compact />
        </div>

        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          className="pointer-events-auto self-center rounded-full border border-white/15 px-3 py-1 text-[10px] tracking-widest text-white/50 uppercase hover:text-white"
        >
          sound: {muted ? "off" : "on"}
        </button>
      </div>
    </Shell>
  );
}

/* ---------------- PAUSE ---------------- */
export function PauseOverlay({
  onResume,
  onRestart,
  onMenu,
  muted,
  onToggleMute,
}: {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  return (
    <Shell>
      <div className="panel anim-pop flex flex-col items-center gap-4 rounded-3xl p-6">
        <div className="font-display neon-text text-3xl font-black tracking-[0.3em] text-white sm:text-4xl">
          PAUSED
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <NeonButton onClick={onResume} hint="P">
            Resume
          </NeonButton>
          <NeonButton onClick={onRestart} variant="pink" hint="R">
            Restart
          </NeonButton>
          <NeonButton onClick={onMenu} variant="ghost">
            Menu
          </NeonButton>
        </div>
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          className="pointer-events-auto rounded-full border border-white/15 px-3 py-1 text-[10px] tracking-widest text-white/50 uppercase hover:text-white"
        >
          sound: {muted ? "off" : "on"}
        </button>
      </div>
    </Shell>
  );
}

/* ---------------- GAME OVER ---------------- */
export function GameOverScreen({
  result,
  scores,
  savedDate,
  isRecord,
  name,
  onNameChange,
  onRetry,
  onMenu,
}: {
  result: RunResult;
  scores: ScoreEntry[];
  savedDate: number;
  isRecord: boolean;
  name: string;
  onNameChange: (n: string) => void;
  onRetry: () => void;
  onMenu: () => void;
}) {
  const rank = scores.findIndex((s) => s.date === savedDate);
  return (
    <Shell>
      <div className="panel anim-pop flex flex-col items-center gap-4 rounded-3xl p-5 sm:p-6">
        <div className="font-display text-[10px] tracking-[0.4em] text-pink-300/80 uppercase">
          {isRecord ? "New Personal Best" : "Run Over"}
        </div>
        <div
          className="font-display neon-text-pink text-5xl leading-none font-black text-white sm:text-6xl"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {result.score.toLocaleString()}
        </div>

        <div className="grid w-full grid-cols-3 gap-2 text-center">
          {[
            { k: "COINS", v: `🪙 ${result.coins}`, c: "text-amber-200" },
            { k: "DISTANCE", v: `${result.dist}m`, c: "text-cyan-200" },
            { k: "RANK", v: rank >= 0 ? `#${rank + 1}` : "—", c: "text-pink-200" },
          ].map((s) => (
            <div key={s.k} className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-2">
              <div className="font-display text-[9px] tracking-[0.2em] text-white/40">{s.k}</div>
              <div className={`font-display text-base font-black ${s.c}`}>{s.v}</div>
            </div>
          ))}
        </div>

        <div className="flex w-full items-center gap-2">
          <span className="font-display text-[10px] tracking-[0.2em] text-white/40">NAME</span>
          <input
            value={name}
            maxLength={10}
            onChange={(e) => onNameChange(e.target.value.toUpperCase())}
            onPointerDown={(e) => e.stopPropagation()}
            className="font-display pointer-events-auto min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm font-bold tracking-widest text-cyan-100 outline-none focus:border-cyan-300/60"
            placeholder="YOU"
          />
        </div>

        <div className="max-h-[34vh] w-full overflow-y-auto pr-1">
          <Leaderboard scores={scores} highlight={savedDate} />
        </div>

        <div className="flex w-full flex-wrap justify-center gap-2">
          <NeonButton onClick={onRetry} hint="R">
            ↻ Run again
          </NeonButton>
          <NeonButton onClick={onMenu} variant="ghost" hint="Esc">
            Menu
          </NeonButton>
        </div>
      </div>
    </Shell>
  );
}
