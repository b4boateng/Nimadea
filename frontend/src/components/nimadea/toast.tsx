"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type ToastOptions = { undo?: () => void };
type ToastState = { id: number; message: string; undo?: () => void };

const ToastContext = createContext<(message: string, options?: ToastOptions) => void>(() => {});

/** Returns show(message, { undo? }). Safe to call anywhere under <ToastProvider>. */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const counter = useRef(0);

  const show = useCallback((message: string, options?: ToastOptions) => {
    counter.current += 1;
    setToast({ id: counter.current, message, ...(options?.undo ? { undo: options.undo } : {}) });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        role="status"
        data-toast
        className="pointer-events-none fixed inset-x-0 top-[72px] z-[70] flex justify-center px-4"
      >
        {toast && (
          <div className="pointer-events-auto flex max-w-full min-w-0 items-center gap-4 rounded-[12px] bg-toast px-4 py-3 text-[15px] font-medium text-toast-foreground shadow-lg">
            <span className="min-w-0 break-words">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4"
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
