"use client";

import { useState } from "react";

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
