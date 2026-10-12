
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  Clock,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import { apiFetch } from "./api";

import "./App.css";

const WEBHOOK_EVENTS = [
  "message.created",
  "message.sent",
  "message.delivered",
  "message.failed",
  "otp.created",
  "otp.sent",
  "otp.failed",
  "otp.failed_verification",
  "otp.verified",
];

type WebhookRecord = {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt?: string;
};

type Delivery = {
  id: string;
  event: string;
  status: string;
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  createdAt: string;
  deliveredAt: string | null;
  payload?: unknown;
};

type RegisteredEvent = {
  event: string;
};

export default function WebhooksPage() {
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [registeredEvents, setRegisteredEvents] = useState<string[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [subscriptionEvents, setSubscriptionEvents] = useState<string[]>([]);
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    "message.created",
    "message.sent",
    "message.delivered",
    "message.failed",
    "otp.created",
    "otp.sent",
    "otp.verified",
  ]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createdSecret, setCreatedSecret] = useState("");

  const selectedWebhook = webhooks.find(
    (webhook) => webhook.id === selectedId
  );
  const webhookEventOptions = [
    ...new Set([...WEBHOOK_EVENTS, ...registeredEvents]),
  ];

  const request = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const response = await apiFetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...init.headers,
        },
      });

      const text = await response.text();
      let data: any = {};

      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { error: text };
      }

      if (!response.ok) {
        throw new Error(
          data.error || `Request failed (${response.status})`
        );
      }

      return data;
    },
    []
  );

  const loadWebhooks = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await request("/v1/webhooks");
      const list: WebhookRecord[] = Array.isArray(data)
        ? data
        : data.webhooks || [];

      setWebhooks(list);

      setSelectedId((current) => {
        if (list.some((item) => item.id === current)) {
          return current;
        }
        return list[0]?.id || "";
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load webhooks."
      );
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadRegisteredEvents = useCallback(async () => {
    try {
      const data = await request("/v1/events");
      const list: RegisteredEvent[] = Array.isArray(data)
        ? data
        : data.events || [];

      setRegisteredEvents(
        list
          .map(({ event }) => event)
          .filter((event) => typeof event === "string" && event.length > 0)
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load registered events."
      );
    }
  }, [request]);

  const loadDeliveries = useCallback(async () => {
    if (!selectedId) {
      setDeliveries([]);
      return;
    }

    try {
      const data = await request(
        `/v1/webhooks/${encodeURIComponent(selectedId)}/deliveries`
      );

      setDeliveries(
        Array.isArray(data) ? data : data.deliveries || []
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load delivery history."
      );
    }
  }, [request, selectedId]);

  useEffect(() => {
    void loadWebhooks();
  }, [loadWebhooks]);

  useEffect(() => {
    void loadRegisteredEvents();
  }, [loadRegisteredEvents]);

  useEffect(() => {
    void loadDeliveries();
  }, [loadDeliveries]);

  useEffect(() => {
    setSubscriptionEvents(selectedWebhook?.events ?? []);
  }, [selectedWebhook?.id, selectedWebhook?.events]);

  async function createWebhook(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setCreatedSecret("");

    if (!url.trim() || selectedEvents.length === 0) {
      setError("Enter a URL and select at least one event.");
      return;
    }

    setSaving(true);

    try {
      const created = await request("/v1/webhooks", {
        method: "POST",
        body: JSON.stringify({
          url: url.trim(),
          events: selectedEvents,
        }),
      });

      setCreatedSecret(created.secret || "");
      setNotice("Webhook created successfully.");
      setUrl("");

      await loadWebhooks();

      if (created.id) {
        setSelectedId(created.id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create webhook."
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebhook(webhook: WebhookRecord) {
    setError("");
    setNotice("");

    try {
      await request(
        `/v1/webhooks/${encodeURIComponent(webhook.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ enabled: !webhook.enabled }),
        }
      );

      setNotice(
        `Webhook ${webhook.enabled ? "disabled" : "enabled"}.`
      );

      await loadWebhooks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update webhook."
      );
    }
  }

  async function saveSubscriptions() {
    if (!selectedWebhook || subscriptionEvents.length === 0) {
      setError("Select at least one event.");
      return;
    }

    setError("");
    setNotice("");

    try {
      await request(
        `/v1/webhooks/${encodeURIComponent(selectedWebhook.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ events: subscriptionEvents }),
        }
      );

      setNotice("Webhook subscriptions updated.");
      await loadWebhooks();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update webhook subscriptions."
      );
    }
  }

  async function deleteWebhook(webhook: WebhookRecord) {
    if (
      !window.confirm(
        `Delete webhook ${webhook.url}? Its delivery history may also be deleted.`
      )
    ) {
      return;
    }

    setError("");
    setNotice("");

    try {
      await request(
        `/v1/webhooks/${encodeURIComponent(webhook.id)}`,
        { method: "DELETE" }
      );

      setNotice("Webhook deleted.");
      setCreatedSecret("");
      await loadWebhooks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete webhook."
      );
    }
  }

  async function testWebhook() {
    if (!selectedId) return;

    setError("");
    setNotice("");

    try {
      await request(
        `/v1/webhooks/${encodeURIComponent(selectedId)}/test`,
        { method: "POST", body: JSON.stringify({}) }
      );

      setNotice("Test event request completed. Refresh delivery history.");
      await loadDeliveries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Test webhook failed."
      );
    }
  }

  function toggleEvent(event: string) {
    setSelectedEvents((current) =>
      current.includes(event)
        ? current.filter((item) => item !== event)
        : [...current, event]
    );
  }

  const statusIcon = (status: string) => {
    if (status === "delivered") {
      return <CheckCircle2 size={16} />;
    }
    if (status === "failed") {
      return <XCircle size={16} />;
    }
    return <Clock size={16} />;
  };

  return (
    <div className="dashboard">
      <section className="welcome-section">
        <div>
          <p className="eyebrow">DEVELOPER TOOLS</p>
          <h2>Webhooks</h2>
          <p className="welcome-text">
            Subscribe to message, OTP, and registered event notifications; inspect delivery attempts.
          </p>
        </div>

        <button
          className="documentation-button"
          onClick={() => {
            void loadWebhooks();
            void loadRegisteredEvents();
            void loadDeliveries();
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </section>

      {error && (
        <div className="webhook-alert webhook-alert-error">
          <CircleAlert size={17} />
          {error}
        </div>
      )}

      {notice && (
        <div className="webhook-alert webhook-alert-success">
          <CheckCircle2 size={17} />
          {notice}
        </div>
      )}

      {createdSecret && (
        <section className="panel webhook-secret">
          <h3>Webhook signing secret</h3>
          <p>
            Copy this secret now and store it securely. It will not be
            displayed again.
          </p>
          <code>{createdSecret}</code>
          <button
            className="documentation-button"
            onClick={() => {
              void navigator.clipboard.writeText(createdSecret);
              setNotice("Signing secret copied.");
            }}
          >
            Copy secret
          </button>
        </section>
      )}

      <div className="webhook-layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-label">ENDPOINTS</p>
              <h3>Your webhooks</h3>
            </div>
            <Webhook size={20} />
          </div>

          {loading ? (
            <p className="welcome-text">Loading webhooks...</p>
          ) : webhooks.length === 0 ? (
            <p className="empty-message">
              No webhooks yet. Create one using the form.
            </p>
          ) : (
            <div className="webhook-list">
              {webhooks.map((webhook) => (
                <button
                  type="button"
                  key={webhook.id}
                  className={`webhook-item ${
                    selectedId === webhook.id ? "selected" : ""
                  }`}
                  onClick={() => setSelectedId(webhook.id)}
                >
                  <span className="webhook-item-top">
                    <strong>{webhook.url}</strong>
                    <span
                      className={
                        webhook.enabled
                          ? "webhook-pill enabled"
                          : "webhook-pill disabled"
                      }
                    >
                      {webhook.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </span>
                  <span className="welcome-text">
                    {webhook.events.length} subscribed events
                  </span>
                </button>
              ))}
            </div>
          )}

          {selectedWebhook && (
            <div className="webhook-actions">
              <button
                className="documentation-button"
                onClick={() => void toggleWebhook(selectedWebhook)}
              >
                {selectedWebhook.enabled ? "Disable" : "Enable"}
              </button>
              <button
                className="documentation-button"
                onClick={() => void testWebhook()}
              >
                <Send size={14} /> Test webhook
              </button>
              <button
                className="documentation-button"
                onClick={() => void deleteWebhook(selectedWebhook)}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          )}
          {selectedWebhook && (
            <div className="webhook-subscriptions">
              <p className="panel-label">SUBSCRIBED EVENTS</p>
              <div className="webhook-event-options">
                {webhookEventOptions.map((event) => (
                  <label key={event}>
                    <input
                      type="checkbox"
                      checked={subscriptionEvents.includes(event)}
                      onChange={() =>
                        setSubscriptionEvents((current) =>
                          current.includes(event)
                            ? current.filter((item) => item !== event)
                            : [...current, event]
                        )
                      }
                    />
                    <code>{event}</code>
                  </label>
                ))}
              </div>
              <button
                className="documentation-button"
                onClick={() => void saveSubscriptions()}
                disabled={subscriptionEvents.length === 0}
              >
                Save subscriptions
              </button>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-label">NEW ENDPOINT</p>
              <h3>Create a webhook</h3>
            </div>
            <Plus size={20} />
          </div>

          <form className="webhook-form" onSubmit={createWebhook}>
            <label htmlFor="webhook-url">Endpoint URL</label>
            <input
              id="webhook-url"
              type="url"
              placeholder="https://your-domain.com/webhooks"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              required
            />

            <p className="panel-label">SUBSCRIBE TO EVENTS</p>

            <div className="webhook-event-options">
              {webhookEventOptions.map((event) => (
                <label key={event}>
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(event)}
                    onChange={() => toggleEvent(event)}
                  />
                  <code>{event}</code>
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="send-button"
              disabled={saving}
            >
              <Plus size={15} />
              {saving ? "Creating..." : "Create webhook"}
            </button>
          </form>
        </section>
      </div>

      <section className="panel webhook-history">
        <div className="panel-header">
          <div>
            <p className="panel-label">OBSERVABILITY</p>
            <h3>Delivery history</h3>
          </div>
          <button
            className="documentation-button"
            onClick={() => void loadDeliveries()}
            disabled={!selectedId}
          >
            <Activity size={14} /> Refresh history
          </button>
        </div>

        {!selectedId ? (
          <p className="empty-message">
            Select a webhook to view its deliveries.
          </p>
        ) : deliveries.length === 0 ? (
          <p className="empty-message">
            No delivery records for this endpoint yet.
          </p>
        ) : (
          <div className="webhook-table-wrap">
            <table className="webhook-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>HTTP</th>
                  <th>Created</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((delivery) => (
                  <tr key={delivery.id}>
                    <td><code>{delivery.event}</code></td>
                    <td>
                      <span className={`delivery-status ${delivery.status}`}>
                        {statusIcon(delivery.status)}
                        {delivery.status}
                      </span>
                    </td>
                    <td>{delivery.attempts}</td>
                    <td>{delivery.responseCode ?? "—"}</td>
                    <td>
                      {new Date(delivery.createdAt).toLocaleString()}
                    </td>
                    <td>{delivery.lastError || "—"}</td>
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
