"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { AUTH_CHANGED_EVENT, authFetch, clearAuthToken, getAuthToken } from "@/lib/api";

type ProfileResponse = {
  username: string;
  email?: string;
  profile?: { display_name?: string };
};

type Account = { name: string; email: string };

const menuItem =
  "flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] font-medium hover:bg-raised";

export default function AuthStatus() {
  const [account, setAccount] = useState<Account | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Close on outside click or Escape; arrow keys move between items.
  useEffect(() => {
    if (!menuOpen) return;
    const items = () =>
      Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    items()[0]?.focus();
    function closeOnOutsideClick(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const list = items();
        const at = list.findIndex((el) => el === document.activeElement);
        const next = (at + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
        list[next]?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    async function loadProfile() {
      if (!getAuthToken()) {
        setAccount(null);
        return;
      }

      try {
        const response = await authFetch("/api/auth/profile/");
        if (!response.ok) {
          setAccount(null);
          return;
        }
        const data: ProfileResponse = await response.json();
        setAccount({ name: data.profile?.display_name || data.username, email: data.email ?? "" });
      } catch {
        setAccount(null);
      }
    }

    loadProfile();
    window.addEventListener(AUTH_CHANGED_EVENT, loadProfile);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, loadProfile);
  }, []);

  if (!account) {
    return (
      <Link
        href="/auth"
        className="inline-flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold text-link hover:bg-raised"
      >
        Sign in
      </Link>
    );
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        className="inline-flex size-11 items-center justify-center rounded-full bg-raised font-display text-base font-bold text-foreground ring-1 ring-border-strong hover:brightness-105 active:scale-[0.98]"
      >
        {account.name.trim().charAt(0).toUpperCase() || "S"}
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-[18px] border border-border bg-surface p-2 shadow-2xl"
        >
          <div className="min-w-0 border-b border-border px-3 pb-3 pt-2">
            <p className="truncate font-semibold">{account.name}</p>
            {account.email && <p className="truncate text-sm text-muted-foreground">{account.email}</p>}
          </div>
          <div className="pt-2">
            <Link href="/settings" role="menuitem" className={menuItem} onClick={() => setMenuOpen(false)}>
              <Settings className="size-[18px]" aria-hidden="true" />
              Settings
            </Link>
            <button
              type="button"
              role="menuitem"
              className={`${menuItem} text-danger`}
              onClick={() => {
                setMenuOpen(false);
                clearAuthToken();
                // A full navigation clears any authenticated page state.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/auth");
              }}
            >
              <LogOut className="size-[18px]" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
