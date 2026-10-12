import type { FastifyReply, FastifyRequest } from "fastify";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
  allowUserWithoutProject: boolean
) {
  const sessionToken = request.cookies?.opencomm_session;

  if (sessionToken) {
    const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
    const session = await prisma.userSession.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (session && session.expiresAt <= new Date()) {
      await prisma.userSession.deleteMany({ where: { id: session.id } });
      reply.clearCookie("opencomm_session", { path: "/" });
      return reply.status(401).send({ error: "Session expired" });
    }

    if (session) {
      request.user = session.user;

      const requestedProjectId = request.headers["x-opencomm-project-id"];
      const projectId =
        typeof requestedProjectId === "string" ? requestedProjectId : undefined;
      const project = projectId
        ? await prisma.project.findFirst({
            where: { id: projectId, userId: session.userId },
          })
        : await prisma.project.findFirst({
            where: { userId: session.userId },
            orderBy: { createdAt: "desc" },
          });

      if (project) {
        request.project = project;
        return;
      }

      if (projectId) {
        return reply.status(403).send({
          error: "The selected project does not belong to this account",
        });
      }

      if (allowUserWithoutProject) {
        return;
      }

      return reply.status(404).send({
        error: "Create a project before using this feature",
      });
    }
  }

  const authorization = request.headers.authorization;

  if (!authorization) {
    return reply
      .status(401)
      .send({ error: "Authorization header is required" });
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());

  if (!match?.[1]) {
    return reply
      .status(401)
      .send({ error: "Invalid authorization format" });
  }

  const key = match[1];
  const apiKey = await prisma.apiKey.findUnique({
    where: { key },
    include: { project: true },
  });

  if (!apiKey) {
    return reply.status(401).send({
      error: "Invalid API key",
    });
  }

  if (apiKey.revoked) {
    return reply.status(401).send({
      error: "API key has been revoked",
    });
  }

  request.project = apiKey.project;
}

export async function authenticateApiKey(
  request: FastifyRequest,
  reply: FastifyReply
) {
  return authenticate(request, reply, false);
}

export async function authenticateApiKeyOrUser(
  request: FastifyRequest,
  reply: FastifyReply
) {
  return authenticate(request, reply, true);
}