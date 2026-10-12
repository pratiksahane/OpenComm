
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { prisma } from "../lib/prisma.js";
import { authenticateUser } from "../middleware/authenciateUser.js";

const scrypt = promisify(scryptCallback);

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = "opencomm_session";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;

  return `${salt}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(":");

  if (!salt || !keyHex || !/^[a-f0-9]+$/i.test(keyHex)) {
    return false;
  }

  const expected = Buffer.from(keyHex, "hex");

  if (expected.length !== 64) {
    return false;
  }

  const actual = (await scrypt(password, salt, 64)) as Buffer;

  return timingSafeEqual(actual, expected);
}

function setSessionCookie(reply: FastifyReply, token: string) {
  const isProduction = process.env.NODE_ENV === "production";

  reply.setCookie(COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: SESSION_DURATION_MS / 1000,
  });
}

export async function authRoutes(app: FastifyInstance) {
  // POST /v1/auth/register
  app.post<{
    Body: { email?: string; password?: string };
  }>("/v1/auth/register", async (request, reply) => {
    const email = request.body?.email?.trim().toLowerCase();
    const password = request.body?.password;

    if (!email || !password) {
      return reply.code(400).send({
        error: "Email and password are required",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.code(400).send({ error: "Enter a valid email address" });
    }

    if (password.length < 8) {
      return reply.code(400).send({
        error: "Password must contain at least 8 characters",
      });
    }

    try {
      const passwordHash = await hashPassword(password);

      const user = await prisma.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true },
      });

      const token = randomBytes(32).toString("hex");

      await prisma.userSession.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
        },
      });

      setSessionCookie(reply, token);

      return reply.code(201).send({
        message: "Registration successful",
        user,
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return reply.code(409).send({
          error: "An account with this email already exists",
        });
      }

      request.log.error(error);
      return reply.code(500).send({ error: "Unable to register user" });
    }
  });

  // POST /v1/auth/login
  app.post<{
    Body: { email?: string; password?: string };
  }>("/v1/auth/login", async (request, reply) => {
    const email = request.body?.email?.trim().toLowerCase();
    const password = request.body?.password;

    if (!email || !password) {
      return reply.code(400).send({
        error: "Email and password are required",
      });
    }

    try {
      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (
        !user ||
        !user.passwordHash ||
        !(await verifyPassword(password, user.passwordHash))
      ) {
        return reply.code(401).send({
          error: "Invalid email or password",
        });
      }

      const token = randomBytes(32).toString("hex");

      await prisma.userSession.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
        },
      });

      setSessionCookie(reply, token);

      return reply.send({
        message: "Login successful",
        user: { id: user.id, email: user.email },
      });
    } catch (error) {
      request.log.error(error);
      return reply.code(500).send({ error: "Unable to log in" });
    }
  });

  // GET /v1/auth/me
  app.get(
    "/v1/auth/me",
    { preHandler: authenticateUser },
    async (request, reply) => {
      return reply.send({
        user: {
          id: request.user.id,
          email: request.user.email,
        },
      });
    }
  );

  // POST /v1/auth/logout
  app.post("/v1/auth/logout", async (request, reply) => {
    const token = request.cookies?.[COOKIE_NAME];

    if (token) {
      await prisma.userSession.deleteMany({
        where: { tokenHash: hashToken(token) },
      });
    }

    reply.clearCookie(COOKIE_NAME, { path: "/" });

    return reply.send({ message: "Logout successful" });
  });
}
