"use client";

import { Check, CircleAlert, CircleCheck, Minus, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type * as React from "react";

import { passwordStrength } from "@/lib/password";
import { cn } from "@/lib/utils";

const buttonBase =
  "inline-flex max-w-full min-w-0 items-center justify-center gap-2 rounded-[12px] text-center font-semibold hover:brightness-105 active:scale-[0.98]";
const buttonSizes = { md: "min-h-12 px-5 text-base", sm: "min-h-11 px-4 text-sm" } as const;
const buttonVariants = {
  primary: "bg-primary text-primary-foreground",
  purple: "bg-purple text-primary-foreground",
  success: "bg-success text-primary-foreground",
  outline: "border border-border-strong bg-transparent text-foreground hover:bg-raised",
  danger: "border border-danger bg-transparent text-danger hover:bg-tint-danger",
  warning: "border border-warning bg-transparent text-warning hover:bg-tint-warning",
} as const;

export type ButtonVariant = keyof typeof buttonVariants;
export type ButtonSize = keyof typeof buttonSizes;

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra?: string) {
  return cn(buttonBase, buttonSizes[size], buttonVariants[variant], extra);
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({ variant = "primary", size = "md", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

/** Square icon-only button. The aria-label is required because there is no visible text. */
export function IconButton({
  className,
  type = "button",
  tone = "default",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string; tone?: "default" | "danger" }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] text-muted-foreground hover:bg-raised active:scale-[0.98]",
        tone === "danger" ? "hover:text-danger" : "hover:text-foreground",
        className,
      )}
      {...rest}
    />
  );
}

export function Card({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[18px] border border-border bg-surface", className)} {...rest} />;
}

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  error?: string | null | undefined;
  hint?: ReactNode;
  trailing?: ReactNode;
  below?: ReactNode;
};

export function TextField({ label, error, hint, trailing, below, className, ...rest }: FieldProps) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={cn(
            "h-12 w-full min-w-0 rounded-[12px] border bg-surface px-3.5 text-base text-foreground placeholder:text-muted-foreground",
            error ? "border-danger" : "border-border-strong",
            trailing ? "pr-20" : "",
          )}
          {...rest}
        />
        {trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
      </div>
      {below}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{error}</span>
        </p>
      )}
    </div>
  );
}

type SelectFieldProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "id"> & {
  label: string;
  options: { value: string; label: string }[];
  hint?: ReactNode;
};

export function SelectField({ label, options, hint, className, ...rest }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="h-12 w-full min-w-0 rounded-[12px] border border-border-strong bg-surface px-3 text-base text-foreground"
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

type TextAreaFieldProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & {
  label: string;
  error?: string | null | undefined;
};

export function TextAreaField({ label, error, className, ...rest }: TextAreaFieldProps) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "w-full min-w-0 rounded-[12px] border bg-surface px-3.5 py-3 text-base text-foreground placeholder:text-muted-foreground",
          error ? "border-danger" : "border-border-strong",
        )}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{error}</span>
        </p>
      )}
    </div>
  );
}

export function PasswordField({ showStrength, ...rest }: Omit<FieldProps, "type" | "trailing"> & { showStrength?: boolean }) {
  const [visible, setVisible] = useState(false);
  const value = typeof rest.value === "string" ? rest.value : "";
  return (
    <TextField
      {...rest}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          className="min-h-11 rounded-[10px] px-3 text-sm font-semibold text-link hover:bg-raised"
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      }
      below={showStrength ? <StrengthMeter value={value} /> : undefined}
    />
  );
}

export function StrengthMeter({ value }: { value: string }) {
  const { score, label } = passwordStrength(value);
  const tone = score <= 1 ? "bg-danger" : score === 2 ? "bg-warning" : "bg-success";
  return (
    <div className="mt-2 flex items-center gap-3" aria-live="polite">
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full border border-border bg-raised">
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", tone)}
          style={{ width: value ? `${Math.max(1, score) * 25}%` : "0%" }}
        />
      </div>
      <span className="w-28 shrink-0 text-right text-sm text-muted-foreground">
        {value ? (
          <>
            Strength: <span className="font-semibold text-foreground">{label}</span>
          </>
        ) : (
          "Strength: none yet"
        )}
      </span>
    </div>
  );
}

