import React, { useState, useCallback, useEffect } from "react";
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  Save,
  Play,
  History,
  Trash2,
  X,
  Zap,
  Mail,
  Send,
  GitBranch,
  Clock,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { apiFetch } from "../api";
import { workflowNodeTypes, type CustomNodeData } from "./WorkflowNodeTypes";
import "./Workflows.css";

interface WorkflowData {
  id: string;
  name: string;
  description: string | null;
  triggerEvent: string | null;
  status: string;
  graph: {
    nodes: Node[];
    edges: Edge[];
  };
}

interface WorkflowEditorProps {
  workflowId: string;
  onBack: () => void;
}

export default function WorkflowEditor({ workflowId, onBack }: WorkflowEditorProps) {
  const [, setWorkflow] = useState<WorkflowData | null>(null);
  const [workflowName, setWorkflowName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);

  // Flow states
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Execution & Test modal states
  const [showTestModal, setShowTestModal] = useState(false);
  const [testPayload, setTestPayload] = useState(
    JSON.stringify(
      {
        customer_email: "user@example.com",
        order_id: "ORD-1082",
        customer_name: "Alex",
        amount: 250,
        chat_id: "12345678",
      },
      null,
      2
    )
  );
  const [executing, setExecuting] = useState(false);
  const [executionResult, setExecutionResult] = useState<any>(null);

  // Executions history drawer
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [executionHistory, setExecutionHistory] = useState<any[]>([]);

  // Load workflow from backend
  const loadWorkflow = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch(`/v1/workflows/${workflowId}`);
      if (!res.ok) throw new Error("Failed to load workflow");
      const data = await res.json();
      const wf = data.workflow;
      setWorkflow(wf);
      setWorkflowName(wf.name);

      const graphNodes = wf.graph?.nodes || [];
      const graphEdges = wf.graph?.edges || [];
      setNodes(graphNodes);
      setEdges(graphEdges);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [workflowId, setNodes, setEdges]);

  useEffect(() => {
    loadWorkflow();
  }, [loadWorkflow]);

  // Handle Edge connection
  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  // Handle Node Selection
  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
  }, []);

  // Update selected node data
  const updateSelectedNodeData = (field: string, value: unknown) => {
    if (!selectedNode) return;
    setNodes((nds) =>
      nds.map((n) => {
        if (n.id === selectedNode.id) {
          const updated = {
            ...n,
            data: {
              ...n.data,
              [field]: value,
            },
          };
          setSelectedNode(updated);
          return updated;
        }
        return n;
      })
    );
  };

  // Add node from palette
  const addNode = (type: string) => {
    const id = `node_${type}_${Date.now()}`;
    const xPos = 150 + Math.random() * 200;
    const yPos = 100 + Math.random() * 200;

    let initialData: CustomNodeData = { label: `${type.toUpperCase()} Node` };

    if (type === "trigger") {
      initialData = { label: "Trigger Event", event: "order.created" };
    } else if (type === "email") {
      initialData = {
        label: "Send Email",
        recipient: "{{customer_email}}",
        message: "Hello {{customer_name}}, your order {{order_id}} has been received!",
      };
    } else if (type === "telegram") {
      initialData = {
        label: "Telegram Alert",
        recipient: "{{chat_id}}",
        message: "New order alert for {{order_id}}!",
      };
    } else if (type === "condition") {
      initialData = {
        label: "Check Order Amount",
        field: "amount",
        operator: "greater_than",
        value: "100",
      };
    } else if (type === "delay") {
      initialData = {
        label: "Wait 5s",
        delaySeconds: 5,
      };
    } else if (type === "end") {
      initialData = {
        label: "Workflow Complete",
      };
    }

    const newNode: Node = {
      id,
      type,
      position: { x: xPos, y: yPos },
      data: initialData,
    };

    setNodes((nds) => [...nds, newNode]);
    setSelectedNode(newNode);
  };

  // Delete node
  const deleteSelectedNode = () => {
    if (!selectedNode) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
    setSelectedNode(null);
  };

  // Save workflow
  const saveWorkflow = async () => {
    try {
      setSaving(true);
      const graph = { nodes, edges };
      const res = await apiFetch(`/v1/workflows/${workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: workflowName,
          graph,
        }),
      });

      if (!res.ok) throw new Error("Failed to save workflow");
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      alert("Failed to save workflow");
    } finally {
      setSaving(false);
    }
  };

  // Execute workflow
  const runWorkflow = async () => {
    try {
      setExecuting(true);
      setExecutionResult(null);

      let parsedPayload = {};
      try {
        parsedPayload = JSON.parse(testPayload);
      } catch (e) {
        alert("Invalid JSON in Test Payload");
        setExecuting(false);
        return;
      }

      // First save latest graph
      await apiFetch(`/v1/workflows/${workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: workflowName, graph: { nodes, edges } }),
      });

      const res = await apiFetch(`/v1/workflows/${workflowId}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ triggerData: parsedPayload }),
      });

      const result = await res.json();
      setExecutionResult(result);

      // Highlight nodes according to step status
      if (result.stepResults && Array.isArray(result.stepResults)) {
        const stepStatusMap = new Map<string, string>();
        for (const step of result.stepResults) {
          stepStatusMap.set(step.nodeId, step.status);
        }

        setNodes((nds) =>
          nds.map((n) => {
            const status = stepStatusMap.get(n.id);
            if (status) {
              return {
                ...n,
                data: {
                  ...n.data,
                  status,
                },
              };
            }
            return n;
          })
        );
      }
    } catch (err: any) {
      alert(err.message || "Execution error");
    } finally {
      setExecuting(false);
    }
  };

  // Load history
  const loadHistory = async () => {
    try {
      const res = await apiFetch(`/v1/workflows/${workflowId}/executions`);
      if (res.ok) {
        const data = await res.json();
        setExecutionHistory(data.executions || []);
        setShowHistoryModal(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="workflows-container flex items-center justify-center p-8">
        <Loader2 className="spin-icon" size={28} />
      </div>
    );
  }

  const selectedData = (selectedNode?.data || {}) as CustomNodeData;

  return (
    <div className="workflows-container editor-layout">
      {/* Top action bar */}
      <div className="editor-topbar">
        <div className="editor-topbar-left">
          <button className="btn-icon-text btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} /> Back
          </button>
          <input
            type="text"
            className="editor-name-input"
            value={workflowName}
            onChange={(e) => setWorkflowName(e.target.value)}
            placeholder="Workflow Name"
          />
        </div>

        <div className="editor-topbar-right">
          <button className="btn-icon-text btn-secondary" onClick={loadHistory}>
            <History size={16} /> Runs
          </button>
          <button className="btn-icon-text btn-secondary" onClick={() => setShowTestModal(true)}>
            <Play size={16} /> Test & Run
          </button>
          <button
            className={`btn-icon-text ${saveSuccess ? "btn-success" : "btn-primary"}`}
            onClick={saveWorkflow}
            disabled={saving}
          >
            {saving ? <Loader2 size={16} className="spin-icon" /> : <Save size={16} />}
            {saveSuccess ? "Saved!" : "Save"}
          </button>
        </div>
      </div>

      {/* Main Area: Palette + Canvas + Properties */}
      <div className="editor-main-area">
        {/* Node Palette Sidebar */}
        <div className="node-palette-sidebar">
          <div className="palette-heading">Available Nodes</div>

          <div className="palette-node-item" onClick={() => addNode("trigger")}>
            <div className="node-icon-wrapper trigger-icon">
              <Zap size={14} />
            </div>
            <span>Trigger</span>
          </div>

          <div className="palette-node-item" onClick={() => addNode("email")}>
            <div className="node-icon-wrapper email-icon">
              <Mail size={14} />
            </div>
            <span>Email</span>
          </div>

          <div className="palette-node-item" onClick={() => addNode("telegram")}>
            <div className="node-icon-wrapper telegram-icon">
              <Send size={14} />
            </div>
            <span>Telegram</span>
          </div>

          <div className="palette-node-item" onClick={() => addNode("condition")}>
            <div className="node-icon-wrapper condition-icon">
              <GitBranch size={14} />
            </div>
            <span>Condition</span>
          </div>

          <div className="palette-node-item" onClick={() => addNode("delay")}>
            <div className="node-icon-wrapper delay-icon">
              <Clock size={14} />
            </div>
            <span>Delay</span>
          </div>

          <div className="palette-node-item" onClick={() => addNode("end")}>
            <div className="node-icon-wrapper end-icon">
              <CheckCircle2 size={14} />
            </div>
            <span>End</span>
          </div>

          <div className="template-hint" style={{ marginTop: "1rem" }}>
            💡 Tip: Click any node to add it to your canvas, then drag handles to link actions together.
          </div>
        </div>

        {/* Canvas Flow Wrapper */}
        <div className="canvas-flow-wrapper">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onPaneClick={onPaneClick}
            nodeTypes={workflowNodeTypes}
            fitView
          >
            <Background color="#334155" gap={16} size={1} />
            <Controls />
            <MiniMap
              nodeColor={(n) => {
                if (n.type === "trigger") return "#f59e0b";
                if (n.type === "email") return "#3b82f6";
                if (n.type === "telegram") return "#0ea5e9";
                if (n.type === "condition") return "#a855f7";
                if (n.type === "end") return "#10b981";
                return "#64748b";
              }}
              style={{ background: "#111420", border: "1px solid rgba(255,255,255,0.1)" }}
            />
          </ReactFlow>
        </div>

        {/* Node Properties Drawer */}
        {selectedNode && (
          <div className="properties-drawer">
            <div className="drawer-header">
              <h4 className="drawer-title">Node Properties</h4>
              <button
                className="btn-danger-ghost btn-icon-text"
                style={{ padding: "0.25rem 0.5rem" }}
                onClick={deleteSelectedNode}
                title="Delete node"
              >
                <Trash2 size={14} />
              </button>
            </div>

            <div className="form-group">
              <label>Node Title</label>
              <input
                type="text"
                value={selectedData.label || ""}
                onChange={(e) => updateSelectedNodeData("label", e.target.value)}
              />
            </div>

            {selectedNode.type === "trigger" && (
              <div className="form-group">
                <label>Trigger Event Name</label>
                <input
                  type="text"
                  placeholder="e.g. order.created"
                  value={selectedData.event || ""}
                  onChange={(e) => updateSelectedNodeData("event", e.target.value)}
                />
                <span className="template-hint">
                  The event slug that triggers this workflow.
                </span>
              </div>
            )}

            {selectedNode.type === "email" && (
              <>
                <div className="form-group">
                  <label>Recipient Email</label>
                  <input
                    type="text"
                    placeholder="{{customer_email}}"
                    value={selectedData.recipient || ""}
                    onChange={(e) => updateSelectedNodeData("recipient", e.target.value)}
                  />
                  <span className="template-hint">Supports template variables like <code>&#123;&#123;email&#125;&#125;</code></span>
                </div>

                <div className="form-group">
                  <label>Message Content</label>
                  <textarea
                    rows={4}
                    placeholder="Hello {{name}}, your order is on the way!"
                    value={selectedData.message || ""}
                    onChange={(e) => updateSelectedNodeData("message", e.target.value)}
                  />
                </div>
              </>
            )}

            {selectedNode.type === "telegram" && (
              <>
                <div className="form-group">
                  <label>Telegram Chat ID</label>
                  <input
                    type="text"
                    placeholder="{{chat_id}}"
                    value={selectedData.recipient || ""}
                    onChange={(e) => updateSelectedNodeData("recipient", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Message Content</label>
                  <textarea
                    rows={4}
                    placeholder="Alert: New order {{order_id}}!"
                    value={selectedData.message || ""}
                    onChange={(e) => updateSelectedNodeData("message", e.target.value)}
                  />
                </div>
              </>
            )}

            {selectedNode.type === "condition" && (
              <>
                <div className="form-group">
                  <label>Context Field to Check</label>
                  <input
                    type="text"
                    placeholder="e.g. amount"
                    value={selectedData.field || ""}
                    onChange={(e) => updateSelectedNodeData("field", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Operator</label>
                  <select
                    value={selectedData.operator || "equals"}
                    onChange={(e) => updateSelectedNodeData("operator", e.target.value)}
                  >
                    <option value="equals">Equals (==)</option>
                    <option value="not_equals">Not Equals (!=)</option>
                    <option value="greater_than">Greater Than (&gt;)</option>
                    <option value="less_than">Less Than (&lt;)</option>
                    <option value="contains">Contains</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Compare Value</label>
                  <input
                    type="text"
                    placeholder="e.g. 100"
                    value={selectedData.value || ""}
                    onChange={(e) => updateSelectedNodeData("value", e.target.value)}
                  />
                </div>
              </>
            )}

            {selectedNode.type === "delay" && (
              <div className="form-group">
                <label>Wait Duration (Seconds)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={selectedData.delaySeconds || 5}
                  onChange={(e) => updateSelectedNodeData("delaySeconds", Number(e.target.value))}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Test / Run Modal */}
      {showTestModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Run Workflow Execution</h3>
              <button className="btn-secondary" onClick={() => setShowTestModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: "0.85rem", color: "#94a3b8" }}>
                Provide JSON mock payload to pass to the <strong>Trigger</strong> node. Context values will be substituted into <code>&#123;&#123;variables&#125;&#125;</code>.
              </p>
              <div className="form-group">
                <label>Trigger Input Data (JSON)</label>
                <textarea
                  rows={6}
                  style={{ fontFamily: "monospace" }}
                  value={testPayload}
                  onChange={(e) => setTestPayload(e.target.value)}
                />
              </div>

              {executionResult && (
                <div>
                  <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>
                    Execution Result:{" "}
                    <span
                      style={{
                        color: executionResult.status === "completed" ? "#10b981" : "#ef4444",
                      }}
                    >
                      {executionResult.status?.toUpperCase()}
                    </span>
                  </h4>
                  {executionResult.error && (
                    <div style={{ color: "#ef4444", fontSize: "0.85rem", marginBottom: "0.5rem" }}>
                      Error: {executionResult.error}
                    </div>
                  )}

                  <div className="exec-step-list">
                    {executionResult.stepResults?.map((step: any, i: number) => (
                      <div
                        key={i}
                        className={`exec-step-item ${step.status === "success" ? "success" : "failed"}`}
                      >
                        <div>
                          <strong>{step.nodeLabel}</strong> ({step.nodeType})
                          {step.error && (
                            <div style={{ color: "#ef4444", fontSize: "0.75rem" }}>
                              {step.error}
                            </div>
                          )}
                        </div>
                        <span className={`node-status-badge ${step.status}`}>
                          {step.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setShowTestModal(false)}>
                Close
              </button>
              <button className="btn-primary btn-icon-text" onClick={runWorkflow} disabled={executing}>
                {executing ? <Loader2 size={16} className="spin-icon" /> : <Play size={16} />}
                {executing ? "Executing Graph..." : "Execute Now"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {showHistoryModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Execution History</h3>
              <button className="btn-secondary" onClick={() => setShowHistoryModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {executionHistory.length === 0 ? (
                <p style={{ color: "#94a3b8" }}>No executions recorded yet. Run a test to see results!</p>
              ) : (
                <div className="exec-step-list">
                  {executionHistory.map((run: any) => (
                    <div
                      key={run.id}
                      className={`exec-step-item ${run.status === "completed" ? "success" : "failed"}`}
                    >
                      <div>
                        <div>
                          <strong>Run {run.id.slice(-6)}</strong> —{" "}
                          <span style={{ color: run.status === "completed" ? "#10b981" : "#ef4444" }}>
                            {run.status.toUpperCase()}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                          Started: {new Date(run.startedAt).toLocaleString()}
                        </div>
                      </div>
                      {run.error && (
                        <div style={{ fontSize: "0.75rem", color: "#ef4444", maxWidth: "200px" }}>
                          {run.error}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setShowHistoryModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
