import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FolderKanban,
  KeyRound,
  Zap,
  MessageSquare,
  Radio,
  Webhook,
  FileText,
  Settings,
  Menu,
  X,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  Filter,
  ArrowLeft,
  FlaskConical,
  ShieldCheck,
  Mail,
  Server,
  LogOut,
  GitBranch,
} from "lucide-react";

import "./App.css";
import WebhooksPage from "./WebhooksPage";
import SettingsPage from "./Setting";
import AuthPage from "./AuthPage";
import WorkflowsPage from "./workflows/WorkflowsPage";
import { isAuthUser, type AuthUser } from "./auth";
import { API_URL, apiFetch, setActiveProjectId } from "./api";
import PostmanConsole from "./PostmanConsole";

// =========================================================
// TYPES
// =========================================================

type NavItem = {
  name: string;
  icon: React.ElementType;
};

type Project = {
  id: string;
  name: string;
  createdAt: string;
};


type ApiKeyRecord = {
  id: string;
  name: string | null;
  revoked: boolean;
  revokedAt: string | null;
  createdAt: string;
};

type LogRecord = {
  id: string;
  level: string;
  category: string;
  action: string;
  message: string;
  method: string | null;
  path: string | null;
  statusCode: number | null;
  durationMs: number | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
};

type MessageStatus =
  | "delivered"
  | "failed"
  | "pending"
  | "retrying"
  | "sent"
  | "timeout"
  | "partial";

type Message = {
  id: string;
  channel: string;
  recipient: string;
  message: string;
  status: MessageStatus;
  provider: string | null;
  attempts?: number;
  maxAttempts?: number;
  lastError?: string | null;
  nextRetryAt?: string | null;
  lastAttemptAt?: string | null;
  deliveredAt?: string | null;
  projectId: string;
  eventId?: string | null;
  createdAt: string;
};

function renderMessageStatusBadge(status: MessageStatus) {
  if (status === "failed") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#dc2626" }}>
        <XCircle size={16} />
        Failed
      </span>
    );
  }
  if (status === "retrying" || status === "pending") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#d97706" }}>
        <Clock size={16} />
        {status === "retrying" ? "Retrying" : "Pending"}
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
      <CheckCircle2 size={16} />
      {status}
    </span>
  );
}

type EventChannel = {
  channel: "email" | "telegram" | "mock";
};

type OpenCommEvent = {
  id: string;
  event: string;
  message: string;
  channels: EventChannel[];
  status: string;
  projectId: string;
  createdAt: string;
  messages: Message[];
};

type SandboxSimulation =
  | "success"
  | "failure"
  | "timeout";

type SandboxResult = {
  status: string;
  channel: string;
  provider: string;
  routingReason: string;
  attempts: number;
  timeline: Array<{
    attempt: number;
    status: string;
    timestamp?: string;
    message?: string;
  }>;
};

// =========================================================
// NAVIGATION
// =========================================================

const navItems: NavItem[] = [
  {
    name: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    name: "Projects",
    icon: FolderKanban,
  },
  {
    name: "API Keys",
    icon: KeyRound,
  },
  {
    name: "Events",
    icon: Zap,
  },
  {
    name: "Workflows",
    icon: GitBranch,
  },
  {
    name: "Messages",
    icon: MessageSquare,
  },
  {
    name: "Sandbox",
    icon: FlaskConical,
  },  {
    name: "OTP",
    icon: ShieldCheck,
  },
  {
    name: "Providers",
    icon: Radio,
  },
  {
    name: "Webhooks",
    icon: Webhook,
  },
  {
    name: "Logs",
    icon: FileText,
  },
  {
    name: "Settings",
    icon: Settings,
  },
];

// =========================================================
// TEMPLATE PARAMETER EXTRACTION
// =========================================================

function extractTemplateParameters(
  template: string
): string[] {
  const matches = [
    ...template.matchAll(
      /{{\s*([a-zA-Z0-9_]+)\s*}}/g
    ),
  ];

  return [
    ...new Set(
      matches.map((match) => match[1])
    ),
  ];
}

// =========================================================
// APP
// =========================================================

function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const checkSession = async () => {
      try {
        const response = await fetch(`${API_URL}/v1/auth/me`, {
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setUser(null);
          return;
        }

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Unable to check your session");
        }

        if (!isAuthUser(data.user)) {
          throw new Error("Unexpected response from the authentication service");
        }

        setUser(data.user);
      } catch (error) {
        if (controller.signal.aborted) return;

        setSessionError(
          error instanceof Error
            ? error.message
            : "Unable to connect to OpenComm"
        );
      } finally {
        if (!controller.signal.aborted) setCheckingSession(false);
      }
    };

    void checkSession();
    return () => controller.abort();
  }, []);

  if (checkingSession) {
    return (
      <div className="auth-loading" role="status">
        <span className="auth-spinner" />
        Checking your session…
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuthenticated={(authenticatedUser) => {
          setActiveProjectId(null);
          setSessionError("");
          setUser(authenticatedUser);
        }}
        initialError={sessionError}
      />
    );
  }

  return (
    <DashboardApp
      user={user}
      onLogout={() => {
        setActiveProjectId(null);
        setUser(null);
        setSessionError("");
      }}
    />
  );
}

