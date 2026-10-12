
import type { FastifyReply, FastifyRequest } from "fastify";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

export async function authenticateUser(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const token = request.cookies?.opencomm_session;

  if (!token) {
    return reply.status(401).send({
      error: "You must be logged in",
    });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) {
    return reply.status(401).send({
      error: "Invalid session",
    });
  }

  if (session.expiresAt <= new Date()) {
    await prisma.userSession.delete({
      where: { id: session.id },
    });

    reply.clearCookie("opencomm_session", { path: "/" });

    return reply.status(401).send({
      error: "Session expired",
    });
  }

  request.user = session.user;
}
