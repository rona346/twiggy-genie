import crypto from "node:crypto";
import { authSessions, userProfiles, users } from "@twiggy-genie/database/schema";
import type { DietType } from "@twiggy-genie/shared";
import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { getDb } from "./db.js";

export interface McpAuthContext {
  raw_token: string;
  user_id: string;
  session_id: string;
  is_eval_user: boolean;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number | null;
    delivery_address: string | null;
  };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      mcpAuth?: McpAuthContext;
    }
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match?.[1] ?? null;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export class AuthError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 401) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export async function validateSessionToken(rawToken: string): Promise<McpAuthContext> {
  const tokenHash = hashToken(rawToken);
  const db = getDb();

  const rows = await db
    .select({
      session_id: authSessions.id,
      expires_at: authSessions.expires_at,
      revoked_at: authSessions.revoked_at,
      user_id: users.id,
      is_eval_user: users.is_eval_user,
      diet: userProfiles.diet,
      allergens: userProfiles.allergens,
      city: userProfiles.city,
      budget: userProfiles.budget,
      delivery_address: userProfiles.delivery_address,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.user_id, users.id))
    .innerJoin(userProfiles, eq(users.id, userProfiles.user_id))
    .where(eq(authSessions.token_hash, tokenHash))
    .limit(1);

  const session = rows[0];
  if (!session) {
    throw new AuthError("INVALID_TOKEN", "Invalid bearer token");
  }
  if (session.revoked_at !== null) {
    throw new AuthError("TOKEN_REVOKED", "Session token has been revoked");
  }
  if (session.expires_at.getTime() <= Date.now()) {
    throw new AuthError("TOKEN_EXPIRED", "Session token has expired");
  }

  return {
    raw_token: rawToken,
    user_id: session.user_id,
    session_id: session.session_id,
    is_eval_user: session.is_eval_user,
    profile: {
      diet: session.diet as DietType,
      allergens: session.allergens,
      city: session.city,
      budget: session.budget,
      delivery_address: session.delivery_address,
    },
  };
}

export async function requireMcpAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawToken = extractBearerToken(req.headers.authorization);
    if (!rawToken) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or malformed Authorization bearer token",
        },
      });
      return;
    }

    req.mcpAuth = await validateSessionToken(rawToken);
    next();
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({
        error: { code: err.code, message: err.message },
      });
      return;
    }
    res.status(500).json({
      error: {
        code: "AUTH_CHECK_FAILED",
        message: "Unable to validate authentication session",
      },
    });
  }
}
