import cors from "cors";
import dotenv from "dotenv";
import express, { type Express } from "express";

dotenv.config();

/**
 * Creates the Express application instance for the Twiggy Commerce API.
 * Routes and business logic will be registered in subsequent phases.
 */
export function createApp(): Express {
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
    }),
  );
  app.use(express.json());

  return app;
}

export function startServer(): void {
  const app = createApp();
  const port = Number(process.env.API_PORT ?? 4000);

  app.listen(port, () => {
    console.log(`Twiggy Commerce API listening on port ${port}`);
  });
}
