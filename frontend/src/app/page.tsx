"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";

import { useToast } from "@/components/nimadea/toast";
import {
  Alert,
  Button,
  Card,
  Dialog,
  EmptyState,
  IconButton,
  ProgressBar,
  Stepper,
  TextField,
} from "@/components/nimadea/ui";
import { authFetch, getAuthToken } from "@/lib/api";
import { formatHours, greeting, percent, progressTone } from "@/lib/format";
import { splitApiErrors } from "@/lib/validation";

type Workspace = {
  id: number;
  name: string;
  description: string | null;
  target_hours: number;
  studied_hours: number;
  documents: { id: number; title: string }[];
  created_at: string;
};

const CONNECT_ERROR = "We couldn't connect. Check your internet connection and try again.";

export default function WorkspacesDashboard() {
  const router = useRouter();
  const toast = useToast();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Workspace | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [welcome, setWelcome] = useState("Welcome back");

  const fetchWorkspaces = useCallback(async () => {
    try {
      const res = await authFetch("/api/workspaces/");
      const contentType = res.headers.get("content-type");
      if (res.ok && contentType && contentType.includes("application/json")) {
        setWorkspaces(await res.json());
        setLoadError(null);
      } else {
        setLoadError("We couldn't load your workspaces. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setLoadError(CONNECT_ERROR);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getAuthToken()) {
      router.replace("/auth");
      return;
    }

    // The request updates state after the external fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchWorkspaces();

    // The greeting uses the browser's clock and the profile name, so it is set after mount.
    void (async () => {
      try {
        const res = await authFetch("/api/auth/profile/");
        if (!res.ok) return;
        const data: { username: string; profile?: { display_name?: string } } = await res.json();
        const name = (data.profile?.display_name || data.username || "").trim().split(/\s+/)[0];
        setWelcome(name ? `${greeting(new Date().getHours())}, ${name}` : greeting(new Date().getHours()));
      } catch {
        /* the generic greeting stays */
      }
    })();
  }, [fetchWorkspaces, router]);

  async function confirmDelete() {
    if (!deleting || deleteBusy) return;
    const target = deleting;
    setDeleteBusy(true);
    try {
      const res = await authFetch(`/api/workspaces/${target.id}/`, { method: "DELETE" });
      if (res.ok || res.status === 204) {
        setWorkspaces((prev) => prev.filter((w) => w.id !== target.id));
        setDeleting(null);
        setPageError(null);
        // Deleting is permanent on the server, so there is no Undo.
        toast("Workspace deleted.");
      } else {
        setDeleting(null);
        setPageError("We couldn't delete that workspace. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setDeleting(null);
      setPageError(CONNECT_ERROR);
    } finally {
      setDeleteBusy(false);
    }
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? workspaces.filter(
        (w) => w.name.toLowerCase().includes(q) || (w.description ?? "").toLowerCase().includes(q),
      )
    : workspaces;

  const studied = workspaces.reduce((sum, w) => sum + w.studied_hours, 0);
  const target = workspaces.reduce((sum, w) => sum + w.target_hours, 0);
  const stats = [
    { label: "Study time", value: `${formatHours(studied)} h` },
    { label: "Workspaces", value: String(workspaces.length) },
    { label: "Documents", value: String(workspaces.reduce((sum, w) => sum + (w.documents?.length || 0), 0)) },
    { label: "Goal progress", value: `${percent(studied, target)}%` },
  ];

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-8 min-[860px]:px-10">
      <h1 className="text-3xl font-bold break-words">{welcome}</h1>

      {pageError && (
        <Alert tone="danger" className="mt-4">
          {pageError}
        </Alert>
      )}

      {!loading && !loadError && (
        <ul className="mt-6 grid grid-cols-2 gap-4 min-[860px]:grid-cols-4" aria-label="Study overview">
          {stats.map((s) => (
            <li key={s.label} className="min-w-0">
              <Card className="h-full p-4">
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="mt-1 font-display text-2xl font-bold break-words">{s.value}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-2xl font-bold">Your workspaces</h2>
        <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-end justify-end gap-3">
          <TextField
            label="Search workspaces"
            type="search"
            placeholder="For example: biology"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-[560px]:w-64"
          />
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-5 shrink-0" aria-hidden="true" />
            New workspace
          </Button>
        </div>
      </div>

      {loading ? (
        <p role="status" className="mt-4 animate-pulse py-16 text-center text-muted-foreground">
          Loading your workspaces...
        </p>
      ) : loadError ? (
        <div className="mt-4">
          <Alert
            tone="danger"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  void fetchWorkspaces();
                }}
              >
                Try again
              </Button>
            }
          >
            {loadError}
          </Alert>
        </div>
      ) : workspaces.length === 0 ? (
        <div className="mt-4">
          <EmptyState action={<Button onClick={() => setCreating(true)}>Create a workspace</Button>}>
            You have no workspaces yet. Create one to start studying.
          </EmptyState>
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            action={
              <Button variant="outline" onClick={() => setQuery("")}>
                Clear search
              </Button>
            }
          >
            No workspaces match that search.
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 min-[560px]:grid-cols-2 min-[860px]:grid-cols-3">
          {shown.map((w) => {
            const pct = percent(w.studied_hours, w.target_hours);
            const fileCount = w.documents?.length || 0;
            return (
              <li key={w.id} className="min-w-0">
                <Card className="relative flex h-full flex-col p-5 transition-colors duration-150 hover:border-border-strong">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 text-lg font-bold break-words">
                      <Link
                        href={`/workspaces/${w.id}`}
                        className="rounded-[6px] after:absolute after:inset-0 after:rounded-[18px]"
                      >
                        {w.name}
                      </Link>
                    </h3>
                    <IconButton
                      tone="danger"
                      aria-label={`Delete workspace ${w.name}`}
                      className="relative z-10 -mr-2 -mt-2"
                      onClick={() => setDeleting(w)}
                    >
                      <Trash2 className="size-5" aria-hidden="true" />
                    </IconButton>
                  </div>
                  <p className="mt-1 line-clamp-2 break-words text-muted-foreground">
                    {w.description || "No description yet."}
                  </p>
                  <div className="mt-auto pt-4">
                    <p className="flex justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        {formatHours(w.studied_hours)} of {w.target_hours} hours
                      </span>
                      <span className="shrink-0 font-semibold">{pct}%</span>
                    </p>
                    <ProgressBar className="mt-2" value={pct} tone={progressTone(pct)} label={`Study goal for ${w.name}`} />
                    <p className="mt-3 text-sm text-muted-foreground">
                      {fileCount} {fileCount === 1 ? "document" : "documents"}
                    </p>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {creating && (
        <NewWorkspaceDialog
          onClose={() => setCreating(false)}
          onCreated={async () => {
            setCreating(false);
            setPageError(null);
            await fetchWorkspaces();
            toast("Workspace created. Open it to add documents.");
          }}
        />
      )}

      <Dialog
        open={deleting !== null}
        onClose={() => {
          if (!deleteBusy) setDeleting(null);
        }}
        title="Delete this workspace?"
        footer={
          <>
            <Button variant="outline" disabled={deleteBusy} onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="danger" disabled={deleteBusy} onClick={confirmDelete}>
              {deleteBusy ? "Deleting..." : "Delete workspace"}
            </Button>
          </>
        }
      >
        <p className="break-words">
          This permanently removes <span className="font-semibold">{deleting?.name}</span> with its documents and chats.
          It cannot be undone.
        </p>
      </Dialog>
    </main>
  );
}

function NewWorkspaceDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const formId = useId();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetHours, setTargetHours] = useState(10);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    if (!title.trim()) {
      setNameError("Give the workspace a title.");
      return;
    }
    setNameError(null);
    setBusy(true);
    try {
      const res = await authFetch("/api/workspaces/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: title.trim(), description: description.trim(), target_hours: targetHours }),
      });
      if (res.ok) {
        await onCreated();
        return;
      }
      const data = await res.json().catch(() => null);
      const parsed = splitApiErrors(data, ["name"], "We couldn't create the workspace. Please try again.");
      setNameError(parsed.fields.name ?? null);
      setFormError(parsed.form);
    } catch (err) {
      console.error(err);
      setFormError(CONNECT_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="New workspace"
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={busy}>
            {busy ? "Creating..." : "Create workspace"}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <TextField
          label="Workspace title"
          placeholder="e.g. Distributed Systems"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={nameError}
          maxLength={255}
        />
        <TextField
          label="Description (optional)"
          placeholder="Topics, lecture notes, syllabus..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={160}
        />
        <Stepper label="Target study hours" value={targetHours} onChange={setTargetHours} max={500} />
      </form>
    </Dialog>
  );
}
