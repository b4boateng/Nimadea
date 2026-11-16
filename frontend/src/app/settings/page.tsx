"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { UserRound, BrainCircuit, Timer, Palette, ShieldCheck, Save, ArrowLeft } from "lucide-react";
import { authFetch } from "@/lib/api";

type Profile = {
  username: string;
  email: string;
  profile: {
    display_name: string;
    bio: string;
    institution: string;
    degree_program: string;
    year_of_study: number | null;
    country: string;
  };
};

type Settings = {
  timezone: string;
  email_notifications: boolean;
  theme: "system" | "light" | "dark";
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

type Section = "profile" | "learning" | "productivity" | "appearance" | "privacy";

const initialSettings: Settings = {
  timezone: "UTC",
  email_notifications: true,
  theme: "system",
  default_ai_mode: "fast",
  explanation_style: "balanced",
  answer_length: "balanced",
  exam_mode_enabled: false,
  prefer_course_material: true,
  show_source_references: true,
  pomodoro_study_duration: 25,
  pomodoro_short_break: 5,
  pomodoro_long_break: 15,
  pomodoro_sessions_before_long_break: 4,
  daily_study_target_minutes: 60,
  study_reminders_enabled: true,
};

const emptyProfile: Profile["profile"] = {
  display_name: "",
  bio: "",
  institution: "",
  degree_program: "",
  year_of_study: null,
  country: "",
};

const sections: { id: Section; label: string; description: string; icon: typeof UserRound }[] = [
  { id: "profile", label: "Profile", description: "Your identity", icon: UserRound },
  { id: "learning", label: "AI Tutor", description: "How StudyHub teaches", icon: BrainCircuit },
  { id: "productivity", label: "Productivity", description: "Pomodoro and goals", icon: Timer },
  { id: "appearance", label: "Appearance", description: "Theme and language", icon: Palette },
  { id: "privacy", label: "Privacy", description: "Your data and security", icon: ShieldCheck },
];

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState<Section>("profile");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileFields, setProfileFields] = useState<Profile["profile"]>(emptyProfile);
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      authFetch("/api/auth/profile/").then((response) => response.json()),
      authFetch("/api/auth/settings/").then((response) => response.json()),
    ]).then(([profileData, settingsData]) => {
      setProfile(profileData);
      setProfileFields(profileData.profile || emptyProfile);
      setSettings({ ...initialSettings, ...settingsData });
    }).catch(() => setMessage("Could not load your settings."));
  }, []);

  function updateSetting<Key extends keyof Settings>(key: Key, value: Settings[Key]) {
    setSettings((current) => ({ ...current, [key]: value }));
    if (key === "theme" && typeof value === "string") {
      document.documentElement.dataset.theme = value === "system" ? "dark" : value;
      window.localStorage.setItem("nimadea_theme", value);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await authFetch("/api/auth/profile/", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profileFields) });
    setMessage(response.ok ? "Profile saved." : "Could not save profile.");
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await authFetch("/api/auth/settings/", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
    setMessage(response.ok ? "Preferences saved." : "Could not save preferences.");
  }

  const active = sections.find((section) => section.id === activeSection) || sections[0];

  return (
    <main className="settings-page">
      <div className="settings-shell">
        <div className="settings-heading">
          <Link href="/" className="settings-back"><ArrowLeft size={15} /> Notebooks</Link>
          <p className="eyebrow">Personalize your study desk</p>
          <h1>Settings</h1>
          <p>Shape how StudyHub teaches, tracks, and presents your work.</p>
        </div>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings sections">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <button key={section.id} type="button" onClick={() => setActiveSection(section.id)} className={`settings-nav-item ${activeSection === section.id ? "active" : ""}`}>
                  <Icon size={17} />
                  <span><strong>{section.label}</strong><small>{section.description}</small></span>
                </button>
              );
            })}
          </nav>

          <section className="settings-content">
            <div className="settings-content-heading">
              <div><p className="eyebrow">Settings / {active.label}</p><h2>{active.label}</h2></div>
              {message && <span className="settings-saved">{message}</span>}
            </div>

            {activeSection === "profile" && (
              <form onSubmit={saveProfile} className="settings-form">
                <SettingIntro title="Your profile" description="This information stays private and helps your study desk feel like yours." />
                <div className="settings-grid">
                  <Field label="Username"><input value={profile?.username || ""} disabled /></Field>
                  <Field label="Email"><input value={profile?.email || ""} disabled /></Field>
                  <Field label="Display name"><input value={profileFields.display_name} onChange={(event) => setProfileFields({ ...profileFields, display_name: event.target.value })} placeholder="How should StudyHub address you?" /></Field>
                  <Field label="Institution"><input value={profileFields.institution} onChange={(event) => setProfileFields({ ...profileFields, institution: event.target.value })} placeholder="University or school" /></Field>
                  <Field label="Degree / program"><input value={profileFields.degree_program} onChange={(event) => setProfileFields({ ...profileFields, degree_program: event.target.value })} placeholder="Computer Engineering" /></Field>
                  <Field label="Year of study"><input type="number" min="1" max="20" value={profileFields.year_of_study || ""} onChange={(event) => setProfileFields({ ...profileFields, year_of_study: event.target.value ? Number(event.target.value) : null })} placeholder="3" /></Field>
                </div>
                <Field label="Bio"><textarea value={profileFields.bio} onChange={(event) => setProfileFields({ ...profileFields, bio: event.target.value })} rows={4} placeholder="A short note about what you are learning." /></Field>
                <SaveButton label="Save profile" />
              </form>
            )}

            {activeSection === "learning" && (
              <form onSubmit={saveSettings} className="settings-form">
                <SettingIntro title="AI tutor preferences" description="Defaults for explanations. You can still ask for a different style in any conversation." />
                <div className="settings-grid">
                  <Field label="Default AI mode"><select value={settings.default_ai_mode} onChange={(event) => updateSetting("default_ai_mode", event.target.value as Settings["default_ai_mode"])}><option value="fast">Fast</option><option value="power">Advanced</option></select></Field>
                  <Field label="Explanation style"><select value={settings.explanation_style} onChange={(event) => updateSetting("explanation_style", event.target.value as Settings["explanation_style"])}><option value="simple">Simple</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option></select></Field>
                  <Field label="Answer length"><select value={settings.answer_length} onChange={(event) => updateSetting("answer_length", event.target.value as Settings["answer_length"])}><option value="concise">Concise</option><option value="balanced">Balanced</option><option value="comprehensive">Comprehensive</option></select></Field>
                </div>
                <Toggle label="Exam preparation mode" description="Prefer definitions, common mistakes, and exam-ready framing." checked={settings.exam_mode_enabled} onChange={(value) => updateSetting("exam_mode_enabled", value)} />
                <Toggle label="Prefer my course materials" description="Use uploaded documents as the primary source when relevant." checked={settings.prefer_course_material} onChange={(value) => updateSetting("prefer_course_material", value)} />
                <Toggle label="Show source references" description="Display the documents used to build an answer." checked={settings.show_source_references} onChange={(value) => updateSetting("show_source_references", value)} />
                <SaveButton label="Save tutor preferences" />
              </form>
            )}

            {activeSection === "productivity" && (
              <form onSubmit={saveSettings} className="settings-form">
                <SettingIntro title="Study rhythm" description="Set defaults that make focused sessions easier to start and sustain." />
                <div className="settings-grid settings-grid-numbers">
                  <Field label="Study duration (minutes)"><input type="number" min="1" value={settings.pomodoro_study_duration} onChange={(event) => updateSetting("pomodoro_study_duration", Number(event.target.value))} /></Field>
                  <Field label="Short break (minutes)"><input type="number" min="1" value={settings.pomodoro_short_break} onChange={(event) => updateSetting("pomodoro_short_break", Number(event.target.value))} /></Field>
                  <Field label="Long break (minutes)"><input type="number" min="1" value={settings.pomodoro_long_break} onChange={(event) => updateSetting("pomodoro_long_break", Number(event.target.value))} /></Field>
                  <Field label="Sessions before long break"><input type="number" min="1" value={settings.pomodoro_sessions_before_long_break} onChange={(event) => updateSetting("pomodoro_sessions_before_long_break", Number(event.target.value))} /></Field>
                  <Field label="Daily study target (minutes)"><input type="number" min="1" value={settings.daily_study_target_minutes} onChange={(event) => updateSetting("daily_study_target_minutes", Number(event.target.value))} /></Field>
                </div>
                <Toggle label="Study reminders" description="Allow StudyHub to use your study target for future reminders." checked={settings.study_reminders_enabled} onChange={(value) => updateSetting("study_reminders_enabled", value)} />
                <SaveButton label="Save productivity defaults" />
              </form>
            )}

            {activeSection === "appearance" && (
              <form onSubmit={saveSettings} className="settings-form">
                <SettingIntro title="Appearance" description="Choose the visual rhythm that feels right for long study sessions." />
                <Field label="Theme"><select value={settings.theme} onChange={(event) => updateSetting("theme", event.target.value as Settings["theme"])}><option value="system">System preference</option><option value="dark">Dark</option><option value="light">Light</option></select></Field>
                <Field label="Time zone"><input value={settings.timezone} onChange={(event) => updateSetting("timezone", event.target.value)} placeholder="UTC" /></Field>
                <SaveButton label="Save appearance" />
              </form>
            )}

            {activeSection === "privacy" && (
              <form onSubmit={saveSettings} className="settings-form">
                <SettingIntro title="Privacy & security" description="Your documents, conversations, and study history are private by default." />
                <div className="privacy-note"><ShieldCheck size={20} /><p><strong>Your documents stay scoped to your account.</strong><br />Workspace ownership and RAG retrieval are enforced by the backend, not by these interface settings.</p></div>
                <Toggle label="Email notifications" description="Receive optional account and study updates by email." checked={settings.email_notifications} onChange={(value) => updateSetting("email_notifications", value)} />
                <p className="settings-muted">Password changes, active sessions, data export, and account deletion will be added to the security center.</p>
                <SaveButton label="Save privacy preferences" />
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function SettingIntro({ title, description }: { title: string; description: string }) {
  return <div className="setting-intro"><h3>{title}</h3><p>{description}</p></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="settings-field"><span>{label}</span>{children}</label>;
}

function Toggle({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="settings-toggle"><span><strong>{label}</strong><small>{description}</small></span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /></label>;
}

function SaveButton({ label }: { label: string }) {
  return <button className="settings-save" type="submit"><Save size={16} /> {label}</button>;
}