const alertTones = {
  danger: { box: "border-danger bg-tint-danger", icon: "text-danger", Icon: CircleAlert },
  warning: { box: "border-warning bg-tint-warning", icon: "text-warning", Icon: TriangleAlert },
  success: { box: "border-success bg-tint-success", icon: "text-success", Icon: CircleCheck },
} as const;

export function Alert({
  tone,
  role = "alert",
  children,
  action,
  className,
}: {
  tone: keyof typeof alertTones;
  role?: "alert" | "status";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { box, icon, Icon } = alertTones[tone];
  return (
    <div role={role} className={cn("flex flex-wrap items-center gap-3 rounded-[12px] border p-3 text-[15px] break-words", box, className)}>
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-5 shrink-0", icon)} aria-hidden="true" />
        <div className="min-w-0">{children}</div>
      </div>
      {action}
    </div>
  );
}

export function Chip({
  selected,
  children,
  suffix,
  className,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & { selected: boolean; suffix?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-full border px-4 text-left text-sm font-medium active:scale-[0.98]",
        selected ? "border-border-strong bg-raised text-foreground" : "border-border bg-transparent text-muted-foreground hover:text-foreground",
        className,
      )}
      {...rest}
    >
      {selected ? (
        <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <Plus className="size-4 shrink-0" aria-hidden="true" />
      )}
      <span className="min-w-0 truncate">{children}</span>
      {suffix && <span className="shrink-0">{suffix}</span>}
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  accent = "primary",
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  accent?: "primary" | "purple";
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-full border border-border-strong p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 rounded-full px-4 text-sm font-semibold",
            o.value === value
              ? cn(accent === "purple" ? "bg-purple" : "bg-primary", "text-primary-foreground")
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const barTones = { success: "bg-success", warning: "bg-warning", purple: "bg-purple", primary: "bg-primary" } as const;

export function ProgressBar({
  value,
  label,
  tone = "success",
  className,
}: {
  value: number;
  label: string;
  tone?: keyof typeof barTones;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn("h-2 w-full overflow-hidden rounded-full border border-border bg-raised", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500", barTones[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 40,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-1.5 text-sm font-semibold">
        {label}
      </p>
      <div role="group" aria-labelledby={id} className="inline-flex items-center gap-2">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="inline-flex size-11 items-center justify-center rounded-[12px] border border-border-strong hover:bg-raised active:scale-[0.98]"
        >
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <output aria-live="polite" className="w-16 text-center text-lg font-semibold">
          {value} h
        </output>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="inline-flex size-11 items-center justify-center rounded-[12px] border border-border-strong hover:bg-raised active:scale-[0.98]"
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span id={id} className="min-w-0 text-sm font-semibold">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => onChange(!checked)}
        className="inline-flex min-h-11 items-center gap-2.5"
      >
        <span
          className={cn(
            "relative inline-block h-7 w-12 rounded-full border",
            checked ? "border-success bg-success" : "border-border-strong bg-raised",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 size-[22px] rounded-full transition-[left] duration-150",
              checked ? "left-[22px] bg-primary-foreground" : "left-0.5 bg-muted-foreground",
            )}
          />
        </span>
        <span className="w-7 text-left text-sm font-semibold">{checked ? "On" : "Off"}</span>
      </button>
    </div>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[18px] border border-dashed border-border-strong p-8 text-center">
      <p className="text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Modal dialog: traps focus, closes on Escape, and returns focus to the control that opened it. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = ref.current;
    // A toast's Undo stays reachable while the dialog is open.
    const items = () => [
      ...(node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)) : []),
      ...Array.from(document.querySelectorAll<HTMLElement>("[data-toast] button")),
    ];
    (items()[0] ?? node)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = items();
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = list.some((el) => el === active);
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-backdrop p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-[480px] overflow-y-auto rounded-[18px] border border-border bg-surface p-6 shadow-2xl"
      >
        <h2 id={titleId} className="text-xl font-bold">
          {title}
        </h2>
        <div className="mt-4 space-y-4">{children}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>
      </div>
    </div>
  );
}
