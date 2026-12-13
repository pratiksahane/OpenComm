import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import { executeWorkflow } from "../services/workflowEngine.js";

export async function workflowRoutes(app: FastifyInstance) {
  // GET /v1/workflows - list all workflows for project
  app.get(
    "/v1/workflows",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const workflows = await prisma.workflow.findMany({
        where: { projectId: project.id },
        include: {
          executions: {
            take: 1,
            orderBy: { startedAt: "desc" },
            select: {
              id: true,
              status: true,
              startedAt: true,
              completedAt: true,
            },
          },
          _count: {
            select: { executions: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      });

      return {
        workflows: workflows.map((wf) => ({
          id: wf.id,
          name: wf.name,
          description: wf.description,
          status: wf.status,
          triggerEvent: wf.triggerEvent,
          graph: wf.graph,
          createdAt: wf.createdAt,
          updatedAt: wf.updatedAt,
          executionCount: wf._count.executions,
          lastExecution: wf.executions[0] ?? null,
        })),
      };
    }
  );

  // POST /v1/workflows - create new workflow
  app.post(
    "/v1/workflows",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const body = request.body as {
        name?: string;
        description?: string;
        triggerEvent?: string;
        status?: string;
        graph?: Record<string, unknown>;
      };

      if (!body.name?.trim()) {
        return reply.status(400).send({ error: "Workflow name is required" });
      }

      const defaultGraph = {
        nodes: [
          {
            id: "node_trigger_1",
            type: "trigger",
            position: { x: 100, y: 150 },
            data: { label: "Trigger", event: body.triggerEvent || "order.created" },
          },
          {
            id: "node_email_1",
            type: "email",
            position: { x: 380, y: 150 },
            data: {
              label: "Send Email",
              recipient: "{{customer_email}}",
              message: "Thank you for your order! Your confirmation ID is {{order_id}}.",
            },
          },
          {
            id: "node_end_1",
            type: "end",
            position: { x: 660, y: 150 },
            data: { label: "End" },
          },
        ],
        edges: [
          { id: "e1-2", source: "node_trigger_1", target: "node_email_1" },
          { id: "e2-3", source: "node_email_1", target: "node_end_1" },
        ],
      };

      const workflow = await prisma.workflow.create({
        data: {
          projectId: project.id,
          name: body.name.trim(),
          description: body.description?.trim() || null,
          triggerEvent: body.triggerEvent?.trim() || null,
          status: body.status || "active",
          graph: (body.graph || defaultGraph) as any,
        },
      });

      return reply.status(201).send({ workflow });
    }
  );

  // GET /v1/workflows/:id - get single workflow
  app.get(
    "/v1/workflows/:id",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { id } = request.params as { id: string };

      const workflow = await prisma.workflow.findFirst({
        where: { id, projectId: project.id },
      });

      if (!workflow) {
        return reply.status(404).send({ error: "Workflow not found" });
      }

      return { workflow };
    }
  );

  // PUT /v1/workflows/:id - update workflow
  app.put(
    "/v1/workflows/:id",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { id } = request.params as { id: string };
      const body = request.body as {
        name?: string;
        description?: string;
        triggerEvent?: string;
        status?: string;
        graph?: Record<string, unknown>;
      };

      const existing = await prisma.workflow.findFirst({
        where: { id, projectId: project.id },
      });

      if (!existing) {
        return reply.status(404).send({ error: "Workflow not found" });
      }

      const updated = await prisma.workflow.update({
        where: { id },
        data: {
          name: body.name !== undefined ? body.name.trim() : existing.name,
          description:
            body.description !== undefined ? body.description?.trim() : existing.description,
          triggerEvent:
            body.triggerEvent !== undefined ? body.triggerEvent?.trim() : existing.triggerEvent,
          status: body.status || existing.status,
          graph: body.graph ? (body.graph as any) : existing.graph,
        },
      });

      return { workflow: updated };
    }
  );

  // DELETE /v1/workflows/:id - delete workflow
  app.delete(
    "/v1/workflows/:id",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { id } = request.params as { id: string };

      const existing = await prisma.workflow.findFirst({
        where: { id, projectId: project.id },
      });

      if (!existing) {
        return reply.status(404).send({ error: "Workflow not found" });
      }

      await prisma.workflow.delete({
        where: { id },
      });

      return { success: true };
    }
  );

  // POST /v1/workflows/:id/execute - run graph execution engine
  app.post(
    "/v1/workflows/:id/execute",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { id } = request.params as { id: string };
      const body = (request.body as { triggerData?: Record<string, unknown> }) || {};

      try {
        const result = await executeWorkflow(
          id,
          project.id,
          body.triggerData || {}
        );
        return reply.status(200).send(result);
      } catch (err: unknown) {
        const error = err instanceof Error ? err.message : "Execution failed";
        return reply.status(400).send({ error });
      }
    }
  );

  // GET /v1/workflows/:id/executions - list workflow runs
  app.get(
    "/v1/workflows/:id/executions",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { id } = request.params as { id: string };

      const executions = await prisma.workflowExecution.findMany({
        where: {
          workflowId: id,
          workflow: { projectId: project.id },
        },
        orderBy: { startedAt: "desc" },
        take: 30,
      });

      return { executions };
    }
  );
}
