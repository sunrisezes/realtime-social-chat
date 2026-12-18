import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from "react";
import {
  ApiError,
  apiRequest,
  authDataSchema,
  blockResultSchema,
  cloudinaryUploadResponseSchema,
  conversationSchema,
  conversationListSchema,
  messageListSchema,
  singleMessageResponseSchema,
  nullResponseSchema,
  profileDataSchema,
  publicMessageListSchema,
  singlePublicMessageResponseSchema,
  publicProfileListSchema,
  publicStatusListSchema,
  reportResultSchema,
  realtimeEventSchema,
  uploadSignatureSchema,
  type ApiCallInvite,
  type ApiConversation,
  type ApiMessage,
  type ApiPublicMessage,
  type ApiPublicProfile,
  type ApiPublicStatus,
  type ApiUser,
  type CallKind
} from "./api.js";
import {
  createStatusRequestSchema,
  mediaSignatureRequestSchema,
  profileUpdateRequestSchema,
  setAvatarRequestSchema
} from "@chat/shared";
import { findYouTubeVideo, type YouTubeVideo } from "./youtube.js";
const CallDialog = lazy(() => import("./CallDialog.js").then(({ CallDialog: Dialog }) => ({ default: Dialog })));

type Page = "chats" | "community" | "statuses" | "calls" | "contacts" | "settings";
type Contact = {
  id: string;
  conversationId: string;
  name: string;
  username: string;
  initials: string;
  color: string;
  online: boolean;
  preview: string;
  time: string;
};
type ActiveCall = { conversationId: string; contact: Contact; kind: CallKind; initiate: boolean };
type AuthMode = "login" | "register";
type ReportReason = "harassment" | "spam" | "impersonation" | "inappropriate_content" | "other";
type UploadPurpose = "avatar" | "status-image" | "status-video" | "voice-message";
type RecordingTarget = "private" | "public";
type PendingVoice = {
  file: File;
  previewUrl: string;
  target: RecordingTarget;
  conversationId: string | null;
  clientMessageId: string;
};

const navItems: { id: Page; label: string; icon: string }[] = [
  { id: "chats", label: "Messages", icon: "chat" },
  { id: "community", label: "Public chat", icon: "users" },
  { id: "statuses", label: "Status", icon: "video" },
  { id: "calls", label: "Calls", icon: "phone" },
  { id: "contacts", label: "People", icon: "users" },
  { id: "settings", label: "Settings", icon: "settings" }
];

const avatarColors = ["lilac", "peach", "mint", "blue", "rose"];
const badgeLabels = {
  week: "7-day engagement streak",
  month: "30-day engagement streak",
  "hundred-day": "100-day engagement streak"
} as const;

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    chat: <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" />,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 3.1a2 2 0 0 1-.6 1.7L7.1 10.4a16 16 0 0 0 6 6l1.9-1.9a2 2 0 0 1 1.7-.6l3.1.5a2 2 0 0 1 2.2 2.5z" />,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.6-1.4-2.4L7.5 15a8 8 0 0 1 0-1.9L6.1 12l1.4-2.4 1.7.6a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 1.9z" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    video: <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    back: <><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></>,
    sidebar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m7-11-3 3 3 3" /></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" /></>,
    camera: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    volume: <><path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></>,
    star: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></>
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.more}</svg>;
}

function EngagementBadges({ badges }: { badges: ApiPublicProfile["badges"] }) {
  if (badges.length === 0) return null;
  return (
    <span className="engagement-badges" aria-label="Engagement badges">
      {badges.map((badge) => (
        <span className="engagement-badge" key={badge} title={badgeLabels[badge]} aria-label={badgeLabels[badge]}>
          <Icon name="star" />
        </span>
      ))}
    </span>
  );
}

