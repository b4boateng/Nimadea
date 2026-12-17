"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { useToast } from "@/components/nimadea/toast";
import {
  Alert,
  Button,
  Card,
  Segmented,
  SelectField,
  Switch,
  TextAreaField,
  TextField,
} from "@/components/nimadea/ui";
import { AUTH_CHANGED_EVENT, apiUrl, authFetch } from "@/lib/api";
import { applyTheme, storedTheme, type ThemeChoice } from "@/lib/theme";
import { splitApiErrors } from "@/lib/validation";

type ProfileResponse = {
  username: string;
  email: string;
  profile?: {
    display_name?: string;
    bio?: string;
    institution?: string;
    degree_program?: string;
    year_of_study?: number | null;
    country?: string;
  };
};

type SettingsResponse = {
  timezone: string;
  email_notifications: boolean;
  theme: ThemeChoice;
  default_ai_mode: "fast" | "power";
  explanation_style: "simple" | "balanced" | "detailed";
  answer_length: "concise" | "balanced" | "comprehensive";
  exam_mode_enabled: boolean;
  prefer_course_material: boolean;
  show_source_references: boolean;
  pomodoro_study_duration: number;
  pomodoro_short_break: number;
  pomodoro_long_break: number;
  pomodoro_sessions_before_long_break: number;
  daily_study_target_minutes: number;
  study_reminders_enabled: boolean;
};

const NUMBER_FIELDS = [
  ["pomodoro_study_duration", "Focus session (minutes)"],
  ["pomodoro_short_break", "Short break (minutes)"],
  ["pomodoro_long_break", "Long break (minutes)"],
  ["pomodoro_sessions_before_long_break", "Sessions before a long break"],
  ["daily_study_target_minutes", "Daily study target (minutes)"],
] as const;

type NumberKey = (typeof NUMBER_FIELDS)[number][0];

const PROFILE_KEYS = ["display_name", "institution", "degree_program", "year_of_study", "country", "bio"];
const SETTINGS_KEYS = [
  "timezone",
  "default_ai_mode",
  "explanation_style",
  "answer_length",
  ...NUMBER_FIELDS.map(([key]) => key),
];

const CONNECT_ERROR = "We couldn't connect. Check your internet connection and try again.";

