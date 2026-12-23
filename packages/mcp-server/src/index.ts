import "./env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import cors from "cors";
import express, { type Express } from "express";
import { requireMcpAuth, type McpAuthContext } from "./auth.js";
import { registerTwiggyTools } from "./tools.js";

const DEFAULT_API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:4000";

export function createMcpServer(
  auth?: McpAuthContext,
  apiBaseUrl: string = DEFAULT_API_BASE_URL,
): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp-server",
    version: "0.1.0",
  });

  if (auth) {
    registerTwiggyTools(server, auth, apiBaseUrl);
  }

  return server;
}

export function createMcpApp(apiBaseUrl: string = DEFAULT_API_BASE_URL): Express {
  const app = express();
  const mcpPath = process.env.MCP_PATH ?? "/mcp";

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
    }),
  );
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.post(mcpPath, requireMcpAuth, async (req, res) => {
    const auth = req.mcpAuth!;
    const server = createMcpServer(auth, apiBaseUrl);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: "Internal MCP server error",
          },
          id: null,
        });
      }
    }
  });

  app.get(mcpPath, (_req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST /mcp for stateless Streamable HTTP requests.",
      },
      id: null,
    });
  });

  app.delete(mcpPath, (_req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed.",
      },
      id: null,
    });
  });

  return app;
}

export function startMcpServer(): void {
  const app = createMcpApp();
  const port = Number(process.env.PORT ?? process.env.MCP_PORT ?? 4001);
  const host = "0.0.0.0";
  const mcpPath = process.env.MCP_PATH ?? "/mcp";

  app.listen(port, host, () => {
    console.log(`Twiggy Genie MCP Server listening on ${host}:${port}${mcpPath}`);
  });
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startMcpServer();
}

export { StreamableHTTPServerTransport };
export * from "./schemas.js";
export * from "./auth.js";
export * from "./tools.js";
