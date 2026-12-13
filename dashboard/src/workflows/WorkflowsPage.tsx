import { useState, useEffect, useCallback } from "react";
import {
  GitBranch,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
} from "lucide-react";
import { apiFetch } from "../api";
import WorkflowEditor from "./WorkflowEditor";
import "./Workflows.css";

interface WorkflowSummary {
  id: string;
  name: string;
  description: string | null;
  status: string;
  triggerEvent: string | null;
  graph: {
    nodes?: any[];
    edges?: any[];
  };
  createdAt: string;
  updatedAt: string;
  executionCount: number;
  lastExecution?: {
    id: string;
    status: string;
    startedAt: string;
  } | null;
}

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const fetchWorkflows = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch("/v1/workflows");
      if (res.ok) {
        const data = await res.json();
        setWorkflows(data.workflows || []);
      }
    } catch (err) {
      console.error("Failed to load workflows:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkflows();
  }, [fetchWorkflows]);

  const createNewWorkflow = async () => {
    try {
      setCreating(true);
      const res = await apiFetch("/v1/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Workflow #${workflows.length + 1}`,
          description: "Visual communication pipeline",
          triggerEvent: "order.created",
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setActiveWorkflowId(data.workflow.id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  const deleteWorkflow = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this workflow?")) return;

    try {
      const res = await apiFetch(`/v1/workflows/${id}`, { method: "DELETE" });
      if (res.ok) {
        setWorkflows((list) => list.filter((w) => w.id !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (activeWorkflowId) {
    return (
      <WorkflowEditor
        workflowId={activeWorkflowId}
        onBack={() => {
          setActiveWorkflowId(null);
          fetchWorkflows();
        }}
      />
    );
  }

  return (
    <div className="workflows-container">
      {/* Header */}
      <div className="workflows-header">
        <div className="workflows-title-group">
          <h1>
            <GitBranch size={22} color="#3b82f6" /> Visual Workflows
          </h1>
          <p>Design, automate, and orchestrate multi-channel messaging graphs.</p>
        </div>

        <button className="btn-primary btn-icon-text" onClick={createNewWorkflow} disabled={creating}>
          {creating ? <Loader2 size={16} className="spin-icon" /> : <Plus size={16} />}
          New Workflow
        </button>
      </div>

      {/* Workflow Cards */}
      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "4rem" }}>
          <Loader2 className="spin-icon" size={32} />
        </div>
      ) : workflows.length === 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "5rem 2rem",
            color: "#94a3b8",
            textAlign: "center",
          }}
        >
          <Layers size={48} style={{ opacity: 0.3, marginBottom: "1rem" }} />
          <h3 style={{ color: "#fff", marginBottom: "0.5rem" }}>No workflows created yet</h3>
          <p style={{ maxWidth: "420px", marginBottom: "1.5rem" }}>
            Visual workflows allow you to connect Triggers, Emails, Telegram messages, and logic
            blocks on a drag-and-drop canvas.
          </p>
          <button className="btn-primary btn-icon-text" onClick={createNewWorkflow}>
            <Plus size={16} /> Create Your First Workflow
          </button>
        </div>
      ) : (
        <div className="workflows-grid">
          {workflows.map((wf) => {
            const nodeCount = wf.graph?.nodes?.length || 0;
            return (
              <div
                key={wf.id}
                className="workflow-card"
                onClick={() => setActiveWorkflowId(wf.id)}
              >
                <div>
                  <div className="wf-card-header">
                    <h3 className="wf-card-title">{wf.name}</h3>
                    <button
                      className="btn-danger-ghost btn-icon-text"
                      style={{ padding: "0.2rem 0.4rem" }}
                      onClick={(e) => deleteWorkflow(e, wf.id)}
                      title="Delete workflow"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <p className="wf-card-desc">
                    {wf.description || "Multi-node automated messaging flow"}
                  </p>
                </div>

                <div>
                  <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
                    <span className="pill-tag">
                      <Layers size={11} style={{ marginRight: "3px" }} /> {nodeCount} Nodes
                    </span>
                    {wf.triggerEvent && (
                      <span className="pill-tag event-tag">
                        {wf.triggerEvent}
                      </span>
                    )}
                  </div>

                  <div className="wf-card-footer">
                    <span>{wf.executionCount} total runs</span>
                    {wf.lastExecution ? (
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          color: wf.lastExecution.status === "completed" ? "#10b981" : "#ef4444",
                        }}
                      >
                        {wf.lastExecution.status === "completed" ? (
                          <CheckCircle2 size={12} />
                        ) : (
                          <AlertCircle size={12} />
                        )}
                        Last: {wf.lastExecution.status}
                      </span>
                    ) : (
                      <span>Never run</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