async function uploadMediaToCloudinary(file: File, purpose: UploadPurpose, csrfToken: string) {
  const signature = await apiRequest(
    "/api/v1/media/signature",
    uploadSignatureSchema,
    {
      method: "POST",
      body: mediaSignatureRequestSchema.parse({ purpose }),
      csrfToken
    }
  );
  if (file.size > signature.maxFileSize) {
    throw new Error(`This file is too large. The limit is ${Math.round(signature.maxFileSize / (1024 * 1024))} MB.`);
  }

  const formData = new FormData();
  formData.set("file", file);
  formData.set("api_key", signature.apiKey);
  formData.set("timestamp", String(signature.timestamp));
  formData.set("signature", signature.signature);
  formData.set("public_id", signature.publicId);
  formData.set("allowed_formats", signature.allowedFormats);
  const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${signature.resourceType}/upload`;
  const response = await fetch(uploadUrl, {
    method: "POST",
    body: formData,
    credentials: "omit"
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The media provider returned an invalid response.");
  }
  if (!response.ok) {
    const errorMessage =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "object" &&
      payload.error !== null &&
      "message" in payload.error &&
      typeof payload.error.message === "string"
        ? payload.error.message
        : "The media upload failed.";
    throw new Error(errorMessage);
  }
  const uploaded = cloudinaryUploadResponseSchema.parse(payload);
  if (uploaded.public_id !== signature.publicId || uploaded.resource_type !== signature.resourceType) {
    throw new Error("The media provider returned an unexpected asset.");
  }
  return uploaded;
}

function Avatar({ contact, small = false }: { contact: Contact; small?: boolean }) {
  return (
    <span className={`avatar avatar-${contact.color}${small ? " avatar-small" : ""}`}>
      {contact.initials}
      {contact.online && <span className="online-dot" aria-label="Online" />}
    </span>
  );
}

function VoiceDraftControls({
  pendingVoice,
  sending,
  onDelete,
  onRecordAgain,
  onSend
}: {
  pendingVoice: PendingVoice;
  sending: boolean;
  onDelete: () => void;
  onRecordAgain: () => void;
  onSend: () => void;
}) {
  return (
    <div className={`voice-draft${pendingVoice.target === "private" ? " voice-draft-private" : " voice-draft-public"}`} role="group" aria-label="Review voice message">
      <audio className="voice-draft-audio" src={pendingVoice.previewUrl} controls preload="metadata" aria-label="Preview voice message" />
      <div className="voice-draft-actions">
        <button type="button" className="voice-draft-delete" onClick={onDelete} disabled={sending}>Delete</button>
        <button type="button" className="voice-draft-again" onClick={onRecordAgain} disabled={sending}>Record again</button>
        <button type="button" className="send-button voice-draft-send" onClick={onSend} disabled={sending}>
          <Icon name="send" /> {sending ? "Sending…" : "Send"}
        </button>
      </div>
    </div>
  );
}

function contactFor(conversation: ApiConversation, preview = "Start a conversation"): Contact {
  const name = conversation.partner?.displayName ?? "Unknown member";
  const username = conversation.partner?.username ?? "unknown";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const colorIndex = [...(conversation.partner?.id ?? conversation.id)].reduce(
    (total, character) => total + character.charCodeAt(0),
    0
  ) % avatarColors.length;
  const date = new Date(conversation.updatedAt);
  const time = Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
  return {
    id: conversation.partner?.id ?? conversation.id,
    conversationId: conversation.id,
    name,
    username,
    initials: initials || "?",
    color: avatarColors[colorIndex] ?? "lilac",
    online: false,
    preview,
    time
  };
}

function formatMessageTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function PageHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return (
    <header className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>
      {action}
    </header>
  );
}

function AuthScreen({
  mode,
  setMode,
  busy,
  error,
  onSubmit
}: {
  mode: AuthMode;
  setMode: (mode: AuthMode) => void;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <a className="brand auth-brand" href="#login" aria-label="Mellow">
          <span className="brand-mark"><Icon name="chat" /></span>
          <span>mellow<span className="brand-period">.</span></span>
        </a>
        <p className="eyebrow">YOUR SPACE, TOGETHER</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-description">Sign in to message people and start private calls.</p>
        <form className="auth-form" onSubmit={onSubmit}>
          {mode === "register" && (
            <label>
              Display name
              <input name="displayName" autoComplete="name" minLength={1} maxLength={64} required />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : 1}
              maxLength={128}
              required
            />
            {mode === "register" && <span className="field-hint">Use at least 8 characters; longer is safer.</span>}
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="auth-switch">
          {mode === "login" ? "New to Mellow?" : "Already have an account?"}{" "}
          <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [sessionLoading, setSessionLoading] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [page, setPage] = useState<Page>("chats");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [conversations, setConversations] = useState<ApiConversation[]>([]);
  const [messages, setMessages] = useState<Record<string, ApiMessage[]>>({});
  const [publicMessages, setPublicMessages] = useState<ApiPublicMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<ApiPublicProfile[]>([]);
  const [onlineUsersOpen, setOnlineUsersOpen] = useState(false);
  const [communityDraft, setCommunityDraft] = useState("");
  const [communitySending, setCommunitySending] = useState(false);
  const [voiceSending, setVoiceSending] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<RecordingTarget | null>(null);
  const [pendingVoice, setPendingVoice] = useState<PendingVoice | null>(null);
  const [statuses, setStatuses] = useState<ApiPublicStatus[]>([]);
  const [statusCaption, setStatusCaption] = useState("");
  const [statusUploading, setStatusUploading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [people, setPeople] = useState<ApiPublicProfile[]>([]);
  const [blockedPeople, setBlockedPeople] = useState<ApiPublicProfile[]>([]);
  const [peopleSearch, setPeopleSearch] = useState("");
  const [selectedProfile, setSelectedProfile] = useState<ApiPublicProfile | null>(null);
  const [reportTarget, setReportTarget] = useState<ApiPublicProfile | null>(null);
  const [youtubeVideo, setYoutubeVideo] = useState<YouTubeVideo | null>(null);
  const [youtubePlayerPosition, setYoutubePlayerPosition] = useState<{ left: number; top: number } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>("other");
  const [reportDetails, setReportDetails] = useState("");
  const [profileForm, setProfileForm] = useState({ username: "", displayName: "", about: "" });
  const [profileSaving, setProfileSaving] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const [newConversationEmail, setNewConversationEmail] = useState("");
  const [conversationInfoOpen, setConversationInfoOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState<ApiCallInvite | null>(null);
  const [call, setCall] = useState<ActiveCall | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const publicMessagesEndRef = useRef<HTMLDivElement>(null);
  const profileAvatarInputRef = useRef<HTMLInputElement>(null);
  const statusMediaInputRef = useRef<HTMLInputElement>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const youtubePlayerRef = useRef<HTMLElement | null>(null);
  const youtubeDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const directMessageSubmissionRef = useRef<{ text: string; clientMessageId: string } | null>(null);
  const publicMessageSubmissionRef = useRef<{ text: string; clientMessageId: string } | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTargetRef = useRef<RecordingTarget | null>(null);
  const voiceConversationIdRef = useRef<string | null>(null);
  const voiceTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (voiceTimerRef.current !== null) window.clearTimeout(voiceTimerRef.current);
    if (voiceRecorderRef.current?.state === "recording") {
      voiceRecorderRef.current.onstop = null;
      voiceRecorderRef.current.stop();
    }
    voiceRecorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (!pendingVoice) return;
    return () => URL.revokeObjectURL(pendingVoice.previewUrl);
  }, [pendingVoice]);

  useEffect(() => {
    let active = true;
    void apiRequest("/api/v1/auth/me", authDataSchema)
      .then((data) => {
        if (!active) return;
        setUser(data.user);
        setCsrfToken(data.csrfToken);
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof ApiError && error.status === 401)) return;
        setAuthError(error instanceof Error ? error.message : "Could not connect to the account service.");
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    setProfileForm({ username: user.username, displayName: user.displayName, about: user.about });
  }, [user?.id, user?.username, user?.displayName, user?.about]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void apiRequest("/api/v1/conversations", conversationListSchema)
      .then((data) => {
        if (!active) return;
        setConversations(data);
        setSelectedId((current) => (data.some((conversation) => conversation.id === current) ? current : data[0]?.id ?? ""));
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load conversations.");
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user || page !== "community") return;
    let active = true;
    const loadOnlineUsers = () => {
      void apiRequest("/api/v1/public-chat/online-users", publicProfileListSchema)
        .then((data) => {
          if (active) setOnlineUsers(data);
        })
        .catch((error: unknown) => {
          if (active) setNotice(error instanceof Error ? error.message : "Could not load online users.");
        });
    };
    loadOnlineUsers();
    const interval = window.setInterval(loadOnlineUsers, 15_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [page, user?.id]);

  useEffect(() => {
    const removeExpiredStatuses = () => {
      const now = Date.now();
      setStatuses((current) =>
        current.filter((status) => new Date(status.expiresAt).getTime() > now)
      );
    };
    const nextExpiry = Math.min(...statuses.map((status) => new Date(status.expiresAt).getTime()));
    const timeout = Number.isFinite(nextExpiry)
      ? window.setTimeout(removeExpiredStatuses, Math.max(0, nextExpiry - Date.now()))
      : undefined;
    window.addEventListener("focus", removeExpiredStatuses);
    document.addEventListener("visibilitychange", removeExpiredStatuses);
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      window.removeEventListener("focus", removeExpiredStatuses);
      document.removeEventListener("visibilitychange", removeExpiredStatuses);
    };
  }, [statuses]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const query = peopleSearch ? `?search=${encodeURIComponent(peopleSearch)}` : "";
    const timeout = window.setTimeout(() => {
      void apiRequest(`/api/v1/users${query}`, publicProfileListSchema)
        .then((data) => {
          if (active) setPeople(data);
        })
        .catch((error: unknown) => {
          if (active) setNotice(error instanceof Error ? error.message : "Could not load people.");
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [peopleSearch, user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void apiRequest("/api/v1/users/blocked", publicProfileListSchema)
      .then((data) => {
        if (active) setBlockedPeople(data);
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load blocked users.");
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void apiRequest("/api/v1/public-chat/messages", publicMessageListSchema)
      .then((data) => {
        if (active) setPublicMessages(data);
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load public chat.");
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void apiRequest("/api/v1/statuses", publicStatusListSchema)
      .then((data) => {
        if (active) setStatuses(data);
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load statuses.");
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user || !selectedId) return;
    let active = true;
    void apiRequest(`/api/v1/conversations/${encodeURIComponent(selectedId)}/messages`, messageListSchema)
      .then((data) => {
        if (active) setMessages((current) => ({ ...current, [selectedId]: data }));
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load messages.");
      });
    return () => {
      active = false;
    };
  }, [selectedId, user?.id]);

  useEffect(() => {
    setYoutubePlayerPosition(null);
    youtubeDragRef.current = null;
    if (!youtubeVideo) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setYoutubeVideo(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [youtubeVideo]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const stream = new EventSource("/api/v1/events");
    stream.onmessage = (event) => {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data);
      } catch {
        setNotice("A realtime update could not be read.");
        return;
      }
      const parsed = realtimeEventSchema.safeParse(payload);
      if (!parsed.success) {
        setNotice("A realtime update had an unexpected format.");
        return;
      }
      if (parsed.data.type === "message") {
        const message = parsed.data.data;
        setMessages((current) => {
          const existing = current[message.conversationId] ?? [];
          if (existing.some((item) => item.id === message.id)) return current;
          return { ...current, [message.conversationId]: [...existing, message] };
        });
        setConversations((current) =>
          [...current].sort((left, right) =>
            left.id === message.conversationId ? -1 : right.id === message.conversationId ? 1 : 0
          )
        );
      } else if (parsed.data.type === "public_message") {
        const message = parsed.data.data;
        setPublicMessages((current) =>
          current.some((item) => item.id === message.id) ? current : [...current, message]
        );
      } else if (parsed.data.type === "profile_updated") {
        applyProfileUpdate(parsed.data.data);
      } else if (parsed.data.type === "public_status") {
        const status = parsed.data.data;
        setStatuses((current) =>
          current.some((item) => item.id === status.id) ? current : [status, ...current]
        );
      } else if (parsed.data.type === "presence") {
        const { userId, online } = parsed.data.data;
        if (!online) {
          setOnlineUsers((current) => current.filter((profile) => profile.id !== userId));
        } else {
          void apiRequest("/api/v1/public-chat/online-users", publicProfileListSchema)
            .then((data) => {
              if (active) setOnlineUsers(data);
            })
            .catch((error: unknown) => {
              if (active) {
                if (error instanceof Error) setNotice(error.message);
                else setNotice("Could not refresh online users.");
              }
            });
        }
      } else if (parsed.data.type === "conversation") {
        const conversation = parsed.data.data;
        setConversations((current) =>
          current.some((item) => item.id === conversation.id) ? current : [conversation, ...current]
        );
        setSelectedId((current) => current || conversation.id);
      } else {
        setIncomingCall(parsed.data.data);
      }
    };
    stream.onerror = () => setNotice("Realtime updates are reconnecting.");
    stream.onopen = () => setNotice((current) => (current === "Realtime updates are reconnecting." ? "" : current));
    return () => {
      active = false;
      stream.close();
    };
  }, [user?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedId, messages]);

  useEffect(() => {
    if (page === "community") publicMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [page, publicMessages]);

  const contacts = conversations.map((conversation) =>
    contactFor(conversation, messages[conversation.id]?.at(-1)?.text ?? "Start a conversation")
  );
  const selectedConversation = conversations.find((conversation) => conversation.id === selectedId);
  const selectedContact = contacts.find((contact) => contact.conversationId === selectedId);
  const selectedMessages = messages[selectedId] ?? [];
  const selectedProfileStatuses = selectedProfile
    ? statuses.filter((status) => status.author.id === selectedProfile.id)
    : [];
  const visibleContacts = contacts.filter((contact) =>
    `${contact.name} ${contact.username} ${contact.preview}`.toLowerCase().includes(search.toLowerCase())
  );

  async function refreshCurrentUser(messageWasSent = false) {
    if (!user) return;
    const userId = user.id;
    try {
      const current = await apiRequest("/api/v1/auth/me", authDataSchema);
      if (current.user.id === userId) {
        setUser(current.user);
        setCsrfToken(current.csrfToken);
      }
    } catch (error) {
      setNotice(
        messageWasSent
          ? "Message sent, but your profile could not be refreshed."
          : error instanceof Error
            ? error.message
            : "Could not refresh your profile."
      );
    }
  }

  function applyProfileUpdate(profile: ApiPublicProfile) {
    setUser((current) =>
      current?.id === profile.id
        ? {
            ...current,
            username: profile.username,
            displayName: profile.displayName,
            about: profile.about,
            avatarUrl: profile.avatarUrl,
            badges: profile.badges
          }
        : current
    );
    setPublicMessages((current) =>
      current.map((message) =>
        message.senderId === profile.id
          ? { ...message, username: profile.username, displayName: profile.displayName }
          : message
      )
    );
    setOnlineUsers((current) => current.map((item) => (item.id === profile.id ? profile : item)));
    setPeople((current) => current.map((item) => (item.id === profile.id ? profile : item)));
    setBlockedPeople((current) => current.map((item) => (item.id === profile.id ? profile : item)));
    setStatuses((current) =>
      current.map((status) => (status.author.id === profile.id ? { ...status, author: profile } : status))
    );
    setSelectedProfile((current) => (current?.id === profile.id ? profile : current));
    setReportTarget((current) => (current?.id === profile.id ? profile : current));
    setConversations((current) =>
      current.map((conversation) =>
        conversation.partner?.id === profile.id
          ? {
              ...conversation,
              partner: { ...conversation.partner, username: profile.username, displayName: profile.displayName }
            }
          : conversation
      )
    );
    setIncomingCall((current) =>
      current?.from.id === profile.id
        ? { ...current, from: { ...current.from, username: profile.username, displayName: profile.displayName } }
        : current
    );
    setCall((current) => {
      if (current?.contact.id !== profile.id) return current;
      const initials = profile.displayName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
      return {
        ...current,
        contact: { ...current.contact, name: profile.displayName, username: profile.username, initials: initials || "?" }
      };
    });
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    const formData = new FormData(event.currentTarget);
    const formBody = {
      email: String(formData.get("email") ?? ""),
      ...(authMode === "register" ? { displayName: String(formData.get("displayName") ?? "") } : {}),
      password: String(formData.get("password") ?? "")
    };
    setAuthBusy(true);
    try {
      const data = await apiRequest(
        authMode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register",
        authDataSchema,
        { method: "POST", body: formBody }
      );
      setUser(data.user);
      setCsrfToken(data.csrfToken);
      setPage("chats");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    try {
      await apiRequest("/api/v1/auth/logout", nullResponseSchema, {
        method: "POST",
        csrfToken
      });
      setUser(null);
      setCsrfToken("");
      setConversations([]);
      setMessages({});
      setStatuses([]);
      setSelectedId("");
      setCall(null);
      setIncomingCall(null);
      setPage("chats");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

  function openConversation(contact: Contact) {
    setSelectedId(contact.conversationId);
    setPage("chats");
    setSearch("");
    setConversationInfoOpen(false);
  }

  async function createConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    try {
      const conversation = await apiRequest("/api/v1/conversations", conversationSchema, {
        method: "POST",
        body: { email: newConversationEmail },
        csrfToken
      });
      setConversations((current) =>
        [conversation, ...current.filter((item) => item.id !== conversation.id)]
      );
      setSelectedId(conversation.id);
      setNewConversationEmail("");
      setNewConversationOpen(false);
      setPage("chats");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create conversation.");
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selectedConversation) return;
    setSending(true);
    setNotice("");
    const previousSubmission = directMessageSubmissionRef.current;
    const clientMessageId =
      previousSubmission?.text === text ? previousSubmission.clientMessageId : crypto.randomUUID();
    directMessageSubmissionRef.current = { text, clientMessageId };
    try {
      const message = await apiRequest(
        `/api/v1/conversations/${encodeURIComponent(selectedConversation.id)}/messages`,
        singleMessageResponseSchema,
        {
          method: "POST",
          body: { clientMessageId, text },
          csrfToken
        }
      );
      setMessages((current) => {
        const existing = current[message.conversationId] ?? [];
        return existing.some((item) => item.id === message.id)
          ? current
          : { ...current, [message.conversationId]: [...existing, message] };
      });
      directMessageSubmissionRef.current = null;
      void refreshCurrentUser(true);
      setConversations((current) =>
        [...current].sort((left, right) =>
          left.id === message.conversationId ? -1 : right.id === message.conversationId ? 1 : 0
        )
      );
      setDraft("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  async function sendPublicMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = communityDraft.trim();
    if (!text || communitySending) return;
    setCommunitySending(true);
    setNotice("");
    const previousSubmission = publicMessageSubmissionRef.current;
    const clientMessageId =
      previousSubmission?.text === text ? previousSubmission.clientMessageId : crypto.randomUUID();
    publicMessageSubmissionRef.current = { text, clientMessageId };
    try {
      const message = await apiRequest(
        "/api/v1/public-chat/messages",
        singlePublicMessageResponseSchema,
        {
          method: "POST",
          body: { clientMessageId, text },
          csrfToken
        }
      );
      setPublicMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message]
      );
      publicMessageSubmissionRef.current = null;
      void refreshCurrentUser(true);
      setCommunityDraft("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send your public message.");
    } finally {
      setCommunitySending(false);
    }
  }

  async function sendRecordedVoice(pending: PendingVoice): Promise<boolean> {
    if (pending.target === "private" && !pending.conversationId) {
      setNotice("Open a conversation before sending a voice message.");
      return false;
    }
    setVoiceSending(true);
    setNotice("");
    try {
      const uploaded = await uploadMediaToCloudinary(pending.file, "voice-message", csrfToken);
      const voice = {
        publicId: uploaded.public_id,
        resourceType: uploaded.resource_type,
        secureUrl: uploaded.secure_url
      };
      if (pending.target === "private" && pending.conversationId) {
        const message = await apiRequest(
          `/api/v1/conversations/${encodeURIComponent(pending.conversationId)}/messages`,
          singleMessageResponseSchema,
          {
            method: "POST",
            body: { clientMessageId: pending.clientMessageId, voice },
            csrfToken
          }
        );
        setMessages((current) => {
          const existing = current[message.conversationId] ?? [];
          return existing.some((item) => item.id === message.id)
            ? current
            : { ...current, [message.conversationId]: [...existing, message] };
        });
        setConversations((current) =>
          [...current].sort((left, right) =>
            left.id === message.conversationId ? -1 : right.id === message.conversationId ? 1 : 0
          )
        );
      } else if (pending.target === "public") {
        const message = await apiRequest(
          "/api/v1/public-chat/messages",
          singlePublicMessageResponseSchema,
          {
            method: "POST",
            body: { clientMessageId: pending.clientMessageId, voice },
            csrfToken
          }
        );
        setPublicMessages((current) =>
          current.some((item) => item.id === message.id) ? current : [...current, message]
        );
      }
      void refreshCurrentUser();
      setNotice("Voice message sent.");
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send your voice message.");
      return false;
    } finally {
      setVoiceSending(false);
    }
  }

  async function confirmPendingVoice() {
    if (!pendingVoice || voiceSending) return;
    if (await sendRecordedVoice(pendingVoice)) setPendingVoice((current) => current === pendingVoice ? null : current);
  }

  function deletePendingVoice() {
    setPendingVoice(null);
    setNotice("Voice recording deleted.");
  }

  function recordVoiceAgain() {
    if (!pendingVoice) return;
    const { target, conversationId } = pendingVoice;
    setPendingVoice(null);
    setNotice("");
    void startVoiceRecording(target, conversationId ?? undefined);
  }

  function stopVoiceRecording() {
    if (voiceRecorderRef.current?.state === "recording") voiceRecorderRef.current.stop();
  }

  async function startVoiceRecording(target: RecordingTarget, conversationIdOverride?: string) {
    if (voiceRecorderRef.current?.state === "recording") {
      if (voiceTargetRef.current === target) stopVoiceRecording();
      else setNotice("Stop the current recording before starting another.");
      return;
    }
    const targetConversationId = target === "private" ? (conversationIdOverride ?? selectedConversation?.id ?? null) : null;
    if (target === "private" && !targetConversationId) {
      setNotice("Open a conversation before recording a voice message.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setNotice("Voice recording is not supported by this browser.");
      return;
    }

    setNotice("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceTargetRef.current = target;
      voiceConversationIdRef.current = targetConversationId;
      voiceChunksRef.current = [];
      const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      voiceRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        setNotice("The browser could not record audio.");
        stopVoiceRecording();
      };
      recorder.onstop = () => {
        const chunks = voiceChunksRef.current;
        const activeTarget = voiceTargetRef.current;
        const activeConversationId = voiceConversationIdRef.current;
        const actualMimeType = recorder.mimeType || chunks[0]?.type || "audio/webm";
        const extension = actualMimeType.split("/")[1]?.split(";")[0] || "webm";
        const recordedFile = new File(chunks, `voice-${Date.now()}.${extension}`, { type: actualMimeType });
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        voiceRecorderRef.current = null;
        voiceChunksRef.current = [];
        voiceTargetRef.current = null;
        voiceConversationIdRef.current = null;
        setRecordingTarget(null);
        if (voiceTimerRef.current !== null) window.clearTimeout(voiceTimerRef.current);
        voiceTimerRef.current = null;
        if (!activeTarget || recordedFile.size === 0) {
          if (recordedFile.size === 0) setNotice("No audio was recorded.");
          return;
        }
        setPendingVoice({
          file: recordedFile,
          previewUrl: URL.createObjectURL(recordedFile),
          target: activeTarget,
          conversationId: activeConversationId,
          clientMessageId: crypto.randomUUID()
        });
        setNotice("Review your recording before sending.");
      };
      recorder.start();
      setRecordingTarget(target);
      voiceTimerRef.current = window.setTimeout(() => {
        setNotice("Voice recordings are limited to two minutes.");
        stopVoiceRecording();
      }, 2 * 60 * 1000);
    } catch (error) {
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
      voiceTargetRef.current = null;
      voiceConversationIdRef.current = null;
      setRecordingTarget(null);
      setNotice(error instanceof Error ? error.message : "Microphone access was denied.");
    }
  }

  async function startConversationWithProfile(profile: ApiPublicProfile) {
    setNotice("");
    try {
      const conversation = await apiRequest("/api/v1/conversations", conversationSchema, {
        method: "POST",
        body: { userId: profile.id },
        csrfToken
      });
      setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)]);
      setSelectedId(conversation.id);
      setSelectedProfile(null);
      setPage("chats");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not start this conversation.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = profileUpdateRequestSchema.safeParse(profileForm);
    if (!parsed.success) {
      setNotice("Use a 3–24 character username and keep your about text under 280 characters.");
      return;
    }
    setProfileSaving(true);
    setNotice("");
    try {
      const profile = await apiRequest("/api/v1/profiles/me", profileDataSchema, {
        method: "PATCH",
        body: parsed.data,
        csrfToken
      });
      applyProfileUpdate(profile);
      setNotice("Profile updated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
      setNotice("Choose a JPEG, PNG, WebP, or AVIF image for your profile photo.");
      return;
    }
    setAvatarUploading(true);
    setNotice("");
    try {
      const uploaded = await uploadMediaToCloudinary(file, "avatar", csrfToken);
      const profile = await apiRequest("/api/v1/profiles/me/avatar", profileDataSchema, {
        method: "PATCH",
        body: setAvatarRequestSchema.parse({
          publicId: uploaded.public_id,
          resourceType: uploaded.resource_type,
          secureUrl: uploaded.secure_url
        }),
        csrfToken
      });
      applyProfileUpdate(profile);
      setNotice("Profile photo updated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update your profile photo.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function createStatus(file: File | undefined) {
    if (!file || !user) return;
    const isVideo = ["video/mp4", "video/webm", "video/quicktime"].includes(file.type);
    const isImage = ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type);
    if (!isVideo && !isImage) {
      setNotice("Choose a JPEG, PNG, WebP, AVIF, MP4, WebM, or MOV file.");
      return;
    }
    const purpose: UploadPurpose = isVideo ? "status-video" : "status-image";
    setStatusUploading(true);
    setNotice("");
    try {
      const uploaded = await uploadMediaToCloudinary(file, purpose, csrfToken);
      const body = createStatusRequestSchema.parse({
        publicId: uploaded.public_id,
        resourceType: uploaded.resource_type,
        secureUrl: uploaded.secure_url,
        caption: statusCaption
      });
      const status = await apiRequest("/api/v1/statuses", publicStatusListSchema.element, {
        method: "POST",
        body,
        csrfToken
      });
      setStatuses((current) => [status, ...current.filter((item) => item.id !== status.id)]);
      setUser((current) =>
        current ? { ...current, badges: status.author.badges } : current
      );
      setStatusCaption("");
      setNotice("Your status is live for 24 hours.");
      void refreshCurrentUser();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not publish your status.");
    } finally {
      setStatusUploading(false);
    }
  }

  async function toggleBlock(profile: ApiPublicProfile) {
    const isBlocked = blockedPeople.some((item) => item.id === profile.id);
    try {
      await apiRequest(`/api/v1/users/${encodeURIComponent(profile.id)}/block`, blockResultSchema, {
        method: isBlocked ? "DELETE" : "POST",
        ...(isBlocked ? {} : { body: {} }),
        csrfToken
      });
      const blocked = await apiRequest("/api/v1/users/blocked", publicProfileListSchema);
      const directory = await apiRequest(
        `/api/v1/users${peopleSearch ? `?search=${encodeURIComponent(peopleSearch)}` : ""}`,
        publicProfileListSchema
      );
      const currentConversations = await apiRequest("/api/v1/conversations", conversationListSchema);
      const currentStatuses = await apiRequest("/api/v1/statuses", publicStatusListSchema);
      setBlockedPeople(blocked);
      setPeople(directory);
      setConversations(currentConversations);
      setStatuses(currentStatuses);
      if (!isBlocked && selectedContact?.id === profile.id) {
        setSelectedId("");
        setMessages((current) => {
          const next = { ...current };
          delete next[selectedId];
          return next;
        });
        setPage("contacts");
      }
      if (!isBlocked && call?.contact.id === profile.id) setCall(null);
      setSelectedProfile(null);
      setNotice(isBlocked ? "User unblocked." : "User blocked. Their profile and messages are hidden from you.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update your block list.");
    }
  }

  async function submitUserReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportTarget) return;
    try {
      await apiRequest("/api/v1/reports", reportResultSchema, {
        method: "POST",
        body: {
          targetUserId: reportTarget.id,
          reason: reportReason,
          ...(reportDetails.trim() ? { details: reportDetails.trim() } : {})
        },
        csrfToken
      });
      setReportTarget(null);
      setSelectedProfile(null);
      setReportDetails("");
      setNotice("Report submitted for review.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not submit the report.");
    }
  }

  async function showMessageAuthor(message: ApiPublicMessage) {
    const knownProfile = people.find((profile) => profile.id === message.senderId);
    if (knownProfile) {
      setSelectedProfile(knownProfile);
      return;
    }
    try {
      const profile = await apiRequest(
        `/api/v1/profiles/${encodeURIComponent(message.username)}`,
        profileDataSchema
      );
      setSelectedProfile(profile);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load this profile.");
    }
  }

  function startCall(contact: Contact, kind: CallKind) {
    setCall({ conversationId: contact.conversationId, contact, kind, initiate: true });
    setIncomingCall(null);
    setNotice("");
  }

  function startYoutubePlayerDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    const player = youtubePlayerRef.current;
    if (!player) return;
    event.preventDefault();
    const bounds = player.getBoundingClientRect();
    youtubeDragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top
    };
    setYoutubePlayerPosition({ left: bounds.left, top: bounds.top });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveYoutubePlayer(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = youtubeDragRef.current;
    const player = youtubePlayerRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !player) return;
    const left = Math.max(8, Math.min(window.innerWidth - player.offsetWidth - 8, event.clientX - drag.offsetX));
    const top = Math.max(8, Math.min(window.innerHeight - player.offsetHeight - 8, event.clientY - drag.offsetY));
    setYoutubePlayerPosition({ left, top });
  }

  function stopYoutubePlayerDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (youtubeDragRef.current?.pointerId !== event.pointerId) return;
    youtubeDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function acceptCall() {
    if (!incomingCall) return;
    const conversation = conversations.find((item) => item.id === incomingCall.conversationId);
    const contact = conversation
      ? contactFor(conversation)
      : contactFor({
          id: incomingCall.conversationId,
          updatedAt: new Date().toISOString(),
          partner: incomingCall.from
        });
    setSelectedId(incomingCall.conversationId);
    setCall({ conversationId: incomingCall.conversationId, contact, kind: incomingCall.kind, initiate: false });
    setIncomingCall(null);
    setPage("chats");
  }

  if (sessionLoading) {
    return <main className="auth-page"><p className="auth-loading">Connecting to Mellow…</p></main>;
  }

  if (!user) {
    return (
      <AuthScreen
        mode={authMode}
        setMode={(mode) => {
          setAuthMode(mode);
          setAuthError("");
        }}
        busy={authBusy}
        error={authError}
        onSubmit={(event) => void submitAuth(event)}
      />
    );
  }

  return (
    <main className={`app-shell${darkMode ? " theme-dark" : ""}${sidebarOpen ? "" : " app-shell-sidebar-collapsed"}`}>
      {sidebarOpen ? (
        <aside className="sidebar">
          <div className="sidebar-header">
            <a className="brand" href="#chats" aria-label="Mellow home" onClick={(event) => { event.preventDefault(); setPage("chats"); }}>
              <span className="brand-mark"><Icon name="chat" /></span>
              <span>mellow<span className="brand-period">.</span></span>
            </a>
            <button className="sidebar-toggle" type="button" aria-label="Hide sidebar" title="Hide sidebar" onClick={() => setSidebarOpen(false)}>
              <Icon name="sidebar" />
            </button>
          </div>
          <nav className="side-nav" aria-label="Main navigation">
            <p className="nav-caption">WORKSPACE</p>
            {navItems.map((item) => (
              <button
                className={`nav-item${page === item.id ? " nav-item-active" : ""}`}
                key={item.id}
                onClick={() => setPage(item.id)}
                aria-label={item.label}
                aria-current={page === item.id ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.id === "chats" && conversations.length > 0 && <span className="nav-count">{conversations.length}</span>}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="demo-notice"><span className="demo-dot" /> Connected account</div>
            <button className="profile-button" onClick={() => setPage("settings")}>
              {user.avatarUrl ? (
                <img className="avatar avatar-rose" src={user.avatarUrl} alt="" />
              ) : (
                <span className="avatar avatar-rose">{user.displayName.slice(0, 2).toUpperCase()}</span>
              )}
              <span className="profile-copy"><strong>{user.displayName}</strong><small>@{user.username}</small></span>
              <Icon name="more" />
            </button>
          </div>
        </aside>
      ) : (
        <button className="sidebar-reopen" type="button" aria-label="Show sidebar" title="Show sidebar" onClick={() => setSidebarOpen(true)}>
          <Icon name="sidebar" />
        </button>
      )}

      <section className="workspace">
        {page === "chats" && (
          <>
            <section className={`inbox${selectedId ? " inbox-mobile-hidden" : ""}`} aria-label="Conversations">
              <div className="inbox-heading">
                <div><p className="eyebrow">YOUR SPACE</p><h1>Messages</h1></div>
                <button className="icon-button primary-icon" aria-label="New conversation" title="New conversation" onClick={() => { setNewConversationOpen(true); setPage("contacts"); }}><Icon name="plus" /></button>
              </div>
              <label className="search-box">
                <Icon name="search" />
                <input aria-label="Search conversations" placeholder="Search conversations" value={search} onChange={(event) => setSearch(event.target.value)} />
                {search && <button className="clear-search" aria-label="Clear search" onClick={() => setSearch("")}><Icon name="close" /></button>}
              </label>
              <div className="conversation-list">
                {visibleContacts.length === 0 && (
                  <p className="empty-note">{contacts.length ? "No conversations found." : "No conversations yet. Start one from People."}</p>
                )}
                {visibleContacts.map((contact) => (
                  <button
                    className={`conversation-row${selectedId === contact.conversationId ? " conversation-active" : ""}`}
                    key={contact.conversationId}
                    onClick={() => openConversation(contact)}
                  >
                    <Avatar contact={contact} />
                    <span className="conversation-copy">
                      <span className="conversation-top">
                        <span className="conversation-title">
                          <strong>{contact.name}</strong>
                          <span className="conversation-username">@{contact.username}</span>
                        </span>
                        <time>{contact.time}</time>
                      </span>
                      <span className="conversation-bottom"><span>{contact.preview}</span></span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`chat-panel${selectedId ? " chat-mobile-visible" : ""}`} aria-label="Conversation">
              {selectedConversation && selectedContact ? (
                <>
                  <header className="chat-header">
                    <button className="mobile-back icon-button" aria-label="Back to conversations" onClick={() => setSelectedId("")}><Icon name="back" /></button>
                    <Avatar contact={selectedContact} />
                    <div className="chat-person">
                      <strong>{selectedContact.name}</strong>
                      <span className="chat-person-username">@{selectedContact.username}</span>
                    </div>
                    <div className="chat-actions">
                      <button className="icon-button" aria-label={`Start voice call with ${selectedContact.name}`} title="Voice call" onClick={() => startCall(selectedContact, "voice")}><Icon name="phone" /></button>
                      <button className="icon-button" aria-label={`Start video call with ${selectedContact.name}`} title="Video call" onClick={() => startCall(selectedContact, "video")}><Icon name="video" /></button>
                      <button className="icon-button more-action" aria-label="Conversation details" aria-expanded={conversationInfoOpen} title="Conversation details" onClick={() => setConversationInfoOpen((open) => !open)}><Icon name="more" /></button>
                    </div>
                    {conversationInfoOpen && (
                      <div className="conversation-info">
                        <strong>Private conversation</strong>
                        <span>Only signed-in members can read messages or join calls.</span>
                      </div>
                    )}
                  </header>
                  <div className="thread">
                    <div className="thread-date"><span />MESSAGES<span /></div>
                    <div className="message-list" aria-live="polite">
                      {selectedMessages.length === 0 && <p className="empty-note">Say hello to start the conversation.</p>}
                      {selectedMessages.map((message) => {
                        const own = message.senderId === user.id;
                        const youtube = findYouTubeVideo(message.text);
                        return (
                          <div className={`message-row${own ? " message-own" : ""}`} key={message.id}>
                            {!own && <Avatar contact={selectedContact} small />}
                            <div className="message-content">
                              {message.text && <p>{message.text}</p>}
                              {message.voiceUrl && (
                                <audio className="voice-player" src={message.voiceUrl} controls preload="metadata" aria-label="Voice message" />
                              )}
                              {youtube && (
                                <button className="youtube-preview-button" onClick={() => setYoutubeVideo(youtube)}>
                                  <Icon name="video" /> Watch YouTube video
                                </button>
                              )}
                              <time>{formatMessageTime(message.createdAt)}{own ? " · Sent" : ""}</time>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  </div>
                  {pendingVoice?.target === "private" ? (
                    <VoiceDraftControls
                      pendingVoice={pendingVoice}
                      sending={voiceSending}
                      onDelete={deletePendingVoice}
                      onRecordAgain={recordVoiceAgain}
                      onSend={() => void confirmPendingVoice()}
                    />
                  ) : (
                    <form className="composer" onSubmit={(event) => void sendMessage(event)}>
                      <label className="composer-field">
                        <input aria-label="Write a message" placeholder={`Message ${selectedContact.name.split(" ")[0]}…`} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} />
                      </label>
                      <span className="composer-hint">{recordingTarget === "private" ? "Recording · click mic to stop" : "Enter to send"}</span>
                      <button
                        className={`voice-record-button${recordingTarget === "private" ? " voice-recording" : ""}`}
                        type="button"
                        aria-label={recordingTarget === "private" ? "Stop voice recording" : "Record voice message"}
                        aria-pressed={recordingTarget === "private"}
                        disabled={voiceSending || pendingVoice !== null || (recordingTarget !== null && recordingTarget !== "private")}
                        onClick={() => void startVoiceRecording("private")}
                      >
                        <Icon name="mic" />
                      </button>
                      <button className="send-button" type="submit" aria-label="Send message" disabled={!draft.trim() || sending}><Icon name="send" /></button>
                    </form>
                  )}
                </>
              ) : (
                <div className="empty-chat">
                  <span className="brand-mark"><Icon name="chat" /></span>
                  <h2>Your conversations</h2>
                  <p>Select a conversation or start a new one from People.</p>
                </div>
              )}
            </section>
          </>
        )}

        {page === "community" && (
          <section className="page-panel">
            <PageHeading
              eyebrow="OPEN CONVERSATION"
              title="Public chat"
              action={(
                <button
                  className="icon-button community-online-button"
                  type="button"
                  aria-label={`Show online users (${onlineUsers.length})`}
                  aria-expanded={onlineUsersOpen}
                  aria-controls="online-users-drawer"
                  title="Online users"
                  onClick={() => setOnlineUsersOpen((open) => !open)}
                >
                  <Icon name="users" />
                  <span>{onlineUsers.length}</span>
                </button>
              )}
            />
            <div className="community-content">
              <p className="community-guidance">Messages here are visible to signed-in members. Keep personal information private.</p>
              {onlineUsersOpen && (
                <div
                  className="online-users-backdrop"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setOnlineUsersOpen(false);
                  }}
                >
                  <aside
                    className="online-users-drawer"
                    id="online-users-drawer"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="online-users-title"
                  >
                    <header className="online-users-drawer-header">
                      <div>
                        <p className="eyebrow">PUBLIC CHAT</p>
                        <h2 id="online-users-title">Online now <span>{onlineUsers.length}</span></h2>
                      </div>
                      <button className="icon-button" type="button" aria-label="Close online users" onClick={() => setOnlineUsersOpen(false)}>
                        <Icon name="close" />
                      </button>
                    </header>
                    <div className="online-users-list">
                      {onlineUsers.length === 0 && <p className="community-presence-empty">No one is online right now.</p>}
                      {onlineUsers.map((profile) => (
                        <button
                          className="community-online-user"
                          key={profile.id}
                          onClick={() => {
                            setOnlineUsersOpen(false);
                            setSelectedProfile(profile);
                          }}
                          title={`View ${profile.displayName}'s profile`}
                        >
                          <span className="community-online-avatar">
                            {profile.avatarUrl ? (
                              <img src={profile.avatarUrl} alt="" />
                            ) : (
                              profile.displayName.slice(0, 2).toUpperCase()
                            )}
                            <i aria-hidden="true" />
                          </span>
                          <span className="community-online-label">
                            <strong>{profile.displayName}</strong>
                            <small>@{profile.username}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </aside>
                </div>
              )}
              <div className="community-message-list" aria-live="polite">
                {publicMessages.length === 0 && <p className="empty-note">Be the first to say hello.</p>}
                {publicMessages.map((message) => {
                  const own = message.senderId === user.id;
                  const youtube = findYouTubeVideo(message.text);
                  return (
                    <article className={`community-message${own ? " community-message-own" : ""}`} key={message.id}>
                      <div className="community-message-heading">
                        <button className="profile-link" onClick={() => void showMessageAuthor(message)}>
                          {message.displayName} <span>@{message.username}</span>
                        </button>
                        <time>{formatMessageTime(message.createdAt)}</time>
                      </div>
                      {message.text && <p>{message.text}</p>}
                      {message.voiceUrl && (
                        <audio className="voice-player" src={message.voiceUrl} controls preload="metadata" aria-label="Public voice message" />
                      )}
                      {youtube && (
                        <button className="youtube-preview-button" onClick={() => setYoutubeVideo(youtube)}>
                          <Icon name="video" /> Watch YouTube video
                        </button>
                      )}
                    </article>
                  );
                })}
                <div ref={publicMessagesEndRef} />
              </div>
              {pendingVoice?.target === "public" ? (
                <VoiceDraftControls
                  pendingVoice={pendingVoice}
                  sending={voiceSending}
                  onDelete={deletePendingVoice}
                  onRecordAgain={recordVoiceAgain}
                  onSend={() => void confirmPendingVoice()}
                />
              ) : (
                <form className="community-composer" onSubmit={(event) => void sendPublicMessage(event)}>
                  <input
                    aria-label="Write a public message"
                    placeholder="Write to the community…"
                    value={communityDraft}
                    onChange={(event) => setCommunityDraft(event.target.value)}
                    maxLength={1000}
                  />
                  <button
                    className={`voice-record-button${recordingTarget === "public" ? " voice-recording" : ""}`}
                    type="button"
                    aria-label={recordingTarget === "public" ? "Stop voice recording" : "Record public voice message"}
                    aria-pressed={recordingTarget === "public"}
                    disabled={voiceSending || pendingVoice !== null || (recordingTarget !== null && recordingTarget !== "public")}
                    onClick={() => void startVoiceRecording("public")}
                  >
                    <Icon name="mic" />
                  </button>
                  <button className="send-button" type="submit" aria-label="Send public message" disabled={!communityDraft.trim() || communitySending}>
                    <Icon name="send" />
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {page === "statuses" && (
          <section className="page-panel">
            <PageHeading eyebrow="MOMENTS · 24 HOURS" title="Status" />
            <div className="page-content status-page">
              <section className="status-composer">
                <p className="section-label">SHARE A PHOTO OR VIDEO</p>
                <textarea
                  aria-label="Status caption"
                  placeholder="Add a caption (optional)"
                  value={statusCaption}
                  onChange={(event) => setStatusCaption(event.target.value)}
                  maxLength={280}
                  rows={2}
                />
                <input
                  ref={statusMediaInputRef}
                  className="visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime"
                  aria-label="Choose status image or video"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    void createStatus(file);
                  }}
                />
                <div className="status-composer-footer">
                  <span className="field-hint">Photos up to 10 MB · videos up to 50 MB · disappears after 24 hours</span>
                  <button
                    className="auth-submit status-upload-button"
                    type="button"
                    disabled={statusUploading}
                    onClick={() => statusMediaInputRef.current?.click()}
                  >
                    {statusUploading ? "Uploading…" : "Choose media"}
                  </button>
                </div>
              </section>
              <p className="section-label">RECENT STATUSES</p>
              <div className="status-list">
                {statuses.map((status) => (
                  <article className="status-card" key={status.id}>
                    <header className="status-card-heading">
                      <button className="status-author" onClick={() => setSelectedProfile(status.author)}>
                        {status.author.avatarUrl ? (
                          <img className="avatar" src={status.author.avatarUrl} alt="" />
                        ) : (
                          <span className="avatar avatar-lilac">{status.author.displayName.slice(0, 2).toUpperCase()}</span>
                        )}
                        <span><strong>{status.author.displayName}</strong><small>@{status.author.username}</small></span>
                      </button>
                      <EngagementBadges badges={status.author.badges} />
                      <time>{formatMessageTime(status.createdAt)}</time>
                    </header>
                    <div className="status-media">
                      {status.resourceType === "video" ? (
                        <video src={status.mediaUrl} controls playsInline preload="metadata" />
                      ) : (
                        <img src={status.mediaUrl} alt={status.caption || `${status.author.displayName}'s status`} loading="lazy" />
                      )}
                    </div>
                    {status.caption && <p className="status-caption">{status.caption}</p>}
                    <p className="status-expiry">Expires {new Date(status.expiresAt).toLocaleString()}</p>
                  </article>
                ))}
                {statuses.length === 0 && <p className="empty-note">No recent statuses. Share the first photo or video.</p>}
              </div>
            </div>
          </section>
        )}

        {page === "calls" && (
          <section className="page-panel">
            <PageHeading
              eyebrow="STAY IN TOUCH"
              title="Calls"
              action={<button className="text-button" onClick={() => { setSearch(""); setPage("contacts"); setNewConversationOpen(false); }}><Icon name="plus" /> New call</button>}
            />
            <div className="page-content">
              <p className="section-label">YOUR CONVERSATIONS</p>
              {contacts.length === 0 ? (
                <p className="empty-note">Start a conversation before placing a call.</p>
              ) : (
                <div className="activity-list">
                  {contacts.map((contact) => (
                    <div className="activity-row" key={contact.conversationId}>
                      <Avatar contact={contact} />
                      <div className="activity-copy"><strong>{contact.name}</strong><span>Voice and video calls use LiveKit.</span></div>
                      <button className="icon-button" aria-label={`Voice call ${contact.name}`} title="Voice call" onClick={() => startCall(contact, "voice")}><Icon name="phone" /></button>
                      <button className="icon-button" aria-label={`Video call ${contact.name}`} title="Video call" onClick={() => startCall(contact, "video")}><Icon name="video" /></button>
                    </div>
                  ))}
                </div>
              )}
              <p className="demo-disclaimer">Your browser will ask for microphone or camera access when you join a call.</p>
            </div>
          </section>
        )}

        {page === "contacts" && (
          <section className="page-panel">
            <PageHeading
              eyebrow="YOUR CIRCLE"
              title="People"
              action={
                <button className="text-button" onClick={() => setNewConversationOpen((open) => !open)}>
                  <Icon name="plus" /> New conversation
                </button>
              }
            />
            <div className="page-content">
              {newConversationOpen && (
                <form className="new-conversation-form" onSubmit={(event) => void createConversation(event)}>
                  <label>
                    Start a conversation by email
                    <input
                      type="email"
                      aria-label="Person’s email"
                      placeholder="name@example.com"
                      value={newConversationEmail}
                      onChange={(event) => setNewConversationEmail(event.target.value)}
                      maxLength={254}
                      required
                    />
                  </label>
                  <button className="text-button compact-action" type="submit">Start chat</button>
                </form>
              )}
              <label className="search-box people-search">
                <Icon name="search" />
                <input
                  aria-label="Search people by username"
                  placeholder="Discover people by username"
                  value={peopleSearch}
                  onChange={(event) => setPeopleSearch(event.target.value)}
                />
              </label>
              <p className="section-label">PEOPLE</p>
              <div className="activity-list">
                {people.map((profile) => (
                  <div className="activity-row contact-row" key={profile.id}>
                    {profile.avatarUrl ? (
                      <img className="avatar" src={profile.avatarUrl} alt="" />
                    ) : (
                      <span className="avatar avatar-lilac">{profile.displayName.slice(0, 2).toUpperCase()}</span>
                    )}
                    <button className="directory-profile" onClick={() => setSelectedProfile(profile)}>
                      <strong>{profile.displayName}</strong>
                      <span>@{profile.username}</span>
                    </button>
                    <EngagementBadges badges={profile.badges} />
                    <button className="text-button compact-action" onClick={() => void startConversationWithProfile(profile)}>
                      <Icon name="chat" /> Message
                    </button>
                  </div>
                ))}
                {people.length === 0 && <p className="empty-note">No people found. Try another username.</p>}
              </div>
              <label className="search-box people-search"><Icon name="search" /><input aria-label="Search people" placeholder="Find a conversation" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <p className="section-label">YOUR CONVERSATIONS</p>
              <div className="activity-list">
                {visibleContacts.map((contact) => (
                  <div className="activity-row contact-row" key={contact.conversationId}>
                    <Avatar contact={contact} />
                    <div className="activity-copy"><strong>{contact.name}</strong><span>Conversation member</span></div>
                    <button className="text-button compact-action" onClick={() => openConversation(contact)}><Icon name="chat" /> Message</button>
                    <button className="icon-button" aria-label={`Voice call ${contact.name}`} title="Voice call" onClick={() => startCall(contact, "voice")}><Icon name="phone" /></button>
                    <button className="icon-button" aria-label={`Video call ${contact.name}`} title="Video call" onClick={() => startCall(contact, "video")}><Icon name="video" /></button>
                  </div>
                ))}
                {visibleContacts.length === 0 && <p className="empty-note">No conversations yet. Start one using an account email.</p>}
              </div>
            </div>
          </section>
        )}

        {page === "settings" && (
          <section className="page-panel">
            <PageHeading eyebrow="MAKE IT YOURS" title="Settings" />
            <div className="page-content settings-content">
              <div className="settings-profile">
                <div className="profile-picture-picker">
                  {user.avatarUrl ? (
                    <img className="settings-avatar-image" src={user.avatarUrl} alt="" />
                  ) : (
                    <span className="avatar avatar-rose settings-avatar">{user.displayName.slice(0, 2).toUpperCase()}</span>
                  )}
                  <input
                    ref={profileAvatarInputRef}
                    className="visually-hidden"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    aria-label="Choose profile photo"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      void uploadAvatar(file);
                    }}
                  />
                  <button
                    className="text-button compact-action"
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => profileAvatarInputRef.current?.click()}
                  >
                    {avatarUploading ? "Uploading…" : user.avatarUrl ? "Change photo" : "Add photo"}
                  </button>
                </div>
                <div>
                  <strong>{user.displayName}</strong>
                  <span>@{user.username} · {user.email}</span>
                  <EngagementBadges badges={user.badges} />
                </div>
                <button className="text-button signout-button" onClick={() => void signOut()}>Sign out</button>
              </div>
              <form className="profile-edit-form" onSubmit={(event) => void saveProfile(event)}>
                <p className="section-label">PUBLIC PROFILE</p>
                <label>
                  Username
                  <input
                    value={profileForm.username}
                    onChange={(event) => setProfileForm((current) => ({ ...current, username: event.target.value }))}
                    minLength={3}
                    maxLength={24}
                    pattern={"[A-Za-z0-9][A-Za-z0-9._\\-]*"}
                    required
                  />
                </label>
                <label>
                  Display name
                  <input
                    value={profileForm.displayName}
                    onChange={(event) => setProfileForm((current) => ({ ...current, displayName: event.target.value }))}
                    maxLength={64}
                    required
                  />
                </label>
                <label>
                  About
                  <textarea
                    value={profileForm.about}
                    onChange={(event) => setProfileForm((current) => ({ ...current, about: event.target.value }))}
                    maxLength={280}
                    rows={3}
                    placeholder="Tell people a little about yourself"
                  />
                </label>
                <button className="text-button compact-action" type="submit" disabled={profileSaving}>
                  {profileSaving ? "Saving…" : "Save profile"}
                </button>
                <p className="field-hint">Your username and about text are visible to signed-in members. Your email stays private.</p>
              </form>
              <p className="section-label">PREFERENCES</p>
              <div className="setting-row"><div><strong>Message notifications</strong><span>Browser notifications are not enabled in this version.</span></div><button className={`toggle${notifications ? " toggle-on" : ""}`} role="switch" aria-checked={notifications} aria-label="Message notifications" onClick={() => setNotifications((value) => !value)}><span /></button></div>
              <div className="setting-row"><div><strong>Dark appearance</strong><span>Switch the interface to a low-light theme.</span></div><button className={`toggle${darkMode ? " toggle-on" : ""}`} role="switch" aria-checked={darkMode} aria-label="Dark appearance" onClick={() => setDarkMode((value) => !value)}><span /></button></div>
              <p className="section-label">BLOCKED USERS</p>
              <div className="activity-list">
                {blockedPeople.map((profile) => (
                  <div className="activity-row" key={profile.id}>
                    <span className="avatar avatar-lilac">{profile.displayName.slice(0, 2).toUpperCase()}</span>
                    <div className="activity-copy"><strong>{profile.displayName}</strong><span>@{profile.username}</span></div>
                    <button className="text-button compact-action" onClick={() => void toggleBlock(profile)}>Unblock</button>
                  </div>
                ))}
                {blockedPeople.length === 0 && <p className="empty-note">You haven’t blocked anyone.</p>}
              </div>
              <div className="settings-status-shortcut">
                <p className="section-label">STATUS</p>
                <p>Share a photo or video with everyone. Status posts disappear after 24 hours.</p>
                <button className="text-button compact-action" onClick={() => setPage("statuses")}>
                  <Icon name="video" /> Create a status
                </button>
              </div>
            </div>
          </section>
        )}
      </section>

      {selectedProfile && (
        <div className="profile-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedProfile(null);
        }}>
          <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
            <button className="icon-button profile-close" aria-label="Close profile" onClick={() => setSelectedProfile(null)}>
              <Icon name="close" />
            </button>
            {selectedProfile.avatarUrl ? (
              <img className="profile-dialog-avatar" src={selectedProfile.avatarUrl} alt="" />
            ) : (
              <span className="avatar avatar-lilac profile-dialog-avatar">{selectedProfile.displayName.slice(0, 2).toUpperCase()}</span>
            )}
            <h2 id="profile-dialog-title">{selectedProfile.displayName}</h2>
            <p className="profile-dialog-username">@{selectedProfile.username}</p>
            <EngagementBadges badges={selectedProfile.badges} />
            <p className="profile-dialog-about">{selectedProfile.about || "This person hasn’t added an about yet."}</p>
            <p className="profile-joined">Member since {new Date(selectedProfile.createdAt).toLocaleDateString([], { month: "long", year: "numeric" })}</p>
            <section className="profile-statuses">
              <h3>Status</h3>
              {selectedProfileStatuses.map((status) => (
                <div className="profile-status-item" key={status.id}>
                  {status.resourceType === "video" ? (
                    <video src={status.mediaUrl} controls playsInline preload="metadata" />
                  ) : (
                    <img src={status.mediaUrl} alt={status.caption || `${selectedProfile.displayName}'s status`} loading="lazy" />
                  )}
                  {status.caption && <p>{status.caption}</p>}
                  <time>Expires {new Date(status.expiresAt).toLocaleString()}</time>
                </div>
              ))}
              {selectedProfileStatuses.length === 0 && <p className="empty-note">No active statuses.</p>}
            </section>
            {selectedProfile.id !== user.id && (
              <div className="profile-dialog-actions">
                <button className="auth-submit" onClick={() => void startConversationWithProfile(selectedProfile)}>
                  <Icon name="chat" /> Message
                </button>
                <button className="text-button compact-action" onClick={() => void toggleBlock(selectedProfile)}>
                  {blockedPeople.some((profile) => profile.id === selectedProfile.id) ? "Unblock" : "Block"}
                </button>
                <button className="text-button compact-action" onClick={() => setReportTarget(selectedProfile)}>Report</button>
              </div>
            )}
          </section>
        </div>
      )}
      {reportTarget && (
        <div className="profile-backdrop report-backdrop">
          <form className="report-dialog" onSubmit={(event) => void submitUserReport(event)} role="dialog" aria-modal="true" aria-labelledby="report-dialog-title">
            <h2 id="report-dialog-title">Report @{reportTarget.username}</h2>
            <p>Reports are private and reviewed by the moderation team.</p>
            <label>
              Reason
              <select value={reportReason} onChange={(event) => setReportReason(event.target.value as ReportReason)}>
                <option value="harassment">Harassment or bullying</option>
                <option value="spam">Spam</option>
                <option value="impersonation">Impersonation</option>
                <option value="inappropriate_content">Inappropriate content</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Details (optional)
              <textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={500} rows={4} />
            </label>
            <div className="report-actions">
              <button type="button" className="text-button" onClick={() => setReportTarget(null)}>Cancel</button>
              <button type="submit" className="auth-submit">Submit report</button>
            </div>
          </form>
        </div>
      )}
      {youtubeVideo && (
        <section
          ref={youtubePlayerRef}
          className="youtube-player"
          role="dialog"
          aria-label="YouTube video player"
          style={youtubePlayerPosition ?? undefined}
        >
          <div
            className="youtube-player-header"
            title="Drag to move the video player"
            onPointerDown={startYoutubePlayerDrag}
            onPointerMove={moveYoutubePlayer}
            onPointerUp={stopYoutubePlayerDrag}
            onPointerCancel={stopYoutubePlayerDrag}
          >
            <span>Watching on YouTube · drag to move</span>
            <a
              className="youtube-player-open"
              href={`https://www.youtube.com/watch?v=${youtubeVideo.id}${youtubeVideo.playlistId ? `&list=${encodeURIComponent(youtubeVideo.playlistId)}` : ""}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open on YouTube
            </a>
            <button className="youtube-player-close" aria-label="Close video" onClick={() => setYoutubeVideo(null)}>
              <Icon name="close" />
            </button>
          </div>
          <div className="youtube-player-video">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${youtubeVideo.id}?autoplay=1&playsinline=1&fs=0`}
              title="YouTube video player"
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </section>
      )}
      {notice && <div className="app-notice" role="status">{notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")}><Icon name="close" /></button></div>}
      {call && (
        <Suspense
          fallback={
            <div className="call-backdrop">
              <div className="call-loading" role="status">
                <p>Preparing your call…</p>
                <button className="text-button" onClick={() => setCall(null)}>Cancel</button>
              </div>
            </div>
          }
        >
          <CallDialog
            conversationId={call.conversationId}
            contact={call.contact}
            kind={call.kind}
            csrfToken={csrfToken}
            initiate={call.initiate}
            onEnd={() => setCall(null)}
          />
        </Suspense>
      )}
      {incomingCall && !call && (
        <div className="call-backdrop">
          <section className="incoming-call-dialog" role="dialog" aria-modal="true" aria-labelledby="incoming-call-title">
            <p className="eyebrow">INCOMING {incomingCall.kind.toUpperCase()} CALL</p>
            <h2 id="incoming-call-title">{incomingCall.from.displayName}</h2>
            <p>They’re inviting you to join a conversation.</p>
            <div className="incoming-call-actions">
              <button className="text-button" onClick={() => setIncomingCall(null)}>Decline</button>
              <button className="auth-submit" onClick={acceptCall}>Join call</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
