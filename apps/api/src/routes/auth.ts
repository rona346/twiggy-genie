import { authSessions, userProfiles, users } from "@twiggy-genie/database/schema";
import {
  AllergenSchema,
  DietTypeSchema,
  EvalTokenRequestSchema,
  LoginRequestSchema,
  SignupRequestSchema,
} from "@twiggy-genie/shared";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { getDb, withTransientDbRetry } from "../db.js";
import { ApiError } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from "../security.js";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const UpdateProfileSchema = z.object({
  diet: DietTypeSchema.optional(),
  allergens: z.array(AllergenSchema).optional(),
  city: z.string().min(1).optional(),
  budget: z.number().int().positive().nullable().optional(),
  delivery_address: z.string().min(5).optional(),
  delivery_lat: z.number().finite().min(-90).max(90).optional(),
  delivery_lng: z.number().finite().min(-180).max(180).optional(),
});

export function createAuthRouter(): Router {
  const router = Router();

  // POST /api/eval/token — fresh eval user + profile + opaque bearer token
  router.post("/eval/token", async (req, res, next) => {
    try {
      const input = EvalTokenRequestSchema.parse(req.body);
      const db = getDb();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      const created = await db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            is_eval_user: true,
          })
          .returning({ id: users.id });

        if (!user) throw new Error("Failed to create eval user");

        const [profile] = await tx
          .insert(userProfiles)
          .values({
            user_id: user.id,
            diet: input.diet,
            allergens: input.allergens,
            city: input.city,
            budget: input.budget ?? null,
          })
          .returning();

        await tx.insert(authSessions).values({
          user_id: user.id,
          token_hash: tokenHash,
          expires_at: expiresAt,
        });

        return { user, profile };
      });

      res.status(201).json({
        token: rawToken,
        token_type: "Bearer",
        expires_at: expiresAt.toISOString(),
        user_id: created.user.id,
        profile: created.profile,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/signup — normal user signup with optional delivery address
  router.post("/auth/signup", async (req, res, next) => {
    try {
      const input = SignupRequestSchema.parse(req.body);
      const db = getDb();
      const emailNormalized = input.email.trim().toLowerCase();

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, emailNormalized))
        .limit(1);

      if (existing.length > 0) {
        throw new ApiError(409, "EMAIL_EXISTS", "An account with this email already exists");
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const passwordHash = hashPassword(input.password);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      const created = await db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            email: emailNormalized,
            password_hash: passwordHash,
            is_eval_user: false,
          })
          .returning({ id: users.id, email: users.email });

        if (!user) throw new Error("Failed to create user");

        const [profile] = await tx
          .insert(userProfiles)
          .values({
            user_id: user.id,
            diet: input.diet,
            allergens: input.allergens,
            city: input.city,
            budget: input.budget ?? null,
            delivery_address: input.delivery_address ?? null,
            delivery_lat: input.delivery_lat ?? null,
            delivery_lng: input.delivery_lng ?? null,
          })
          .returning();

        await tx.insert(authSessions).values({
          user_id: user.id,
          token_hash: tokenHash,
          expires_at: expiresAt,
        });

        return { user, profile };
      });

      res.status(201).json({
        token: rawToken,
        token_type: "Bearer",
        expires_at: expiresAt.toISOString(),
        user_id: created.user.id,
        email: created.user.email,
        profile: created.profile,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/login
  router.post("/auth/login", async (req, res, next) => {
    try {
      const input = LoginRequestSchema.parse(req.body);
      const db = getDb();
      const emailNormalized = input.email.trim().toLowerCase();

      const rows = await withTransientDbRetry(() =>
        db
          .select({
            id: users.id,
            email: users.email,
            password_hash: users.password_hash,
          })
          .from(users)
          .where(eq(users.email, emailNormalized))
          .limit(1),
      );

      const user = rows[0];
      if (!user || !user.password_hash || !verifyPassword(input.password, user.password_hash)) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      await db.insert(authSessions).values({
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });

      res.status(200).json({
        token: rawToken,
        token_type: "Bearer",
        expires_at: expiresAt.toISOString(),
        user_id: user.id,
        email: user.email,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/logout — revoke current session
  router.post("/auth/logout", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDb();

      await db
        .update(authSessions)
        .set({ revoked_at: new Date() })
        .where(eq(authSessions.id, auth.session_id));

      res.status(200).json({ status: "logged_out" });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/auth/me
  router.get("/auth/me", requireAuth, (req, res) => {
    const auth = req.auth!;
    res.status(200).json({
      user_id: auth.user_id,
      email: auth.email,
      is_eval_user: auth.is_eval_user,
      profile: auth.profile,
    });
  });

  // PATCH /api/auth/profile — explicitly set delivery address / coords
  router.patch("/auth/profile", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const input = UpdateProfileSchema.parse(req.body);
      const db = getDb();

      const [updated] = await db
        .update(userProfiles)
        .set({
          ...(input.diet !== undefined ? { diet: input.diet } : {}),
          ...(input.allergens !== undefined ? { allergens: input.allergens } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.budget !== undefined ? { budget: input.budget } : {}),
          ...(input.delivery_address !== undefined
            ? { delivery_address: input.delivery_address }
            : {}),
          ...(input.delivery_lat !== undefined ? { delivery_lat: input.delivery_lat } : {}),
          ...(input.delivery_lng !== undefined ? { delivery_lng: input.delivery_lng } : {}),
          updated_at: new Date(),
        })
        .where(eq(userProfiles.user_id, auth.user_id))
        .returning();

      res.status(200).json({ profile: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