function DashboardApp({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const [activePage, setActivePage] =
    useState("Dashboard");
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  // =======================================================
  // PROJECT STATE
  // =======================================================

  const [projects, setProjects] = useState<Project[]>(
    []
  );

  const [loadingProjects, setLoadingProjects] =
    useState(true);

  // =======================================================
  // MESSAGE STATE
  // =======================================================

  const [messages, setMessages] = useState<Message[]>(
    []
  );

  const [loadingMessages, setLoadingMessages] =
    useState(true);

  const [messageError, setMessageError] =
    useState("");

  const [otpCount, setOtpCount] = useState(0);
  const [loadingOtpCount, setLoadingOtpCount] = useState(true);
  const [otpCountError, setOtpCountError] = useState("");

  const [selectedMessage, setSelectedMessage] =
    useState<Message | null>(null);

  // =======================================================
  // EVENT STATE
  // =======================================================

  const [events, setEvents] = useState<
    OpenCommEvent[]
  >([]);

  const [loadingEvents, setLoadingEvents] =
    useState(true);

  const [eventError, setEventError] =
    useState("");

  const [selectedEvent, setSelectedEvent] =
    useState<OpenCommEvent | null>(null);

  // =======================================================
  // LOG STATE
  // =======================================================

  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logError, setLogError] = useState("");

  // =======================================================
  // API KEY
  // =======================================================

  const logout = async () => {
    setLoggingOut(true);
    setLogoutError("");

    try {
      const response = await fetch(`${API_URL}/v1/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to log out");
      }

      onLogout();
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : "Unable to log out"
      );
    } finally {
      setLoggingOut(false);
    }
  };

  // =======================================================
  // API KEY MANAGEMENT STATE
  // =======================================================

  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [loadingApiKeys, setLoadingApiKeys] = useState(true);
  const [apiKeyError, setApiKeyError] = useState("");
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectError, setProjectError] = useState("");
  const [projectSuccess, setProjectSuccess] = useState("");

  const [showCreateApiKey, setShowCreateApiKey] = useState(false);
  const [newApiKeyName, setNewApiKeyName] = useState("");
  const [creatingApiKey, setCreatingApiKey] = useState(false);
  const [createdApiKey, setCreatedApiKey] = useState("");
  const [createApiKeyError, setCreateApiKeyError] = useState("");
  const [copySuccess, setCopySuccess] = useState(false);
  const [revokingApiKeyId, setRevokingApiKeyId] = useState("");

  // =======================================================
  // FETCH MESSAGES
  // =======================================================

  const fetchMessages = () => {
    setLoadingMessages(true);
    setMessageError("");

    apiFetch("/v1/messages", {
      method: "GET",
    })
      .then(async (response) => {
        const data =
          await response.json();

        if (!response.ok) {
          throw new Error(
            data.error ||
              "Failed to fetch messages"
          );
        }

        return data;
      })
      .then((data) => {
        setMessages(data);
        setLoadingMessages(false);
      })
      .catch((error) => {
        console.error(
          "Failed to fetch messages:",
          error
        );

        setMessageError(
          error instanceof Error
            ? error.message
            : "Failed to fetch messages"
        );

        setLoadingMessages(false);
      });
  };

  const fetchOtpCount = () => {
    setLoadingOtpCount(true);
    setOtpCountError("");

    apiFetch("/v1/otp/count", { method: "GET" })
      .then(async (response) => {
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch OTP count");
        }

        if (typeof data.count !== "number") {
          throw new Error("Unexpected response while fetching OTP count");
        }

        setOtpCount(data.count);
      })
      .catch((error) => {
        console.error("Failed to fetch OTP count:", error);
        setOtpCountError(
          error instanceof Error ? error.message : "Failed to fetch OTP count"
        );
      })
      .finally(() => setLoadingOtpCount(false));
  };

  // =======================================================
  // FETCH PROJECTS
  // =======================================================

 
const fetchProjects = async () => {
  try {
    setProjectError("");

    const response = await apiFetch("/v1/projects");

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to fetch projects");
    }

    const projectList: Project[] = Array.isArray(data)
      ? data
      : data.projects || [];

    setProjects(projectList);

    const chosenProject =
      projectList.find((project) => project.id === selectedProject?.id) ??
      projectList[0] ??
      null;
    setSelectedProject(chosenProject);
    setActiveProjectId(chosenProject?.id ?? null);
  } catch (error) {
    console.error("Failed to fetch projects:", error);

    setProjectError(
      error instanceof Error
        ? error.message
        : "Failed to fetch projects"
    );
  } finally {
    // Always stop loading, whether the request succeeds or fails.
    setLoadingProjects(false);
  }
};


const createProject = async () => {
  const name = newProjectName.trim();

  if (!name) {
    setProjectError("Project name is required");
    return;
  }

  try {
    setCreatingProject(true);
    setProjectError("");
    setProjectSuccess("");

    const response = await apiFetch("/v1/projects", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to create project");
    }

    const createdProject: Project = data.project || data;

    setProjects((currentProjects) => [
      createdProject,
      ...currentProjects,
    ]);

    setSelectedProject(createdProject);
    setActiveProjectId(createdProject.id);
    setApiKeys([]);
    fetchMessages();
    fetchOtpCount();
    fetchEvents();
    fetchApiKeys();

    setNewProjectName("");
    setShowCreateProject(false);

    setProjectSuccess(`Project "${createdProject.name}" created successfully.`);

    setTimeout(() => {
      setProjectSuccess("");
    }, 3000);
  } catch (error) {
    console.error("Failed to create project:", error);

    setProjectError(
      error instanceof Error ? error.message : "Failed to create project"
    );
  } finally {
    setCreatingProject(false);
  }
};

  // =======================================================
  // FETCH EVENTS
  // =======================================================

  const fetchEvents = () => {
    setLoadingEvents(true);
    setEventError("");

    apiFetch("/v1/events", {
      method: "GET",
    })
      .then(async (response) => {
        const data =
          await response.json();

        if (!response.ok) {
          throw new Error(
            data.error ||
              "Failed to fetch events"
          );
        }

        return data;
      })
      .then((data) => {
        setEvents(data);
        setLoadingEvents(false);
      })
      .catch((error) => {
        console.error(
          "Failed to fetch events:",
          error
        );

        setEventError(
          error instanceof Error
            ? error.message
            : "Failed to fetch events"
        );

        setLoadingEvents(false);
      });
  };

  // =======================================================
  // FETCH LOGS
  // =======================================================

  const fetchLogs = () => {
    setLoadingLogs(true);
    setLogError("");

    apiFetch("/v1/logs?limit=200", {
      method: "GET",
    })
      .then(async (response) => {
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch logs");
        }

        if (!Array.isArray(data.logs)) {
          throw new Error("Unexpected response while fetching logs");
        }

        return data.logs as LogRecord[];
      })
      .then((data) => {
        setLogs(data);
        setLoadingLogs(false);
      })
      .catch((error) => {
        console.error("Failed to fetch logs:", error);
        setLogError(
          error instanceof Error ? error.message : "Failed to fetch logs"
        );
        setLoadingLogs(false);
      });
  };

  // =======================================================
  // FETCH API KEYS
  // =======================================================

  const fetchApiKeys = () => {
    setLoadingApiKeys(true);
    setApiKeyError("");

    apiFetch("/v1/api-keys", {
      method: "GET",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch API keys");
        }
        return data;
      })
      .then((data) => {
        setApiKeys(data);
        setLoadingApiKeys(false);
      })
      .catch((error) => {
        console.error("Failed to fetch API keys:", error);
        setApiKeyError(
          error instanceof Error ? error.message : "Failed to fetch API keys"
        );
        setLoadingApiKeys(false);
      });
  };

  const selectProject = (project: Project) => {
    setSelectedProject(project);
    setActiveProjectId(project.id);
    fetchMessages();
    fetchOtpCount();
    fetchEvents();
    fetchApiKeys();
    if (activePage === "Logs") fetchLogs();
  };

  // =======================================================
  // CREATE API KEY
  // =======================================================

  const createApiKey = async () => {
    setCreateApiKeyError("");
    setCreatedApiKey("");
    setCopySuccess(false);

    if (!newApiKeyName.trim()) {
      setCreateApiKeyError("API key name is required.");
      return;
    }

    setCreatingApiKey(true);

    try {
      const response = await apiFetch("/v1/api-keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: newApiKeyName.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create API key");
      }

      setCreatedApiKey(data.key);
      setNewApiKeyName("");
      fetchApiKeys();
    } catch (error) {
      setCreateApiKeyError(
        error instanceof Error ? error.message : "Failed to create API key"
      );
    } finally {
      setCreatingApiKey(false);
    }
  };

  // =======================================================
  // REVOKE API KEY
  // =======================================================

  const revokeApiKey = async (id: string) => {
    const confirmed = window.confirm(
      "Are you sure you want to revoke this API key? It will no longer be accepted by OpenComm."
    );

    if (!confirmed) return;

    setRevokingApiKeyId(id);
    setApiKeyError("");

    try {
      const response = await apiFetch(`/v1/api-keys/${id}/revoke`, {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to revoke API key");
      }

      fetchApiKeys();
    } catch (error) {
      setApiKeyError(
        error instanceof Error ? error.message : "Failed to revoke API key"
      );
    } finally {
      setRevokingApiKeyId("");
    }
  };

  const copyCreatedApiKey = async () => {
    if (!createdApiKey) return;

    try {
      await navigator.clipboard.writeText(createdApiKey);
      setCopySuccess(true);
      window.setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      setCopySuccess(false);
    }
  };

  // =======================================================
  // INITIAL LOAD
  // =======================================================

  useEffect(() => {
    fetchMessages();
    fetchOtpCount();
    fetchProjects();
    fetchEvents();
    fetchApiKeys();
  }, []);

  // =======================================================
  // UI
  // =======================================================

  return (
    <div className="app">

      {/* =================================================
          MOBILE OVERLAY
      ================================================= */}

      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() =>
            setSidebarOpen(false)
          }
        />
      )}

      {/* =================================================
          SIDEBAR
      ================================================= */}

      <aside
        className={`sidebar ${
          sidebarOpen
            ? "sidebar-open"
            : ""
        }`}
      >

        {/* Logo */}

        <div className="logo">

          <div className="logo-icon">
            O
          </div>

          <span className="logo-text">
            OpenComm
          </span>

          <button
            className="close-sidebar"
            onClick={() =>
              setSidebarOpen(false)
            }
          >
            <X size={20} />
          </button>

        </div>

        {/* Workspace */}

        <div className="workspace">

          <span className="workspace-label">
            WORKSPACE
          </span>

          <div className="workspace-selector">

            <div className="workspace-avatar">
              M
            </div>

            <div>
              <div className="workspace-name">
                My Workspace
              </div>

              <div className="workspace-plan">
                Developer
              </div>
            </div>

            <span className="workspace-arrow">
              ⌄
            </span>

          </div>

        </div>

        {/* Navigation */}

        <nav className="navigation">

          <div className="nav-label">
            MENU
          </div>

          {navItems.map((item) => {

            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={`nav-item ${
                  activePage === item.name
                    ? "active"
                    : ""
                }`}
                onClick={() => {
                  setActivePage(
                    item.name
                  );

                  if (item.name === "Logs") {
                    fetchLogs();
                  }

                  setSidebarOpen(false);
                }}
              >
                <Icon size={18} />

                <span>
                  {item.name}
                </span>
              </button>
            );
          })}

        </nav>

        {/* Sidebar Bottom */}

        <div className="sidebar-bottom">

          <div className="api-status">

            <div className="status-dot" />

            <div>
              <div className="status-title">
                API Operational
              </div>

              <div className="status-subtitle">
                All systems normal
              </div>
            </div>

          </div>

          <div className="user-profile">

            <div className="user-avatar">
              {user.email.charAt(0).toUpperCase()}
            </div>

            <div className="user-info">

              <div className="user-name">
                Signed in
              </div>

              <div className="user-email">
                {user.email}
              </div>

            </div>

            <button
              className="profile-logout"
              type="button"
              onClick={logout}
              disabled={loggingOut}
              aria-label="Log out"
              title="Log out"
            >
              <LogOut size={16} />
            </button>

          </div>
          {logoutError && (
            <p className="logout-error" role="alert">
              {logoutError}
            </p>
          )}

        </div>

      </aside>

      {/* =================================================
          MAIN
      ================================================= */}

      <main className="main">

        {/* Topbar */}

        <header className="topbar">

          <button
            className="menu-button"
            onClick={() =>
              setSidebarOpen(true)
            }
          >
            <Menu size={22} />
          </button>

          <div>

            <div className="breadcrumb">
              Workspace / Overview
            </div>

            <h1>
              {activePage}
            </h1>

          </div>

          <div className="topbar-right">

            <div className="environment">
              <span className="environment-dot" />
              Test Mode
            </div>

            <button className="send-button">
              <Send size={16} />
              Send Message
            </button>

          </div>

        </header>

        {/* =================================================
            PAGE CONTENT
        ================================================= */}

        {activePage ===
          "Dashboard" && (
          <Dashboard
            projects={projects}
            loadingProjects={
              loadingProjects
            }
            messages={messages}
            loadingMessages={
              loadingMessages
            }
            otpCount={otpCount}
            loadingOtpCount={loadingOtpCount}
            otpCountError={otpCountError}
            messageError={
              messageError
            }
            onViewAll={() =>
              setActivePage(
                "Messages"
              )
            }
            onOpenProject={() => setActivePage("Projects")}
          />
        )}

        {activePage === "Projects" && (
  <ProjectsPage
    projects={projects}
    selectedProject={selectedProject}
    onSelectProject={selectProject}
    showCreateProject={showCreateProject}
    setShowCreateProject={setShowCreateProject}
    newProjectName={newProjectName}
    setNewProjectName={setNewProjectName}
    creatingProject={creatingProject}
    projectError={projectError}
    projectSuccess={projectSuccess}
    createProject={createProject}
    refreshProjects={fetchProjects}
  />
)}

{activePage === "Webhooks" && <WebhooksPage />}

        {activePage === "Workflows" && <WorkflowsPage />}

        {activePage === "Settings" && <SettingsPage />}

        {activePage === "Logs" && (
          <LogsPage
            logs={logs}
            loadingLogs={loadingLogs}
            logError={logError}
            onRefresh={fetchLogs}
          />
        )}

        {activePage ===
          "Messages" && (
          <MessagesPage
            messages={messages}
            loadingMessages={
              loadingMessages
            }
            messageError={
              messageError
            }
            onRefresh={
              fetchMessages
            }
            selectedMessage={
              selectedMessage
            }
            onSelectMessage={
              setSelectedMessage
            }
          />
        )}

        {activePage === "Providers" && (
  <ProvidersPage />
)}

        {activePage ===
          "Events" && (
          <EventsPage
            events={events}
            loadingEvents={
              loadingEvents
            }
            eventError={
              eventError
            }
            onRefresh={
              fetchEvents
            }
            onMessagesRefresh={fetchMessages}
            selectedEvent={
              selectedEvent
            }
            onSelectEvent={
              setSelectedEvent
            }
          />
        )}

        {activePage ===
          "Sandbox" && (
          <SandboxPage />
        )}

        {activePage ===
  "OTP" && (
          <OtpPage onOtpCountRefresh={fetchOtpCount} />
)}

        {activePage ===
          "API Keys" && (
          <ApiKeysPage
            apiKeys={apiKeys}
            loadingApiKeys={loadingApiKeys}
            apiKeyError={apiKeyError}
            onRefresh={fetchApiKeys}
            showCreateApiKey={showCreateApiKey}
            setShowCreateApiKey={setShowCreateApiKey}
            newApiKeyName={newApiKeyName}
            setNewApiKeyName={setNewApiKeyName}
            creatingApiKey={creatingApiKey}
            createdApiKey={createdApiKey}
            createApiKeyError={createApiKeyError}
            copySuccess={copySuccess}
            onCreate={createApiKey}
            onCopy={copyCreatedApiKey}
            revokingApiKeyId={revokingApiKeyId}
            onRevoke={revokeApiKey}
          />
        )}

        {activePage !==
          "Dashboard" &&
          activePage !==
            "Messages" &&
          activePage !==
            "API Keys" &&
          activePage !==
            "Events" &&
          activePage !==
            "Logs" &&
          activePage !==
            "Settings" &&
          activePage !==
            "Sandbox" &&
            activePage !==
              "OTP" && (
            <PlaceholderPage
              title={activePage}
            />
          )
          
          }

      </main>
    </div>
  );
}

// =========================================================
// EVENTS PAGE
// =========================================================

function EventsPage({
  events,
  loadingEvents,
  eventError,
  onRefresh,
  onMessagesRefresh,
  selectedEvent,
  onSelectEvent,
}: {
  events: OpenCommEvent[];
  loadingEvents: boolean;
  eventError: string;
  onRefresh: () => void;
  onMessagesRefresh: () => void;
  selectedEvent: OpenCommEvent | null;
  onSelectEvent: (
    event: OpenCommEvent | null
  ) => void;
}) {

  // =======================================================
  // REGISTER STATE
  // =======================================================

  const [showRegisterForm, setShowRegisterForm] =
    useState(true);

  const [eventName, setEventName] =
    useState("order.delivered");

  const [eventMessage, setEventMessage] =
    useState(
      "Hi {{customerName}}, your order {{orderId}} has been delivered!\nAmount is {{paymentAmt}}"
    );

  const [emailEnabled, setEmailEnabled] =
    useState(true);

  const [telegramEnabled, setTelegramEnabled] =
    useState(true);

  const [registerLoading, setRegisterLoading] =
    useState(false);

  const [registerError, setRegisterError] =
    useState("");

  const [registerSuccess, setRegisterSuccess] =
    useState("");

  // =======================================================
  // TRIGGER STATE
  // =======================================================

  const [showTriggerForm, setShowTriggerForm] =
    useState(false);

  const [triggerEvent, setTriggerEvent] =
    useState("");

  const [triggerData, setTriggerData] =
    useState<Record<string, string>>({});

  const [triggerEmail, setTriggerEmail] =
    useState("");

  const [
    triggerTelegramChatId,
    setTriggerTelegramChatId,
  ] = useState("");

  // =======================================================
  // SEARCH
  // =======================================================

  const [search, setSearch] =
    useState("");

  // =======================================================
  // API
  // =======================================================

  // =======================================================
  // DYNAMIC PARAMETERS
  // =======================================================

  const registerParameters =
    extractTemplateParameters(
      eventMessage
    );

  const selectedTriggerEvent =
    events.find(
      (event) =>
        event.event ===
        triggerEvent
    );

  const triggerParameters =
    selectedTriggerEvent
      ? extractTemplateParameters(
          selectedTriggerEvent.message
        )
      : [];

  // =======================================================
  // REGISTER EVENT
  // =======================================================

  async function registerEvent() {

    setRegisterError("");
    setRegisterSuccess("");

    if (!eventName.trim()) {
      setRegisterError(
        "Event name is required."
      );
      return;
    }

    if (!eventMessage.trim()) {
      setRegisterError(
        "Message template is required."
      );
      return;
    }

    if (
      !emailEnabled &&
      !telegramEnabled
    ) {
      setRegisterError(
        "Select at least one communication channel."
      );
      return;
    }

    setRegisterLoading(true);

    try {

      const channels = [];

      if (emailEnabled) {
        channels.push({
          channel: "email",
        });
      }

      if (telegramEnabled) {
        channels.push({
          channel: "telegram",
        });
      }

      const response =
        await apiFetch(
          "/v1/events/register",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",

            },

            body: JSON.stringify({
              event:
                eventName.trim(),

              message:
                eventMessage.trim(),

              channels,
            }),
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Failed to register event"
        );
      }

      setRegisterSuccess(
        `Event "${eventName.trim()}" registered successfully.`
      );

      onRefresh();

      setTriggerEvent(
        eventName.trim()
      );

      setTriggerData({});

      setTriggerEmail("");

      setTriggerTelegramChatId("");

    } catch (error) {

      setRegisterError(
        error instanceof Error
          ? error.message
          : "Failed to register event"
      );

    } finally {

      setRegisterLoading(false);
    }
  }

  // =======================================================
  // TRIGGER EVENT SELECTION
  // =======================================================

  function handleTriggerEventChange(
    value: string
  ) {

    setTriggerEvent(value);

    setTriggerData({});

    setTriggerEmail("");

    setTriggerTelegramChatId("");

  }

  // =======================================================
  // UPDATE DYNAMIC PARAMETER
  // =======================================================

  function updateTriggerParameter(
    parameter: string,
    value: string
  ) {

    setTriggerData(
      (previous) => ({
        ...previous,
        [parameter]: value,
      })
    );
  }

  // =======================================================
  // FILTER EVENTS
  // =======================================================

  const filteredEvents =
    events.filter((event) =>
      event.event
        .toLowerCase()
        .includes(
          search
            .toLowerCase()
            .trim()
        )
    );

  // =======================================================
  // EVENT PAGE
  // =======================================================

  return (
    <div className="dashboard">

      {/* =================================================
          PAGE HEADER
      ================================================= */}

      <section className="welcome-section">

        <div>

          <p className="eyebrow">
            EVENTS
          </p>

          <h2>
            Events
          </h2>

          <p className="welcome-text">
            Monitor business events and
            the communication channels
            they trigger.
          </p>

        </div>

        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >

          <button
            className="documentation-button"
            onClick={() => {
              setShowRegisterForm(
                !showRegisterForm
              );

              if (
                !showRegisterForm
              ) {
                setShowTriggerForm(
                  false
                );
              }
            }}
          >
            <Zap size={16} />
            Register Event
          </button>

          <button
            className="documentation-button"
            onClick={() => {
              setShowTriggerForm(
                !showTriggerForm
              );

              if (
                !showTriggerForm
              ) {
                setShowRegisterForm(
                  false
                );
              }
            }}
          >
            <Send size={16} />
            Trigger Event
          </button>

          <button
            className="documentation-button"
            onClick={onRefresh}
          >
            <RefreshCw size={16} />
            Refresh
          </button>

        </div>

      </section>

      

      {/* =================================================
          REGISTER EVENT
      ================================================= */}

      {showRegisterForm && (
        <section className="panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                EVENT REGISTRATION
              </p>

              <h3>
                Register Event
              </h3>

            </div>

          </div>

          {/* Event Name */}

          <div
            style={{
              marginBottom: "22px",
            }}
          >

            <label
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Event Name
            </label>

            <input
              value={eventName}
              onChange={(e) =>
                setEventName(
                  e.target.value
                )
              }
              placeholder="order.delivered"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius: "10px",
                fontSize: "14px",
                outline: "none",
                background: "#fff",
              }}
            />

          </div>

          {/* Message Template */}

          <div
            style={{
              marginBottom: "22px",
            }}
          >

            <label
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Message Template
            </label>

            <textarea
              value={eventMessage}
              onChange={(e) =>
                setEventMessage(
                  e.target.value
                )
              }
              rows={5}
              placeholder="Hi {{customerName}}, your order {{orderId}} has been delivered!"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius: "10px",
                fontSize: "14px",
                outline: "none",
                background: "#fff",
                resize: "vertical",
                fontFamily:
                  "inherit",
                lineHeight: "1.5",
              }}
            />

            {/* Detected Parameters */}

            {registerParameters.length >
              0 && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "14px",
                  borderRadius: "10px",
                  background:
                    "#f7f8fa",
                  border:
                    "1px solid #e5e7eb",
                }}
              >

                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform:
                      "uppercase",
                    letterSpacing:
                      "0.05em",
                    color:
                      "#64748b",
                    marginBottom:
                      "10px",
                  }}
                >
                  Detected Parameters
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap:
                      "wrap",
                    gap: "8px",
                  }}
                >

                  {registerParameters.map(
                    (parameter) => (
                      <span
                        key={parameter}
                        style={{
                          display:
                            "inline-flex",
                          padding:
                            "5px 9px",
                          borderRadius:
                            "6px",
                          background:
                            "#ffffff",
                          border:
                            "1px solid #dfe3e8",
                          fontSize:
                            "12px",
                          fontWeight: 600,
                          color:
                            "#475569",
                        }}
                      >
                        {`{{${parameter}}}`}
                      </span>
                    )
                  )}

                </div>

                <p
                  style={{
                    margin:
                      "10px 0 0",
                    fontSize:
                      "12px",
                    color:
                      "#64748b",
                  }}
                >
                  These parameters
                  will automatically
                  appear when this
                  event is triggered.
                </p>

              </div>
            )}

          </div>

          {/* Channels */}

          <div
            style={{
              marginBottom: "22px",
            }}
          >

            <label
              style={{
                display: "block",
                marginBottom: "10px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Channels
            </label>

            <div
              style={{
                display: "flex",
                gap: "25px",
              }}
            >

              <label
                style={{
                  display: "flex",
                  alignItems:
                    "center",
                  gap: "8px",
                  fontSize:
                    "14px",
                  cursor:
                    "pointer",
                }}
              >

                <input
                  type="checkbox"
                  checked={
                    emailEnabled
                  }
                  onChange={(e) =>
                    setEmailEnabled(
                      e.target
                        .checked
                    )
                  }
                />

                Email

              </label>

              <label
                style={{
                  display: "flex",
                  alignItems:
                    "center",
                  gap: "8px",
                  fontSize:
                    "14px",
                  cursor:
                    "pointer",
                }}
              >

                <input
                  type="checkbox"
                  checked={
                    telegramEnabled
                  }
                  onChange={(e) =>
                    setTelegramEnabled(
                      e.target
                        .checked
                    )
                  }
                />

                Telegram

              </label>

            </div>

          </div>

          {/* Error */}

          {registerError && (
            <div
              className="empty-message"
              style={{
                color: "#b91c1c",
                marginBottom:
                  "15px",
              }}
            >
              {registerError}
            </div>
          )}

          {/* Success */}

          {registerSuccess && (
            <div
              className="empty-message"
              style={{
                color: "#15803d",
                marginBottom:
                  "15px",
              }}
            >
              {registerSuccess}
            </div>
          )}

          {/* Register */}

          <button
            className="send-button"
            onClick={
              registerEvent
            }
            disabled={
              registerLoading
            }
            style={{
              width: "100%",
              justifyContent:
                "center",
              opacity:
                registerLoading
                  ? 0.6
                  : 1,
            }}
          >

            <Zap size={16} />

            {registerLoading
              ? "Registering..."
              : "Register Event"}

          </button>

        </section>
      )}

      {/* =================================================
          TRIGGER EVENT
      ================================================= */}

      {showTriggerForm && (
        <section className="panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                EVENT TRIGGER
              </p>

              <h3>
                Trigger Event
              </h3>

            </div>

          </div>

          {/* Event */}

          <div
            style={{
              marginBottom: "22px",
            }}
          >

            <label
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Event
            </label>

            <select
              value={triggerEvent}
              onChange={(e) =>
                handleTriggerEventChange(
                  e.target.value
                )
              }
              style={{
                width: "100%",
                boxSizing:
                  "border-box",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius:
                  "10px",
                fontSize:
                  "14px",
                background:
                  "#fff",
                outline:
                  "none",
              }}
            >

              <option value="">
                Select registered event
              </option>

              {events.map(
                (event) => (
                  <option
                    key={event.id}
                    value={
                      event.event
                    }
                  >
                    {event.event}
                  </option>
                )
              )}

            </select>

          </div>

          {/* Dynamic Parameters */}

          {triggerEvent && (
            <div
              style={{
                marginBottom:
                  "22px",
              }}
            >

              <label
                style={{
                  display:
                    "block",
                  marginBottom:
                    "12px",
                  fontSize:
                    "14px",
                  fontWeight:
                    600,
                }}
              >
                Event Parameters
              </label>

              {triggerParameters.length ===
              0 ? (
                <div className="empty-message">
                  This event has
                  no template
                  parameters.
                </div>
              ) : (
                <div
                  style={{
                    display:
                      "grid",
                    gap: "16px",
                  }}
                >

                  {triggerParameters.map(
                    (parameter) => (
                      <div
                        key={
                          parameter
                        }
                      >

                        <label
                          style={{
                            display:
                              "block",
                            marginBottom:
                              "7px",
                            fontSize:
                              "13px",
                            fontWeight:
                              600,
                          }}
                        >
                          {parameter}
                        </label>

                        <input
                          value={
                            triggerData[
                              parameter
                            ] || ""
                          }
                          onChange={(
                            e
                          ) =>
                            updateTriggerParameter(
                              parameter,
                              e.target
                                .value
                            )
                          }
                          placeholder={`Enter ${parameter}`}
                          style={{
                            width:
                              "100%",
                            boxSizing:
                              "border-box",
                            padding:
                              "12px 14px",
                            border:
                              "1px solid #d9dee7",
                            borderRadius:
                              "10px",
                            fontSize:
                              "14px",
                            outline:
                              "none",
                            background:
                              "#fff",
                          }}
                        />

                      </div>
                    )
                  )}

                </div>
              )}

            </div>
          )}

          {/* Recipients */}

          {triggerEvent && (
            <div
              style={{
                marginBottom:
                  "22px",
              }}
            >

              <label
                style={{
                  display:
                    "block",
                  marginBottom:
                    "12px",
                  fontSize:
                    "14px",
                  fontWeight:
                    600,
                }}
              >
                Recipients
              </label>

              <div
                style={{
                  display:
                    "grid",
                  gap: "16px",
                }}
              >

                <div>

                  <label
                    style={{
                      display:
                        "block",
                      marginBottom:
                        "7px",
                      fontSize:
                        "13px",
                      fontWeight:
                        600,
                    }}
                  >
                    Email
                  </label>

                  <input
                    type="email"
                    value={
                      triggerEmail
                    }
                    onChange={(
                      e
                    ) =>
                      setTriggerEmail(
                        e.target
                          .value
                      )
                    }
                    placeholder="customer@example.com"
                    style={{
                      width:
                        "100%",
                      boxSizing:
                        "border-box",
                      padding:
                        "12px 14px",
                      border:
                        "1px solid #d9dee7",
                      borderRadius:
                        "10px",
                      fontSize:
                        "14px",
                      outline:
                        "none",
                      background:
                        "#fff",
                    }}
                  />

                </div>

                <div>

                  <label
                    style={{
                      display:
                        "block",
                      marginBottom:
                        "7px",
                      fontSize:
                        "13px",
                      fontWeight:
                        600,
                    }}
                  >
                    Telegram Chat ID
                  </label>

                  <input
                    value={
                      triggerTelegramChatId
                    }
                    onChange={(
                      e
                    ) =>
                      setTriggerTelegramChatId(
                        e.target
                          .value
                      )
                    }
                    placeholder="123456789"
                    style={{
                      width:
                        "100%",
                      boxSizing:
                        "border-box",
                      padding:
                        "12px 14px",
                      border:
                        "1px solid #d9dee7",
                      borderRadius:
                        "10px",
                      fontSize:
                        "14px",
                      outline:
                        "none",
                      background:
                        "#fff",
                    }}
                  />

                </div>

              </div>

              <p
                style={{
                  marginTop:
                    "8px",
                  fontSize:
                    "12px",
                  color:
                    "#64748b",
                }}
              >
                At least one
                recipient is
                required.
              </p>

            </div>
          )}

          {triggerEvent && (
            <PostmanConsole
              endpoint="/v1/events/trigger"
              bodyObject={{
                event: triggerEvent.trim(),
                data: {
                  ...triggerData,
                  email: triggerEmail.trim(),
                  telegramChatId: triggerTelegramChatId.trim(),
                },
              }}
              sendLabel="Trigger Event"
              description="Send a registered event with its data and recipients."
              onResponseReceived={() => {
                onRefresh();
                onMessagesRefresh();
              }}
            />
          )}

        </section>
      )}

      {/* =================================================
          REGISTERED EVENTS
      ================================================= */}

      <section className="panel">

        <div className="panel-header">

          <div>

            <p className="panel-label">
              EVENT HISTORY
            </p>

            <h3>
              Registered Events
            </h3>

          </div>

          <span className="active-badge">
            {events.length}{" "}
            {events.length ===
            1
              ? "Event"
              : "Events"}
          </span>

        </div>

        {/* Search */}

        <div
          style={{
            marginBottom:
              "18px",
          }}
        >

          <div
            style={{
              position:
                "relative",
            }}
          >

            <Search
              size={17}
              style={{
                position:
                  "absolute",
                left: "12px",
                top: "50%",
                transform:
                  "translateY(-50%)",
                opacity: 0.5,
              }}
            />

            <input
              value={search}
              onChange={(e) =>
                setSearch(
                  e.target.value
                )
              }
              placeholder="Search events..."
              style={{
                width:
                  "100%",
                boxSizing:
                  "border-box",
                padding:
                  "11px 12px 11px 38px",
                border:
                  "1px solid #e5e7eb",
                borderRadius:
                  "10px",
                outline:
                  "none",
                fontSize:
                  "14px",
              }}
            />

          </div>

        </div>

        {/* Error */}

        {eventError && (
          <div className="empty-message">
            {eventError}
          </div>
        )}

        {/* Loading */}

        {loadingEvents && (
          <div className="empty-message">
            Loading events...
          </div>
        )}

        {/* Empty */}

        {!loadingEvents &&
          !eventError &&
          filteredEvents.length ===
            0 && (
            <div className="empty-message">
              No events found.
            </div>
          )}

        {/* Events */}

        {!loadingEvents &&
          !eventError &&
          filteredEvents.length >
            0 &&
          filteredEvents.map(
            (event) => {

              const parameters =
                extractTemplateParameters(
                  event.message
                );

              return (
                <div
                  key={event.id}
                  className="message-row"
                  onClick={() =>
                    onSelectEvent(
                      event
                    )
                  }
                  style={{
                    cursor:
                      "pointer",
                  }}
                >

                  <div className="message-icon">
                    <Zap size={18} />
                  </div>

                  <div className="message-content">

                    <strong>
                      {event.event}
                    </strong>

                    <span>
                      {event.message}
                    </span>

                  </div>

                  {/* Parameters */}

                  {parameters.length >
                    0 && (
                    <span className="provider-badge">
                      {parameters.length}{" "}
                      parameter
                      {parameters.length ===
                      1
                        ? ""
                        : "s"}
                    </span>
                  )}

                  {/* Channels */}

                  <span className="provider-badge">
                    {event.channels
                      .map(
                        (channel) =>
                          channel.channel
                      )
                      .join(", ")}
                  </span>

                  {/* Status */}

                  <div className="message-status">

                    <CheckCircle2
                      size={16}
                    />

                    {event.status}

                  </div>

                  {/* Date */}

                  <div className="message-time">

                    <Clock
                      size={14}
                    />

                    {new Date(
                      event.createdAt
                    ).toLocaleString()}

                  </div>

                </div>
              );
            }
          )}

      </section>

      {/* =================================================
          SELECTED EVENT
      ================================================= */}

      {selectedEvent && (
        <section className="panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                EVENT DETAILS
              </p>

              <h3>
                {selectedEvent.event}
              </h3>

            </div>

            <button
              className="documentation-button"
              onClick={() =>
                onSelectEvent(
                  null
                )
              }
            >
              <X size={16} />
              Close
            </button>

          </div>

          {/* Template */}

          <div
            style={{
              padding:
                "16px",
              border:
                "1px solid #e5e7eb",
              borderRadius:
                "10px",
              background:
                "#f8fafc",
              marginBottom:
                "18px",
            }}
          >

            <p
              className="panel-label"
              style={{
                marginBottom:
                  "8px",
              }}
            >
              MESSAGE TEMPLATE
            </p>

            <div
              style={{
                whiteSpace:
                  "pre-wrap",
                fontSize:
                  "14px",
                lineHeight:
                  "1.6",
              }}
            >
              {selectedEvent.message}
            </div>

          </div>

          {/* Channels */}

          <div
            style={{
              marginBottom:
                "22px",
            }}
          >

            <p
              className="panel-label"
              style={{
                marginBottom:
                  "8px",
              }}
            >
              CHANNELS
            </p>

            <div
              style={{
                display:
                  "flex",
                gap: "8px",
                flexWrap:
                  "wrap",
              }}
            >

              {selectedEvent.channels.map(
                (channel) => (
                  <span
                    key={
                      channel.channel
                    }
                    className="provider-badge"
                  >
                    {channel.channel}
                  </span>
                )
              )}

            </div>

          </div>

          {/* Triggered messages */}

          <div>

            <div className="panel-header">

              <div>

                <p className="panel-label">
                  MESSAGE HISTORY
                </p>

                <h3>
                  Triggered Messages
                </h3>

              </div>

              <span className="active-badge">
                {
                  selectedEvent
                    .messages
                    .length
                }{" "}
                Messages
              </span>

            </div>

            {selectedEvent.messages
              .length === 0 ? (
              <div className="empty-message">
                This event has
                not been triggered
                yet.
              </div>
            ) : (
              selectedEvent.messages.map(
                (message) => (
                  <div
                    className="message-row"
                    key={message.id}
                  >

                    <div className="message-icon">
                      <MessageSquare
                        size={18}
                      />
                    </div>

                    <div className="message-content">

                      <strong>
                        {
                          message
                            .channel
                        }
                      </strong>

                      <span>
                        To:{" "}
                        {
                          message
                            .recipient
                        }
                      </span>

                    </div>

                    <span className="provider-badge">
                      {
                        message
                          .provider ||
                        "-"
                      }
                    </span>

                    <div className="message-status">
                      {renderMessageStatusBadge(message.status)}
                    </div>

                    <div className="message-time">

                      <Clock
                        size={14}
                      />

                      {new Date(
                        message.createdAt
                      ).toLocaleString()}

                    </div>

                  </div>
                )
              )
            )}

          </div>

        </section>
      )}

    </div>
  );
}

// =========================================================
// MESSAGES PAGE
// =========================================================

function MessagesPage({
  messages,
  loadingMessages,
  messageError,
  onRefresh,
  selectedMessage,
  onSelectMessage,
}: {
  messages: Message[];
  loadingMessages: boolean;
  messageError: string;
  onRefresh: () => void;
  selectedMessage: Message | null;
  onSelectMessage: (
    message: Message | null
  ) => void;
}) {

  const [search, setSearch] =
    useState("");

  const [channelFilter, setChannelFilter] =
    useState("all");

  const [statusFilter, setStatusFilter] =
    useState("all");

  const [retryingId, setRetryingId] =
    useState<string | null>(null);

  const [retryingAll, setRetryingAll] =
    useState(false);

  const [actionNotice, setActionNotice] =
    useState("");

  const [actionError, setActionError] =
    useState("");

  const hasPendingOrRetrying = messages.some(
    (m) => m.status === "retrying" || m.status === "pending"
  );

  useEffect(() => {
    if (!hasPendingOrRetrying) return;
    const timer = window.setInterval(() => {
      onRefresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [hasPendingOrRetrying, onRefresh]);

  const handleResendMessage = async (messageId: string) => {
    setRetryingId(messageId);
    setActionNotice("");
    setActionError("");

    try {
      const response = await apiFetch(
        `/v1/messages/${encodeURIComponent(messageId)}/resend`,
        {
          method: "POST",
        }
      );
      const data = await response.json();

      if (data.message && selectedMessage?.id === messageId) {
        onSelectMessage(data.message);
      }

      if (!response.ok) {
        throw new Error(data.error || "Failed to resend message");
      }

      if (data.message?.status === "retrying") {
        setActionNotice(
          `Message still encountering network issues; scheduled next automatic retry.`
        );
      } else {
        setActionNotice("Message resent successfully.");
      }

      onRefresh();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to resend message"
      );
      onRefresh();
    } finally {
      setRetryingId(null);
    }
  };

  const handleRetryAllFailed = async () => {
    setRetryingAll(true);
    setActionNotice("");
    setActionError("");

    try {
      const response = await apiFetch("/v1/messages/retry-failed", {
        method: "POST",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to retry failed messages");
      }

      const deliveredCount = Array.isArray(data.results)
        ? data.results.filter(
            (r: { status: string }) =>
              r.status === "sent" || r.status === "delivered"
          ).length
        : 0;
      setActionNotice(
        `Processed ${data.retriedCount ?? 0} message(s): ${deliveredCount} delivered.`
      );
      onRefresh();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Failed to retry failed messages"
      );
    } finally {
      setRetryingAll(false);
    }
  };

  const retryableCount = messages.filter(
    (m) => m.status === "failed" || m.status === "retrying"
  ).length;

  const filteredMessages =
    messages.filter((message) => {

      const searchValue =
        search
          .toLowerCase()
          .trim();

      const matchesSearch =
        searchValue === "" ||
        message.message
          .toLowerCase()
          .includes(
            searchValue
          ) ||
        message.recipient
          .toLowerCase()
          .includes(
            searchValue
          ) ||
        (
          message.provider ||
          ""
        )
          .toLowerCase()
          .includes(
            searchValue
          );

      const matchesChannel =
        channelFilter ===
          "all" ||
        message.channel
          .toLowerCase() ===
          channelFilter
            .toLowerCase();

      const matchesStatus =
        statusFilter ===
          "all" ||
        message.status
          .toLowerCase() ===
          statusFilter
            .toLowerCase();

      return (
        matchesSearch &&
        matchesChannel &&
        matchesStatus
      );
    });

  return (
    <div className="dashboard">

      {/* Selected Message */}

      {selectedMessage && (
        <div className="message-detail-panel">

          <button
            className="back-button"
            onClick={() =>
              onSelectMessage(
                null
              )
            }
          >
            <ArrowLeft size={16} />
            Back to Messages
          </button>

          <h3>
            Message Details
          </h3>

          <div className="message-detail">

            <p>
              <strong>
                Recipient:
              </strong>{" "}
              {
                selectedMessage.recipient
              }
            </p>

            <p>
              <strong>
                Message:
              </strong>{" "}
              {
                selectedMessage.message
              }
            </p>

            <p>
              <strong>
                Status:
              </strong>{" "}
              {
                selectedMessage.status
              }
            </p>

            <p>
              <strong>
                Channel:
              </strong>{" "}
              {
                selectedMessage.channel
              }
            </p>

            <p>
              <strong>
                Provider:
              </strong>{" "}
              {
                selectedMessage.provider ||
                "-"
              }
            </p>

            <p>
              <strong>
                Created At:
              </strong>{" "}
              {new Date(
                selectedMessage.createdAt
              ).toLocaleString()}
            </p>

            {typeof selectedMessage.attempts === "number" && (
              <p>
                <strong>Attempts:</strong>{" "}
                {selectedMessage.attempts} / {selectedMessage.maxAttempts ?? 5}
              </p>
            )}

            {selectedMessage.nextRetryAt && (
              <p>
                <strong>Next Auto Retry:</strong>{" "}
                {new Date(selectedMessage.nextRetryAt).toLocaleString()}
              </p>
            )}

            {selectedMessage.deliveredAt && (
              <p>
                <strong>Delivered At:</strong>{" "}
                {new Date(selectedMessage.deliveredAt).toLocaleString()}
              </p>
            )}

            {selectedMessage.lastError && (
              <p style={{ color: "#dc2626" }}>
                <strong>Last Error:</strong>{" "}
                {selectedMessage.lastError}
              </p>
            )}

            {(selectedMessage.status === "failed" ||
              selectedMessage.status === "retrying" ||
              selectedMessage.status === "pending") && (
              <div style={{ marginTop: "14px" }}>
                <button
                  className="primary-button"
                  disabled={retryingId === selectedMessage.id}
                  onClick={() => void handleResendMessage(selectedMessage.id)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <RefreshCw size={15} />
                  {retryingId === selectedMessage.id
                    ? "Resending..."
                    : "Resend Now"}
                </button>
              </div>
            )}

          </div>

        </div>
      )}

      {/* Header */}

      <section className="welcome-section">

        <div>

          <p className="eyebrow">
            ACTIVITY
          </p>

          <h2>
            Messages
          </h2>

          <p className="welcome-text">
            View and manage all
            messages sent through
            OpenComm. Failed network/system deliveries auto-retry automatically.
          </p>

        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          {retryableCount > 0 && (
            <button
              className="primary-button"
              onClick={() => void handleRetryAllFailed()}
              disabled={retryingAll || loadingMessages}
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <RefreshCw size={15} />
              {retryingAll
                ? "Retrying..."
                : `Retry Failed (${retryableCount})`}
            </button>
          )}

          <button
            className="documentation-button"
            onClick={onRefresh}
            disabled={
              loadingMessages
            }
          >
            <RefreshCw
              size={16}
            />

            Refresh
          </button>
        </div>

      </section>

      {actionError && (
        <div className="webhook-alert webhook-alert-error" style={{ marginBottom: "16px" }}>
          <XCircle size={17} />
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div className="webhook-alert webhook-alert-success" style={{ marginBottom: "16px" }}>
          <CheckCircle2 size={17} />
          {actionNotice}
        </div>
      )}

      {/* Stats */}

      <section className="stats-grid">

        <StatCard
          title="Total Messages"
          value={
            messages.length.toString()
          }
          description="All messages"
          icon={
            <MessageSquare
              size={19}
            />
          }
        />

        <StatCard
          title="Delivered"
          value={messages
            .filter(
              (message) =>
                message.status ===
                "delivered"
            )
            .length.toString()}
          description="Successfully delivered"
          icon={
            <CheckCircle2
              size={19}
            />
          }
        />

        <StatCard
          title="Failed"
          value={messages
            .filter(
              (message) =>
                message.status ===
                "failed"
            )
            .length.toString()}
          description="Failed messages"
          icon={
            <XCircle size={19} />
          }
        />

        <StatCard
          title="Showing"
          value={
            filteredMessages.length.toString()
          }
          description="Matching filters"
          icon={
            <Filter size={19} />
          }
        />

      </section>

      {/* Message List */}

      <section className="panel messages-panel">

        <div className="panel-header">

          <div>

            <p className="panel-label">
              MESSAGE HISTORY
            </p>

            <h3>
              All Messages
            </h3>

          </div>

          <span className="active-badge">
            {messages.length}{" "}
            Messages
          </span>

        </div>

        {/* Filters */}

        <div
          style={{
            display: "flex",
            gap: "12px",
            marginBottom: "20px",
            flexWrap: "wrap",
          }}
        >

          <div
            style={{
              position: "relative",
              flex: 1,
              minWidth:
                "240px",
            }}
          >

            <Search
              size={17}
              style={{
                position:
                  "absolute",
                left: "12px",
                top: "50%",
                transform:
                  "translateY(-50%)",
                opacity: 0.55,
              }}
            />

            <input
              type="text"
              placeholder="Search messages, recipients..."
              value={search}
              onChange={(event) =>
                setSearch(
                  event.target.value
                )
              }
              style={{
                width: "100%",
                boxSizing:
                  "border-box",
                padding:
                  "11px 12px 11px 38px",
                border:
                  "1px solid #e5e7eb",
                borderRadius:
                  "10px",
                outline: "none",
                fontSize:
                  "14px",
              }}
            />

          </div>

          <select
            value={channelFilter}
            onChange={(event) =>
              setChannelFilter(
                event.target.value
              )
            }
            style={{
              padding:
                "11px 14px",
              border:
                "1px solid #e5e7eb",
              borderRadius:
                "10px",
              background:
                "#fff",
              fontSize:
                "14px",
            }}
          >

            <option value="all">
              All Channels
            </option>

            <option value="mock">
              Mock
            </option>

            <option value="email">
              Email
            </option>

            <option value="telegram">
              Telegram
            </option>

          </select>

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value
              )
            }
            style={{
              padding:
                "11px 14px",
              border:
                "1px solid #e5e7eb",
              borderRadius:
                "10px",
              background:
                "#fff",
              fontSize:
                "14px",
            }}
          >

            <option value="all">
              All Status
            </option>

            <option value="delivered">
              Delivered
            </option>

            <option value="sent">
              Sent
            </option>

            <option value="retrying">
              Retrying
            </option>

            <option value="failed">
              Failed
            </option>

          </select>

        </div>

        {loadingMessages && (
          <div className="empty-message">
            Loading messages...
          </div>
        )}

        {!loadingMessages &&
          messageError && (
            <div className="empty-message">
              {messageError}
            </div>
          )}

        {!loadingMessages &&
          !messageError &&
          messages.length === 0 && (
            <div className="empty-message">
              No messages yet.
            </div>
          )}

        {!loadingMessages &&
          !messageError &&
          messages.length > 0 &&
          filteredMessages.length ===
            0 && (
            <div className="empty-message">
              No messages match your
              filters.
            </div>
          )}

        {!loadingMessages &&
          !messageError &&
          filteredMessages.map(
            (message) => (
              <div
                className="message-row"
                key={message.id}
                onClick={() =>
                  onSelectMessage(
                    message
                  )
                }
                style={{
                  cursor:
                    "pointer",
                }}
              >

                <div className="message-icon">
                  <MessageSquare
                    size={18}
                  />
                </div>

                <div className="message-content">

                  <strong>
                    {message.message}
                  </strong>

                  <span>
                    To:{" "}
                    {message.recipient}
                    {message.status === "retrying" && message.nextRetryAt && (
                      <> · Retry {message.attempts ?? 1}/{message.maxAttempts ?? 5} at {new Date(message.nextRetryAt).toLocaleTimeString()}</>
                    )}
                    {message.status === "failed" && message.lastError && (
                      <> · {message.lastError}</>
                    )}
                  </span>

                </div>

                <span className="provider-badge">
                  {message.channel}
                </span>

                <span className="provider-badge">
                  {
                    message.provider ||
                    "-"
                  }
                </span>

                <div className="message-status">
                  {renderMessageStatusBadge(message.status)}
                </div>

                {(message.status === "failed" || message.status === "retrying") && (
                  <button
                    className="documentation-button"
                    disabled={retryingId === message.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleResendMessage(message.id);
                    }}
                    style={{
                      padding: "6px 10px",
                      fontSize: "12px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    <RefreshCw size={13} />
                    {retryingId === message.id ? "Sending..." : "Resend"}
                  </button>
                )}

                <div className="message-time">

                  <Clock
                    size={14}
                  />

                  {new Date(
                    message.createdAt
                  ).toLocaleString()}

                </div>

              </div>
            )
          )}

      </section>

    </div>
  );
}

// =========================================================
// DASHBOARD
// =========================================================

function Dashboard({
  projects,
  loadingProjects,
  messages,
  loadingMessages,
  otpCount,
  loadingOtpCount,
  otpCountError,
  messageError,
  onViewAll,
   onOpenProject,
}: {
  projects: Project[];
  loadingProjects: boolean;
  messages: Message[];
  loadingMessages: boolean;
  otpCount: number;
  loadingOtpCount: boolean;
  otpCountError: string;
  messageError: string;
  onViewAll: () => void;
  onOpenProject: () => void;
}) {

  const project =
    projects.length > 0
      ? projects[0]
      : null;

  const totalMessages =
    messages.length + otpCount;

  const deliveredMessages =
    messages.filter(
      (message) =>
        message.status ===
        "delivered"
    ).length;

  const failedMessages =
    messages.filter(
      (message) =>
        message.status ===
        "failed"
    ).length;

  const deliveryRate =
    messages.length > 0
      ? Math.round(
          (deliveredMessages /
            messages.length) *
            100
        )
      : 0;

  return (
    <div className="dashboard">

      <section className="welcome-section">

        <div>

          <p className="eyebrow">
            OVERVIEW
          </p>

          <h2>
            Welcome to OpenComm
          </h2>

          <p className="welcome-text">
            Your unified communication
            API platform.
          </p>

        </div>

        <button className="documentation-button">
          View Documentation
        </button>

      </section>

      {/* Stats */}

      <section className="stats-grid">

        <StatCard
          title="Total Messages"
          value={
            loadingMessages || loadingOtpCount
              ? "..."
              : totalMessages.toString()
          }
          description={
            otpCountError
              ? `Unable to load OTP count: ${otpCountError}`
              : "Messages and OTPs all time"
          }
          icon={
            <MessageSquare
              size={19}
            />
          }
        />

        <StatCard
          title="Delivered"
          value={
            loadingMessages
              ? "..."
              : deliveredMessages.toString()
          }
          description={`${deliveryRate}% message delivery rate`}
          icon={
            <CheckCircle2
              size={19}
            />
          }
        />

        <StatCard
          title="Failed"
          value={
            loadingMessages
              ? "..."
              : failedMessages.toString()
          }
          description={
            failedMessages === 0
              ? "No failed messages"
              : `${failedMessages} failed messages`
          }
          icon={
            <XCircle
              size={19}
            />
          }
        />

        <StatCard
          title="Projects"
          value={
            loadingProjects
              ? "..."
              : projects.length.toString()
          }
          description={
            projects.length ===
            1
              ? "Active project"
              : "Active projects"
          }
          icon={
            <FolderKanban
              size={19}
            />
          }
        />

      </section>

      {/* Project + Quick Start */}

      <section className="content-grid">

        <div className="panel project-panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                PROJECT
              </p>

              <h3>
                {loadingProjects
                  ? "Loading..."
                  : project
                    ? project.name
                    : "No projects"}
              </h3>

            </div>

            {project && (
              <span className="active-badge">
                Active
              </span>
            )}

          </div>

          <div className="project-details">

            <div className="detail">
              <span>
                Project ID
              </span>

              <strong>
                {project
                  ? `${project.id.substring(
                      0,
                      8
                    )}...`
                  : "-"}
              </strong>
            </div>

            <div className="detail">
              <span>
                Environment
              </span>

              <strong>
                Test
              </strong>
            </div>

            <div className="detail">
              <span>
                API Keys
              </span>

              <strong>
                1
              </strong>
            </div>

          </div>

         <button className="view-project" onClick={onOpenProject}>
  Open Project →
</button>

        </div>

        <div className="panel quick-panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                QUICK START
              </p>

              <h3>
                Send your first message
              </h3>

            </div>

            <div className="quick-icon">
              <Send size={18} />
            </div>

          </div>

          <p className="quick-description">
            Use your OpenComm API key
            to send a message through
            any configured provider.
          </p>

          <div className="code-box">

            <div className="code-line">

              <span className="code-method">
                POST
              </span>

              <span>
                /v1/messages
              </span>

            </div>

            <div className="code-line code-muted">
              Authorization:
              Bearer
              oc_test_••••••
            </div>

          </div>

          <button className="try-button">
            Try API →
          </button>

        </div>

      </section>

      {/* Recent Messages */}

      <section className="panel messages-panel">

        <div className="panel-header">

          <div>

            <p className="panel-label">
              ACTIVITY
            </p>

            <h3>
              Recent Messages
            </h3>

          </div>

          <button
            className="view-all"
            onClick={onViewAll}
          >
            View all →
          </button>

        </div>

        {loadingMessages && (
          <div className="empty-message">
            Loading messages...
          </div>
        )}

        {!loadingMessages &&
          messageError && (
            <div className="empty-message">
              {messageError}
            </div>
          )}

        {!loadingMessages &&
          !messageError &&
          messages.length ===
            0 && (
            <div className="empty-message">
              No messages yet.
            </div>
          )}

        {!loadingMessages &&
          !messageError &&
          messages
            .slice(0, 5)
            .map((message) => (
              <div
                className="message-row"
                key={message.id}
              >

                <div className="message-icon">
                  <MessageSquare
                    size={18}
                  />
                </div>

                <div className="message-content">

                  <strong>
                    {message.message}
                  </strong>

                  <span>
                    To:{" "}
                    {message.recipient}
                  </span>

                </div>

                <span className="provider-badge">
                  {
                    message.provider ||
                    "-"
                  }
                </span>

                <div className="message-status">
                  {renderMessageStatusBadge(message.status)}
                </div>

                <div className="message-time">

                  <Clock
                    size={14}
                  />

                  {new Date(
                    message.createdAt
                  ).toLocaleString()}

                </div>

              </div>
            ))}

      </section>

    </div>
  );
}

// =========================================================
// SANDBOX PAGE
// =========================================================

function SandboxPage() {

  const [channel, setChannel] =
    useState<
      "email" | "telegram"
    >("email");

  const [recipient, setRecipient] =
    useState("");

  const [message, setMessage] =
    useState(
      "This is a sandbox communication test."
    );

  const [simulation, setSimulation] =
    useState<SandboxSimulation>(
      "success"
    );

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [result, setResult] =
    useState<SandboxResult | null>(
      null
    );

  async function runSandbox() {

    setError("");
    setResult(null);

    if (!recipient.trim()) {
      setError(
        "Recipient is required."
      );
      return;
    }

    setLoading(true);

    try {

      const response =
        await apiFetch(
          "/v1/sandbox/test",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              channel,
              recipient:
                recipient.trim(),
              message,
              simulation,
            }),
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Sandbox request failed"
        );
      }

      setResult(data);

    } catch (error) {

      setError(
        error instanceof Error
          ? error.message
          : "Sandbox request failed"
      );

    } finally {

      setLoading(false);
    }
  }

  return (
    <div className="dashboard">

      <section className="welcome-section">

        <div>

          <p className="eyebrow">
            TEST ENVIRONMENT
          </p>

          <h2>
            Sandbox
          </h2>

          <p className="welcome-text">
            Simulate provider success,
            failure and timeout without
            sending a real communication.
          </p>

        </div>

      </section>

      <section className="panel">

        <div className="panel-header">

          <div>

            <p className="panel-label">
              COMMUNICATION DEBUGGER
            </p>

            <h3>
              Sandbox Test
            </h3>

          </div>

        </div>

        <div
          style={{
            display: "grid",
            gap: "18px",
          }}
        >

          <div>

            <label
              style={{
                display: "block",
                marginBottom: "7px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Channel
            </label>

            <select
              value={channel}
              onChange={(e) =>
                setChannel(
                  e.target.value as
                    | "email"
                    | "telegram"
                )
              }
              style={{
                width: "100%",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius:
                  "10px",
                background:
                  "#fff",
                fontSize:
                  "14px",
              }}
            >

              <option value="email">
                Email
              </option>

              <option value="telegram">
                Telegram
              </option>

            </select>

          </div>

          <div>

            <label
              style={{
                display: "block",
                marginBottom: "7px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Recipient
            </label>

            <input
              value={recipient}
              onChange={(e) =>
                setRecipient(
                  e.target.value
                )
              }
              placeholder={
                channel ===
                "email"
                  ? "customer@example.com"
                  : "123456789"
              }
              style={{
                width: "100%",
                boxSizing:
                  "border-box",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius:
                  "10px",
                fontSize:
                  "14px",
              }}
            />

          </div>

          <div>

            <label
              style={{
                display: "block",
                marginBottom: "7px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Message
            </label>

            <textarea
              value={message}
              onChange={(e) =>
                setMessage(
                  e.target.value
                )
              }
              rows={4}
              style={{
                width: "100%",
                boxSizing:
                  "border-box",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius:
                  "10px",
                fontSize:
                  "14px",
                resize:
                  "vertical",
              }}
            />

          </div>

          <div>

            <label
              style={{
                display: "block",
                marginBottom: "7px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Simulation
            </label>

            <select
              value={simulation}
              onChange={(e) =>
                setSimulation(
                  e.target.value as
                    SandboxSimulation
                )
              }
              style={{
                width: "100%",
                padding:
                  "12px 14px",
                border:
                  "1px solid #d9dee7",
                borderRadius:
                  "10px",
                background:
                  "#fff",
                fontSize:
                  "14px",
              }}
            >

              <option value="success">
                Success
              </option>

              <option value="failure">
                Provider Failure
              </option>

              <option value="timeout">
                Timeout
              </option>

            </select>

          </div>

          {error && (
            <div
              className="empty-message"
              style={{
                color: "#b91c1c",
              }}
            >
              {error}
            </div>
          )}

          <button
            className="send-button"
            onClick={runSandbox}
            disabled={loading}
            style={{
              width: "100%",
              justifyContent:
                "center",
            }}
          >

            <FlaskConical
              size={16}
            />

            {loading
              ? "Running..."
              : "Run Sandbox Test"}

          </button>

        </div>

      </section>

      {result && (
        <section className="panel">

          <div className="panel-header">

            <div>

              <p className="panel-label">
                SANDBOX RESULT
              </p>

              <h3>
                Communication Timeline
              </h3>

            </div>

            <span className="active-badge">
              {result.status}
            </span>

          </div>

          <div className="stats-grid">

            <StatCard
              title="Channel"
              value={
                result.channel
              }
              description="Selected channel"
              icon={
                <Radio size={19} />
              }
            />

            <StatCard
              title="Provider"
              value={
                result.provider
              }
              description="Selected provider"
              icon={
                <Send size={19} />
              }
            />

            <StatCard
              title="Attempts"
              value={String(
                result.attempts
              )}
              description="Provider attempts"
              icon={
                <RefreshCw
                  size={19}
                />
              }
            />

          </div>

          <div
            style={{
              marginTop: "20px",
              padding: "15px",
              background:
                "#f8fafc",
              borderRadius:
                "10px",
            }}
          >

            <strong>
              Routing Reason
            </strong>

            <p
              style={{
                marginTop: "6px",
              }}
            >
              {
                result.routingReason
              }
            </p>

          </div>

          <div
            style={{
              marginTop: "20px",
            }}
          >

            <p className="panel-label">
              ATTEMPT TIMELINE
            </p>

            {result.timeline.map(
              (item, index) => (
                <div
                  key={index}
                  className="message-row"
                >

                  <div className="message-icon">
                    <Clock
                      size={18}
                    />
                  </div>

                  <div className="message-content">

                    <strong>
                      Attempt{" "}
                      {
                        item.attempt
                      }
                    </strong>

                    <span>
                      {
                        item.message ||
                        item.status
                      }
                    </span>

                  </div>

                  <span className="provider-badge">
                    {item.status}
                  </span>

                </div>
              )
            )}

          </div>

        </section>
      )}

    </div>
  );
}

// =========================================================
// API KEYS PAGE
// =========================================================

function ApiKeysPage({
  apiKeys,
  loadingApiKeys,
  apiKeyError,
  onRefresh,
  showCreateApiKey,
  setShowCreateApiKey,
  newApiKeyName,
  setNewApiKeyName,
  creatingApiKey,
  createdApiKey,
  createApiKeyError,
  copySuccess,
  onCreate,
  onCopy,
  revokingApiKeyId,
  onRevoke,
}: {
  apiKeys: ApiKeyRecord[];
  loadingApiKeys: boolean;
  apiKeyError: string;
  onRefresh: () => void;
  showCreateApiKey: boolean;
  setShowCreateApiKey: (value: boolean) => void;
  newApiKeyName: string;
  setNewApiKeyName: (value: string) => void;
  creatingApiKey: boolean;
  createdApiKey: string;
  createApiKeyError: string;
  copySuccess: boolean;
  onCreate: () => void;
  onCopy: () => void;
  revokingApiKeyId: string;
  onRevoke: (id: string) => void;
}) {
  const activeCount = apiKeys.filter((key) => !key.revoked).length;
  const revokedCount = apiKeys.filter((key) => key.revoked).length;

  return (
    <div className="dashboard">
      <section className="welcome-section">
        <div>
          <p className="eyebrow">SECURITY</p>
          <h2>API Keys</h2>
          <p className="welcome-text">
            Create, manage and revoke keys used to authenticate with OpenComm.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            className="documentation-button"
            onClick={onRefresh}
            disabled={loadingApiKeys}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
          <button
            className="send-button"
            onClick={() => {
              setShowCreateApiKey(!showCreateApiKey);
            }}
          >
            <KeyRound size={16} />
            {showCreateApiKey ? "Close" : "Create API Key"}
          </button>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard
          title="TOTAL KEYS"
          value={String(apiKeys.length)}
          description="Keys created for this project"
          icon={<KeyRound size={19} />}
        />
        <StatCard
          title="ACTIVE"
          value={String(activeCount)}
          description="Currently accepted by the API"
          icon={<CheckCircle2 size={19} />}
        />
        <StatCard
          title="REVOKED"
          value={String(revokedCount)}
          description="No longer accepted"
          icon={<XCircle size={19} />}
        />
        <StatCard
          title="AUTHENTICATION"
          value="Bearer"
          description="Authorization header"
          icon={<ShieldCheck size={19} />}
        />
      </div>

      {showCreateApiKey && (
        <section className="panel api-key-create-panel">
          <div className="panel-header">
            <div>
              <p className="panel-label">NEW CREDENTIAL</p>
              <h3>Create API Key</h3>
            </div>
          </div>

          <p className="api-key-help">
            Give the key a name that identifies the application or service using
            it. The full key is displayed only when it is created.
          </p>

          <div className="api-key-create-row">
            <input
              className="api-key-input"
              value={newApiKeyName}
              onChange={(e) => setNewApiKeyName(e.target.value)}
              placeholder="e.g. Food Delivery Backend"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !creatingApiKey) {
                  onCreate();
                }
              }}
            />
            <button
              className="send-button"
              onClick={onCreate}
              disabled={creatingApiKey}
            >
              <KeyRound size={16} />
              {creatingApiKey ? "Creating..." : "Generate Key"}
            </button>
          </div>

          {createApiKeyError && (
            <div className="api-key-error">{createApiKeyError}</div>
          )}

          {createdApiKey && (
            <div className="api-key-created-box">
              <div>
                <p className="panel-label">API KEY CREATED</p>
                <strong>Copy this key now</strong>
                <p>
                  For security, OpenComm will not show the full key again after
                  you leave this screen.
                </p>
              </div>

              <div className="api-key-copy-row">
                <code>{createdApiKey}</code>
                <button className="documentation-button" onClick={onCopy}>
                  {copySuccess ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="panel api-keys-panel">
        <div className="panel-header">
          <div>
            <p className="panel-label">PROJECT CREDENTIALS</p>
            <h3>API Keys</h3>
          </div>
          <span className="active-badge">
            {activeCount} active
          </span>
        </div>

        {apiKeyError && (
          <div className="api-key-error api-key-list-error">
            {apiKeyError}
          </div>
        )}

        {loadingApiKeys ? (
          <div className="empty-message">Loading API keys...</div>
        ) : apiKeys.length === 0 ? (
          <div className="api-key-empty">
            <div className="placeholder-icon">
              <KeyRound size={25} />
            </div>
            <h3>No API keys yet</h3>
            <p>Create your first key to authenticate requests to OpenComm.</p>
            <button
              className="send-button"
              onClick={() => setShowCreateApiKey(true)}
            >
              <KeyRound size={16} />
              Create API Key
            </button>
          </div>
        ) : (
          <div className="api-key-list">
            {apiKeys.map((key) => (
              <div className="api-key-row" key={key.id}>
                <div className="api-key-icon">
                  <KeyRound size={18} />
                </div>

                <div className="api-key-details">
                  <strong>{key.name || "Unnamed API Key"}</strong>
                  <span>
                    Created {new Date(key.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="api-key-status-wrap">
                  <span
                    className={`api-key-status ${
                      key.revoked ? "revoked" : "active"
                    }`}
                  >
                    {key.revoked ? "Revoked" : "Active"}
                  </span>
                  {key.revoked && key.revokedAt && (
                    <small>
                      {new Date(key.revokedAt).toLocaleString()}
                    </small>
                  )}
                </div>

                {!key.revoked && (
                  <button
                    className="api-key-revoke-button"
                    onClick={() => onRevoke(key.id)}
                    disabled={revokingApiKeyId === key.id}
                  >
                    <XCircle size={15} />
                    {revokingApiKeyId === key.id ? "Revoking..." : "Revoke"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel api-key-security-panel">
        <div className="panel-header">
          <div>
            <p className="panel-label">AUTHENTICATION</p>
            <h3>Using an API Key</h3>
          </div>
        </div>

        <p className="api-key-help">
          Send your key as a Bearer token in the Authorization header when
          calling protected OpenComm endpoints.
        </p>

        <div className="code-box">
          <div className="code-line">
            <span className="code-method">Authorization:</span>
            Bearer oc_live_xxxxxxxxxxxxxxxxxxxxxxxx
          </div>
        </div>

        <p className="api-key-warning">
          Never expose live API keys in browser code, public repositories or
          client-side mobile applications. Keep them on your backend/server.
        </p>
      </section>
    </div>
  );
}

// =========================================================
// LOGS PAGE
// =========================================================

function LogsPage({
  logs,
  loadingLogs,
  logError,
  onRefresh,
}: {
  logs: LogRecord[];
  loadingLogs: boolean;
  logError: string;
  onRefresh: () => void;
}) {
  const [levelFilter, setLevelFilter] = useState("all");

  const visibleLogs =
    levelFilter === "all"
      ? logs
      : logs.filter((log) => log.level === levelFilter);

  return (
    <div className="dashboard">
      <section className="welcome-section">
        <div>
          <p className="eyebrow">ACTIVITY</p>
          <h2>Logs</h2>
          <p className="welcome-text">
            Review recent API activity and dashboard actions.
          </p>
        </div>

        <button
          className="documentation-button"
          onClick={onRefresh}
          disabled={loadingLogs}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </section>

      <section className="logs-panel">
        <div className="logs-panel-header">
          <div>
            <h3>Recent activity</h3>
            <p>{visibleLogs.length} log entries</p>
          </div>

          <label className="logs-filter">
            <span>Level</span>
            <select
              value={levelFilter}
              onChange={(event) => setLevelFilter(event.target.value)}
            >
              <option value="all">All levels</option>
              <option value="info">Info</option>
              <option value="warn">Warning</option>
              <option value="error">Error</option>
            </select>
          </label>
        </div>

        {logError && (
          <div className="logs-error" role="alert">
            {logError}
          </div>
        )}

        {loadingLogs ? (
          <div className="logs-empty">Loading logs...</div>
        ) : visibleLogs.length === 0 ? (
          <div className="logs-empty">
            {logs.length === 0
              ? "No logs yet. API activity will appear here."
              : "No logs match this level."}
          </div>
        ) : (
          <div className="logs-table-wrap">
            <table className="logs-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Level</th>
                  <th>Category</th>
                  <th>Action</th>
                  <th>Message</th>
                  <th>Request</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {visibleLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="logs-time">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td>
                      <span className={`log-level log-level-${log.level}`}>
                        {log.level}
                      </span>
                    </td>
                    <td>{log.category}</td>
                    <td>{log.action}</td>
                    <td className="logs-message">{log.message}</td>
                    <td className="logs-request">
                      {log.method && log.path
                        ? `${log.method} ${log.path}`
                        : "—"}
                      {log.statusCode != null && (
                        <span className="logs-status-code">
                          {log.statusCode}
                        </span>
                      )}
                    </td>
                    <td className="logs-details">
                      {log.metadata ? JSON.stringify(log.metadata) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// =========================================================
// PLACEHOLDER
// =========================================================

function PlaceholderPage({
  title,
}: {
  title: string;
}) {

  return (
    <div className="dashboard">

      <section className="placeholder-page">

        <div className="placeholder-icon">
          <FolderKanban
            size={28}
          />
        </div>

        <h2>
          {title}
        </h2>

        <p>
          This section will be connected
          to the OpenComm backend next.
        </p>

      </section>

    </div>
  );
}

// =========================================================
// STAT CARD
// =========================================================

function ProjectsPage({
  projects,
  selectedProject,
  onSelectProject,
  showCreateProject,
  setShowCreateProject,
  newProjectName,
  setNewProjectName,
  creatingProject,
  projectError,
  projectSuccess,
  createProject,
  refreshProjects,
}: {
  projects: Project[];
  selectedProject: Project | null;
  onSelectProject: (project: Project) => void;
  showCreateProject: boolean;
  setShowCreateProject: React.Dispatch<React.SetStateAction<boolean>>;
  newProjectName: string;
  setNewProjectName: React.Dispatch<React.SetStateAction<string>>;
  creatingProject: boolean;
  projectError: string;
  projectSuccess: string;
  createProject: () => Promise<void>;
  refreshProjects: () => Promise<void>;
}) {
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>
            Manage your OpenComm projects and communication environments.
          </p>
        </div>

        <div className="page-header-actions">
          <button
            className="secondary-button"
            onClick={refreshProjects}
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          <button
            className="primary-button"
            onClick={() => setShowCreateProject(true)}
          >
            <FolderKanban size={16} />
            New Project
          </button>
        </div>
      </div>

      {projectError && (
        <div className="project-alert project-alert-error">
          <XCircle size={18} />
          <span>{projectError}</span>
        </div>
      )}

      {projectSuccess && (
        <div className="project-alert project-alert-success">
          <CheckCircle2 size={18} />
          <span>{projectSuccess}</span>
        </div>
      )}

      {showCreateProject && (
        <div className="panel create-project-panel">
          <div className="panel-header">
            <div>
              <h2>Create Project</h2>
              <p>Create a new OpenComm communication project.</p>
            </div>

            <button
              className="icon-button"
              onClick={() => {
                setShowCreateProject(false);
                setNewProjectName("");
              }}
            >
              <X size={18} />
            </button>
          </div>

          <div className="form-group">
            <label>Project Name</label>

            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="e.g. Food Delivery App"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  createProject();
                }
              }}
            />
          </div>

          <div className="form-actions">
            <button
              className="secondary-button"
              onClick={() => {
                setShowCreateProject(false);
                setNewProjectName("");
              }}
            >
              Cancel
            </button>

            <button
              className="primary-button"
              onClick={createProject}
              disabled={creatingProject}
            >
              {creatingProject ? (
                <>
                  <RefreshCw size={16} className="spin" />
                  Creating...
                </>
              ) : (
                <>
                  <FolderKanban size={16} />
                  Create Project
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className="project-layout">
        <div className="panel projects-list-panel">
          <div className="panel-header">
            <div>
              <h2>Your Projects</h2>
              <p>{projects.length} project{projects.length !== 1 ? "s" : ""}</p>
            </div>
          </div>

          {projects.length === 0 ? (
            <div className="empty-projects">
              <FolderKanban size={42} />
              <h3>No projects yet</h3>
              <p>
                Create your first project to start using OpenComm.
              </p>

              <button
                className="primary-button"
                onClick={() => setShowCreateProject(true)}
              >
                <FolderKanban size={16} />
                Create Project
              </button>
            </div>
          ) : (
            <div className="projects-list">
              {projects.map((project) => {
                const isSelected =
                  selectedProject?.id === project.id;

                return (
                  <button
                    key={project.id}
                    className={`project-list-item ${
                      isSelected ? "selected" : ""
                    }`}
                    onClick={() => onSelectProject(project)}
                  >
                    <div className="project-icon">
                      <FolderKanban size={20} />
                    </div>

                    <div className="project-list-info">
                      <strong>{project.name}</strong>

                      <span>
                        Created{" "}
                        {new Date(
                          project.createdAt
                        ).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="project-status">
                      <span className="status-dot" />
                      Active
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel project-details-panel">
          {selectedProject ? (
            <>
              <div className="panel-header">
                <div>
                  <h2>{selectedProject.name}</h2>
                  <p>Project details</p>
                </div>

                <span className="project-active-badge">
                  <span className="status-dot" />
                  Active
                </span>
              </div>

              <div className="project-details">
                <div className="project-detail-card">
                  <span>Project Name</span>
                  <strong>{selectedProject.name}</strong>
                </div>

                <div className="project-detail-card">
                  <span>Project ID</span>
                  <strong className="monospace">
                    {selectedProject.id}
                  </strong>
                </div>

                <div className="project-detail-card">
                  <span>Created</span>
                  <strong>
                    {new Date(
                      selectedProject.createdAt
                    ).toLocaleString()}
                  </strong>
                </div>

                <div className="project-detail-card">
                  <span>Status</span>
                  <strong>Active</strong>
                </div>
              </div>

              <div className="project-info-box">
                <ShieldCheck size={20} />

                <div>
                  <strong>Project isolation</strong>
                  <p>
                    Messages, events, API keys and OTP records
                    created through this project are associated
                    with this project.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-project-details">
              <FolderKanban size={42} />
              <h3>Select a project</h3>
              <p>
                Select a project from the list to view its details.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ProvidersPage() {
  const providers = [
    {
      name: "Gmail SMTP",
      channel: "Email",
      description:
        "SMTP-based email provider used by OpenComm to send email messages and OTPs.",
      type: "Real Provider",
      status: "Connected",
      icon: Mail,
      capabilities: ["Email", "OTP", "Event Notifications"],
    },
    {
      name: "Telegram Bot API",
      channel: "Telegram",
      description:
        "Telegram Bot API integration used to deliver Telegram messages and OTPs.",
      type: "Real Provider",
      status: "Connected",
      icon: Send,
      capabilities: ["Telegram Messages", "OTP", "Event Notifications"],
    },
    {
      name: "OpenComm Mock Provider",
      channel: "Email / Telegram",
      description:
        "Internal mock provider used by the OpenComm Sandbox to simulate provider success, failure and timeout scenarios.",
      type: "Sandbox Provider",
      status: "Available",
      icon: FlaskConical,
      capabilities: ["Success", "Provider Failure", "Timeout", "Retry Testing"],
    },
  ];

  return (
    <div className="page-content">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <p className="eyebrow">COMMUNICATION PROVIDERS</p>

          <h1>Providers</h1>

          <p>
            Manage the communication providers used by OpenComm to deliver
            messages.
          </p>
        </div>
      </div>

      {/* Provider Architecture Info */}
      <div className="provider-info-panel">
        <div className="provider-info-icon">
          <Server size={22} />
        </div>

        <div>
          <strong>Provider-agnostic architecture</strong>

          <p>
            OpenComm separates the communication engine from individual
            providers. Each provider acts as an adapter for its communication
            channel, allowing providers to be replaced or added without
            changing the core API.
          </p>
        </div>
      </div>

      {/* Provider Cards */}
      <div className="providers-grid">
        {providers.map((provider) => {
          const ProviderIcon = provider.icon;

          return (
            <div className="provider-card" key={provider.name}>
              {/* Card Header */}
              <div className="provider-card-header">
                <div className="provider-icon">
                  <ProviderIcon size={22} />
                </div>

                <div className="provider-status">
                  <span className="status-dot" />
                  {provider.status}
                </div>
              </div>

              {/* Provider Information */}
              <div className="provider-card-content">
                <div className="provider-title-row">
                  <div>
                    <h2>{provider.name}</h2>

                    <span className="provider-channel">
                      {provider.channel}
                    </span>
                  </div>
                </div>

                <p className="provider-description">
                  {provider.description}
                </p>

                {/* Type */}
                <div className="provider-detail-row">
                  <span>Provider Type</span>

                  <strong>{provider.type}</strong>
                </div>

                {/* Capabilities */}
                <div className="provider-capabilities">
                  <span className="provider-section-label">
                    Supported Capabilities
                  </span>

                  <div className="provider-tags">
                    {provider.capabilities.map((capability) => (
                      <span
                        className="provider-tag"
                        key={capability}
                      >
                        {capability}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Security Information */}
      <div className="provider-security-panel">
        <div className="provider-security-icon">
          <ShieldCheck size={21} />
        </div>

        <div>
          <strong>Provider credentials are protected</strong>

          <p>
            Provider credentials and API secrets are kept outside the
            dashboard interface. OpenComm does not expose provider secrets in
            message logs, API responses or the provider management UI.
          </p>
        </div>
      </div>
    </div>
  );
}

// =========================================================
// OTP PAGE
// =========================================================

function OtpPage({
  onOtpCountRefresh,
}: {
  onOtpCountRefresh: () => void;
}) {
  const [channel, setChannel] = useState<"email" | "telegram">("email");
  const [recipient, setRecipient] = useState("");
  const [otpId, setOtpId] = useState("");
  const [otp, setOtp] = useState("");

  const [sendError, setSendError] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [sendSuccess, setSendSuccess] = useState("");
  const [verifySuccess, setVerifySuccess] = useState("");

  return (
    <div className="dashboard">
      <section className="welcome-section">
        <div>
          <p className="eyebrow">AUTHENTICATION</p>
          <h2>OTP Verification</h2>
          <p className="welcome-text">
            Send and verify one-time passwords through your configured communication channels.
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-label">SEND OTP</p>
            <h3>Generate Verification Code</h3>
          </div>
        </div>

        <div style={{ display: "grid", gap: "18px" }}>
          <div>
            <label style={{ display: "block", marginBottom: "7px", fontSize: "14px", fontWeight: 600 }}>
              Channel
            </label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as "email" | "telegram")}
              style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", border: "1px solid #d9dee7", borderRadius: "10px", background: "#fff", fontSize: "14px" }}
            >
              <option value="email">Email</option>
              <option value="telegram">Telegram</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", marginBottom: "7px", fontSize: "14px", fontWeight: 600 }}>
              {channel === "email" ? "Email Address" : "Telegram Chat ID"}
            </label>
            <input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={channel === "email" ? "customer@example.com" : "123456789"}
              style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", border: "1px solid #d9dee7", borderRadius: "10px", fontSize: "14px" }}
            />
          </div>

          {sendError && <div className="empty-message" style={{ color: "#b91c1c" }}>{sendError}</div>}
          {sendSuccess && <div className="empty-message" style={{ color: "#15803d" }}>{sendSuccess}</div>}

          <PostmanConsole
            endpoint="/v1/otp/send"
            bodyObject={{
              channel,
              recipient: recipient.trim(),
              length: 5,
              expiryMinutes: 5,
              maxAttempts: 3,
            }}
            sendLabel="Send OTP"
            description="Create and send an OTP through the selected channel."
            onResponseReceived={(response) => {
              onOtpCountRefresh();
              if (response.status >= 200 && response.status < 300) {
                if (
                  response.body &&
                  typeof response.body === "object" &&
                  "id" in response.body &&
                  typeof response.body.id === "string"
                ) {
                  setOtpId(response.body.id);
                }
                setOtp("");
                setSendError("");
                setSendSuccess("OTP sent successfully. Enter the OTP below to verify.");
                setVerifyError("");
                setVerifySuccess("");
              } else {
                const error =
                  response.body &&
                  typeof response.body === "object" &&
                  "error" in response.body &&
                  typeof response.body.error === "string"
                    ? response.body.error
                    : "Failed to send OTP";
                setSendError(error);
                setSendSuccess("");
              }
            }}
          />
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-label">VERIFY OTP</p>
            <h3>Verify One-Time Password</h3>
          </div>
        </div>

        <div style={{ display: "grid", gap: "18px" }}>
          <div>
            <label style={{ display: "block", marginBottom: "7px", fontSize: "14px", fontWeight: 600 }}>
              OTP
            </label>
            <input
              value={otp}
              onChange={(e) => {
  const value = e.target.value.replace(/\D/g, "").slice(0, 5);
  
  setOtp(value);
}}
              placeholder="Enter 5-digit OTP"
              maxLength={5}
              inputMode="numeric"
              style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", border: "1px solid #d9dee7", borderRadius: "10px", fontSize: "14px", letterSpacing: "4px" }}
            />
          </div>

          {otpId && (
            <div style={{ padding: "12px 14px", background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: "10px", fontSize: "13px" }}>
              OTP request created successfully.
            </div>
          )}

          {verifyError && <div className="empty-message" style={{ color: "#b91c1c" }}>{verifyError}</div>}
          {verifySuccess && <div className="empty-message" style={{ color: "#15803d" }}>{verifySuccess}</div>}

          <PostmanConsole
            endpoint="/v1/otp/verify"
            bodyObject={{
              otpId,
              otp: otp.trim(),
            }}
            sendLabel="Verify OTP"
            description="Verify a code using its OTP ID and submitted value."
            onResponseReceived={(response) => {
              if (response.status >= 200 && response.status < 300) {
                setVerifyError("");
                setVerifySuccess("OTP verified successfully.");
              } else {
                const error =
                  response.body &&
                  typeof response.body === "object" &&
                  "error" in response.body &&
                  typeof response.body.error === "string"
                    ? response.body.error
                    : "OTP verification failed";
                setVerifyError(error);
                setVerifySuccess("");
              }
            }}
          />
        </div>
      </section>
    </div>
  );
}

// =========================================================
// STAT CARD
// =========================================================

function StatCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: string;
  description: string;
  icon: React.ReactNode;
}) {

  return (
    <div className="stat-card">

      <div className="stat-top">

        <span className="stat-title">
          {title}
        </span>

        <div className="stat-icon">
          {icon}
        </div>

      </div>

      <div className="stat-value">
        {value}
      </div>

      <div className="stat-description">
        {description}
      </div>

    </div>
  );
}


export default App;
