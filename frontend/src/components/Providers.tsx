"use client";

import type { ReactNode } from "react";

import { ChatSidebarProvider } from "@/components/nimadea/sidebar-context";
import { ToastProvider } from "@/components/nimadea/toast";

/** Client-side providers, so app/layout.tsx can stay a server component. */
export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ChatSidebarProvider>{children}</ChatSidebarProvider>
    </ToastProvider>
  );
}
