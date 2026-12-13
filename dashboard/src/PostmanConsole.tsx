import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Play, Terminal } from "lucide-react";
import { API_URL, apiFetch } from "./api";
import "./PostmanConsole.css";

export type PostmanResponseState = {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  body: unknown;
};

type PostmanConsoleProps = {
  method?: "POST" | "GET";
  endpoint: string;
  bodyObject: Record<string, unknown>;
  onBodyParsed?: (parsed: Record<string, unknown>) => void;
  sendLabel?: string;
  description?: string;
  externalResponse?: PostmanResponseState | null;
  onResponseReceived?: (response: PostmanResponseState) => void;
};

export default function PostmanConsole({
  method = "POST",
  endpoint,
  bodyObject,
  onBodyParsed,
  sendLabel = "Send",
  description,
  externalResponse,
  onResponseReceived,
}: PostmanConsoleProps) {
  const [activeTab, setActiveTab] = useState<"body" | "auth" | "headers" | "curl">(
    "body"
  );
  const [rawBody, setRawBody] = useState(() =>
    JSON.stringify(bodyObject, null, 2)
  );
  const [jsonError, setJsonError] = useState("");
  const [bearerToken, setBearerToken] = useState("");
  const [sending, setSending] = useState(false);
  const [responseState, setResponseState] = useState<PostmanResponseState | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const serializedBody = JSON.stringify(bodyObject, null, 2);

  // Sync incoming form updates into the raw JSON editor unless invalid JSON is mid-edit.
  useEffect(() => {
    setRawBody(serializedBody);
    setJsonError("");
  }, [serializedBody]);

  // Sync external response if caller triggered via its own form button.
  useEffect(() => {
    if (externalResponse) {
      setResponseState(externalResponse);
    }
  }, [externalResponse]);

  const fullUrl = `${API_URL}${endpoint}`;
  const displayBearer = bearerToken.trim() || "<YOUR_OPENCOMM_API_KEY>";

  const curlCommand = [
    `curl -X ${method} "${fullUrl}" \\`,
    `  -H "Authorization: Bearer ${displayBearer}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${rawBody.replace(/'/g, "'\\''")}'`,
  ].join("\n");

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const handleRawBodyChange = (value: string) => {
    setRawBody(value);
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setJsonError("Request body must be a JSON object.");
        return;
      }
      setJsonError("");
      onBodyParsed?.(parsed as Record<string, unknown>);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON");
    }
  };

  const formatJson = () => {
    try {
      const parsed = JSON.parse(rawBody);
      setRawBody(JSON.stringify(parsed, null, 2));
      setJsonError("");
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON");
    }
  };

  const sendRequest = async () => {
    let payloadToSend = rawBody;
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setJsonError("Request body must be a JSON object.");
        setActiveTab("body");
        return;
      }
      payloadToSend = JSON.stringify(parsed);
      setJsonError("");
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON body");
      setActiveTab("body");
      return;
    }

    setSending(true);
    const startedAt = performance.now();

    try {
      const trimmedToken = bearerToken.trim();
      const response = trimmedToken
        ? await fetch(fullUrl, {
            method,
            credentials: "omit",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${trimmedToken}`,
            },
            ...(method !== "GET" ? { body: payloadToSend } : {}),
          })
        : await apiFetch(endpoint, {
            method,
            headers: {
              "Content-Type": "application/json",
            },
            ...(method !== "GET" ? { body: payloadToSend } : {}),
          });

      const text = await response.text();
      const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
      let parsedBody: unknown = text;
      try {
        parsedBody = text ? JSON.parse(text) : {};
      } catch {
        parsedBody = text;
      }

      const nextResponse: PostmanResponseState = {
        status: response.status,
        statusText: response.statusText || (response.ok ? "OK" : "Error"),
        durationMs,
        sizeBytes: new Blob([text]).size,
        body: parsedBody,
      };
      setResponseState(nextResponse);
      onResponseReceived?.(nextResponse);
    } catch (error) {
      const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
      const errResponse: PostmanResponseState = {
        status: 0,
        statusText: "Network Error",
        durationMs,
        sizeBytes: 0,
        body: {
          error:
            error instanceof Error
              ? error.message
              : "Failed to reach API endpoint",
        },
      };
      setResponseState(errResponse);
      onResponseReceived?.(errResponse);
    } finally {
      setSending(false);
    }
  };

  const isSuccessStatus =
    responseState !== null &&
    responseState.status >= 200 &&
    responseState.status < 300;

  return (
    <div className="pm-container">
      {/* URL + Method + Send Bar */}
      <div className="pm-url-bar">
        <span
          className={`pm-method-badge ${
            method === "GET" ? "pm-method-get" : "pm-method-post"
          }`}
        >
          {method}
        </span>

        <div className="pm-url-input-wrap" title={fullUrl}>
          <span className="pm-url-text">{fullUrl}</span>
          <button
            type="button"
            className="pm-copy-inline"
            onClick={() => copyText("url", fullUrl)}
            title="Copy endpoint URL"
          >
            {copiedKey === "url" ? (
              <Check size={14} color="#15803d" />
            ) : (
              <Copy size={14} />
            )}
          </button>
        </div>

        <button
          type="button"
          className="documentation-button"
          onClick={() => copyText("curl-top", curlCommand)}
          style={{ padding: "8px 12px", fontSize: "12px" }}
        >
          {copiedKey === "curl-top" ? <Check size={14} /> : <Terminal size={14} />}
          {copiedKey === "curl-top" ? "Copied cURL" : "Copy cURL"}
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={() => void sendRequest()}
          disabled={sending}
          style={{
            padding: "8px 16px",
            fontSize: "12px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Play size={13} />
          {sending ? "Sending..." : sendLabel}
        </button>
      </div>

      {/* Postman Request Tabs */}
      <div className="pm-tabs-header">
        <div className="pm-tabs-list">
          <button
            type="button"
            className={`pm-tab-btn ${activeTab === "body" ? "active" : ""}`}
            onClick={() => setActiveTab("body")}
          >
            Body <span className="pm-tab-pill">JSON</span>
          </button>

          <button
            type="button"
            className={`pm-tab-btn ${activeTab === "auth" ? "active" : ""}`}
            onClick={() => setActiveTab("auth")}
          >
            <KeyRound size={13} />
            Authorization
            <span className="pm-tab-pill">
              {bearerToken.trim() ? "Bearer" : "Session / Bearer"}
            </span>
          </button>

          <button
            type="button"
            className={`pm-tab-btn ${activeTab === "headers" ? "active" : ""}`}
            onClick={() => setActiveTab("headers")}
          >
            Headers <span className="pm-tab-pill">2</span>
          </button>

          <button
            type="button"
            className={`pm-tab-btn ${activeTab === "curl" ? "active" : ""}`}
            onClick={() => setActiveTab("curl")}
          >
            cURL
          </button>
        </div>

        {description && (
          <span style={{ fontSize: "11px", color: "#8a93a3" }}>{description}</span>
        )}
      </div>

      {/* Tab Body */}
      <div className="pm-tab-body">
        {activeTab === "body" && (
          <div>
            <div className="pm-json-toolbar">
              <span className="pm-json-label">raw · application/json</span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="documentation-button"
                  onClick={formatJson}
                  style={{ padding: "4px 9px", fontSize: "11px" }}
                >
                  Beautify JSON
                </button>
                <button
                  type="button"
                  className="documentation-button"
                  onClick={() => copyText("body", rawBody)}
                  style={{ padding: "4px 9px", fontSize: "11px" }}
                >
                  {copiedKey === "body" ? "Copied!" : "Copy JSON"}
                </button>
              </div>
            </div>

            <textarea
              className="pm-json-editor"
              value={rawBody}
              onChange={(e) => handleRawBodyChange(e.target.value)}
              spellCheck={false}
            />

            {jsonError && <div className="pm-json-error">{jsonError}</div>}
          </div>
        )}

        {activeTab === "auth" && (
          <div className="pm-auth-box">
            <div className="pm-auth-row">
              <span className="pm-auth-label">Auth Type</span>
              <span style={{ fontSize: "13px", fontWeight: 600, color: "#172033" }}>
                Bearer Token
              </span>
            </div>

            <div className="pm-auth-row">
              <label className="pm-auth-label" htmlFor={`pm-token-${endpoint}`}>
                Project API key (optional)
              </label>
              <input
                id={`pm-token-${endpoint}`}
              type="password"
              autoComplete="off"
                className="pm-auth-input"
                value={bearerToken}
                onChange={(e) => setBearerToken(e.target.value)}
                placeholder="oc_live_... (leave blank to use active dashboard session)"
              />
            </div>

            <div className="pm-auth-hint">
              <strong>How external apps authenticate:</strong> Pass your project API key
              from <em>API Keys</em> in the header as{" "}
              <code>Authorization: Bearer &lt;YOUR_API_KEY&gt;</code>. Leave the input
              blank here to send with your current dashboard session cookie, or paste a
              real API key above to test Bearer Token authentication directly.
            </div>
          </div>
        )}

        {activeTab === "headers" && (
          <table className="pm-headers-table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Value</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>{bearerToken.trim() ? "Authorization" : "Cookie"}</code>
                </td>
                <td>
                  <code>
                    {bearerToken.trim()
                      ? `Bearer ${bearerToken.trim()}`
                      : "opencomm_session (dashboard)"}
                  </code>
                </td>
                <td>
                  {bearerToken.trim()
                    ? "Authenticates your OpenComm project with a Bearer API key"
                    : "Dashboard session is included automatically"}
                </td>
              </tr>
              <tr>
                <td>
                  <code>Content-Type</code>
                </td>
                <td>
                  <code>application/json</code>
                </td>
                <td>JSON request payload format</td>
              </tr>
            </tbody>
          </table>
        )}

        {activeTab === "curl" && (
          <div>
            <div className="pm-json-toolbar">
              <span className="pm-json-label">Ready-to-run cURL snippet</span>
              <button
                type="button"
                className="documentation-button"
                onClick={() => copyText("curl-tab", curlCommand)}
                style={{ padding: "4px 9px", fontSize: "11px" }}
              >
                {copiedKey === "curl-tab" ? "Copied!" : "Copy cURL"}
              </button>
            </div>
            <pre className="pm-response-pre">{curlCommand}</pre>
          </div>
        )}
      </div>

      {/* Response Panel */}
      {responseState && (
        <div className="pm-response-section">
          <div className="pm-response-meta">
            <div className="pm-response-pills">
              <strong style={{ fontSize: "12px", color: "#172033" }}>
                Response
              </strong>
              <span
                className={`pm-status-pill ${
                  isSuccessStatus ? "pm-status-ok" : "pm-status-err"
                }`}
              >
                {responseState.status > 0
                  ? `${responseState.status} ${responseState.statusText}`
                  : responseState.statusText}
              </span>
              <span className="pm-meta-item">
                Time: {responseState.durationMs} ms
              </span>
              <span className="pm-meta-item">
                Size: {responseState.sizeBytes} B
              </span>
            </div>

            <button
              type="button"
              className="documentation-button"
              onClick={() =>
                copyText(
                  "resp",
                  typeof responseState.body === "string"
                    ? responseState.body
                    : JSON.stringify(responseState.body, null, 2)
                )
              }
              style={{ padding: "4px 9px", fontSize: "11px" }}
            >
              {copiedKey === "resp" ? "Copied!" : "Copy Response"}
            </button>
          </div>

          <pre className="pm-response-pre">
            {typeof responseState.body === "string"
              ? responseState.body
              : JSON.stringify(responseState.body, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
