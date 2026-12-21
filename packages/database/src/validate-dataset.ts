import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DishSeedSchema,
  IntentSeedSchema,
  RestaurantSeedSchema,
  type DishSeed,
  type IntentSeed,
  type RestaurantSeed,
} from "@twiggy-genie/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SEED_DIR = path.resolve(__dirname, "../../../dataset/seed");

export interface ValidatedDataset {
  restaurants: RestaurantSeed[];
  dishes: DishSeed[];
  intents: IntentSeed[];
}

export function loadAndValidateDataset(seedDir: string = DEFAULT_SEED_DIR): ValidatedDataset {
  const restaurantsRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(seedDir, "restaurants.json"), "utf8"),
  );
  const dishesRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(seedDir, "dishes.json"), "utf8"),
  );
  const intentsRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(seedDir, "intents.json"), "utf8"),
  );

  if (!Array.isArray(restaurantsRaw)) throw new Error("restaurants.json must be an array");
  if (!Array.isArray(dishesRaw)) throw new Error("dishes.json must be an array");
  if (!Array.isArray(intentsRaw)) throw new Error("intents.json must be an array");

  const restaurants = restaurantsRaw.map((r, i) => {
    const parsed = RestaurantSeedSchema.safeParse(r);
    if (!parsed.success) {
      throw new Error(`Invalid restaurant at index ${i}: ${parsed.error.message}`);
    }
    return parsed.data;
  });

  const dishes = dishesRaw.map((d, i) => {
    const parsed = DishSeedSchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(`Invalid dish at index ${i}: ${parsed.error.message}`);
    }
    return parsed.data;
  });

  const intents = intentsRaw.map((intent, i) => {
    const parsed = IntentSeedSchema.safeParse(intent);
    if (!parsed.success) {
      throw new Error(`Invalid intent at index ${i}: ${parsed.error.message}`);
    }
    return parsed.data;
  });

  // Assert unique restaurant IDs
  const restaurantIds = new Set<string>();
  for (const r of restaurants) {
    if (restaurantIds.has(r.id)) {
      throw new Error(`Duplicate restaurant id: ${r.id}`);
    }
    restaurantIds.add(r.id);
  }

  // Assert unique dish IDs & valid restaurant FK
  const dishIds = new Set<string>();
  for (const d of dishes) {
    if (dishIds.has(d.id)) {
      throw new Error(`Duplicate dish id: ${d.id}`);
    }
    if (!restaurantIds.has(d.restaurant_id)) {
      throw new Error(`Orphan dish ${d.id} references missing restaurant_id ${d.restaurant_id}`);
    }
    dishIds.add(d.id);
  }

  return { restaurants, dishes, intents };
}

// Execute when run directly via `tsx src/validate-dataset.ts`
const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const dataset = loadAndValidateDataset();
  const closedCount = dataset.restaurants.filter((r) => !r.is_open).length;
  const jainCount = dataset.dishes.filter((d) => d.jain_friendly).length;
  const spiceZeroCount = dataset.dishes.filter((d) => d.spice_level === 0).length;

  console.log("Dataset validation PASSED:");
  console.log(`  restaurants: ${dataset.restaurants.length} (${closedCount} closed)`);
  console.log(`  dishes:      ${dataset.dishes.length} (${jainCount} jain_friendly, ${spiceZeroCount} spice_level=0)`);
  console.log(`  intents:     ${dataset.intents.length}`);
}
