"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Menu } from "lucide-react";

type SidebarState = {
  /** True only while a page that has a chat history sidebar is on screen. */
  available: boolean;
  open: boolean;
  setAvailable: (value: boolean) => void;
  setOpen: (value: boolean) => void;
};

const SidebarContext = createContext<SidebarState>({
  available: false,
  open: false,
  setAvailable: () => {},
  setOpen: () => {},
});

export function useChatSidebar() {
  return useContext(SidebarContext);
}

export function ChatSidebarProvider({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ available, open, setAvailable, setOpen }), [available, open]);
  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

/** Hamburger shown in the header on phones, only on pages that registered a sidebar. */
export function ChatHistoryToggle() {
  const { available, open, setOpen } = useChatSidebar();
  if (!available) return null;
  return (
    <button
      type="button"
      aria-label={open ? "Close chat history" : "Open chat history"}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] hover:bg-raised min-[860px]:hidden"
    >
      <Menu className="size-6" aria-hidden="true" />
    </button>
  );
}
