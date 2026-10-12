import type { FastifyInstance } from "fastify";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";

function generateApiKey(): string {
  return `oc_live_${crypto.randomBytes(24).toString("hex")}`;
}

export async function apiKeyRoutes(app: FastifyInstance) {
  // =========================================================
  // LIST API KEYS
  // =========================================================

  app.get(
    "/v1/api-keys",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const keys = await prisma.apiKey.findMany({
          where: {
            projectId: request.project.id,
          },
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            name: true,
            revoked: true,
            revokedAt: true,
            createdAt: true,
          },
        });

        return reply.send(keys);
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to fetch API keys",
        });
      }
    }
  );

  // =========================================================
  // CREATE API KEY
  // =========================================================

  app.post(
    "/v1/api-keys",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const body = request.body as {
          name?: string;
        };

        const name = body.name?.trim() || "Unnamed API Key";

        const key = generateApiKey();

        const apiKey = await prisma.apiKey.create({
          data: {
            key,
            name,
            projectId: request.project.id,
          },
        });

        /*
         * IMPORTANT:
         * The actual key is returned only during creation.
         * The list endpoint never returns it.
         */

        return reply.status(201).send({
          id: apiKey.id,
          name: apiKey.name,
          key: apiKey.key,
          createdAt: apiKey.createdAt,
          warning:
            "Copy this API key now. It will not be shown again.",
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to create API key",
        });
      }
    }
  );

  // =========================================================
  // REVOKE API KEY
  // =========================================================

  app.post(
    "/v1/api-keys/:id/revoke",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const { id } = request.params as {
          id: string;
        };

        const apiKey = await prisma.apiKey.findFirst({
          where: {
            id,
            projectId: request.project.id,
          },
        });

        if (!apiKey) {
          return reply.status(404).send({
            error: "API key not found",
          });
        }

        if (apiKey.revoked) {
          return reply.status(400).send({
            error: "API key is already revoked",
          });
        }

        const revokedKey = await prisma.apiKey.update({
          where: {
            id: apiKey.id,
          },
          data: {
            revoked: true,
            revokedAt: new Date(),
          },
          select: {
            id: true,
            name: true,
            revoked: true,
            revokedAt: true,
            createdAt: true,
          },
        });

        return reply.send({
          message: "API key revoked successfully",
          apiKey: revokedKey,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to revoke API key",
        });
      }
    }
  );
}