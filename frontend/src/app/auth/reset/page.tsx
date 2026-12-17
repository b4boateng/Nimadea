"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AuthShell, textLink } from "@/components/nimadea/auth-shell";
import { Alert, Button, PasswordField } from "@/components/nimadea/ui";
import { apiUrl, clearAuthToken } from "@/lib/api";
import { confirmError, passwordError, splitApiErrors } from "@/lib/validation";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const uid = searchParams.get("uid");
  const token = searchParams.get("token");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<{ password: string | null; confirm: string | null }>({
    password: null,
    confirm: null,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const linkIsComplete = Boolean(uid && token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const next = { password: passwordError(password), confirm: confirmError(password, confirmation) };
    setErrors(next);
    if (next.password || next.confirm) return;

    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/auth/password-reset/confirm/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ uid, token, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const parsed = splitApiErrors(data, ["password"], "Something went wrong. Please try again.");
        setErrors({ password: parsed.fields.password ?? null, confirm: null });
        setFormError(parsed.form);
        return;
      }
      clearAuthToken();
      setMessage(typeof data?.message === "string" ? data.message : "Your password has been changed. You can now log in.");
    } catch {
      setFormError("We couldn't connect. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (message !== null) {
    return (
      <AuthShell title="Password updated">
        <div className="space-y-4">
          <Alert tone="success" role="status">
            {message}
          </Alert>
          <Link href="/auth" className="inline-flex min-h-12 w-full items-center justify-center rounded-[12px] bg-primary px-5 text-base font-semibold text-primary-foreground hover:brightness-105">
            Sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      footer={
        <>
          <Link href="/auth/forgot" className={textLink}>
            Request a new link
          </Link>
          <Link href="/auth" className={textLink}>
            Back to sign in
          </Link>
        </>
      }
    >
      {!linkIsComplete ? (
        <Alert tone="danger">This reset link is incomplete. Request a new one.</Alert>
      ) : (
        <form noValidate onSubmit={submit} className="space-y-4">
          {formError && <Alert tone="danger">{formError}</Alert>}
          <PasswordField
            label="New password"
            autoComplete="new-password"
            showStrength
            hint="Use at least 8 characters, with a number and a capital letter."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <PasswordField
            label="Confirm password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            error={errors.confirm}
          />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Updating password..." : "Update password"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
