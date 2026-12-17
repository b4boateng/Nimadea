"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { AuthShell, textLink } from "@/components/nimadea/auth-shell";
import { Alert, Button, PasswordField, TextField } from "@/components/nimadea/ui";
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

  function switchMode() {
    setRegistering((value) => !value);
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
          email: emailError(form.email, true),
          password: passwordError(form.password),
          confirm: confirmError(form.password, form.confirm),
        }
      : {
          username: usernameError(form.username),
          email: null,
          // Sign-in only needs a value; the server decides if it is right.
          password: form.password ? null : "Enter your password.",
          confirm: null,
        };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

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
    <AuthShell
      title={registering ? "Create your account" : "Welcome back"}
      subtitle={registering ? "Free for students. No card needed." : "Sign in to open your study workspaces."}
      footer={
        <>
          {registering ? "Already have an account?" : "New to StudyHub?"}
          <button type="button" className={textLink} onClick={switchMode}>
            {registering ? "Sign in" : "Create an account"}
          </button>
        </>
      }
    >
      <form noValidate onSubmit={submit} className="space-y-4">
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
            label="Email address (optional)"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            hint="Needed if you want to reset your password later."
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
      </form>
    </AuthShell>
  );
}
