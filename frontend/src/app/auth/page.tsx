"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { User, UserPlus } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { apiUrl, errorMessage, setAuthToken } from "@/lib/api";

export default function AuthPage() {
  const router = useRouter();
  const [registering, setRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const endpoint = registering ? "/api/auth/register/" : "/api/auth/login/";
      const payload = registering ? { username, email, password } : { username, password };
      const response = await fetch(apiUrl(endpoint), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessage(data, "Something went wrong. Please try again."));
        return;
      }
      setAuthToken(data.token);
      router.push("/");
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
          <div className="auth-icon">{registering ? <UserPlus size={18} /> : <User size={18} />}</div>
          <div>
            <p className="eyebrow">Your study desk</p>
            <h2>{registering ? "Create your account" : "Welcome back"}</h2>
          </div>
        </div>

        {error && <p className="auth-error">{error}</p>}

        <label htmlFor="username">Username</label>
        <input id="username" value={username} onChange={(event) => setUsername(event.target.value)} required autoComplete="username" />

        {registering && (
          <>
            <label htmlFor="email">Email <span>optional</span></label>
            <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
          </>
        )}

        <label htmlFor="password">Password</label>
        <input id="password" type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete={registering ? "new-password" : "current-password"} />

        {!registering && <Link href="/auth/forgot" className="auth-forgot">Forgot password?</Link>}

        <button disabled={busy} className="auth-submit">
          {busy ? "Opening your desk..." : registering ? "Create account" : "Enter workspace"}
        </button>

        <button type="button" onClick={() => { setRegistering((value) => !value); setError(""); }} className="auth-switch">
          {registering ? "Already have an account? Log in" : "New to StudyHub? Create an account"}
        </button>
      </form>
    </AuthLayout>
  );
}
