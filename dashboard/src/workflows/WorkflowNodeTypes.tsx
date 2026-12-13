import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Zap,
  Mail,
  Send,
  GitBranch,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";

export type CustomNodeData = {
  label?: string;
  event?: string;
  recipient?: string;
  subject?: string;
  message?: string;
  field?: string;
  operator?: string;
  value?: string;
  delaySeconds?: number;
  status?: "pending" | "running" | "success" | "failed";
  error?: string;
  [key: string]: unknown;
};

function StatusIndicator({ status }: { status?: string }) {
  if (!status) return null;
  if (status === "running") {
    return (
      <span className="node-status-badge running" title="Executing">
        <Loader2 size={12} className="spin-icon" /> Running
      </span>
    );
  }
  if (status === "success") {
    return (
      <span className="node-status-badge success" title="Executed successfully">
        <CheckCircle2 size={12} /> Success
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="node-status-badge failed" title="Execution failed">
        <AlertCircle size={12} /> Failed
      </span>
    );
  }
  return null;
}

export function TriggerNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node trigger-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <div className="node-header">
        <div className="node-icon-wrapper trigger-icon">
          <Zap size={14} />
        </div>
        <span className="node-category">TRIGGER</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Event Trigger"}</div>
      <div className="node-meta">
        <span className="pill-tag event-tag">{nodeData.event || "order.created"}</span>
      </div>
      <Handle type="source" position={Position.Right} id="default" className="flow-handle" />
    </div>
  );
}

export function EmailNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node action-node email-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <Handle type="target" position={Position.Left} id="default" className="flow-handle" />
      <div className="node-header">
        <div className="node-icon-wrapper email-icon">
          <Mail size={14} />
        </div>
        <span className="node-category">ACTION · EMAIL</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Send Email"}</div>
      <div className="node-meta text-truncate">
        To: <span className="highlight-code">{nodeData.recipient || "{{customer_email}}"}</span>
      </div>
      <Handle type="source" position={Position.Right} id="default" className="flow-handle" />
    </div>
  );
}

export function TelegramNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node action-node telegram-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <Handle type="target" position={Position.Left} id="default" className="flow-handle" />
      <div className="node-header">
        <div className="node-icon-wrapper telegram-icon">
          <Send size={14} />
        </div>
        <span className="node-category">ACTION · TELEGRAM</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Send Telegram"}</div>
      <div className="node-meta text-truncate">
        Chat: <span className="highlight-code">{nodeData.recipient || "{{chat_id}}"}</span>
      </div>
      <Handle type="source" position={Position.Right} id="default" className="flow-handle" />
    </div>
  );
}

export function ConditionNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node logic-node condition-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <Handle type="target" position={Position.Left} id="default" className="flow-handle" />
      <div className="node-header">
        <div className="node-icon-wrapper condition-icon">
          <GitBranch size={14} />
        </div>
        <span className="node-category">LOGIC · CONDITION</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Check Condition"}</div>
      <div className="node-meta text-truncate">
        <code>{nodeData.field || "amount"} {nodeData.operator || "=="} {nodeData.value || "100"}</code>
      </div>
      <Handle type="source" position={Position.Right} id="true" className="flow-handle handle-true" style={{ top: "35%" }} />
      <span className="handle-label label-true">True</span>
      <Handle type="source" position={Position.Right} id="false" className="flow-handle handle-false" style={{ top: "75%" }} />
      <span className="handle-label label-false">False</span>
    </div>
  );
}

export function DelayNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node utility-node delay-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <Handle type="target" position={Position.Left} id="default" className="flow-handle" />
      <div className="node-header">
        <div className="node-icon-wrapper delay-icon">
          <Clock size={14} />
        </div>
        <span className="node-category">UTILITY · DELAY</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Delay"}</div>
      <div className="node-meta">
        Wait: <span className="pill-tag">{nodeData.delaySeconds || 5}s</span>
      </div>
      <Handle type="source" position={Position.Right} id="default" className="flow-handle" />
    </div>
  );
}

export function EndNode({ data, selected }: NodeProps) {
  const nodeData = data as CustomNodeData;
  return (
    <div className={`custom-flow-node terminal-node end-node ${selected ? "selected" : ""} ${nodeData.status || ""}`}>
      <Handle type="target" position={Position.Left} id="default" className="flow-handle" />
      <div className="node-header">
        <div className="node-icon-wrapper end-icon">
          <CheckCircle2 size={14} />
        </div>
        <span className="node-category">TERMINATION</span>
        <StatusIndicator status={nodeData.status} />
      </div>
      <div className="node-title">{nodeData.label || "Workflow Completed"}</div>
      <div className="node-meta text-muted">Execution concludes</div>
    </div>
  );
}

export const workflowNodeTypes = {
  trigger: TriggerNode,
  email: EmailNode,
  telegram: TelegramNode,
  condition: ConditionNode,
  delay: DelayNode,
  end: EndNode,
};
