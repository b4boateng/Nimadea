"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type ReactElement } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

/** Fixed demo content only: no API calls, no real user data. Subject: Environmental Science. */

type Slide = { title: string; text: string; Art: () => ReactElement };

const ADVANCE_MS = 6000;

// The SVGs colour themselves with these short variables, mapped to the app's live theme tokens.
const ART_VARS = {
  "--bg": "var(--background)",
  "--sf": "var(--surface)",
  "--rs": "var(--raised)",
  "--bd": "var(--border)",
  "--bd2": "var(--border-strong)",
  "--tx": "var(--foreground)",
  "--mu": "var(--muted-foreground)",
  "--pr": "var(--primary)",
  "--prF": "var(--primary-foreground)",
  "--pu": "var(--purple)",
  "--ok": "var(--success)",
  "--wa": "var(--warning)",
  "--ln": "var(--link)",
} as CSSProperties;

function AskArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Chat answering from uploaded documents" style={{ width: "100%", height: "auto", display: "block" }}><rect x="24" y="28" width="170" height="264" rx="14" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="40" y="56" textAnchor="start" style={{ fill: "var(--mu)", font: "600 12px var(--font-inter),ui-sans-serif,sans-serif" }}>Documents</text><rect x="38" y="70" width="142" height="40" rx="9" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="76" y="92" textAnchor="start" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>Carbon_Cycle</text><text x="76" y="106" textAnchor="start" style={{ fill: "var(--mu)", font: "500 9.5px var(--font-inter),ui-sans-serif,sans-serif" }}>PDF · 3.4 MB</text><rect x="48" y="80" width="16" height="20" rx="3" style={{ fill: "var(--pr)", opacity: ".85" }} /><rect x="38" y="120" width="142" height="40" rx="9" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="76" y="142" textAnchor="start" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>Climate_L2</text><text x="76" y="156" textAnchor="start" style={{ fill: "var(--mu)", font: "500 9.5px var(--font-inter),ui-sans-serif,sans-serif" }}>MD · 18 KB</text><rect x="48" y="130" width="16" height="20" rx="3" style={{ fill: "var(--pr)", opacity: ".85" }} /><rect x="38" y="170" width="142" height="40" rx="9" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="76" y="192" textAnchor="start" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>Ecosystems</text><text x="76" y="206" textAnchor="start" style={{ fill: "var(--mu)", font: "500 9.5px var(--font-inter),ui-sans-serif,sans-serif" }}>TXT · 6 KB</text><rect x="48" y="180" width="16" height="20" rx="3" style={{ fill: "var(--pr)", opacity: ".85" }} /><rect x="38" y="220" width="142" height="40" rx="9" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="76" y="242" textAnchor="start" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>Water_notes</text><text x="76" y="256" textAnchor="start" style={{ fill: "var(--mu)", font: "500 9.5px var(--font-inter),ui-sans-serif,sans-serif" }}>PDF · 1.1 MB</text><rect x="48" y="230" width="16" height="20" rx="3" style={{ fill: "var(--pr)", opacity: ".85" }} /><rect x="210" y="28" width="246" height="264" rx="14" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><rect x="300" y="44" width="142" height="38" rx="12" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="312" y="68" textAnchor="start" style={{ fill: "var(--tx)", font: "500 11px var(--font-inter),ui-sans-serif,sans-serif" }}>What is a carbon sink?</text><rect x="224" y="96" width="218" height="118" rx="12" style={{ fill: "var(--rs)", stroke: "var(--pr)", strokeWidth: "1.5" }} /><text x="240" y="118" textAnchor="start" style={{ fill: "var(--tx)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>A carbon sink absorbs more</text><text x="240" y="136" textAnchor="start" style={{ fill: "var(--tx)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>carbon than it releases, like</text><text x="240" y="154" textAnchor="start" style={{ fill: "var(--tx)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>forests, soil and oceans.</text><text x="240" y="172" textAnchor="start" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}></text><rect x="240" y="180" width="168" height="22" rx="11" style={{ fill: "var(--pr)", opacity: ".18" }} /><text x="252" y="195" textAnchor="start" style={{ fill: "var(--ln)", font: "600 10px var(--font-inter),ui-sans-serif,sans-serif" }}>Carbon_Cycle_Notes.pdf, p. 12</text><rect x="224" y="234" width="218" height="44" rx="22" style={{ fill: "var(--bg)", stroke: "var(--bd2)", strokeWidth: "1.5" }} /><text x="244" y="261" textAnchor="start" style={{ fill: "var(--mu)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Ask about your documents…</text><circle cx="420" cy="256" r="14" style={{ fill: "var(--pr)" }} /><path d="M414 256h12M421 250l6 6-6 6" style={{ stroke: "var(--prF)", strokeWidth: "2", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }} /></svg>
  );
}

function SourcesArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Answer with expandable sources" style={{ width: "100%", height: "auto", display: "block" }}><rect x="40" y="24" width="400" height="272" rx="16" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="62" y="56" textAnchor="start" style={{ fill: "var(--mu)", font: "600 12px var(--font-inter),ui-sans-serif,sans-serif" }}>Answer</text><text x="62" y="78" textAnchor="start" style={{ fill: "var(--tx)", font: "500 13px var(--font-inter),ui-sans-serif,sans-serif" }}>Forests, soil and oceans are the main carbon sinks.</text><text x="62" y="98" textAnchor="start" style={{ fill: "var(--tx)", font: "500 13px var(--font-inter),ui-sans-serif,sans-serif" }}>Together they absorb about half of human emissions.</text><rect x="62" y="130" width="356" height="142" rx="12" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="80" y="156" textAnchor="start" style={{ fill: "var(--mu)", font: "600 12px var(--font-inter),ui-sans-serif,sans-serif" }}>Sources</text><rect x="80" y="168" width="320" height="26" rx="13" style={{ fill: "var(--ln)", opacity: ".16" }} /><rect x="80" y="168" width="320" height="26" rx="13" style={{ fill: "none", stroke: "var(--ln)", strokeWidth: "1.2" }} /><text x="96" y="185" textAnchor="start" style={{ fill: "var(--ln)", font: "600 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Carbon_Cycle_Notes.pdf · Ch. 2 · Carbon sinks · p. 12</text><rect x="80" y="202" width="320" height="26" rx="13" style={{ fill: "var(--pu)", opacity: ".16" }} /><rect x="80" y="202" width="320" height="26" rx="13" style={{ fill: "none", stroke: "var(--pu)", strokeWidth: "1.2" }} /><text x="96" y="219" textAnchor="start" style={{ fill: "var(--pu)", font: "600 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Climate_Lecture_2.md · Greenhouse effect</text><rect x="80" y="236" width="320" height="26" rx="13" style={{ fill: "var(--ok)", opacity: ".16" }} /><rect x="80" y="236" width="320" height="26" rx="13" style={{ fill: "none", stroke: "var(--ok)", strokeWidth: "1.2" }} /><text x="96" y="253" textAnchor="start" style={{ fill: "var(--ok)", font: "600 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Ecosystems_Summary.txt · Forests</text></svg>
  );
}

function QuizArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Quiz question with the right answer marked" style={{ width: "100%", height: "auto", display: "block" }}><rect x="40" y="24" width="400" height="272" rx="16" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="62" y="52" textAnchor="start" style={{ fill: "var(--mu)", font: "600 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Question 2 of 8</text><rect x="62" y="62" width="356" height="6" rx="3" style={{ fill: "var(--bd)" }} /><rect x="62" y="62" width="89" height="6" rx="3" style={{ fill: "var(--pr)" }} /><text x="62" y="100" textAnchor="start" style={{ fill: "var(--tx)", font: "700 14.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Which gas drives most human-caused warming?</text><rect x="62" y="116" width="356" height="36" rx="10" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><circle cx="82" cy="134" r="8" style={{ fill: "none", stroke: "var(--mu)", strokeWidth: "1.6" }} /><text x="100" y="139" textAnchor="start" style={{ fill: "var(--tx)", font: "500 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Nitrogen</text><rect x="62" y="160" width="356" height="36" rx="10" style={{ fill: "var(--rs)", stroke: "var(--ok)", strokeWidth: "1.5" }} /><circle cx="82" cy="178" r="8" style={{ fill: "none", stroke: "var(--ok)", strokeWidth: "1.6" }} /><text x="100" y="183" textAnchor="start" style={{ fill: "var(--tx)", font: "500 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Carbon dioxide</text><rect x="62" y="204" width="356" height="36" rx="10" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><circle cx="82" cy="222" r="8" style={{ fill: "none", stroke: "var(--mu)", strokeWidth: "1.6" }} /><text x="100" y="227" textAnchor="start" style={{ fill: "var(--tx)", font: "500 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Argon</text><rect x="62" y="248" width="356" height="36" rx="10" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><circle cx="82" cy="266" r="8" style={{ fill: "none", stroke: "var(--mu)", strokeWidth: "1.6" }} /><text x="100" y="271" textAnchor="start" style={{ fill: "var(--tx)", font: "500 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Oxygen</text><path d="M77 178l4 4 8-9" style={{ stroke: "var(--ok)", strokeWidth: "2", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }} /></svg>
  );
}

function FlashcardsArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Flashcard with two answer buttons" style={{ width: "100%", height: "auto", display: "block" }}><g style={{ transform: "rotate(-5deg)", transformOrigin: "240px 160px" }}><rect x="100" y="50" width="280" height="190" rx="16" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /></g><g style={{ transform: "rotate(3deg)", transformOrigin: "240px 160px" }}><rect x="96" y="46" width="288" height="194" rx="16" style={{ fill: "var(--rs)", stroke: "var(--bd2)", strokeWidth: "1.5" }} /></g><rect x="90" y="40" width="300" height="200" rx="16" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="240" y="84" textAnchor="middle" style={{ fill: "var(--mu)", font: "700 10.5px var(--font-inter),ui-sans-serif,sans-serif" }}>FRONT</text><text x="240" y="140" textAnchor="middle" style={{ fill: "var(--tx)", font: "700 17px var(--font-inter),ui-sans-serif,sans-serif" }}>What is a carbon sink?</text><text x="240" y="172" textAnchor="middle" style={{ fill: "var(--mu)", font: "500 12px var(--font-inter),ui-sans-serif,sans-serif" }}>Tap to flip</text><rect x="90" y="256" width="142" height="36" rx="18" style={{ fill: "var(--bg)", stroke: "var(--wa)", strokeWidth: "1.5" }} /><text x="161" y="279" textAnchor="middle" style={{ fill: "var(--wa)", font: "700 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>Still learning</text><rect x="248" y="256" width="142" height="36" rx="18" style={{ fill: "var(--ok)" }} /><text x="319" y="279" textAnchor="middle" style={{ fill: "var(--bg)", font: "700 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>I knew it</text></svg>
  );
}

function FocusArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Focus timer with progress ring" style={{ width: "100%", height: "auto", display: "block" }}><rect x="120" y="24" width="240" height="272" rx="20" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><circle cx="240" cy="150" r="78" style={{ fill: "none", stroke: "var(--bd)", strokeWidth: "12" }} /><circle cx="240" cy="150" r="78" style={{ fill: "none", stroke: "var(--pr)", strokeWidth: "12", strokeLinecap: "round", strokeDasharray: "490", strokeDashoffset: "150", transform: "rotate(-90deg)", transformOrigin: "240px 150px" }} /><text x="240" y="160" textAnchor="middle" style={{ fill: "var(--tx)", font: "700 34px var(--font-inter),ui-sans-serif,sans-serif" }}>17:42</text><text x="240" y="184" textAnchor="middle" style={{ fill: "var(--mu)", font: "500 12px var(--font-inter),ui-sans-serif,sans-serif" }}>Focus session</text><rect x="168" y="252" width="144" height="30" rx="15" style={{ fill: "var(--pr)" }} /><text x="240" y="272" textAnchor="middle" style={{ fill: "var(--prF)", font: "700 12.5px var(--font-inter),ui-sans-serif,sans-serif" }}>End &amp; log time</text></svg>
  );
}

function WorkspacesArt() {
  return (
    <svg viewBox="0 0 480 320" role="img" aria-label="Subject workspaces with study progress" style={{ width: "100%", height: "auto", display: "block" }}><rect x="24" y="40" width="140" height="240" rx="14" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="38" y="72" textAnchor="start" style={{ fill: "var(--tx)", font: "700 13px var(--font-inter),ui-sans-serif,sans-serif" }}>Climate</text><rect x="38" y="84" width="100" height="6" rx="3.5" style={{ fill: "var(--mu)", opacity: "0.5" }} /><rect x="38" y="150" width="112" height="8" rx="4" style={{ fill: "var(--bd)" }} transform="translate(0,0)" /><rect x="38" y="150" width="69" height="8" rx="4" style={{ fill: "var(--pr)" }} transform="translate(0,0)" /><text x="38" y="180" textAnchor="start" style={{ fill: "var(--mu)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>6.2 of 10 h</text><rect x="38" y="196" width="112" height="26" rx="13" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="94" y="214" textAnchor="middle" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>3 documents</text><rect x="176" y="40" width="140" height="240" rx="14" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="190" y="72" textAnchor="start" style={{ fill: "var(--tx)", font: "700 13px var(--font-inter),ui-sans-serif,sans-serif" }}>Ecosystems</text><rect x="190" y="84" width="100" height="6" rx="3.5" style={{ fill: "var(--mu)", opacity: "0.5" }} /><rect x="38" y="150" width="112" height="8" rx="4" style={{ fill: "var(--bd)" }} transform="translate(152,0)" /><rect x="38" y="150" width="28" height="8" rx="4" style={{ fill: "var(--pu)" }} transform="translate(152,0)" /><text x="190" y="180" textAnchor="start" style={{ fill: "var(--mu)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>3 of 12 h</text><rect x="190" y="196" width="112" height="26" rx="13" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="246" y="214" textAnchor="middle" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>2 documents</text><rect x="328" y="40" width="140" height="240" rx="14" style={{ fill: "var(--sf)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="342" y="72" textAnchor="start" style={{ fill: "var(--tx)", font: "700 13px var(--font-inter),ui-sans-serif,sans-serif" }}>Water</text><rect x="342" y="84" width="100" height="6" rx="3.5" style={{ fill: "var(--mu)", opacity: "0.5" }} /><rect x="38" y="150" width="112" height="8" rx="4" style={{ fill: "var(--bd)" }} transform="translate(304,0)" /><rect x="38" y="150" width="112" height="8" rx="4" style={{ fill: "var(--ok)" }} transform="translate(304,0)" /><text x="342" y="180" textAnchor="start" style={{ fill: "var(--mu)", font: "500 11.5px var(--font-inter),ui-sans-serif,sans-serif" }}>8 of 8 h</text><rect x="342" y="196" width="112" height="26" rx="13" style={{ fill: "var(--rs)", stroke: "var(--bd)", strokeWidth: "1.5" }} /><text x="398" y="214" textAnchor="middle" style={{ fill: "var(--tx)", font: "600 11px var(--font-inter),ui-sans-serif,sans-serif" }}>1 document</text></svg>
  );
}

const SLIDES: Slide[] = [
  {
    title: "Ask your own notes",
    text: "Upload your slides and PDFs, then ask in plain words. Answers come only from your documents.",
    Art: AskArt,
  },
  {
    title: "See exactly where it came from",
    text: "Every answer lists its sources: the document, the section and the page.",
    Art: SourcesArt,
  },
  {
    title: "Quiz yourself",
    text: "Turn a topic into a quiz with explanations, then see which ideas still need work.",
    Art: QuizArt,
  },
  {
    title: "Flashcards that stick",
    text: "Flip, mark what you knew, and replay only the cards you missed.",
    Art: FlashcardsArt,
  },
  {
    title: "Focus and log your time",
    text: "Run a focus timer and log each session toward your study target.",
    Art: FocusArt,
  },
  {
    title: "One workspace per subject",
    text: "Keep every course apart, each with its own documents, chat and hours goal.",
    Art: WorkspacesArt,
  },
];

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const reducedNow = () => window.matchMedia(REDUCED_QUERY).matches;

const navButton =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border-strong text-foreground hover:bg-raised active:scale-[0.98]";

/** Rotating six-feature showcase. Auto-advances every 6 s; pauses on hover or focus; stops entirely for reduced motion. */
export function AuthShowcase({ className }: { className?: string }) {
  const [index, setIndex] = useState(0);
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [manual, setManual] = useState(false);
  const reduced = useSyncExternalStore(subscribeReduced, reducedNow, () => false);

  const paused = hover || focusIn || reduced;

  // One timeout per slide, so every slide gets its full 6 s and a manual change never causes a skip.
  useEffect(() => {
    if (paused) return;
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), ADVANCE_MS);
    return () => window.clearTimeout(id);
  }, [index, paused]);

  function go(next: number) {
    setManual(true);
    setIndex((next + SLIDES.length) % SLIDES.length);
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocusIn(false);
  }

  const slide = SLIDES[index];
  const Art = slide.Art;

  return (
    <section
      aria-label="What StudyHub can do"
      className={cn("flex flex-col gap-5", className)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusIn(true)}
      onBlur={onBlur}
    >
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center gap-5">
        <div aria-live={manual ? "polite" : "off"} className="flex flex-col gap-5">
          <div key={index} className="showcase-slide flex flex-col gap-5">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.04em] text-link">What you can do</p>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-[1.15] min-[1024px]:min-h-[92px] min-[1024px]:text-[40px]">
                {slide.title}
              </h2>
              <p className="mt-3 text-base text-muted-foreground min-[1024px]:min-h-[81px] min-[1024px]:text-lg">
                {slide.text}
              </p>
            </div>
            <div className="rounded-[20px] border border-border bg-background p-5" style={ART_VARS}>
              <Art />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
          <button type="button" aria-label="Previous feature" className={navButton} onClick={() => go(index - 1)}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="flex items-center">
            {SLIDES.map((s, i) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Show feature ${i + 1}: ${s.title}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                className="group flex h-11 items-center justify-center px-[7px]"
              >
                <span
                  className={cn(
                    "block h-2 rounded-full transition-[width,background-color] duration-300 group-hover:bg-muted-foreground motion-reduce:transition-none",
                    i === index ? "w-7 bg-primary" : "w-2 bg-border-strong",
                  )}
                />
              </button>
            ))}
          </div>
          <button type="button" aria-label="Next feature" className={navButton} onClick={() => go(index + 1)}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
          <span className="ml-3 text-sm font-semibold text-muted-foreground">
            {index + 1} of {SLIDES.length}
          </span>
        </div>
      </div>
    </section>
  );
}
