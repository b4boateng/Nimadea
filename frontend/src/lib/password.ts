export type Strength = { score: 0 | 1 | 2 | 3 | 4; label: "Weak" | "Fair" | "Good" | "Strong" };

/** Client-side hint only. The server's password validators are the real rules. */
export function passwordStrength(value: string): Strength {
  let points = 0;
  if (value.length >= 8) points += 1;
  if (/\d/.test(value)) points += 1;
  if (/[A-Z]/.test(value)) points += 1;
  if (value.length >= 12 || /[^A-Za-z0-9]/.test(value)) points += 1;
  if (value.length < 8) points = Math.min(points, 1);
  const score = points as Strength["score"];
  const label = score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong";
  return { score, label };
}
