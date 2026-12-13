import { prisma } from "../lib/prisma.js";
import { writeLog } from "../lib/logging.js";
import {
  checkChannelConfiguration,
  createAndSendMessage,
} from "./messageService.js";

export interface WorkflowNode {
  id: string;
  type: "trigger" | "email" | "telegram" | "condition" | "delay" | "end" | string;
  position?: { x: number; y: number };
  data: {
    label?: string;
    event?: string;
    recipient?: string;
    subject?: string;
    message?: string;
    field?: string;
    operator?: "equals" | "not_equals" | "greater_than" | "less_than" | "contains";
    value?: string;
    delaySeconds?: number;
    [key: string]: unknown;
  };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface StepResult {
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  status: "pending" | "running" | "success" | "failed" | "skipped";
  startedAt: string;
  completedAt?: string;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string;
}

/**
 * Helper to interpolate {{variable}} and {{nested.variable}} templates.
 */
export function interpolate(template: string, context: Record<string, unknown>): string {
  if (!template) return "";
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, path) => {
    const keys = path.split(".");
    let current: unknown = context;
    for (const key of keys) {
      if (current && typeof current === "object" && key in (current as Record<string, unknown>)) {
        current = (current as Record<string, unknown>)[key];
      } else {
        return "";
      }
    }
    return current !== undefined && current !== null ? String(current) : "";
  });
}

function evaluateCondition(
  fieldValue: unknown,
  operator: string,
  targetValue: string
): boolean {
  const valStr = String(fieldValue ?? "").trim();
  const targetStr = String(targetValue ?? "").trim();

  switch (operator) {
    case "equals":
      return valStr.toLowerCase() === targetStr.toLowerCase();
    case "not_equals":
      return valStr.toLowerCase() !== targetStr.toLowerCase();
    case "contains":
      return valStr.toLowerCase().includes(targetStr.toLowerCase());
    case "greater_than":
      return Number(valStr) > Number(targetStr);
    case "less_than":
      return Number(valStr) < Number(targetStr);
    default:
      return Boolean(fieldValue);
  }
}

