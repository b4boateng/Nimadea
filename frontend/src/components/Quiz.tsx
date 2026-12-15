"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { authFetch, errorMessage } from "@/lib/api";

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

export function QuizCard({ quiz }: { quiz: QuizData }) {
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const total = quiz.questions.length;
  const answered = Object.keys(choices).length;
  const finished = quiz.hideAnswers ? submitted : answered === total;
  const score = quiz.questions.filter((item, index) => choices[index] === item.answer_index).length;

  return (
    <div className="quiz-card">
      <p className="quiz-title">
        <span>{quiz.difficulty}</span> quiz · {total} {total === 1 ? "question" : "questions"}
      </p>

      <ol>
        {quiz.questions.map((item, index) => {
          const choice = choices[index];
          const revealed = quiz.hideAnswers ? submitted : choice !== undefined;

          return (
            <li key={index}>
              <p className="quiz-question">{index + 1}. {item.question}</p>

              {item.options.map((option, optionIndex) => {
                const selected = choice === optionIndex;
                const correct = revealed && optionIndex === item.answer_index;
                const wrong = revealed && selected && !correct;

                return (
                  <button
                    key={optionIndex}
                    type="button"
                    className={`quiz-option${selected ? " selected" : ""}${correct ? " correct" : ""}${wrong ? " wrong" : ""}`}
                    aria-pressed={selected}
                    disabled={revealed}
                    onClick={() => setChoices((previous) => ({ ...previous, [index]: optionIndex }))}
                  >
                    <span>{String.fromCharCode(65 + optionIndex)}. {option}</span>
                    {correct && <CheckCircle2 size={16} aria-label="Correct answer" />}
                    {wrong && <XCircle size={16} aria-label="Your answer, incorrect" />}
                  </button>
                );
              })}

              {revealed && (
                <div className="quiz-explanation">
                  <p>{item.explanation}</p>
                  <p className="quiz-evidence">&ldquo;{item.evidence}&rdquo; — {item.source}</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {finished && <QuizRemarks quiz={quiz} choices={choices} />}

      <div className="quiz-footer">
        {finished ? (
          <>
            <p className="quiz-score" role="status">You scored {score} / {total}</p>
            <button type="button" className="quiz-primary" onClick={() => { setChoices({}); setSubmitted(false); }}>
              Try again
            </button>
          </>
        ) : (
          <>
            <p>{answered} of {total} answered</p>
            {quiz.hideAnswers && (
              <button type="button" className="quiz-primary" disabled={answered < total} onClick={() => setSubmitted(true)}>
                Finish and show answers
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function overallRemark(score: number, total: number) {
  const ratio = score / total;
  if (ratio === 1) return "Excellent. You answered every question correctly.";
  if (ratio >= 0.8) return "Strong result. Tidy up the points below and you have this.";
  if (ratio >= 0.5) return "Good start. Review the corrections below, then try again.";
  return "This material needs another read. Work through the corrections below before retrying.";
}

function QuizRemarks({
  quiz,
  choices,
}: {
  quiz: QuizData;
  choices: Record<number, number>;
}) {
  const { questions } = quiz;
  const results = questions.map((item, index) => ({ item, number: index + 1, choice: choices[index] }));
  const missed = results.filter(({ item, choice }) => choice !== item.answer_index);
  const score = questions.length - missed.length;
  const documentsToReview = [...new Set(missed.map(({ item }) => item.source))];
  const label = (item: QuizQuestion, option: number) => `${String.fromCharCode(65 + option)}. ${item.options[option]}`;

  return (
    <section className="quiz-remarks" aria-label="Quiz remarks">
      <h3>Remarks</h3>
      <p>{overallRemark(score, questions.length)}</p>

      <PersonalFeedback quiz={quiz} choices={choices} />

      {missed.length > 0 && (
        <>
          <h4>Corrections</h4>
          <ul>
            {missed.map(({ item, number, choice }) => (
              <li key={number}>
                <p className="quiz-question">{number}. {item.question}</p>
                <p><strong>Your answer:</strong> {label(item, choice)}</p>
                <p><strong>Correct answer:</strong> {label(item, item.answer_index)}</p>
                <p><strong>Point to note:</strong> {item.explanation}</p>
              </li>
            ))}
          </ul>
          <p><strong>Revisit:</strong> {documentsToReview.join(", ")}</p>
        </>
      )}
    </section>
  );
}

type Feedback = {
  summary: string;
  strengths: string[];
  weak_points: string[];
  next_steps: string[];
};

/** Asks the AI for feedback once, when the finished quiz first shows its remarks. */
function PersonalFeedback({ quiz, choices }: { quiz: QuizData; choices: Record<number, number> }) {
  const [body] = useState(() =>
    JSON.stringify({
      difficulty: quiz.difficulty,
      results: quiz.questions.map((item, index) => ({
        question: item.question,
        your_answer: item.options[choices[index]],
        correct_answer: item.options[item.answer_index],
        explanation: item.explanation,
      })),
    })
  );
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await authFetch("/api/quiz/feedback/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (response.ok && data?.summary) {
          setFeedback(data);
        } else {
          setError(errorMessage(data, "Something went wrong. Please try again."));
        }
      } catch {
        if (!controller.signal.aborted) setError("We couldn't connect. Check your internet connection and try again.");
      }
    }

    // Deferred so React's development double-mount does not send two requests.
    const timer = window.setTimeout(load, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [body, attempt]);

  if (error) {
    return (
      <div className="quiz-feedback" role="status">
        <p>{error}</p>
        <button type="button" className="quiz-primary" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>
          Retry feedback
        </button>
      </div>
    );
  }

  if (!feedback) {
    return <p className="quiz-feedback animate-pulse" role="status">Writing your personalised feedback...</p>;
  }

  const sections: [string, string[]][] = [
    ["What you did well", feedback.strengths],
    ["Where to improve", feedback.weak_points],
    ["Study next", feedback.next_steps],
  ];

  return (
    <div className="quiz-feedback">
      <h4>Your feedback</h4>
      <p>{feedback.summary}</p>
      {sections.map(([title, points]) =>
        points.length > 0 ? (
          <div key={title}>
            <h4>{title}</h4>
            <ul>
              {points.map((point, index) => <li key={index}>{point}</li>)}
            </ul>
          </div>
        ) : null
      )}
    </div>
  );
}
