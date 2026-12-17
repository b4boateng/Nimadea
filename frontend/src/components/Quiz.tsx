"use client";

import { useState } from "react";

export type Difficulty = "easy" | "medium" | "hard";

export type QuizQuestion = {
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
  evidence: string;
  source: string;
};

export type QuizData = {
  difficulty: Difficulty;
  hideAnswers: boolean;
  questions: QuizQuestion[];
};

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export function QuizSetup({
  disabled,
  generating,
  onGenerate,
}: {
  disabled: boolean;
  generating: boolean;
  onGenerate: (difficulty: Difficulty, count: number, hideAnswers: boolean) => void;
}) {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [count, setCount] = useState(5);
  const [hideAnswers, setHideAnswers] = useState(true);

  return (
    <div className="quiz-setup" role="group" aria-label="Quiz options">
      <div className="quiz-segment">
        {DIFFICULTIES.map((level) => (
          <button key={level} type="button" aria-pressed={difficulty === level} onClick={() => setDifficulty(level)}>
            {level}
          </button>
        ))}
      </div>

      <label>
        Questions
        <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
          <option value={5}>5</option>
          <option value={10}>10</option>
        </select>
      </label>

      <label>
        <input type="checkbox" checked={hideAnswers} onChange={(event) => setHideAnswers(event.target.checked)} />
        Hide answers until the end
      </label>

      <button
        type="button"
        className="quiz-primary"
        disabled={disabled || generating}
        onClick={() => onGenerate(difficulty, count, hideAnswers)}
      >
        {generating ? "Writing questions..." : "Start quiz"}
      </button>
    </div>
  );
}
