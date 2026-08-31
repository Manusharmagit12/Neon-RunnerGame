import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Game, type Action, type Phase, type RunResult } from "./game/engine";
import { audio } from "./game/audio";
import {
  isHighScore,
  loadMuted,
  loadName,
  loadScores,
  renameEntry,
  saveMuted,
  saveName,
  saveScore,
  type ScoreEntry,
} from "./game/scores";
import HUD from "./ui/HUD";
import { GameOverScreen, PauseOverlay, StartScreen } from "./ui/screens";

const KEY_ACTIONS: Record<string, Action> = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowup: "jump",
  w: "jump",
  " ": "jump",
  spacebar: "jump",
  arrowdown: "slide",
  s: "slide",
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const game = useMemo(() => new Game(), []);

  const [phase, setPhase] = useState<Phase>("ready");
  const [scores, setScores] = useState<ScoreEntry[]>(() => loadScores());
  const [result, setResult] = useState<RunResult | null>(null);
  const [savedDate, setSavedDate] = useState(0);
  const [isRecord, setIsRecord] = useState(false);
  const [name, setName] = useState(() => loadName() || "YOU");
  const [muted, setMuted] = useState(() => loadMuted());
  const [hint, setHint] = useState(false);
  const nameRef = useRef(name);
  nameRef.current = name;

  /* ---------- engine boot ---------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    game.onPhase = (p) => setPhase(p);
    game.onOver = (r) => {
      const entry: ScoreEntry = {
        name: (nameRef.current || "YOU").slice(0, 10) || "YOU",
        score: r.score,
        coins: r.coins,
        dist: r.dist,
        date: Date.now(),
      };
      const record = isHighScore(r.score);
      setScores(saveScore(entry));
      setSavedDate(entry.date);
      setIsRecord(record);
      setResult(r);
    };
    game.mount(canvas);

    const ro = new ResizeObserver(() => game.resize());
    if (wrapRef.current) ro.observe(wrapRef.current);
    const onWinResize = () => game.resize();
    window.addEventListener("resize", onWinResize);
    window.addEventListener("orientationchange", onWinResize);

    const onVis = () => {
      if (document.hidden) game.pause();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onVis);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onWinResize);
      window.removeEventListener("orientationchange", onWinResize);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onVis);
      game.unmount();
    };
  }, [game]);

  useEffect(() => {
    audio.setMuted(muted);
    saveMuted(muted);
  }, [muted]);

  /* ---------- actions ---------- */
  const startRun = useCallback(() => {
    audio.init();
    audio.ui();
    setResult(null);
    setSavedDate(0);
    setIsRecord(false);
    game.startRun();
    setHint(true);
    window.setTimeout(() => setHint(false), 2400);
  }, [game]);

  const toMenu = useCallback(() => {
    audio.ui();
    audio.stopMusic(0.3);
    setResult(null);
    game.toReady();
  }, [game]);

  const changeName = useCallback(
    (n: string) => {
      const clean = n.slice(0, 10);
      setName(clean);
      saveName(clean);
      setScores((prev) => renameEntry(prev, savedDate, clean || "YOU"));
    },
    [savedDate],
  );

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      const act = KEY_ACTIONS[k];
      audio.init();

      if (act) {
        e.preventDefault();
        if (phase === "over") {
          if (act === "jump") startRun();
          return;
        }
        if (phase === "paused") return;
        game.input(act);
        return;
      }

      if (k === "p" || k === "escape") {
        e.preventDefault();
        if (phase === "over") {
          toMenu();
        } else {
          game.togglePause();
        }
      } else if (k === "r") {
        e.preventDefault();
        startRun();
      } else if (k === "m") {
        setMuted((m) => !m);
      } else if (k === "enter") {
        e.preventDefault();
        if (phase === "ready" || phase === "over") startRun();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, phase, startRun, toMenu]);

  /* ---------- touch / pointer gestures ---------- */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const g = { id: -1, x: 0, y: 0, t: 0, moved: 0, fired: false, cool: 0 };

    const down = (e: PointerEvent) => {
      if (g.id !== -1) return;
      audio.init();
      g.id = e.pointerId;
      g.x = e.clientX;
      g.y = e.clientY;
      g.t = performance.now();
      g.moved = 0;
      g.fired = false;
      g.cool = 0;
      el.setPointerCapture?.(e.pointerId);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      g.moved = Math.max(g.moved, Math.hypot(dx, dy));
      const thresh = Math.max(22, Math.min(window.innerWidth, window.innerHeight) * 0.05);
      if (performance.now() < g.cool) return;
      if (Math.abs(dx) < thresh && Math.abs(dy) < thresh) return;
      const act: Action = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "slide" : "jump";
      g.fired = true;
      g.cool = performance.now() + 70;
      g.x = e.clientX;
      g.y = e.clientY;
      if (phase === "ready") {
        if (act === "jump" || act === "slide") startRun();
      } else if (phase === "running") {
        game.input(act);
      } else if (phase === "over") {
        if (act === "jump") startRun();
      }
    };

    const up = (e: PointerEvent) => {
      if (e.pointerId !== g.id) return;
      g.id = -1;
      const dt = performance.now() - g.t;
      if (!g.fired && dt < 300 && g.moved < 20) {
        if (phase === "ready") startRun();
        else if (phase === "running") game.input("jump");
        else if (phase === "over") startRun();
      }
    };

    const cancel = (e: PointerEvent) => {
      if (e.pointerId === g.id) g.id = -1;
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    const noCtx = (e: Event) => e.preventDefault();
    el.addEventListener("contextmenu", noCtx);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("contextmenu", noCtx);
    };
  }, [game, phase, startRun]);

  const paused = phase === "paused";

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#07041a]">
      <div className="game-atmosphere" aria-hidden="true">
        <div className="atmosphere-aurora" />
        <div className="atmosphere-scanlines" />
        <div className="atmosphere-noise" />
        <div className="atmosphere-vignette" />
      </div>
      <div ref={wrapRef} className="absolute inset-0 touch-none">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>

      {(phase === "running" || phase === "dying") && (
        <HUD game={game} muted={muted} onToggleMute={() => setMuted((m) => !m)} onPause={() => game.pause()} />
      )}

      {/* control hint toast */}
      {hint && phase === "running" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-16 z-20 flex justify-center sm:bottom-24">
          <div className="anim-in rounded-full border border-cyan-300/30 bg-black/55 px-4 py-2 text-center text-[11px] tracking-widest text-cyan-100/90 uppercase">
            swipe / arrows to dodge · up = jump · down = slide
          </div>
        </div>
      )}

      {phase === "ready" && (
        <StartScreen onPlay={startRun} scores={scores} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
      )}

      {paused && (
        <PauseOverlay
          onResume={() => game.togglePause()}
          onRestart={startRun}
          onMenu={toMenu}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
        />
      )}

      {phase === "over" && result && (
        <GameOverScreen
          result={result}
          scores={scores}
          savedDate={savedDate}
          isRecord={isRecord}
          name={name}
          onNameChange={changeName}
          onRetry={startRun}
          onMenu={toMenu}
        />
      )}
    </div>
  );
}
