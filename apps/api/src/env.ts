import dotenv from "dotenv";

// Load monorepo root .env when running from apps/api workspace.
dotenv.config({ path: "../../.env" });
dotenv.config();
