import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "./server";
import type { CatalogSource } from "./source";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
};

export function bearer(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
}

/**
 * Streamable HTTP without sessions. Each request gets its own server, bound to
 * the license key in its Authorization header, so nothing leaks between users
 * and any instance can answer. Browser calls carry no cookies, so any origin
 * may use the endpoint.
 */
export async function handleMcpRequest(request: Request, sourceFor: (licenseKey: string | undefined) => CatalogSource): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") {
    // There is no server-initiated stream to open and no session to delete.
    return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Send JSON-RPC with POST." }, id: null }, { status: 405, headers: { ...cors, Allow: "POST, OPTIONS" } });
  }
  const server = createMcpServer(sourceFor(bearer(request)));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}
