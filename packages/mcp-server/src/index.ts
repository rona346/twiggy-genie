import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

/**
 * Factory for the Twiggy Genie MCP server using the official TypeScript SDK
 * and Streamable HTTP transport. Tools and resources will be registered in
 * subsequent implementation phases.
 */
export function createMcpServer(): McpServer {
  return new McpServer({
    name: "twiggy-genie-mcp-server",
    version: "0.1.0",
  });
}

export { StreamableHTTPServerTransport };
