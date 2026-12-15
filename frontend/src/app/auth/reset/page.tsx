"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { apiUrl, clearAuthToken, errorMessage } from "@/lib/api";

export default function ResetPasswordPage() {
  return (
    <AuthLayout>
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </AuthLayout>
  );
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const uid = searchParams.get("uid");
  const token = searchParams.get("token");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);

    try {
      const response = await fetch(apiUrl("/api/auth/password-reset/confirm/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ uid, token, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessage(data, "Something went wrong. Please try again."));
        return;
      }
      clearAuthToken();
      setMessage(data.message);
    } catch {
      setError("We couldn't connect. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const linkIsComplete = Boolean(uid && token);

  return (
    <form onSubmit={submit} className="auth-panel">
      <div className="auth-panel-heading">
        <div className="auth-icon"><KeyRound size={18} /></div>
        <div>
          <p className="eyebrow">Your study desk</p>
          <h2>Choose a new password</h2>
        </div>
      </div>

      {!linkIsComplete && <p className="auth-error">This reset link is incomplete. Request a new one.</p>}
      {error && <p className="auth-error">{error}</p>}
      {message && <p className="auth-success" role="status">{message}</p>}

      {linkIsComplete && !message && (
        <>
          <label htmlFor="password">New password</label>
          <input id="password" type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="new-password" />

          <label htmlFor="confirmation">Confirm new password</label>
          <input id="confirmation" type="password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required autoComplete="new-password" />

          <button disabled={busy} className="auth-submit">
            {busy ? "Saving..." : "Change password"}
          </button>
        </>
      )}

      {!message && <Link href="/auth/forgot" className="auth-switch">Request a new link</Link>}
      <Link href="/auth" className="auth-switch">Back to log in</Link>
    </form>
  );
}
