"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, LogOut, Settings, UserRound } from "lucide-react";
import { AUTH_CHANGED_EVENT, authFetch, clearAuthToken, getAuthToken } from "@/lib/api";

type ProfileResponse = {
  username: string;
  profile?: { display_name?: string };
};

export default function AuthStatus() {
  const [accountName, setAccountName] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the account menu on an outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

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
    <div className="account-menu" ref={menuRef}>
      <button
        type="button"
        className="auth-account-link"
        onClick={() => setMenuOpen((open) => !open)}
        aria-expanded={menuOpen}
      >
        <UserRound size={14} />
        <span>{accountName}</span>
        <ChevronDown size={14} />
      </button>

      {menuOpen && (
        <div className="account-menu-panel">
          <Link href="/settings" onClick={() => setMenuOpen(false)}>
            <Settings size={14} />
            Settings
          </Link>
          <button
            type="button"
            className="account-menu-signout"
            onClick={() => {
              clearAuthToken();
              // A full navigation clears any authenticated page state.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.assign("/auth");
            }}
          >
            <LogOut size={14} />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
