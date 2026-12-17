/** Small display helpers for the workspaces list. */

export function percent(done: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((done / goal) * 100)));
}

/** Green normally, amber under 40 percent, purple at 100 percent. */
export function progressTone(pct: number): "success" | "warning" | "purple" {
  if (pct >= 100) return "purple";
  if (pct < 40) return "warning";
  return "success";
}

export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
