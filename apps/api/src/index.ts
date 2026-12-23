import "./env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type Express } from "express";
import { errorHandler } from "./errors.js";
import { createAuthRouter } from "./routes/auth.js";
import { createCartRouter } from "./routes/cart.js";
import { createOrdersRouter } from "./routes/orders.js";
import { createRestaurantsRouter } from "./routes/restaurants.js";

/**
 * Creates the Express application instance for the Twiggy Commerce API.
 */
export function createApp(): Express {
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
    }),
  );
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use("/api", createAuthRouter());
  app.use("/api/restaurants", createRestaurantsRouter());
  app.use("/api/cart", createCartRouter());
  app.use("/api/orders", createOrdersRouter());

  app.use(errorHandler);

  return app;
}

export function startServer(): void {
  const app = createApp();
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  const host = "0.0.0.0";

  app.listen(port, host, () => {
    console.log(`Twiggy Commerce API listening on ${host}:${port}`);
  });
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startServer();
}
