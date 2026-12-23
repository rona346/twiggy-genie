import dotenv from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { dishes, restaurants } from "./schema.js";
import { loadAndValidateDataset } from "./validate-dataset.js";

dotenv.config({ path: "../../.env" });

const BATCH_SIZE = 500;

/**
 * Repeatable, idempotent seed script for Twiggy Genie.
 * - Reads and validates dataset/seed/restaurants.json & dishes.json with Zod.
 * - Preserves original IDs (R001–R120, D0001–D3000) and verbatim descriptions.
 * - Safe to run repeatedly inside a single PostgreSQL transaction.
 */
async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to run db:seed");
  }

  const { restaurants: restaurantRows, dishes: dishRows } = loadAndValidateDataset();

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool);

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(restaurants)
        .values(restaurantRows)
        .onConflictDoUpdate({
          target: restaurants.id,
          set: {
            name: sql`excluded.name`,
            city: sql`excluded.city`,
            cuisine: sql`excluded.cuisine`,
            description: sql`excluded.description`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
            rating: sql`excluded.rating`,
            open_hours: sql`excluded.open_hours`,
            is_open: sql`excluded.is_open`,
            price_band: sql`excluded.price_band`,
          },
        });

      for (let i = 0; i < dishRows.length; i += BATCH_SIZE) {
        const batch = dishRows.slice(i, i + BATCH_SIZE);
        await tx
          .insert(dishes)
          .values(batch)
          .onConflictDoUpdate({
            target: dishes.id,
            set: {
              restaurant_id: sql`excluded.restaurant_id`,
              name: sql`excluded.name`,
              veg_type: sql`excluded.veg_type`,
              jain_friendly: sql`excluded.jain_friendly`,
              spice_level: sql`excluded.spice_level`,
              allergens: sql`excluded.allergens`,
              price: sql`excluded.price`,
              prep_minutes: sql`excluded.prep_minutes`,
              rating: sql`excluded.rating`,
            },
          });
      }
    });

    console.log(
      `Seed complete: upserted ${restaurantRows.length} restaurants and ${dishRows.length} dishes.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error("Seed failed:", err);
  process.exitCode = 1;
});
