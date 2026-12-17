"use client";

import {
  use,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

import {
  UploadCloud,
  ArrowUp,
  Paperclip,
  CircleAlert,
  FileText,
  Trash2,
  ChevronLeft,
  ListChecks,
  Layers,
  Eraser,
  ChevronDown,
} from "lucide-react";

import { FlashcardSetup, type FlashcardData } from "@/components/Flashcards";
import { QuizSetup, type Difficulty, type QuizData } from "@/components/Quiz";
import { FlashcardsView, QuizView } from "@/components/nimadea/study-tools";
import WorkspaceStudyTimer from "@/components/WorkspaceStudyTimer";
import { useChatSidebar } from "@/components/nimadea/sidebar-context";
import { useToast } from "@/components/nimadea/toast";
import { Alert, Button, Chip, Dialog, IconButton, ProgressBar, Segmented } from "@/components/nimadea/ui";
import {
  AnswerMessage,
  ChatSidebar,
  StudentMessage,
  WaitingCard,
  type Pending,
  type SourceItem,
} from "@/components/nimadea/workspace-parts";
import { authFetch, errorMessage, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

const OPTIONS_STORAGE_KEY = "nimadea-composer-options-open";

/* =========================================================
   TYPES
========================================================= */

type Message = {
  role: "user" | "ai";
  content: string;
  sources?: SourceType[];
  quiz?: QuizData;
  flashcards?: FlashcardData;
};

type SourceType = {
  document_id: number;
  section?: string;
  subsection?: string;
  page_number?: number | null;
  score?: number;
};

type DocumentType = {
  id: number;
  title: string;
  uploaded_at: string;
};

type WorkspaceType = {
  id: number;
  name: string;
  description: string;
  target_hours: number;
  studied_hours: number;
  documents: DocumentType[];
  created_at: string;
};

/* =========================================================
   MARKDOWN RENDERER
========================================================= */

function AIResponse({
  content,
}: {
  content: string;
}) {
  return (
    <div className="ai-markdown">
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          remarkMath,
        ]}
        rehypePlugins={[
          rehypeKatex,
        ]}
        components={{
          /*
           * Tables are wrapped so wide tables can scroll
           * horizontally instead of breaking the chat layout.
           */
          table: ({ children }) => (
            <div className="table-wrapper">
              <table>{children}</table>
            </div>
          ),

          /*
           * Make links open safely in a new tab.
           */
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {children}
            </a>
          ),

          /*
           * Code blocks.
           */
          pre: ({ children }) => (
            <pre className="code-block">
              {children}
            </pre>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

/* =========================================================
   QUIZ / FLASHCARD ENTRY IN THE CHAT
========================================================= */

function StudyEntry({
  title,
  detail,
  action,
  onOpen,
}: {
  title: string;
  detail: string;
  action: string;
  onOpen: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 flex-1 basis-48 break-words">
        <span className="font-semibold capitalize">{title}</span>
        <span className="text-muted-foreground"> · {detail}</span>
      </p>
      <Button size="sm" variant="outline" onClick={onOpen}>
        {action}
      </Button>
    </div>
  );
}

/* =========================================================
   MAIN PAGE
========================================================= */

export default function WorkspaceChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const workspaceId = resolvedParams.id;
  const router = useRouter();

  /* =======================================================
     STATE
  ======================================================= */

  const [workspace, setWorkspace] =
    useState<WorkspaceType | null>(null);

  const [loadingWorkspace, setLoadingWorkspace] =
    useState(true);

  const [messages, setMessages] = useState<Message[]>([]);

  const [input, setInput] = useState("");

  // A question is waiting for its answer while `pending` is set.
  const [pending, setPending] = useState<Pending | null>(null);
  const isTyping = pending !== null;
  const abortRef = useRef<AbortController | null>(null);

  const [failure, setFailure] =
    useState<{ question: string; message: string } | null>(null);
  const [openSource, setOpenSource] =
    useState<{ message: number; index: number } | null>(null);
  const [uploadProblem, setUploadProblem] = useState<string | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<DocumentType | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const inputId = useId();
  const helperId = useId();
  const usingId = useId();
  // The step-through quiz or flashcard view that replaces the chat while it is open.
  const [studyView, setStudyView] = useState<
    { kind: "quiz"; quiz: QuizData } | { kind: "flashcards"; deck: FlashcardData } | null
  >(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [quizOpen, setQuizOpen] =
    useState(false);

  const [generatingQuiz, setGeneratingQuiz] =
    useState(false);

  const [flashcardsOpen, setFlashcardsOpen] =
    useState(false);

  const [generatingCards, setGeneratingCards] =
    useState(false);

  const [mode, setMode] =
    useState<"fast" | "power">("fast");

  const [selectedDocIds, setSelectedDocIds] =
    useState<number[]>([]);

  const [uploading, setUploading] =
    useState(false);

  const toast = useToast();
  const { setAvailable, open: sidebarOpen, setOpen: setSidebarOpen } = useChatSidebar();
  const [status, setStatus] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Collapsible composer options. null = not known yet (render collapsed
  // so server and client markup match); resolved after mount.
  const [optionsOpen, setOptionsOpen] = useState<boolean | null>(null);
  const optionsRegionId = useId();

  /* =======================================================
     REFS
  ======================================================= */

  const chatEndRef =
    useRef<HTMLDivElement>(null);

  const fileInputRef =
    useRef<HTMLInputElement>(null);

  /* =======================================================
     TOAST
  ======================================================= */

  // Successes use the shared toast; errors stay on screen until replaced or dismissed.
  const showToast = useCallback((message: string, type: "success" | "error") => {
    if (type === "success") {
      setStatus(null);
      toast(message);
    } else {
      setStatus({ message, type });
    }
  }, [toast]);

  // Tell the header this page has a chat history drawer, and stop any pending answer on leave.
  useEffect(() => {
    // The header lives in the layout, so it learns about this page through context.
    setAvailable(true);
    return () => {
      setAvailable(false);
      setSidebarOpen(false);
      abortRef.current?.abort();
    };
  }, [setAvailable, setSidebarOpen]);

  // Saved choice wins; otherwise open from 860px wide.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(OPTIONS_STORAGE_KEY);
    } catch {
      saved = null;
    }
    const open =
      saved === "true" ? true
      : saved === "false" ? false
      : window.matchMedia("(min-width: 860px)").matches;
    // Needs the browser, so it can only run after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOptionsOpen(open);
  }, []);

  const toggleOptions = () => {
    const next = !optionsOpen;
    setOptionsOpen(next);
    try {
      window.localStorage.setItem(OPTIONS_STORAGE_KEY, String(next));
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  };

  /* =======================================================
     FETCH WORKSPACE
  ======================================================= */

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await authFetch(`/api/workspaces/${workspaceId}/`);

      const contentType =
        res.headers.get("content-type");

      if (
        res.ok &&
        contentType?.includes("application/json")
      ) {
        const data: WorkspaceType =
          await res.json();

        data.documents =
          data.documents || [];

        setWorkspace(data);

        /*
         * Automatically select all documents
         * the first time the workspace loads.
         *
         * Existing selections are preserved where
         * possible after uploading/deleting documents.
         */
        setSelectedDocIds((previous) => {
          if (
            previous.length === 0 &&
            data.documents.length > 0
          ) {
            return data.documents.map(
              (document) => document.id
            );
          }

          const activeDocumentIds =
            new Set(
              data.documents.map(
                (document) => document.id
              )
            );

          return previous.filter((id) =>
            activeDocumentIds.has(id)
          );
        });
      } else {
        showToast(
          "We couldn't open this notebook. Please try again.",
          "error"
        );

        console.error(
          "Expected JSON but received:",
          contentType
        );
      }
    } catch (error) {
      console.error(
        "Workspace fetch error:",
        error
      );

      showToast(
        "We couldn't connect. Check your internet connection and try again.",
        "error"
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, [showToast, workspaceId]);

  /* =======================================================
     INITIAL WORKSPACE LOAD
  ======================================================= */

  useEffect(() => {
    if (!getAuthToken()) {
      router.replace("/auth");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchWorkspace();
  }, [fetchWorkspace, router]);

  /* =======================================================
     CHAT HISTORY
  ======================================================= */

  useEffect(() => {
    if (!getAuthToken()) return;
    let cancelled = false;

    async function loadHistory() {
      try {
        const res = await authFetch(`/api/workspaces/${workspaceId}/messages/`);
        const history = await res.json().catch(() => null);
        if (!cancelled && res.ok && Array.isArray(history) && history.length > 0) {
          setMessages(
            history.map((item: Message) => ({
              role: item.role,
              content: item.content || "",
              sources: item.sources || undefined,
              quiz: item.quiz || undefined,
              flashcards: item.flashcards || undefined,
            })),
          );
        }
      } catch (error) {
        // The chat still works without its history.
        console.error("Chat history error:", error);
      }
    }

    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Start in the answer style saved on the Settings page.
  useEffect(() => {
    if (!getAuthToken()) return;
    let cancelled = false;
    authFetch("/api/auth/settings/")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && (data?.default_ai_mode === "fast" || data?.default_ai_mode === "power")) {
          setMode(data.default_ai_mode);
        }
      })
      .catch(() => {
        // The built-in default (Quick) is fine without settings.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const confirmClearChat = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const res = await authFetch(`/api/workspaces/${workspaceId}/messages/`, { method: "DELETE" });
      if (res.ok) {
        setMessages([]);
        setFailure(null);
        setOpenSource(null);
        showToast("Chat cleared.", "success");
      } else {
        showToast("We couldn't clear the chat. Please try again.", "error");
      }
    } catch (error) {
      console.error("Clear chat error:", error);
      showToast("We couldn't connect. Check your internet connection and try again.", "error");
    } finally {
      setClearing(false);
      setClearOpen(false);
    }
  };

  /* =======================================================
     AUTO-SCROLL CHAT
  ======================================================= */

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isTyping, failure, generatingQuiz, generatingCards]);

  /* =======================================================
     DOCUMENT SELECTION
  ======================================================= */

  const toggleDocSelection = (
    documentId: number
  ) => {
    setSelectedDocIds((previous) =>
      previous.includes(documentId)
        ? previous.filter(
            (id) => id !== documentId
          )
        : [...previous, documentId]
    );
  };

  const toggleSelectAll = () => {
    if (
      !workspace ||
      !workspace.documents
    ) {
      return;
    }

    const allSelected =
      selectedDocIds.length ===
      workspace.documents.length;

    if (allSelected) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(
        workspace.documents.map(
          (document) => document.id
        )
      );
    }
  };

  /* =======================================================
     FILE UPLOAD
  ======================================================= */

  const pickFile = () => fileInputRef.current?.click();

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    // Clearing the input lets the same file be chosen again after an error.
    event.target.value = "";

    if (!file) {
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("workspace_id", workspaceId);

    setUploadProblem(null);
    setUploading(true);
    setUploadingName(file.name);

    try {
      const res = await authFetch("/api/upload/", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        showToast("Document indexed successfully!", "success");
        await fetchWorkspace();
      } else {
        const data = await res.json().catch(() => null);
        setUploadProblem(
          errorMessage(data, "We couldn't upload that file. Please try again.")
        );
      }
    } catch (error) {
      console.error("Upload error:", error);
      setUploadProblem(
        "We couldn't connect. Check your internet connection and try again."
      );
    } finally {
      setUploading(false);
      setUploadingName(null);
    }
  };

  /* =======================================================
     DELETE DOCUMENT (permanent, so it is confirmed in a dialog)
  ======================================================= */

  const confirmDeleteDocument = async () => {
    if (!deletingDoc || deleteBusy) {
      return;
    }

    const documentId = deletingDoc.id;
    setDeleteBusy(true);

    try {
      const res = await authFetch(`/api/documents/${documentId}/`, {
        method: "DELETE",
      });

      if (res.ok || res.status === 204) {
        showToast("Document deleted.", "success");
        setSelectedDocIds((previous) =>
          previous.filter((id) => id !== documentId)
        );
        await fetchWorkspace();
      } else {
        showToast("Failed to delete document.", "error");
      }
    } catch (error) {
      console.error("Delete document error:", error);
      showToast(
        "We couldn't connect. Check your internet connection and try again.",
        "error"
      );
    } finally {
      setDeleteBusy(false);
      setDeletingDoc(null);
    }
  };

  /* =======================================================
     SEND AI QUERY
  ======================================================= */

  const removeQuestion = (question: string) =>
    setMessages((previous) => {
      const at = previous.map((m) => m.role === "user" && m.content === question).lastIndexOf(true);
      return at < 0 ? previous : previous.filter((_, i) => i !== at);
    });

  const sendQuestion = async (question: string) => {
    if (!question.trim() || isTyping || generatingQuiz || generatingCards) {
      return;
    }

    if (selectedDocIds.length === 0) {
      showToast("Please check at least one document in the sidebar.", "error");
      return;
    }

    const userQuery = question.trim();
    const controller = new AbortController();
    abortRef.current = controller;

    setFailure(null);
    setInput("");
    setMessages((previous) => [...previous, { role: "user", content: userQuery }]);
    setPending({
      question: userQuery,
      deep: mode === "power",
      startedAt: Date.now(),
      documents: selectedDocIds.length,
    });

    // The question goes back into the box so it can be tried again.
    const fail = (message: string) => {
      removeQuestion(userQuery);
      setInput(userQuery);
      setFailure({ question: userQuery, message });
    };

    try {
      const res = await authFetch("/api/ai-query/", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query: userQuery,
          document_ids: selectedDocIds,
          workspace_id: Number(workspaceId),
          mode,
        }),
      });

      const contentType = res.headers.get("content-type");

      if (contentType?.includes("application/json")) {
        const data = await res.json();

        if (res.ok) {
          setMessages((previous) => [
            ...previous,
            {
              role: "ai",
              content:
                data.ai_response ||
                "I couldn't come up with an answer to that. Try rewording your question.",
              sources: data.sources || [],
            },
          ]);
        } else {
          fail(data.error || "Something went wrong. Please try again.");
        }
      } else {
        console.error("Server returned non-JSON response:", res.status);
        fail("Something went wrong. Please try again.");
      }
    } catch (error) {
      // Stop already put the question back; nothing else to show.
      if (controller.signal.aborted) return;
      console.error("AI query error:", error);
      fail("We couldn't connect. Check your internet connection and try again.");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setPending(null);
      }
    }
  };

  const handleSendMessage = (event: React.FormEvent) => {
    event.preventDefault();
    void sendQuestion(input);
  };

  // Really cancels the request. The server may still finish and save that answer.
  const stopAnswer = () => {
    const question = pending?.question;
    abortRef.current?.abort();
    abortRef.current = null;
    setPending(null);
    if (question) {
      removeQuestion(question);
      setInput(question);
    }
    toast("Stopped. Your question is back in the box.");
  };

  const copyAnswer = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Answer copied");
    } catch {
      toast("Could not copy. Select the answer text and copy it yourself.");
    }
  };

  // The flashcard flow generates from the selected documents, so this opens its setup panel.
  const openFlashcardSetup = () => {
    setQuizOpen(false);
    setFlashcardsOpen(true);
    setOptionsOpen(true);
  };

  const jumpToQuestion = (index: number) => {
    setSidebarOpen(false);
    document.getElementById(`message-${index}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sourceItems = (sources: SourceType[] | undefined): SourceItem[] => {
    const seen = new Set<string>();
    const items: SourceItem[] = [];
    for (const source of sources ?? []) {
      const key = [source.document_id, source.section, source.subsection, source.page_number].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      const title =
        workspace?.documents.find((d) => d.id === source.document_id)?.title ??
        `Document ${source.document_id}`;
      const details = [{ name: "Document", value: title }];
      if (source.section) details.push({ name: "Section", value: source.section });
      if (source.subsection) details.push({ name: "Subsection", value: source.subsection });
      if (source.page_number) details.push({ name: "Page", value: String(source.page_number) });
      items.push({
        key,
        label: `${title}${source.section ? `, ${source.section}` : ""}${source.page_number ? `, page ${source.page_number}` : ""}`,
        details,
      });
    }
    return items;
  };

  /* =======================================================
     GENERATE QUIZ
  ======================================================= */

  const handleGenerateQuiz = async (
    difficulty: Difficulty,
    count: number,
    hideAnswers: boolean
  ) => {
    setGeneratingQuiz(true);

    const reply = (message: Omit<Message, "role">) =>
      setMessages((previous) => [...previous, { role: "ai", ...message }]);

    try {
      const res = await authFetch("/api/quiz/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: Number(workspaceId),
          document_ids: selectedDocIds,
          difficulty,
          count,
          hide_answers: hideAnswers,
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.questions) {
        const quiz: QuizData = { difficulty, hideAnswers, questions: data.questions };
        reply({ content: "", quiz });
        setQuizOpen(false);
        setStudyView({ kind: "quiz", quiz });
      } else {
        reply({
          content: errorMessage(data, "Something went wrong. Please try again."),
        });
      }
    } catch (error) {
      console.error("Quiz error:", error);
      reply({ content: "We couldn't connect. Check your internet connection and try again." });
    } finally {
      setGeneratingQuiz(false);
    }
  };

  /* =======================================================
     GENERATE FLASHCARDS
  ======================================================= */

  const handleGenerateFlashcards = async (count: number) => {
    setGeneratingCards(true);

    const reply = (message: Omit<Message, "role">) =>
      setMessages((previous) => [...previous, { role: "ai", ...message }]);

    try {
      const res = await authFetch("/api/flashcards/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: Number(workspaceId),
          document_ids: selectedDocIds,
          count,
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.cards) {
        const deck: FlashcardData = { cards: data.cards };
        reply({ content: "", flashcards: deck });
        setFlashcardsOpen(false);
        setStudyView({ kind: "flashcards", deck });
      } else {
        reply({ content: errorMessage(data, "Something went wrong. Please try again.") });
      }
    } catch (error) {
      console.error("Flashcard error:", error);
      reply({ content: "We couldn't connect. Check your internet connection and try again." });
    } finally {
      setGeneratingCards(false);
    }
  };

  /* =======================================================
     DERIVED DATA
  ======================================================= */

  const documents =
    workspace?.documents || [];

  const progress =
    workspace &&
    workspace.target_hours > 0
      ? Math.min(
          Math.round(
            (workspace.studied_hours /
              workspace.target_hours) *
              100
          ),
          100
        )
      : 0;

  const allDocumentsSelected =
    documents.length > 0 &&
    selectedDocIds.length ===
      documents.length;

  const selectedFileLabel = selectedDocIds.length === 1 ? "file" : "files";

  /* =======================================================
     LOADING STATE
  ======================================================= */

  if (loadingWorkspace) {
    return (
      <main className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <p className="animate-pulse">
          Loading workspace...
        </p>
      </main>
    );
  }

  /* =======================================================
     PAGE
  ======================================================= */

  return (
    <div className="flex h-[calc(100dvh-64px)] overflow-hidden">

      <ChatSidebar
        questions={messages.flatMap((m, index) =>
          m.role === "user" ? [{ index, text: m.content }] : []
        )}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={() => {
          setSidebarOpen(false);
          setClearOpen(true);
        }}
        onSelectQuestion={jumpToQuestion}
        newChatDisabled={messages.length === 0 || isTyping || generatingQuiz || generatingCards}
      >
      </ChatSidebar>

      <main className="workspace-main flex min-w-0 flex-1 flex-col" inert={sidebarOpen}>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.csv"
          className="hidden"
          tabIndex={-1}
          aria-label="Choose a document to upload"
          onChange={handleFileUpload}
        />

        {studyView && (
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {studyView.kind === "quiz" ? (
              <QuizView key="quiz" quiz={studyView.quiz} onBack={() => setStudyView(null)} />
            ) : (
              <FlashcardsView key="cards" deck={studyView.deck} onBack={() => setStudyView(null)} />
            )}
          </div>
        )}

        {/* The chat stays mounted (just hidden) so the study timer keeps running during a quiz. */}
        <div className={studyView ? "hidden" : "contents"}>
        <div className="workspace-feed-scroll relative min-h-0 flex-1 overflow-y-auto">

          {/* PAGE HEADER */}
          <div className="border-b border-border">
            <div className="mx-auto w-full max-w-[860px] px-4 py-3">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center gap-1 rounded-[8px] font-medium text-link"
              >
                <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
                All workspaces
              </Link>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 flex-1 basis-64">
                  <h1 className="text-2xl font-bold break-words">
                    {workspace?.name || "Workspace"}
                  </h1>
                  {workspace && workspace.target_hours > 0 && (
                    <>
                      <p className="mt-2 flex justify-between gap-2 text-sm">
                        <span className="min-w-0">
                          {Number(workspace.studied_hours.toFixed(2))} of {workspace.target_hours} hours
                        </span>
                        <span className="shrink-0 font-semibold">{progress}%</span>
                      </p>
                      <ProgressBar
                        className="mt-2"
                        value={progress}
                        tone={progress >= 100 ? "purple" : progress < 40 ? "warning" : "success"}
                        label="Study goal"
                      />
                    </>
                  )}
                </div>
                <WorkspaceStudyTimer workspaceId={workspaceId} onHoursLogged={fetchWorkspace} />
              </div>
            </div>
          </div>

          {/* SCOPE BAR */}
          <div className="border-b border-border bg-background min-[860px]:sticky min-[860px]:top-0 min-[860px]:z-10">
            <div className="mx-auto flex w-full max-w-[860px] flex-wrap items-center justify-between gap-2 px-4 py-2">
              <p className="min-w-0 text-sm font-medium text-muted-foreground">
                Answering from {selectedDocIds.length} of {documents.length}{" "}
                {documents.length === 1 ? "document" : "documents"}
              </p>
              <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setManageOpen(true)}>
                <FileText className="size-4 shrink-0" aria-hidden="true" />
                Manage documents
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setClearOpen(true)}
                disabled={messages.length === 0 || isTyping || generatingQuiz || generatingCards}
              >
                <Eraser className="size-4 shrink-0" aria-hidden="true" />
                Clear chat
              </Button>
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[860px] space-y-5 px-4 py-6">

            {status && (
              <Alert
                tone="danger"
                action={
                  <Button size="sm" variant="outline" onClick={() => setStatus(null)}>
                    Dismiss
                  </Button>
                }
              >
                {status.message}
              </Alert>
            )}

            {/* EMPTY STATES */}
            {messages.length === 0 && !pending && !failure && !generatingQuiz && !generatingCards && (
              <div className="py-6 text-center">
                {documents.length === 0 ? (
                  <>
                    <h2 className="text-2xl font-bold">Add a document to begin</h2>
                    <p className="mx-auto mt-2 max-w-[520px] text-muted-foreground">
                      Answers use only your own documents and show where they came from.
                    </p>
                    <Button className="mt-5" disabled={uploading} onClick={pickFile}>
                      <UploadCloud className="size-5 shrink-0" aria-hidden="true" />
                      {uploading ? "Indexing..." : "Upload your first document"}
                    </Button>
                  </>
                ) : (
                  <>
                    <h2 className="text-2xl font-bold">Ask anything about your documents</h2>
                    <p className="mx-auto mt-2 max-w-[520px] text-muted-foreground">
                      Answers use only the documents you have selected and show where they came from.
                    </p>
                  </>
                )}
              </div>
            )}

            {/* CONVERSATION */}
            {messages.map((message, index) => {
              if (message.role === "user") {
                return (
                  <div key={`user-${index}`} id={`message-${index}`} className="scroll-mt-16">
                    <StudentMessage>{message.content}</StudentMessage>
                  </div>
                );
              }

              const sources = sourceItems(message.sources);
              const isPlainAnswer = !message.quiz && !message.flashcards;

              return (
                <div key={`ai-${index}`} id={`message-${index}`} className="scroll-mt-16">
                  <AnswerMessage
                    sources={sources}
                    openSource={openSource?.message === index ? openSource.index : null}
                    onToggleSource={(sourceIndex) =>
                      setOpenSource((current) =>
                        current?.message === index && current.index === sourceIndex
                          ? null
                          : { message: index, index: sourceIndex }
                      )
                    }
                    {...(isPlainAnswer
                      ? {
                          onCopy: () => void copyAnswer(message.content),
                          onFlashcards: openFlashcardSetup,
                        }
                      : {})}
                  >
                    {message.quiz ? (
                      <StudyEntry
                        title={`${message.quiz.difficulty} quiz`}
                        detail={`${message.quiz.questions.length} ${message.quiz.questions.length === 1 ? "question" : "questions"}`}
                        action="Open quiz"
                        onOpen={() => setStudyView({ kind: "quiz", quiz: message.quiz! })}
                      />
                    ) : message.flashcards ? (
                      <StudyEntry
                        title="Flashcards"
                        detail={`${message.flashcards.cards.length} ${message.flashcards.cards.length === 1 ? "card" : "cards"}`}
                        action="Open flashcards"
                        onOpen={() => setStudyView({ kind: "flashcards", deck: message.flashcards! })}
                      />
                    ) : (
                      <AIResponse content={message.content} />
                    )}
                  </AnswerMessage>
                </div>
              );
            })}

            {pending && <WaitingCard pending={pending} onStop={stopAnswer} />}

            {failure && (
              <Alert
                tone="danger"
                action={
                  <Button size="sm" onClick={() => void sendQuestion(failure.question)}>
                    Try again
                  </Button>
                }
              >
                {failure.message} Your question is saved in the box below, so you do not need to retype it.
              </Alert>
            )}

            {generatingQuiz && (
              <p role="status" className="animate-pulse rounded-[18px] border border-border bg-surface p-4 text-muted-foreground">
                Writing quiz questions from your documents. This can take a minute...
              </p>
            )}

            {generatingCards && (
              <p role="status" className="animate-pulse rounded-[18px] border border-border bg-surface p-4 text-muted-foreground">
                Writing flashcards from your documents. This can take a minute...
              </p>
            )}

            <div ref={chatEndRef} />
          </div>
        </div>

        {/* =================================================
            COMPOSER
        ================================================= */}

        <div className="shrink-0 border-t border-border bg-surface">
          <div className="mx-auto w-full max-w-[860px] px-4 py-3">

            {uploadProblem && !manageOpen && (
              <Alert
                tone="danger"
                className="mb-2"
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setUploadProblem(null);
                      pickFile();
                    }}
                  >
                    Try another file
                  </Button>
                }
              >
                {uploadProblem}
              </Alert>
            )}

            {/* COLLAPSIBLE OPTIONS: documents in use, answer style, setup panels */}
            <div
              id={optionsRegionId}
              className="composer-options"
              data-open={optionsOpen === true}
              aria-hidden={optionsOpen !== true}
              inert={optionsOpen !== true}
            >
              <div className="min-h-0 min-w-0 overflow-hidden px-1 -mx-1">
                <div className="space-y-2.5 pb-2.5">

                  <div className="flex items-start gap-2">
                    <span id={usingId} className="mt-3 shrink-0 text-sm font-semibold text-muted-foreground">
                      Using
                    </span>
                    <div
                      role="group"
                      aria-labelledby={usingId}
                      className="flex max-h-[108px] min-w-0 flex-1 flex-wrap gap-2 overflow-y-auto p-1.5"
                    >
                      {documents.length === 0 && !uploadingName && (
                        <p className="py-2.5 text-sm text-muted-foreground">No documents yet</p>
                      )}
                      {documents.map((document) => (
                        <Chip
                          key={document.id}
                          selected={selectedDocIds.includes(document.id)}
                          title={document.title}
                          onClick={() => toggleDocSelection(document.id)}
                        >
                          {document.title}
                        </Chip>
                      ))}
                      {uploadingName && (
                        <Chip selected={false} disabled title={uploadingName} suffix="(processing)">
                          {uploadingName}
                        </Chip>
                      )}
                      {documents.length > 1 && (
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className="min-h-11 rounded-full px-3 text-sm font-semibold text-link hover:bg-raised"
                        >
                          {allDocumentsSelected ? "Select none" : "Select all"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Segmented
                      label="Answer style"
                      value={mode}
                      onChange={setMode}
                      accent={mode === "power" ? "purple" : "primary"}
                      options={[
                        { value: "fast", label: "Quick" },
                        { value: "power", label: "Deep dive" },
                      ]}
                    />
                    <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">
                      {mode === "power"
                        ? "Deep dive: a fuller explanation. It takes longer."
                        : "Quick: a short, concise answer."}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-expanded={quizOpen}
                        onClick={() => {
                          setQuizOpen((open) => !open);
                          setFlashcardsOpen(false);
                        }}
                      >
                        <ListChecks className="size-4 shrink-0" aria-hidden="true" />
                        Generate quiz
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-expanded={flashcardsOpen}
                        onClick={() => {
                          setFlashcardsOpen((open) => !open);
                          setQuizOpen(false);
                        }}
                      >
                        <Layers className="size-4 shrink-0" aria-hidden="true" />
                        Flashcards
                      </Button>
                    </div>
                  </div>

                  {quizOpen && (
                    <QuizSetup
                      disabled={selectedDocIds.length === 0}
                      generating={generatingQuiz}
                      onGenerate={handleGenerateQuiz}
                    />
                  )}

                  {flashcardsOpen && (
                    <FlashcardSetup
                      disabled={selectedDocIds.length === 0}
                      generating={generatingCards}
                      onGenerate={handleGenerateFlashcards}
                    />
                  )}

                </div>
              </div>
            </div>

            {/* OPTIONS TOGGLE */}
            <button
              type="button"
              onClick={toggleOptions}
              aria-expanded={optionsOpen === true}
              aria-controls={optionsRegionId}
              className="composer-options-toggle mb-1 flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[12px] px-3 text-left text-sm text-muted-foreground hover:bg-raised hover:text-foreground"
            >
              <span className="shrink-0 font-semibold uppercase tracking-wider">Options</span>
              {optionsOpen !== true && (
                <span className="min-w-0 flex-1 truncate">
                  {selectedDocIds.length === 0
                    ? "No files"
                    : `${selectedDocIds.length} ${selectedFileLabel}`}
                  {" · "}
                  {mode === "fast" ? "Quick" : "Deep dive"}
                </span>
              )}
              <ChevronDown
                className={cn(
                  "ml-auto size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                  optionsOpen === true && "rotate-180"
                )}
                aria-hidden="true"
              />
            </button>

            {/* QUESTION BOX */}
            <form onSubmit={handleSendMessage}>
              <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold">
                Your question
              </label>
              <div className="flex items-center gap-1 rounded-[14px] border border-border-strong bg-background p-1">
                <button
                  type="button"
                  aria-label="Upload a document"
                  onClick={pickFile}
                  disabled={uploading}
                  className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] text-muted-foreground hover:bg-raised hover:text-foreground active:scale-[0.98]"
                >
                  <Paperclip className="size-5" aria-hidden="true" />
                </button>
                <input
                  id={inputId}
                  type="text"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder={
                    generatingQuiz
                      ? "Generating your quiz..."
                      : generatingCards
                        ? "Generating your flashcards..."
                        : selectedDocIds.length === 0
                          ? "Choose a document to begin..."
                          : "Ask a question..."
                  }
                  autoComplete="off"
                  aria-describedby={helperId}
                  disabled={isTyping || generatingQuiz || generatingCards || selectedDocIds.length === 0}
                  className="h-12 min-w-0 flex-1 rounded-[10px] bg-transparent px-2 text-base placeholder:text-muted-foreground disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  aria-label="Send question"
                  disabled={
                    !input.trim() ||
                    isTyping ||
                    generatingQuiz ||
                    generatingCards ||
                    selectedDocIds.length === 0
                  }
                  className={cn(
                    "inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] active:scale-[0.98]",
                    input.trim() && selectedDocIds.length > 0
                      ? cn(mode === "power" ? "bg-purple" : "bg-primary", "text-primary-foreground hover:brightness-105")
                      : "border border-border bg-raised text-muted-foreground"
                  )}
                >
                  <ArrowUp className="size-5" aria-hidden="true" />
                </button>
              </div>
              <p
                id={helperId}
                role={selectedDocIds.length === 0 ? "status" : undefined}
                className={cn(
                  "mt-1.5 flex items-start gap-1.5 text-sm",
                  selectedDocIds.length === 0 ? "text-danger" : "text-muted-foreground"
                )}
              >
                {selectedDocIds.length === 0 && (
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                <span className="min-w-0 break-words">
                  {selectedDocIds.length === 0
                    ? "Tick or upload at least one document before asking."
                    : "The paperclip uploads PDF, TXT, MD or CSV files up to 10 MB. Check sources before relying on answers."}
                </span>
              </p>
            </form>

          </div>
        </div>
        </div>

      </main>

      <Dialog
        open={manageOpen && deletingDoc === null}
        onClose={() => setManageOpen(false)}
        title="Documents in this workspace"
        footer={
          <>
            <Button variant="outline" disabled={uploading} onClick={pickFile}>
              <UploadCloud className="size-5 shrink-0" aria-hidden="true" />
              {uploading ? "Indexing..." : "Upload a file"}
            </Button>
            <Button onClick={() => setManageOpen(false)}>Done</Button>
          </>
        }
      >
        {uploadProblem && <Alert tone="danger">{uploadProblem}</Alert>}
        {documents.length === 0 && !uploadingName ? (
          <p className="text-muted-foreground">
            No documents yet. Upload a PDF, TXT, MD or CSV file up to 10 MB.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-[12px] border border-border">
            {documents.map((document) => (
              <li key={document.id} className="flex items-center gap-2 py-2 pl-3 pr-1">
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{document.title}</p>
                  <p className="text-sm text-muted-foreground">
                    Ready, added {new Date(document.uploaded_at).toLocaleDateString()}
                  </p>
                </div>
                <IconButton
                  tone="danger"
                  aria-label={`Delete document ${document.title}`}
                  onClick={() => setDeletingDoc(document)}
                >
                  <Trash2 className="size-[18px]" aria-hidden="true" />
                </IconButton>
              </li>
            ))}
            {uploadingName && (
              <li className="flex items-center gap-2 py-2 pl-3 pr-3">
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{uploadingName}</p>
                  <p className="text-sm text-muted-foreground">Processing</p>
                </div>
              </li>
            )}
          </ul>
        )}
      </Dialog>

      <Dialog
        open={deletingDoc !== null}
        onClose={() => {
          if (!deleteBusy) setDeletingDoc(null);
        }}
        title="Delete this document?"
        footer={
          <>
            <Button variant="outline" disabled={deleteBusy} onClick={() => setDeletingDoc(null)}>
              Keep it
            </Button>
            <Button variant="danger" disabled={deleteBusy} onClick={() => void confirmDeleteDocument()}>
              {deleteBusy ? "Deleting..." : "Delete document"}
            </Button>
          </>
        }
      >
        <p className="break-words">
          This permanently removes <span className="font-semibold">{deletingDoc?.title}</span> from this
          workspace. It cannot be undone.
        </p>
      </Dialog>

      <Dialog
        open={clearOpen}
        onClose={() => {
          if (!clearing) setClearOpen(false);
        }}
        title="Clear this chat?"
        footer={
          <>
            <Button variant="outline" disabled={clearing} onClick={() => setClearOpen(false)}>
              Keep chat
            </Button>
            <Button variant="danger" disabled={clearing} onClick={() => void confirmClearChat()}>
              {clearing ? "Clearing..." : "Clear chat"}
            </Button>
          </>
        }
      >
        <p>
          This deletes every message, quiz and flashcard set in this workspace&apos;s chat. Only one chat is kept
          per workspace, so starting a new chat means clearing this one. It cannot be undone.
        </p>
      </Dialog>

      {/* ===================================================
          GLOBAL AI MARKDOWN STYLES
      =================================================== */}

      <style jsx global>{`

        /* =================================================
           BASE
        ================================================= */

        .ai-markdown {
          line-height: 1.75;
          overflow-wrap: anywhere;
          word-break: normal;
          min-width: 0;
        }

        .ai-markdown > *:first-child {
          margin-top: 0;
        }

        .ai-markdown > *:last-child {
          margin-bottom: 0;
        }

        /* =================================================
           HEADINGS
        ================================================= */

        .ai-markdown h1,
        .ai-markdown h2,
        .ai-markdown h3,
        .ai-markdown h4,
        .ai-markdown h5,
        .ai-markdown h6 {
          color: #f1f5f9;
          font-weight: 700;
          line-height: 1.3;
          margin-top: 1.4rem;
          margin-bottom: 0.65rem;
        }

        .ai-markdown h1 {
          font-size: 1.4rem;
        }

        .ai-markdown h2 {
          font-size: 1.25rem;
        }

        .ai-markdown h3 {
          font-size: 1.1rem;
        }

        .ai-markdown h4 {
          font-size: 1rem;
        }

        .ai-markdown h5,
        .ai-markdown h6 {
          font-size: 0.95rem;
        }

        /* =================================================
           PARAGRAPHS
        ================================================= */

        .ai-markdown p {
          margin-top: 0.65rem;
          margin-bottom: 0.65rem;
        }

        /* =================================================
           EMPHASIS
        ================================================= */

        .ai-markdown strong {
          color: #ffffff;
          font-weight: 700;
        }

        .ai-markdown em {
          color: #cbd5e1;
        }

        /* =================================================
           LISTS
        ================================================= */

        .ai-markdown ul,
        .ai-markdown ol {
          margin-top: 0.7rem;
          margin-bottom: 0.7rem;
          padding-left: 1.6rem;
        }

        .ai-markdown ul {
          list-style-type: disc;
        }

        .ai-markdown ol {
          list-style-type: decimal;
        }

        .ai-markdown li {
          margin-top: 0.3rem;
          margin-bottom: 0.3rem;
          padding-left: 0.15rem;
        }

        .ai-markdown li > ul,
        .ai-markdown li > ol {
          margin-top: 0.25rem;
          margin-bottom: 0.25rem;
        }

        /* =================================================
           BLOCKQUOTES
        ================================================= */

        .ai-markdown blockquote {
          border-left: 3px solid #64748b;
          padding-left: 1rem;
          margin: 1rem 0;
          color: #cbd5e1;
        }

        .ai-markdown blockquote p {
          margin: 0.4rem 0;
        }

        /* =================================================
           HORIZONTAL RULE
        ================================================= */

        .ai-markdown hr {
          border: 0;
          border-top: 1px solid #334155;
          margin: 1.35rem 0;
        }

        /* =================================================
           INLINE CODE
        ================================================= */

        .ai-markdown code {
          background: rgba(15, 23, 42, 0.9);
          color: #c4b5fd;
          padding: 0.15rem 0.4rem;
          border-radius: 0.35rem;
          font-size: 0.9em;
          overflow-wrap: anywhere;
        }

        /* =================================================
           CODE BLOCKS
        ================================================= */

        .ai-markdown pre,
        .ai-markdown .code-block {
          background: #0f172a;
          border: 1px solid #334155;
          border-radius: 0.75rem;
          padding: 1rem;
          margin: 1rem 0;
          overflow-x: auto;
          max-width: 100%;
        }

        .ai-markdown pre code,
        .ai-markdown .code-block code {
          background: transparent;
          padding: 0;
          color: #e2e8f0;
          font-size: 0.85rem;
          white-space: pre;
        }

        /* =================================================
           TABLE CONTAINER
        ================================================= */

        .ai-markdown .table-wrapper {
          width: 100%;
          max-width: 100%;
          overflow-x: auto;
          overflow-y: hidden;
          margin: 1rem 0;
          border-radius: 0.75rem;
          -webkit-overflow-scrolling: touch;
        }

        /* =================================================
           TABLE
        ================================================= */

        .ai-markdown table {
          width: 100%;
          min-width: 500px;
          border-collapse: collapse;
          font-size: 0.9rem;
          table-layout: auto;
        }

        .ai-markdown th,
        .ai-markdown td {
          border: 1px solid #334155;
          padding: 0.65rem 0.75rem;
          text-align: left;
          vertical-align: top;
        }

        .ai-markdown th {
          background: #1e293b;
          color: #f1f5f9;
          font-weight: 700;
          white-space: nowrap;
        }

        .ai-markdown td {
          background: rgba(
            15,
            23,
            42,
            0.35
          );
          color: #cbd5e1;
          white-space: normal;
          overflow-wrap: anywhere;
          word-break: normal;
        }

        .ai-markdown tbody tr:hover td {
          background: rgba(
            30,
            41,
            59,
            0.55
          );
        }

        /* =================================================
           TABLE CODE / MATH
        ================================================= */

        .ai-markdown td code,
        .ai-markdown th code {
          white-space: normal;
        }

        .ai-markdown td .katex,
        .ai-markdown th .katex {
          white-space: nowrap;
        }

        /* =================================================
           KATEX / LATEX
        ================================================= */

        .ai-markdown .katex-display {
          width: 100%;
          overflow-x: auto;
          overflow-y: hidden;
          padding: 0.75rem 0;
          margin: 1rem 0;
          -webkit-overflow-scrolling: touch;
        }

        .ai-markdown .katex {
          color: #f8fafc;
          font-size: 1.05em;
        }

        /*
         * Keep mathematical expressions from destroying
         * the width of the chat bubble.
         */
        .ai-markdown .katex-display > .katex {
          white-space: nowrap;
        }

        /* =================================================
           LINKS
        ================================================= */

        .ai-markdown a {
          color: #60a5fa;
          text-decoration: underline;
          text-underline-offset: 2px;
        }

        .ai-markdown a:hover {
          color: #93c5fd;
        }

        /* =================================================
           IMAGES
        ================================================= */

        .ai-markdown img {
          max-width: 100%;
          height: auto;
          border-radius: 0.75rem;
          margin: 1rem 0;
        }

        /* =================================================
           MOBILE
        ================================================= */

        @media (max-width: 640px) {

          .ai-markdown {
            font-size: 0.9rem;
          }

          .ai-markdown table {
            min-width: 450px;
          }

          .ai-markdown th,
          .ai-markdown td {
            padding: 0.55rem 0.6rem;
          }

          .ai-markdown .katex {
            font-size: 0.95em;
          }

        }

      `}</style>

    </div>
  );
}