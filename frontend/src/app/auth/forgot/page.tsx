"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { apiUrl, errorMessage } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(apiUrl("/api/auth/password-reset/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessage(data, "Something went wrong. Please try again."));
        return;
      }
      setMessage(data.message);
    } catch {
      setError("We couldn't connect. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={submit} className="auth-panel">
        <div className="auth-panel-heading">
          <div className="auth-icon"><KeyRound size={18} /></div>
          <div>
            <p className="eyebrow">Your study desk</p>
            <h2>Forgot password</h2>
          </div>
        </div>

        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-success" role="status">{message}</p>}

        <label htmlFor="email">Account email</label>
        <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />

        <button disabled={busy} className="auth-submit">
          {busy ? "Sending..." : "Send reset link"}
        </button>

        <Link href="/auth" className="auth-switch">Back to log in</Link>
      </form>
    </AuthLayout>
  );
}