export default function SettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [account, setAccount] = useState<{ username: string; email: string } | null>(null);

  const [profile, setProfile] = useState({
    display_name: "",
    institution: "",
    degree_program: "",
    year_of_study: "",
    country: "",
    bio: "",
  });
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [numbers, setNumbers] = useState<Record<NumberKey, string>>({
    pomodoro_study_duration: "",
    pomodoro_short_break: "",
    pomodoro_long_break: "",
    pomodoro_sessions_before_long_break: "",
    daily_study_target_minutes: "",
  });
  const [theme, setThemeChoice] = useState<ThemeChoice>("system");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNote, setResetNote] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [profileRes, settingsRes] = await Promise.all([
          authFetch("/api/auth/profile/"),
          authFetch("/api/auth/settings/"),
        ]);
        if (!profileRes.ok || !settingsRes.ok) throw new Error("load");
        const profileData: ProfileResponse = await profileRes.json();
        const settingsData: SettingsResponse = await settingsRes.json();
        if (cancelled) return;
        const p = profileData.profile ?? {};
        setAccount({ username: profileData.username, email: profileData.email ?? "" });
        setProfile({
          display_name: p.display_name ?? "",
          institution: p.institution ?? "",
          degree_program: p.degree_program ?? "",
          year_of_study: p.year_of_study ? String(p.year_of_study) : "",
          country: p.country ?? "",
          bio: p.bio ?? "",
        });
        setSettings(settingsData);
        setNumbers({
          pomodoro_study_duration: String(settingsData.pomodoro_study_duration),
          pomodoro_short_break: String(settingsData.pomodoro_short_break),
          pomodoro_long_break: String(settingsData.pomodoro_long_break),
          pomodoro_sessions_before_long_break: String(settingsData.pomodoro_sessions_before_long_break),
          daily_study_target_minutes: String(settingsData.daily_study_target_minutes),
        });
        // What is actually applied on this device wins over the saved value.
        setThemeChoice(storedTheme() ?? settingsData.theme ?? "system");
      } catch {
        if (!cancelled) setLoadError("We couldn't load your settings. Please try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setSetting = <K extends keyof SettingsResponse>(key: K, value: SettingsResponse[K]) =>
    setSettings((current) => (current ? { ...current, [key]: value } : current));

  const changeTheme = (choice: ThemeChoice) => {
    setThemeChoice(choice);
    applyTheme(choice);
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !settings) return;
    setFormError(null);

    const next: Record<string, string> = {};
    const numeric: Partial<Record<NumberKey, number>> = {};
    for (const [key, label] of NUMBER_FIELDS) {
      const value = Number(numbers[key]);
      if (!numbers[key].trim() || !Number.isInteger(value) || value < 1) {
        next[key] = `${label}: enter a whole number of 1 or more.`;
      } else {
        numeric[key] = value;
      }
    }
    let year: number | null = null;
    if (profile.year_of_study.trim()) {
      year = Number(profile.year_of_study);
      if (!Number.isInteger(year) || year < 1 || year > 20) next.year_of_study = "Enter a year between 1 and 20.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const json = { "Content-Type": "application/json" };
      const [profileRes, settingsRes] = await Promise.all([
        authFetch("/api/auth/profile/", {
          method: "PATCH",
          headers: json,
          body: JSON.stringify({
            display_name: profile.display_name,
            institution: profile.institution,
            degree_program: profile.degree_program,
            year_of_study: year,
            country: profile.country,
            bio: profile.bio,
          }),
        }),
        authFetch("/api/auth/settings/", {
          method: "PATCH",
          headers: json,
          body: JSON.stringify({ ...settings, ...numeric, theme }),
        }),
      ]);

      const problems: Record<string, string> = {};
      let general: string | null = null;
      for (const [response, keys] of [
        [profileRes, PROFILE_KEYS],
        [settingsRes, SETTINGS_KEYS],
      ] as const) {
        if (response.ok) continue;
        const data = await response.json().catch(() => null);
        const parsed = splitApiErrors(data, keys, "We couldn't save some of your changes. Please try again.");
        Object.assign(problems, parsed.fields);
        general = general ?? parsed.form;
      }
      setErrors(problems);
      setFormError(general);

      if (profileRes.ok && settingsRes.ok) {
        // The header's account menu shows the display name.
        window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
        toast("Settings saved");
      }
    } catch (error) {
      console.error("Save settings error:", error);
      setFormError(CONNECT_ERROR);
    } finally {
      setSaving(false);
    }
  }

  // There is no change-password endpoint, so this uses the password reset email.
  async function sendResetLink() {
    if (!account?.email || resetBusy) return;
    setResetBusy(true);
    setResetNote(null);
    try {
      const response = await fetch(apiUrl("/api/auth/password-reset/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: account.email }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        setResetNote({ tone: "success", text: typeof data?.message === "string" ? data.message : "Check your email for a reset link." });
      } else {
        setResetNote({ tone: "danger", text: splitApiErrors(data, [], "Something went wrong. Please try again.").form ?? "" });
      }
    } catch {
      setResetNote({ tone: "danger", text: CONNECT_ERROR });
    } finally {
      setResetBusy(false);
    }
  }

  const setNumber = (key: NumberKey) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setNumbers((current) => ({ ...current, [key]: event.target.value }));

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-8">
      <Link href="/" className="inline-flex min-h-11 items-center gap-1 rounded-[8px] font-medium text-link">
        <ChevronLeft className="size-5" aria-hidden="true" />
        All workspaces
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Settings</h1>

      {loading ? (
        <p role="status" className="mt-6 animate-pulse text-muted-foreground">
          Loading your settings...
        </p>
      ) : loadError || !settings ? (
        <div className="mt-6">
          <Alert tone="danger">{loadError ?? "We couldn't load your settings. Please try again."}</Alert>
        </div>
      ) : (
        <form noValidate onSubmit={save} className="mt-6 space-y-6">
          {formError && <Alert tone="danger">{formError}</Alert>}

          <Card className="space-y-4 p-6">
            <h2 className="text-lg font-bold">Profile</h2>
            <TextField label="Username" value={account?.username ?? ""} disabled readOnly />
            <TextField
              label="Email address"
              value={account?.email ?? ""}
              disabled
              readOnly
              hint="Your username and email can't be changed here."
            />
            <TextField
              label="Display name"
              autoComplete="name"
              placeholder="How should StudyHub address you?"
              value={profile.display_name}
              onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
              error={errors.display_name}
            />
            <TextField
              label="Institution"
              placeholder="University or school"
              value={profile.institution}
              onChange={(e) => setProfile({ ...profile, institution: e.target.value })}
              error={errors.institution}
            />
            <TextField
              label="Degree or program"
              value={profile.degree_program}
              onChange={(e) => setProfile({ ...profile, degree_program: e.target.value })}
              error={errors.degree_program}
            />
            <TextField
              label="Year of study"
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              value={profile.year_of_study}
              onChange={(e) => setProfile({ ...profile, year_of_study: e.target.value })}
              error={errors.year_of_study}
            />
            <TextField
              label="Country"
              autoComplete="country-name"
              value={profile.country}
              onChange={(e) => setProfile({ ...profile, country: e.target.value })}
              error={errors.country}
            />
            <TextAreaField
              label="Bio"
              rows={3}
              placeholder="A short note about what you are learning."
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              error={errors.bio}
            />

            <div className="space-y-2 border-t border-border pt-4">
              <p className="font-semibold">Password</p>
              {account?.email ? (
                <>
                  <p className="text-sm text-muted-foreground break-words">
                    We will email a reset link to {account.email}.
                  </p>
                  <Button variant="outline" disabled={resetBusy} onClick={() => void sendResetLink()}>
                    {resetBusy ? "Sending link..." : "Change password by email"}
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your account has no email address, so a reset link can&apos;t be sent.
                </p>
              )}
              {resetNote && (
                <Alert tone={resetNote.tone} role="status">
                  {resetNote.text}
                </Alert>
              )}
            </div>
          </Card>

          <Card className="space-y-5 p-6">
            <h2 className="text-lg font-bold">Study preferences</h2>
            <div>
              <p className="mb-1.5 text-sm font-semibold">Default answer style</p>
              <Segmented
                label="Default answer style"
                value={settings.default_ai_mode}
                onChange={(value) => setSetting("default_ai_mode", value)}
                accent={settings.default_ai_mode === "power" ? "purple" : "primary"}
                options={[
                  { value: "fast", label: "Quick" },
                  { value: "power", label: "Deep dive" },
                ]}
              />
              {errors.default_ai_mode && (
                <p role="alert" className="mt-1.5 text-sm text-danger">
                  {errors.default_ai_mode}
                </p>
              )}
            </div>
            <SelectField
              label="Explanation style"
              value={settings.explanation_style}
              onChange={(e) => setSetting("explanation_style", e.target.value as SettingsResponse["explanation_style"])}
              options={[
                { value: "simple", label: "Simple" },
                { value: "balanced", label: "Balanced" },
                { value: "detailed", label: "Detailed" },
              ]}
            />
            <SelectField
              label="Answer length"
              value={settings.answer_length}
              onChange={(e) => setSetting("answer_length", e.target.value as SettingsResponse["answer_length"])}
              options={[
                { value: "concise", label: "Concise" },
                { value: "balanced", label: "Balanced" },
                { value: "comprehensive", label: "Comprehensive" },
              ]}
            />
            <Switch
              label="Exam preparation mode"
              checked={settings.exam_mode_enabled}
              onChange={(value) => setSetting("exam_mode_enabled", value)}
            />
            <Switch
              label="Prefer my course materials"
              checked={settings.prefer_course_material}
              onChange={(value) => setSetting("prefer_course_material", value)}
            />
            <Switch
              label="Show source references"
              checked={settings.show_source_references}
              onChange={(value) => setSetting("show_source_references", value)}
            />
          </Card>

          <Card className="space-y-4 p-6">
            <h2 className="text-lg font-bold">Study rhythm</h2>
            <p className="text-sm text-muted-foreground">
              These set the lengths used by the focus timer in every workspace.
            </p>
            {NUMBER_FIELDS.map(([key, label]) => (
              <TextField
                key={key}
                label={label}
                type="number"
                inputMode="numeric"
                min={1}
                value={numbers[key]}
                onChange={setNumber(key)}
                error={errors[key]}
              />
            ))}
            <Switch
              label="Study reminders"
              checked={settings.study_reminders_enabled}
              onChange={(value) => setSetting("study_reminders_enabled", value)}
            />
            <Switch
              label="Email notifications"
              checked={settings.email_notifications}
              onChange={(value) => setSetting("email_notifications", value)}
            />
            <p className="text-sm text-muted-foreground">
              These two are saved to your account. StudyHub does not send reminder emails yet.
            </p>
          </Card>

          <Card className="space-y-4 p-6">
            <h2 className="text-lg font-bold">Appearance</h2>
            <p className="text-sm text-muted-foreground">The theme changes straight away.</p>
            <Segmented
              label="Theme"
              value={theme}
              onChange={changeTheme}
              options={[
                { value: "system", label: "System" },
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
              ]}
            />
            <TextField
              label="Time zone"
              placeholder="UTC"
              value={settings.timezone}
              onChange={(e) => setSetting("timezone", e.target.value)}
              error={errors.timezone}
            />
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}
