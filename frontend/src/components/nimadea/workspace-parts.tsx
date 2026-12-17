"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Copy, FileText, Layers, Plus, Square } from "lucide-react";

import { cn } from "@/lib/utils";

import { Alert, Button, ProgressBar } from "./ui";

export const smallCaps = "text-[13px] font-semibold uppercase tracking-wider text-muted-foreground";

/* ---------------------------------------------------------------
   Chat history sidebar (a fixed column from 860px, a drawer below)
---------------------------------------------------------------- */

export type QuestionEntry = { index: number; text: string };

export function ChatSidebar({
  questions,
  open,
  onClose,
  onNewChat,
  onSelectQuestion,
  newChatDisabled,
  children,
}: {
  questions: QuestionEntry[];
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelectQuestion: (index: number) => void;
  newChatDisabled?: boolean;
  /** Extra sidebar content shown under the history (the document list for now). */
  children?: ReactNode;
}) {
  const asideRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // While the drawer is open: move focus into it, close on Escape or when the screen grows
  // to the desktop layout, and give focus back to the hamburger when it closes.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    asideRef.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();
    const wide = window.matchMedia("(min-width: 860px)");
    const onWide = () => {
      if (wide.matches) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    wide.addEventListener("change", onWide);
    document.addEventListener("keydown", onKey);
    return () => {
      wide.removeEventListener("change", onWide);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  return (
    <aside
      ref={asideRef}
      aria-label="Chat history"
      className={cn(
        "w-full min-w-0 flex-col gap-4 overflow-y-auto border-r border-border bg-sidebar p-4 min-[860px]:static min-[860px]:flex min-[860px]:w-[300px] min-[860px]:shrink-0",
        open ? "fixed inset-x-0 bottom-0 top-16 z-40 flex" : "hidden",
      )}
    >
      <Button className="w-full shrink-0" onClick={onNewChat} disabled={newChatDisabled}>
        <Plus className="size-5 shrink-0" aria-hidden="true" />
        New chat
      </Button>

      <div className="shrink-0">
        <h2 className={cn(smallCaps, "font-sans")}>This chat</h2>
        {questions.length === 0 ? (
          <p className="mt-2 text-muted-foreground">No questions yet. Ask your first question.</p>
        ) : (
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {questions.map((q) => (
              <li key={q.index}>
                <button
                  type="button"
                  onClick={() => onSelectQuestion(q.index)}
                  className="flex min-h-11 w-full min-w-0 items-center rounded-[12px] px-3 text-left text-[15px] font-medium hover:bg-raised"
                >
                  <span className="block w-full truncate">{q.text}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {children}
    </aside>
  );
}

/* ---------------------------------------------------------------
   Messages
---------------------------------------------------------------- */

export function StudentMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] min-[860px]:max-w-[75%] whitespace-pre-wrap break-words rounded-[18px] rounded-br-[4px] bg-primary px-4 py-3 text-primary-foreground">
        <span className="sr-only">You asked: </span>
        {children}
      </div>
    </div>
  );
}

export type SourceItem = { key: string; label: string; details: { name: string; value: string }[] };

export function AnswerMessage({
  children,
  sources = [],
  openSource,
  onToggleSource,
  onCopy,
  onFlashcards,
}: {
  children: ReactNode;
  sources?: SourceItem[];
  openSource: number | null;
  onToggleSource: (index: number) => void;
  /** Leave out for messages that are not plain answers (quiz, flashcards). */
  onCopy?: () => void;
  onFlashcards?: () => void;
}) {
  const shown = openSource === null ? undefined : sources[openSource];
  const detailsId = `source-details-${openSource ?? "none"}-${sources[0]?.key ?? "x"}`;
  return (
    <article aria-label="Answer" className="min-w-0 rounded-[18px] rounded-bl-[4px] border border-border bg-surface p-4 min-[860px]:p-5">
      <div className="min-w-0">{children}</div>
      {sources.length > 0 && (
        <div className="mt-4">
          <h3 className={cn(smallCaps, "font-sans")}>Sources</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {sources.map((s, i) => {
              const open = openSource === i;
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? detailsId : undefined}
                  onClick={() => onToggleSource(i)}
                  className={cn(
                    "inline-flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-full border px-4 py-1.5 text-left text-sm font-medium active:scale-[0.98]",
                    open ? "border-primary bg-raised" : "border-border-strong hover:bg-raised",
                  )}
                >
                  <FileText className="size-4 shrink-0 text-link" aria-hidden="true" />
                  <span className="min-w-0 break-words">{s.label}</span>
                  <ChevronDown
                    className={cn("size-4 shrink-0 transition-transform duration-150", open && "rotate-180")}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
          {shown && (
            <dl id={detailsId} className="mt-3 rounded-r-[12px] border-l-4 border-primary bg-raised p-3 text-sm">
              {shown.details.map((d) => (
                <div key={d.name} className="flex flex-wrap gap-x-2">
                  <dt className="font-semibold">{d.name}:</dt>
                  <dd className="min-w-0 break-words">{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      {(onCopy || onFlashcards) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {onCopy && (
            <Button size="sm" variant="outline" onClick={onCopy}>
              <Copy className="size-4 shrink-0" aria-hidden="true" />
              Copy answer
            </Button>
          )}
          {onFlashcards && (
            <Button size="sm" variant="warning" onClick={onFlashcards}>
              <Layers className="size-4 shrink-0" aria-hidden="true" />
              Make flashcards
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

/* ---------------------------------------------------------------
   Waiting card
---------------------------------------------------------------- */

export type Pending = { question: string; deep: boolean; startedAt: number; documents: number };

/** After this long the request is past the server's first-model wait (GEMINI_CHAT_TIMEOUT, 40 s by default). */
export const SLOW_AFTER_MS = 40_000;

export function WaitingCard({ pending, onStop }: { pending: Pending; onStop: () => void }) {
  const [now, setNow] = useState(pending.startedAt);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  const elapsed = Math.max(0, now - pending.startedAt);
  // The server gives no progress, so this line is only an estimate that eases towards the end.
  const estimate = Math.min(96, 96 * (1 - Math.exp(-elapsed / (pending.deep ? 20_000 : 8_000))));
  const docs = pending.documents;
  return (
    <div className="rounded-[18px] rounded-bl-[4px] border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="min-w-0 font-semibold">
          Searching {docs} selected {docs === 1 ? "document" : "documents"} and writing your answer
        </p>
        <p className="shrink-0 text-sm tabular-nums text-muted-foreground">{Math.floor(elapsed / 1000)} s</p>
      </div>
      <ProgressBar className="mt-3" value={estimate} tone={pending.deep ? "purple" : "primary"} label="Answer progress (estimate)" />
      {elapsed >= SLOW_AFTER_MS && (
        <Alert tone="warning" role="status" className="mt-3">
          Taking longer than usual. The main model may be busy, so the server can switch to a backup. Your question is safe.
        </Alert>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">
          {pending.deep ? "Deep dive answers take longer than Quick ones." : "Quick answers are the faster option."}
        </p>
        <Button size="sm" variant="danger" onClick={onStop}>
          <Square className="size-4 shrink-0" aria-hidden="true" />
          Stop
        </Button>
      </div>
    </div>
  );
}
