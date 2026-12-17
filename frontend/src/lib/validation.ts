/** Client-side form checks. They mirror the backend's rules; the server stays the authority. */

export function usernameError(value: string): string | null {
  const v = value.trim();
  if (!v) return "Enter your username.";
  if (v.length > 150) return "Use 150 characters or fewer.";
  return null;
}

/** Pass optional=true where the backend accepts a blank email (register). */
export function emailError(value: string, optional = false): string | null {
  const v = value.trim();
  if (!v) return optional ? null : "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
    return "That email does not look right. Check for a missing @ or dot.";
  }
  return null;
}

export function passwordError(value: string): string | null {
  return value.length >= 8 ? null : "Use at least 8 characters.";
}

export function confirmError(password: string, confirm: string): string | null {
  return password === confirm ? null : "The passwords do not match.";
}

/**
 * Splits a Django REST framework error body into messages for named fields
 * and one general message for everything else.
 */
export function splitApiErrors(
  data: unknown,
  fields: string[],
  fallback: string,
): { fields: Record<string, string>; form: string | null } {
  const result: { fields: Record<string, string>; form: string | null } = { fields: {}, form: null };
  if (!data || typeof data !== "object") {
    result.form = fallback;
    return result;
  }
  const body = data as Record<string, unknown>;
  const text = (value: unknown): string | null => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      const parts = value.filter((v): v is string => typeof v === "string");
      return parts.length ? parts.join(" ") : null;
    }
    return null;
  };
  for (const key of fields) {
    const message = text(body[key]);
    if (message) result.fields[key] = message;
  }
  for (const key of ["error", "detail", "non_field_errors", ...Object.keys(body)]) {
    if (fields.includes(key)) continue;
    const message = text(body[key]);
    if (message) {
      result.form = message;
      break;
    }
  }
  if (!result.form && Object.keys(result.fields).length === 0) result.form = fallback;
  return result;
}
