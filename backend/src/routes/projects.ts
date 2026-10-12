import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKeyOrUser } from "../middleware/apiKey.js";

export async function projectRoutes(app: FastifyInstance) {
  // GET ALL PROJECTS
  app.get(
    "/v1/projects",
    { preHandler: authenticateApiKeyOrUser },
    async (request, reply) => {
      try {
        const userId = request.user?.id ?? request.project?.userId;

        if (!userId) {
          return reply.status(401).send({
            error: "You must be logged in or provide a valid API key",
          });
        }

        const projects = await prisma.project.findMany({
          where: {
            userId,
          },
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            name: true,
            createdAt: true,
          },
        });

        return reply.send(projects);
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to fetch projects",
        });
      }
    }
  );

  // CREATE PROJECT
  app.post(
    "/v1/projects",
    {
      preHandler: authenticateApiKeyOrUser,
      schema: {
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const userId = request.user?.id ?? request.project?.userId;

        if (!userId) {
          return reply.status(401).send({
            error: "You must be logged in or provide a valid API key",
          });
        }

        const body = request.body as {
          name?: string;
        };

        const name = body.name?.trim();

        if (!name) {
          return reply.status(400).send({
            error: "Project name is required",
          });
        }

        const project = await prisma.project.create({
          data: {
            name,
            userId,
          },
          select: {
            id: true,
            name: true,
            createdAt: true,
          },
        });

        return reply.status(201).send(project);
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to create project",
        });
      }
    }
  );
}