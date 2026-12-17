"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

import { AuthShell, textLink } from "@/components/nimadea/auth-shell";
import { Alert, Button, TextField } from "@/components/nimadea/ui";
import { apiUrl } from "@/lib/api";
import { emailError, splitApiErrors } from "@/lib/validation";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const problem = emailError(email);
    setError(problem);
    if (problem) return;

    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/auth/password-reset/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const parsed = splitApiErrors(data, ["email"], "Something went wrong. Please try again.");
        setError(parsed.fields.email ?? null);
        setFormError(parsed.form);
        return;
      }
      setMessage(typeof data?.message === "string" ? data.message : "Check your email for a reset link.");
    } catch {
      setFormError("We couldn't connect. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (message !== null) {
    return (
      <AuthShell title="Check your email">
        <div className="space-y-4">
          <p role="status" className="break-words">
            {message}
          </p>
          <p className="break-words text-muted-foreground">
            Sent to <span className="font-semibold text-foreground">{email.trim()}</span>. If it is not in your inbox,
            check your spam folder.
          </p>
          <Link href="/auth" className="inline-flex min-h-12 w-full items-center justify-center rounded-[12px] bg-primary px-5 text-base font-semibold text-primary-foreground hover:brightness-105">
            Back to sign in
          </Link>
          <div className="flex justify-center">
            <button type="button" className={textLink} onClick={() => setMessage(null)}>
              Use a different email
            </button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send you a link to choose a new password."
      footer={
        <Link href="/auth" className={textLink}>
          Back to sign in
        </Link>
      }
    >
      <form noValidate onSubmit={submit} className="space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={error}
        />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Sending link..." : "Send reset link"}
        </Button>
      </form>
    </AuthShell>
  );
}
