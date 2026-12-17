"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { AuthSplit, textLink } from "@/components/nimadea/auth-shell";
import { Alert, Button, PasswordField, TextField } from "@/components/nimadea/ui";
import { AuthShowcase } from "@/components/studyhub/auth-showcase";
import { apiUrl, setAuthToken } from "@/lib/api";
import { confirmError, emailError, passwordError, splitApiErrors, usernameError } from "@/lib/validation";

type Field = "username" | "email" | "password" | "confirm";
const EMPTY_ERRORS: Record<Field, string | null> = { username: null, email: null, password: null, confirm: null };

export default function AuthPage() {
  const router = useRouter();
  const [registering, setRegistering] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: Field) => (event: ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function chooseMode(register: boolean) {
    if (register === registering) return;
    setRegistering(register);
    setErrors(EMPTY_ERRORS);
    setFormError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);

    const next = registering
      ? {
          username: usernameError(form.username),
          email: emailError(form.email),
          password: form.password ? passwordError(form.password) : "Enter a password.",
          confirm: form.confirm ? confirmError(form.password, form.confirm) : "Confirm your password.",
        }
      : {
          username: usernameError(form.username),
          email: null,
          // Sign-in only needs a value; the server decides if it is right.
          password: form.password ? null : "Enter your password.",
          confirm: null,
        };
    setErrors(next);
    if (Object.values(next).some(Boolean)) {
      const missing = registering
        ? !form.username.trim() || !form.email.trim() || !form.password || !form.confirm
        : !form.username.trim() || !form.password;
      if (missing) setFormError("Please fill in all the fields.");
      return;
    }

    setBusy(true);
    try {
      const endpoint = registering ? "/api/auth/register/" : "/api/auth/login/";
      const payload = registering
        ? { username: form.username, email: form.email, password: form.password }
        : { username: form.username, password: form.password };
      const response = await fetch(apiUrl(endpoint), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const parsed = splitApiErrors(data, ["username", "email", "password"], "Something went wrong. Please try again.");
        setErrors({ ...EMPTY_ERRORS, ...parsed.fields });
        setFormError(parsed.form);
        return;
      }
      setAuthToken(data.token);
      router.push("/");
    } catch {
      setFormError("We couldn't connect. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplit showcase={<AuthShowcase className="min-[1024px]:flex-1" />}>
      <div role="group" aria-label="Account" className="grid grid-cols-2 gap-1 rounded-full border border-border-strong p-1">
        {[
          { register: false, label: "Sign in" },
          { register: true, label: "Create account" },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={registering === o.register}
            onClick={() => chooseMode(o.register)}
            className={
              registering === o.register
                ? "min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
                : "min-h-11 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground"
            }
          >
            {o.label}
          </button>
        ))}
      </div>

      <h1 className="mt-8 break-words font-display text-3xl font-bold">
        {registering ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {registering ? "Free to start. Takes under a minute." : "Sign in to continue studying."}
      </p>

      <form noValidate onSubmit={submit} className="mt-6 space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}

        <TextField
          label="Username"
          autoComplete="username"
          value={form.username}
          onChange={set("username")}
          error={errors.username}
        />

        {registering && (
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={set("email")}
            error={errors.email}
          />
        )}

        <PasswordField
          label="Password"
          autoComplete={registering ? "new-password" : "current-password"}
          showStrength={registering}
          hint={registering ? "Use at least 8 characters, with a number and a capital letter." : undefined}
          value={form.password}
          onChange={set("password")}
          error={errors.password}
        />

        {registering && (
          <PasswordField
            label="Confirm password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={set("confirm")}
            error={errors.confirm}
          />
        )}

        {!registering && (
          <div className="flex justify-end">
            <Link href="/auth/forgot" className={textLink}>
              Forgot password?
            </Link>
          </div>
        )}

        <Button type="submit" disabled={busy} className="w-full">
          {busy
            ? registering
              ? "Creating account..."
              : "Signing in..."
            : registering
              ? "Create account"
              : "Sign in"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">Your documents stay private to your account.</p>
      </form>
    </AuthSplit>
  );
}
