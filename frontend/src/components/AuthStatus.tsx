"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import { AUTH_CHANGED_EVENT, authFetch, clearAuthToken, getAuthToken } from "@/lib/api";

type ProfileResponse = {
  username: string;
  profile?: { display_name?: string };
};

export default function AuthStatus() {
  const [accountName, setAccountName] = useState<string | null>(null);

  useEffect(() => {
    async function loadProfile() {
      if (!getAuthToken()) {
        setAccountName(null);
        return;
      }

      try {
        const response = await authFetch("/api/auth/profile/");
        if (!response.ok) {
          setAccountName(null);
          return;
        }
        const data: ProfileResponse = await response.json();
        setAccountName(data.profile?.display_name || data.username);
      } catch {
        setAccountName(null);
      }
    }

    loadProfile();
    window.addEventListener(AUTH_CHANGED_EVENT, loadProfile);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, loadProfile);
  }, []);

  if (!accountName) {
    return (
      <Link href="/auth" className="text-xs font-medium text-slate-300 hover:text-white">
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link href="/settings" className="auth-account-link">
        <UserRound size={14} />
        <span>{accountName}</span>
      </Link>
      <button
        type="button"
        onClick={() => {
          clearAuthToken();
          // A full navigation clears any authenticated page state.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/auth");
        }}
        className="auth-signout"
        title="Sign out"
        aria-label="Sign out"
      >
        <LogOut size={14} />
        <span>Sign out</span>
      </button>
    </div>
  );
}
