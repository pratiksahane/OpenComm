
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

type LogInput = {
  level?: "info" | "warn" | "error";
  category: string;
  action: string;
  message: string;
  projectId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  ip?: string;
  userAgent?: string;
  metadata?: Prisma.InputJsonValue;
};

export async function writeLog(input: LogInput): Promise<void> {
  try {
    await prisma.log.create({
      data: {
        level: input.level ?? "info",
        category: input.category,
        action: input.action,
        message: input.message,
        ...(input.projectId !== undefined
          ? { projectId: input.projectId }
          : {}),
        ...(input.method !== undefined ? { method: input.method } : {}),
        ...(input.path !== undefined ? { path: input.path } : {}),
        ...(input.statusCode !== undefined
          ? { statusCode: input.statusCode }
          : {}),
        ...(input.durationMs !== undefined
          ? { durationMs: input.durationMs }
          : {}),
        ...(input.ip !== undefined ? { ip: input.ip } : {}),
        ...(input.userAgent !== undefined
          ? { userAgent: input.userAgent }
          : {}),
        ...(input.metadata !== undefined
          ? { metadata: input.metadata }
          : {}),
      },
    });
  } catch (error) {
    // Logging must not crash or break the API request.
    console.error("OpenComm: failed to persist application log", error);
  }
}