export async function executeWorkflow(
  workflowId: string,
  projectId: string,
  triggerPayload: Record<string, unknown> = {}
) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, projectId },
  });

  if (!workflow) {
    throw new Error("Workflow not found");
  }

  // Create an execution record
  const execution = await prisma.workflowExecution.create({
    data: {
      workflowId: workflow.id,
      status: "running",
      triggerData: triggerPayload as any,
      stepResults: [],
    },
  });

  const graph = workflow.graph as unknown as WorkflowGraph;
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];

  const stepResults: StepResult[] = [];
  const context: Record<string, unknown> = {
    ...triggerPayload,
    trigger: triggerPayload,
    timestamp: new Date().toISOString(),
  };

  const triggerNode = nodes.find((n) => n.type === "trigger");

  if (!triggerNode) {
    const errorMsg = "Workflow has no Trigger node to start execution";
    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: "failed",
        error: errorMsg,
        completedAt: new Date(),
      },
    });
    return {
      executionId: execution.id,
      status: "failed",
      error: errorMsg,
      stepResults: [],
    };
  }

  // Traversal queue
  const queue: string[] = [triggerNode.id];
  const visited = new Set<string>();
  let overallFailed = false;
  let finalError: string | undefined;

  while (queue.length > 0) {
    const currentNodeId = queue.shift()!;
    if (visited.has(currentNodeId)) continue;
    visited.add(currentNodeId);

    const node = nodes.find((n) => n.id === currentNodeId);
    if (!node) continue;

    const startedAt = new Date().toISOString();
    const step: StepResult = {
      nodeId: node.id,
      nodeType: node.type,
      nodeLabel: node.data?.label || node.type.toUpperCase(),
      status: "running",
      startedAt,
      input: { ...context },
    };

    let nextHandles: string[] = ["default"];

    try {
      switch (node.type) {
        case "trigger": {
          step.output = { ...context };
          step.status = "success";
          break;
        }

        case "email": {
          const recipient = interpolate(node.data?.recipient || "", context).trim();
          const message = interpolate(node.data?.message || "", context);

          if (!recipient) {
            throw new Error("Recipient email address is required or interpolated to empty");
          }

          if (!recipient.includes("@")) {
            throw new Error(
              `Invalid recipient email format: "${recipient}". Email address must contain an '@' symbol (e.g. user@example.com).`
            );
          }

          const configError = await checkChannelConfiguration(projectId, "email");
          if (configError) {
            throw new Error(configError);
          }

          const { message: savedMessage, outcome } = await createAndSendMessage({
            projectId,
            channel: "email",
            recipient,
            message: message || "Automated workflow notification",
            method: "WORKFLOW",
            path: `/v1/workflows/${workflowId}/execute`,
          });

          if (outcome.status === "failed") {
            const suffix =
              savedMessage.status === "retrying"
                ? " (queued for automatic resend)"
                : "";
            throw new Error((outcome.error || "Email delivery failed") + suffix);
          }

          step.output = {
            recipient,
            messageId: savedMessage.id,
            provider: savedMessage.provider,
            sent: true,
          };
          step.status = "success";
          break;
        }

        case "telegram": {
          const recipient = interpolate(node.data?.recipient || "", context).trim();
          const message = interpolate(node.data?.message || "", context);

          if (!recipient) {
            throw new Error("Telegram chat ID is required or interpolated to empty");
          }

          const configError = await checkChannelConfiguration(projectId, "telegram");
          if (configError) {
            throw new Error(configError);
          }

          const { message: savedMessage, outcome } = await createAndSendMessage({
            projectId,
            channel: "telegram",
            recipient,
            message: message || "Automated workflow message",
            method: "WORKFLOW",
            path: `/v1/workflows/${workflowId}/execute`,
          });

          if (outcome.status === "failed") {
            const suffix =
              savedMessage.status === "retrying"
                ? " (queued for automatic resend)"
                : "";
            throw new Error((outcome.error || "Telegram delivery failed") + suffix);
          }

          step.output = {
            recipient,
            messageId: savedMessage.id,
            sent: true,
          };
          step.status = "success";
          break;
        }

        case "condition": {
          const field = node.data?.field || "";
          const operator = node.data?.operator || "equals";
          const targetValue = interpolate(node.data?.value || "", context);
          const actualValue = field ? (context[field] ?? "") : "";

          const conditionMet = evaluateCondition(actualValue, operator, targetValue);
          step.output = {
            field,
            actualValue,
            operator,
            targetValue,
            result: conditionMet,
          };
          step.status = "success";
          nextHandles = [conditionMet ? "true" : "false"];
          break;
        }

        case "delay": {
          const delaySec = Math.min(Math.max(Number(node.data?.delaySeconds) || 1, 1), 30);
          await new Promise((resolve) => setTimeout(resolve, delaySec * 1000));
          step.output = { delayedSeconds: delaySec };
          step.status = "success";
          break;
        }

        case "end": {
          step.output = { completed: true };
          step.status = "success";
          nextHandles = []; // End terminates this path
          break;
        }

        default: {
          step.output = { skipped: true };
          step.status = "success";
        }
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Execution failed";
      step.status = "failed";
      step.error = errMsg;
      overallFailed = true;
      finalError = errMsg;
    } finally {
      step.completedAt = new Date().toISOString();
      stepResults.push(step);
    }

    if (step.status === "failed") {
      break;
    }

    // Determine outgoing connected nodes
    const outgoingEdges = edges.filter((e) => {
      if (e.source !== node.id) return false;
      if (node.type === "condition") {
        return nextHandles.includes(e.sourceHandle || "default") || nextHandles.includes(e.label || "default");
      }
      return true;
    });

    for (const edge of outgoingEdges) {
      if (!visited.has(edge.target)) {
        queue.push(edge.target);
      }
    }
  }

  const finalStatus = overallFailed ? "failed" : "completed";

  await prisma.workflowExecution.update({
    where: { id: execution.id },
    data: {
      status: finalStatus,
      stepResults: stepResults as any,
      error: finalError ?? null,
      completedAt: new Date(),
    },
  });

  await writeLog({
    projectId,
    level: overallFailed ? "error" : "info",
    category: "workflow",
    action: "execute-workflow",
    message: `Workflow "${workflow.name}" finished with status ${finalStatus}`,
    metadata: {
      workflowId,
      executionId: execution.id,
      stepsCount: stepResults.length,
    },
  });

  return {
    executionId: execution.id,
    status: finalStatus,
    error: finalError,
    stepResults,
  };
}
