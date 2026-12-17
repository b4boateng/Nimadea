"use client";

// Step-through views for the quiz and flashcards the API generates.
import { Check, ChevronLeft, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import type { FlashcardData } from "@/components/Flashcards";
import type { QuizData, QuizQuestion } from "@/components/Quiz";
import { authFetch, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

import { Button, Card, ProgressBar } from "./ui";

export function ToolFrame({
  title,
  onBack,
  counter,
  progress,
  tone,
  children,
}: {
  title: string;
  onBack: () => void;
  counter: string;
  progress: number;
  tone: "primary" | "warning";
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-6">
      <h1 className="sr-only">{title}</h1>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1 rounded-[8px] font-medium text-link"
        >
          <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
          Back to chat
        </button>
        <p className="text-sm font-semibold text-muted-foreground">{counter}</p>
      </div>
      <ProgressBar className="mt-2" value={progress} tone={tone} label={`${title} progress`} />
      <div className="mt-8 min-w-0">{children}</div>
    </div>
  );
}

function Results({
  score,
  children,
  onAgain,
  onBack,
  extra,
}: {
  score: string;
  children: ReactNode;
  onAgain: () => void;
  onBack: () => void;
  extra?: ReactNode;
}) {
  return (
    <Card className="p-6 text-center min-[560px]:p-8" role="status">
      <p className="font-display text-5xl font-bold">{score}</p>
      <p className="mt-3 text-muted-foreground">{children}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {extra}
        <Button variant="outline" onClick={onAgain}>
          Try again
        </Button>
        <Button onClick={onBack}>Back to chat</Button>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------
   Quiz
---------------------------------------------------------------- */

const letter = (index: number) => String.fromCharCode(65 + index);

function overallRemark(score: number, total: number) {
  const ratio = score / total;
  if (ratio === 1) return "Excellent. You answered every question correctly.";
  if (ratio >= 0.8) return "Strong result. Tidy up the points below and you have this.";
  if (ratio >= 0.5) return "Good start. Review the corrections below, then try again.";
  return "This material needs another read. Work through the corrections below before retrying.";
}

export function QuizView({ quiz, onBack }: { quiz: QuizData; onBack: () => void }) {
  const items = quiz.questions;
  const total = items.length;
  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [done, setDone] = useState(false);

  const score = items.filter((item, i) => choices[i] === item.answer_index).length;

  const restart = () => {
    setIndex(0);
    setChoices({});
    setDone(false);
  };

  if (done || !items[index]) {
    const missed = items
      .map((item, i) => ({ item, number: i + 1, choice: choices[i] }))
      .filter(({ item, choice }) => choice !== item.answer_index);
    const revisit = [...new Set(missed.map(({ item }) => item.source))];
    return (
      <ToolFrame title="Quiz" onBack={onBack} counter="Results" progress={100} tone="primary">
        <Results score={`${score} of ${total}`} onBack={onBack} onAgain={restart}>
          {overallRemark(score, total)}
        </Results>

        <PersonalFeedback quiz={quiz} choices={choices} />

        {missed.length > 0 && (
          <section aria-label="Corrections" className="mt-6">
            <h2 className="text-xl font-bold">Corrections</h2>
            <ul className="mt-3 space-y-3">
              {missed.map(({ item, number, choice }) => (
                <li key={number}>
                  <Card className="p-4">
                    <p className="font-semibold break-words">
                      {number}. {item.question}
                    </p>
                    <p className="mt-2 break-words">
                      <span className="font-semibold">Your answer:</span>{" "}
                      {choice === undefined ? "No answer" : `${letter(choice)}. ${item.options[choice]}`}
                    </p>
                    <p className="break-words">
                      <span className="font-semibold">Correct answer:</span> {letter(item.answer_index)}.{" "}
                      {item.options[item.answer_index]}
                    </p>
                    <p className="mt-1 break-words text-muted-foreground">{item.explanation}</p>
                  </Card>
                </li>
              ))}
            </ul>
            <p className="mt-3 break-words">
              <span className="font-semibold">Revisit:</span> {revisit.join(", ")}
            </p>
          </section>
        )}
      </ToolFrame>
    );
  }

  const item = items[index];
  const choice = choices[index];
  const answered = choice !== undefined;
  const right = choice === item.answer_index;
  // "Hide answers until the end" quizzes skip the per-question feedback.
  const reveal = answered && !quiz.hideAnswers;
  const isLast = index === total - 1;

  return (
    <ToolFrame
      title="Quiz"
      onBack={onBack}
      counter={`Question ${index + 1} of ${total}`}
      progress={((index + (answered ? 1 : 0)) / total) * 100}
      tone="primary"
    >
      <h2 className="text-[21px] font-bold leading-snug break-words">{item.question}</h2>
      <ul className="mt-5 space-y-3">
        {item.options.map((option, i) => {
          const isCorrect = reveal && i === item.answer_index;
          const isWrong = reveal && i === choice && !right;
          const isPicked = answered && quiz.hideAnswers && i === choice;
          return (
            <li key={i}>
              <button
                type="button"
                aria-disabled={answered}
                onClick={() => {
                  if (answered) return;
                  setChoices((previous) => ({ ...previous, [index]: i }));
                }}
                className={cn(
                  "flex min-h-14 w-full items-center justify-between gap-3 rounded-[12px] border px-4 py-2 text-left font-medium",
                  isCorrect
                    ? "border-success bg-tint-success"
                    : isWrong
                      ? "border-danger bg-tint-danger"
                      : isPicked
                        ? "border-primary bg-raised"
                        : "border-border-strong",
                  answered ? "cursor-default" : "hover:bg-raised active:scale-[0.98]"
                )}
              >
                <span className="min-w-0 break-words">
                  {letter(i)}. {option}
                </span>
                {isCorrect && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-success">
                    <Check className="size-4" aria-hidden="true" />
                    Correct
                  </span>
                )}
                {isWrong && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-danger">
                    <X className="size-4" aria-hidden="true" />
                    Not quite
                  </span>
                )}
                {isPicked && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold">
                    <Check className="size-4" aria-hidden="true" />
                    Your answer
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {reveal && (
        <Card
          role="status"
          className={cn("mt-5 p-4", right ? "border-success bg-tint-success" : "border-danger bg-tint-danger")}
        >
          <p className="break-words">
            <span className="font-semibold">{right ? "Correct." : "Not quite."}</span> {item.explanation}
          </p>
          <p className="mt-1 break-words text-sm text-muted-foreground">
            &ldquo;{item.evidence}&rdquo; &mdash; {item.source}
          </p>
        </Card>
      )}

      {answered && (
        <div className="mt-5 flex justify-end">
          <Button
            onClick={() => {
              if (isLast) setDone(true);
              else setIndex(index + 1);
            }}
          >
            {isLast ? "See results" : "Next question"}
          </Button>
        </div>
      )}
    </ToolFrame>
  );
}

type Feedback = {
  summary: string;
  strengths: string[];
  weak_points: string[];
  next_steps: string[];
};

/** Asks the AI for feedback once, when the results screen first shows. */
function PersonalFeedback({ quiz, choices }: { quiz: QuizData; choices: Record<number, number> }) {
  const [body] = useState(() =>
    JSON.stringify({
      difficulty: quiz.difficulty,
      results: quiz.questions.map((item: QuizQuestion, index) => ({
        question: item.question,
        your_answer: item.options[choices[index]] ?? "No answer",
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
        if (!controller.signal.aborted) {
          setError("We couldn't connect. Check your internet connection and try again.");
        }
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
      <Card role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="min-w-0 flex-1 basis-56 break-words">{error}</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          Retry feedback
        </Button>
      </Card>
    );
  }

  if (!feedback) {
    return (
      <p role="status" className="mt-6 animate-pulse text-muted-foreground">
        Writing your personalised feedback...
      </p>
    );
  }

  const sections: [string, string[]][] = [
    ["What you did well", feedback.strengths],
    ["Where to improve", feedback.weak_points],
    ["Study next", feedback.next_steps],
  ];

  return (
    <Card className="mt-6 p-4">
      <h2 className="text-xl font-bold">Your feedback</h2>
      <p className="mt-2 break-words">{feedback.summary}</p>
      {sections.map(([title, points]) =>
        points.length > 0 ? (
          <div key={title} className="mt-3">
            <h3 className="font-semibold">{title}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {points.map((point, i) => (
                <li key={i} className="break-words">
                  {point}
                </li>
              ))}
            </ul>
          </div>
        ) : null
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------
   Flashcards
---------------------------------------------------------------- */

export function FlashcardsView({ deck, onBack }: { deck: FlashcardData; onBack: () => void }) {
  const { cards } = deck;
  const allCards = () => cards.map((_, i) => i);
  // The cards being studied this round, as positions in `cards`.
  const [order, setOrder] = useState(allCards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Record<number, boolean>>({});

  const total = order.length;
  const knownCount = order.filter((cardIndex) => known[cardIndex]).length;
  const missed = order.filter((cardIndex) => !known[cardIndex]);

  const startRound = (next: number[]) => {
    setOrder(next);
    setKnown({});
    setIndex(0);
    setFlipped(false);
  };

  if (index >= total) {
    return (
      <ToolFrame title="Flashcards" onBack={onBack} counter="Results" progress={100} tone="warning">
        <Results
          score={`${knownCount} of ${total}`}
          onBack={onBack}
          onAgain={() => startRound(allCards())}
          extra={
            missed.length > 0 ? (
              <Button variant="warning" onClick={() => startRound(missed)}>
                Review {missed.length} missed
              </Button>
            ) : null
          }
        >
          {knownCount} of {total} cards you knew. {missed.length === 0 ? "Nicely done." : "Review the ones you missed."}
        </Results>
      </ToolFrame>
    );
  }

  const card = cards[order[index]];
  const next = (knew: boolean) => {
    setKnown((previous) => ({ ...previous, [order[index]]: knew }));
    setFlipped(false);
    setIndex(index + 1);
  };

  return (
    <ToolFrame
      title="Flashcards"
      onBack={onBack}
      counter={`Card ${index + 1} of ${total}`}
      progress={(index / total) * 100}
      tone="warning"
    >
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className={cn(
          "flex min-h-[280px] w-full flex-col items-center justify-center gap-4 rounded-[24px] border-2 p-6 text-center active:scale-[0.99]",
          flipped ? "border-primary bg-raised" : "border-border-strong bg-surface"
        )}
      >
        <span
          className={cn("text-[13px] font-semibold uppercase tracking-wider", flipped ? "text-link" : "text-warning")}
        >
          {flipped ? "Answer" : "Question"}
        </span>
        <span className="max-w-full break-words text-xl font-semibold leading-snug">
          {flipped ? card.back : card.front}
        </span>
        {flipped && (
          <span className="max-w-full break-words text-sm text-muted-foreground">
            &ldquo;{card.evidence}&rdquo; &mdash; {card.source}
          </span>
        )}
        <span className="text-sm text-muted-foreground">
          {flipped ? "Tap to show the question" : "Tap to show the answer"}
        </span>
      </button>
      <div className="mt-5 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
        <Button variant="danger" onClick={() => next(false)}>
          Still learning
        </Button>
        <Button variant="success" onClick={() => next(true)}>
          I knew it
        </Button>
      </div>
    </ToolFrame>
  );
}
