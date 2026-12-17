"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { Button, Card } from "@/components/nimadea/ui";
import { authFetch } from "@/lib/api";

type Phase = "focus" | "short" | "long";
type Config = { focus: number; short: number; long: number; cycle: number };

const DEFAULTS: Config = { focus: 25, short: 5, long: 15, cycle: 4 };
// Shorter stretches are held back and added to the next one.
const MIN_LOG_SECONDS = 60;

const LABELS: Record<Phase, string> = { focus: "Focus", short: "Short break", long: "Long break" };

function positive(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.min(Math.round(value), 240) : fallback;
}

function phaseSeconds(phase: Phase, config: Config) {
  return config[phase] * 60;
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes.toString().padStart(2, "0")}:${(totalSeconds % 60).toString().padStart(2, "0")}`;
}

function minutesLabel(seconds: number) {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

/**
 * A pomodoro timer for one notebook. Focus time is added to the notebook's
 * studied hours automatically (when a session ends, on pause, and when the
 * page is left), or on demand with "End & log". Breaks are never logged.
 */
export default function WorkspaceStudyTimer({
  workspaceId,
  onHoursLogged,
}: {
  workspaceId: string;
  onHoursLogged?: () => void;
}) {
  const [config, setConfig] = useState<Config>(DEFAULTS);
  const [phase, setPhase] = useState<Phase>("focus");
  const [completed, setCompleted] = useState(0);
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(DEFAULTS.focus * 60);
  const [note, setNote] = useState("");

  // Mirrors of state for code that runs outside a render (timers, page exit).
  const live = useRef({ phase, config, remaining, running, completed });
  const endAt = useRef(0);
  // Focus seconds of this session already handed to the logger.
  const claimed = useRef(0);
  // Focus seconds waiting to be logged (too short so far, or a failed request).
  const pending = useRef(0);
  const logged = useRef(onHoursLogged);

  useEffect(() => {
    live.current = { phase, config, remaining, running, completed };
    logged.current = onHoursLogged;
  });

  const secondsLeft = useCallback(() => {
    const { running: isRunning, remaining: stored } = live.current;
    return isRunning ? Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000)) : stored;
  }, []);

  /** Adds `earned` focus seconds to the notebook. Returns the seconds saved. */
  const log = useCallback(
    async (earned: number, keepalive = false) => {
      const total = pending.current + earned;
      if (total < MIN_LOG_SECONDS) {
        pending.current = total;
        return 0;
      }
      pending.current = 0;
      try {
        const response = await authFetch(`/api/workspaces/${workspaceId}/`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studied_hours_add: Number((total / 3600).toFixed(4)) }),
          keepalive,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        logged.current?.();
        return total;
      } catch (error) {
        console.error("Failed to log study session:", error);
        pending.current = total;
        return 0;
      }
    },
    [workspaceId]
  );

  /** Logs the focus time that has passed since the last log. */
  const logElapsed = useCallback(
    (keepalive = false) => {
      const { phase: current, config: cfg } = live.current;
      if (current !== "focus") return Promise.resolve(0);
      const elapsed = phaseSeconds("focus", cfg) - secondsLeft();
      const earned = Math.max(0, elapsed - claimed.current);
      claimed.current += earned;
      return log(earned, keepalive);
    },
    [log, secondsLeft]
  );

  const enterPhase = useCallback((next: Phase) => {
    claimed.current = 0;
    setPhase(next);
    setRemaining(phaseSeconds(next, live.current.config));
    setRunning(false);
    live.current = { ...live.current, phase: next, running: false };
  }, []);

  const finishPhase = useCallback(async () => {
    const { phase: current, config: cfg, completed: done } = live.current;
    setRunning(false);
    live.current = { ...live.current, running: false, remaining: 0 };

    if (current !== "focus") {
      enterPhase("focus");
      setNote("Break over. Ready when you are.");
      return;
    }

    const earned = phaseSeconds("focus", cfg) - claimed.current;
    const total = done + 1;
    setCompleted(total);
    enterPhase(total % cfg.cycle === 0 ? "long" : "short");
    const saved = await log(earned);
    setNote(saved ? `Focus session complete. ${minutesLabel(saved)} logged.` : "Focus session complete.");
  }, [enterPhase, log]);

  // Read the student's pomodoro lengths from their settings.
  useEffect(() => {
    let cancelled = false;
    authFetch("/api/auth/settings/")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const next: Config = {
          focus: positive(data.pomodoro_study_duration, DEFAULTS.focus),
          short: positive(data.pomodoro_short_break, DEFAULTS.short),
          long: positive(data.pomodoro_long_break, DEFAULTS.long),
          cycle: positive(data.pomodoro_sessions_before_long_break, DEFAULTS.cycle),
        };
        setConfig(next);
        // Only an untouched timer takes the new length straight away.
        if (!live.current.running && claimed.current === 0) {
          setRemaining(phaseSeconds(live.current.phase, next));
        }
        live.current = { ...live.current, config: next };
      })
      .catch(() => {
        // The defaults are fine without settings.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Count down against the clock so a throttled background tab stays accurate.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      // A phase that has just finished must not finish twice before the re-render.
      if (!live.current.running) return;
      const left = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) finishPhase();
    }, 250);
    return () => window.clearInterval(id);
  }, [running, finishPhase]);

  // Save focus time when the tab is hidden or closed, or the student navigates away.
  useEffect(() => {
    const saveNow = () => {
      logElapsed(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    window.addEventListener("pagehide", saveNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", saveNow);
      document.removeEventListener("visibilitychange", onVisibility);
      saveNow();
    };
  }, [logElapsed]);

  const start = () => {
    endAt.current = Date.now() + remaining * 1000;
    live.current = { ...live.current, running: true };
    setNote("");
    setRunning(true);
  };

  const pause = () => {
    const left = secondsLeft();
    live.current = { ...live.current, running: false, remaining: left };
    setRemaining(left);
    setRunning(false);
    logElapsed().then((saved) => setNote(saved ? `Paused. ${minutesLabel(saved)} logged.` : "Paused."));
  };

  const endAndLog = async () => {
    const left = secondsLeft();
    live.current = { ...live.current, running: false, remaining: left };
    setRunning(false);
    const saved = await logElapsed();
    const waiting = pending.current;
    enterPhase("focus");
    if (saved) setNote(`Session ended. ${minutesLabel(saved)} logged.`);
    else if (waiting > 0) setNote("Under a minute so far, so it will be added to your next session.");
    else setNote("Session ended.");
  };

  const skipBreak = () => {
    enterPhase("focus");
    setNote("");
  };

  const isFocus = phase === "focus";
  const startedFocus = isFocus && remaining < phaseSeconds("focus", config);
  const position = (completed % config.cycle) + 1;

  return (
    <Card className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 p-3">
      <div className="min-w-0">
        <p
          className={`text-[13px] font-semibold uppercase tracking-wider ${isFocus ? "text-warning" : "text-success"}`}
        >
          {isFocus ? "Focus timer" : LABELS[phase]}
          {isFocus ? ` ${position}/${config.cycle}` : ""}
        </p>
        <p
          role="timer"
          aria-label={`${LABELS[phase]} time left`}
          className="font-display text-3xl font-bold tabular-nums"
        >
          {formatTime(remaining)}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={isFocus ? "warning" : "success"}
          onClick={running ? pause : start}
          title={running ? "Pause (logs your focus time so far)" : isFocus ? "Start focusing" : "Start break"}
        >
          {running ? (
            <Pause className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Play className="size-4 shrink-0" aria-hidden="true" />
          )}
          {running ? "Pause" : "Start"}
        </Button>

        {isFocus ? (
          startedFocus && (
            <Button
              size="sm"
              variant="outline"
              onClick={endAndLog}
              title="End this session now, log the focus time and reset the clock"
            >
              <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
              End &amp; log
            </Button>
          )
        ) : (
          <Button size="sm" variant="outline" onClick={skipBreak} title="Skip the break and start focusing">
            <SkipForward className="size-4 shrink-0" aria-hidden="true" />
            Skip break
          </Button>
        )}
      </div>

      {note && (
        <p role="status" className="w-full min-w-0 break-words text-sm text-muted-foreground">
          {note}
        </p>
      )}
    </Card>
  );
}
