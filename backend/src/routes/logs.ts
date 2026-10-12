
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import { writeLog } from "../lib/logging.js";

export async function logRoutes(app: FastifyInstance) {
  // Get logs for the authenticated project's dashboard
  app.get(
    "/v1/logs",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      if (!request.project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const query = request.query as {
        level?: string;
        category?: string;
        limit?: string;
      };

      const allowedLevels = ["info", "warn", "error"];
      const limit = Math.min(
        Math.max(Number(query.limit) || 100, 1),
        200
      );

      if (query.level && !allowedLevels.includes(query.level)) {
        return reply.status(400).send({ error: "Invalid log level" });
      }

      const projectId = request.project.id;

      const logs = await prisma.log.findMany({
        where: {
          projectId,
          ...(query.level ? { level: query.level } : {}),
          ...(query.category ? { category: query.category } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      });

      return { logs };
    }
  );

  // Record a dashboard action, such as manually testing a webhook
  app.post(
    "/v1/logs",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["category", "action", "message"],
          properties: {
            category: { type: "string", minLength: 1 },
            action: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1 },
            level: { type: "string", enum: ["info", "warn", "error"] },
            metadata: {
              type: "object",
              additionalProperties: true,
            },
          },
        },
      },
    },
    async (request, reply) => {
      if (!request.project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const body = request.body as {
        category?: string;
        action?: string;
        message?: string;
        level?: "info" | "warn" | "error";
        metadata?: Record<string, unknown>;
      };

      if (
        !body?.category?.trim() ||
        !body?.action?.trim() ||
        !body?.message?.trim()
      ) {
        return reply.status(400).send({
          error: "category, action and message are required",
        });
      }

      const level = body.level ?? "info";

      if (!["info", "warn", "error"].includes(level)) {
        return reply.status(400).send({ error: "Invalid log level" });
      }

      await writeLog({
        level,
        category: body.category.trim().slice(0, 80),
        action: body.action.trim().slice(0, 100),
        message: body.message.trim().slice(0, 500),
        projectId: request.project.id,
        method: request.method,
        path: "/v1/logs",
        ip: request.ip,
        ...(request.headers["user-agent"]
          ? { userAgent: request.headers["user-agent"] }
          : {}),
        metadata: body.metadata as import("@prisma/client").Prisma.InputJsonValue,
      });

      return reply.status(201).send({ success: true });
    }
  );
}
