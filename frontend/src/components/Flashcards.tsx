"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";

export type Flashcard = {
  front: string;
  back: string;
  evidence: string;
  source: string;
};

export type FlashcardData = {
  cards: Flashcard[];
};

export function FlashcardSetup({
  disabled,
  generating,
  onGenerate,
}: {
  disabled: boolean;
  generating: boolean;
  onGenerate: (count: number) => void;
}) {
  const [count, setCount] = useState(10);

  return (
    <div className="quiz-setup" role="group" aria-label="Flashcard options">
      <label>
        Cards
        <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={15}>15</option>
        </select>
      </label>

      <button
        type="button"
        className="quiz-primary"
        disabled={disabled || generating}
        onClick={() => onGenerate(count)}
      >
        {generating ? "Writing cards..." : "Create flashcards"}
      </button>
    </div>
  );
}

type Mark = "known" | "review";

export function FlashcardDeck({ deck }: { deck: FlashcardData }) {
  const { cards } = deck;
  // The cards being studied this round, as positions in `cards`.
  const [order, setOrder] = useState(() => cards.map((_, index) => index));
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [marks, setMarks] = useState<Record<number, Mark>>({});

  const done = position >= order.length;
  const missed = order.filter((cardIndex) => marks[cardIndex] === "review");

  function startRound(next: number[]) {
    setOrder(next);
    setMarks({});
    setPosition(0);
    setFlipped(false);
  }

  function go(step: number) {
    setPosition((current) => Math.min(Math.max(current + step, 0), order.length));
    setFlipped(false);
  }

  function mark(value: Mark) {
    setMarks((previous) => ({ ...previous, [order[position]]: value }));
    go(1);
  }

  if (done) {
    const known = order.length - missed.length;
    return (
      <div className="flashcard-deck">
        <p className="quiz-title">Round complete</p>
        <p className="quiz-score" role="status">
          You knew {known} of {order.length} {order.length === 1 ? "card" : "cards"}.
        </p>
        <div className="quiz-footer">
          {missed.length > 0 && (
            <button type="button" className="quiz-primary" onClick={() => startRound(missed)}>
              Review {missed.length} missed
            </button>
          )}
          <button
            type="button"
            className="flashcard-secondary"
            onClick={() => startRound(cards.map((_, index) => index))}
          >
            <RotateCcw size={14} />
            Start over
          </button>
        </div>
      </div>
    );
  }

  const card = cards[order[position]];

  return (
    <div className="flashcard-deck">
      <p className="quiz-title">
        Flashcards · {position + 1} of {order.length}
      </p>

      <button
        type="button"
        className={`flashcard${flipped ? " flipped" : ""}`}
        onClick={() => setFlipped((value) => !value)}
        aria-label={flipped ? "Showing the answer. Click to see the question." : "Showing the question. Click to see the answer."}
      >
        <span className="flashcard-label">{flipped ? "Answer" : "Question"}</span>
        <span className="flashcard-text">{flipped ? card.back : card.front}</span>
        {flipped && <span className="flashcard-source">&ldquo;{card.evidence}&rdquo; — {card.source}</span>}
        {!flipped && <span className="flashcard-hint">Click to reveal the answer</span>}
      </button>

      <div className="quiz-footer">
        <button
          type="button"
          className="flashcard-secondary"
          onClick={() => go(-1)}
          disabled={position === 0}
          aria-label="Previous card"
        >
          <ChevronLeft size={14} />
        </button>

        {flipped ? (
          <div className="flashcard-actions">
            <button type="button" className="flashcard-secondary" onClick={() => mark("review")}>
              Review again
            </button>
            <button type="button" className="quiz-primary" onClick={() => mark("known")}>
              Got it
            </button>
          </div>
        ) : (
          <button type="button" className="quiz-primary" onClick={() => setFlipped(true)}>
            Show answer
          </button>
        )}

        <button type="button" className="flashcard-secondary" onClick={() => go(1)} aria-label="Skip card">
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
