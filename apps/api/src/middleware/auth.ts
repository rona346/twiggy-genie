import { authSessions, userProfiles, users } from "@twiggy-genie/database/schema";
import type { DietType } from "@twiggy-genie/shared";
import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { getDb } from "../db.js";
import { ApiError } from "../errors.js";
import { hashToken } from "../security.js";

export interface AuthenticatedContext {
  user_id: string;
  session_id: string;
  token_hash: string;
  email: string | null;
  is_eval_user: boolean;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number | null;
    delivery_address: string | null;
    delivery_lat: number | null;
    delivery_lng: number | null;
  };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match?.[1] ?? null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawToken = extractBearerToken(req.headers.authorization);
    if (!rawToken) {
      throw new ApiError(401, "UNAUTHORIZED", "Missing or malformed Authorization bearer token");
    }

    const tokenHash = hashToken(rawToken);
    const db = getDb();

    const rows = await db
      .select({
        session_id: authSessions.id,
        expires_at: authSessions.expires_at,
        revoked_at: authSessions.revoked_at,
        user_id: users.id,
        email: users.email,
        is_eval_user: users.is_eval_user,
        diet: userProfiles.diet,
        allergens: userProfiles.allergens,
        city: userProfiles.city,
        budget: userProfiles.budget,
        delivery_address: userProfiles.delivery_address,
        delivery_lat: userProfiles.delivery_lat,
        delivery_lng: userProfiles.delivery_lng,
      })
      .from(authSessions)
      .innerJoin(users, eq(authSessions.user_id, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.user_id))
      .where(eq(authSessions.token_hash, tokenHash))
      .limit(1);

    const session = rows[0];
    if (!session) {
      throw new ApiError(401, "INVALID_TOKEN", "Invalid bearer token");
    }
    if (session.revoked_at !== null) {
      throw new ApiError(401, "TOKEN_REVOKED", "Session token has been revoked");
    }
    if (session.expires_at.getTime() <= Date.now()) {
      throw new ApiError(401, "TOKEN_EXPIRED", "Session token has expired");
    }

    req.auth = {
      user_id: session.user_id,
      session_id: session.session_id,
      token_hash: tokenHash,
      email: session.email,
      is_eval_user: session.is_eval_user,
      profile: {
        diet: session.diet as DietType,
        allergens: session.allergens,
        city: session.city,
        budget: session.budget,
        delivery_address: session.delivery_address,
        delivery_lat: session.delivery_lat,
        delivery_lng: session.delivery_lng,
      },
    };

    next();
  } catch (err) {
    next(err);
  }
}
