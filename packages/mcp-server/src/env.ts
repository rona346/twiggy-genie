import dotenv from "dotenv";

// Load monorepo root .env when running from packages/mcp-server workspace.
dotenv.config({ path: "../../.env" });
dotenv.config();
