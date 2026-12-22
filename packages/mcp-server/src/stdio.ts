/**
 * The npm entry point: `npx @scope/mcp`. Speaks MCP over stdin and stdout.
 * Bundled with the public catalog only. See source.ts for how Pro works.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Catalog } from "@ui/registry/catalog";
import free from "@ui/registry/data/free.json";
import { defaultRegistryUrl, licenseEnvVar, registryEnvVar } from "../../../brand.config";
import { createMcpServer } from "./server";
import { publicSource } from "./source";

const flag = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
};

const server = createMcpServer(
  publicSource({
    free: free as unknown as Catalog,
    registryUrl: flag("registry") ?? process.env[registryEnvVar] ?? defaultRegistryUrl,
    licenseKey: flag("key") ?? process.env[licenseEnvVar],
  }),
);

await server.connect(new StdioServerTransport());
// stdout belongs to the protocol, so status goes to stderr.
process.stderr.write("MCP server ready on stdio\n");
