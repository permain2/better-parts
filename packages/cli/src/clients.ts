import { brand, defaultRegistryUrl, licenseEnvVar, registryEnvVar, runs } from "../../../brand.config";

/** MCP setup for each coding agent. Used by the CLI, the website and the dashboard. */
export type ClientId = "claude" | "cursor" | "windsurf" | "gemini";

export const clients: { id: ClientId; label: string }[] = [
  { id: "claude", label: "Claude Code" },
  { id: "cursor", label: "Cursor" },
  { id: "windsurf", label: "Windsurf" },
  { id: "gemini", label: "Gemini CLI" },
];

const paths: Record<ClientId, string> = {
  claude: "Run in your project",
  cursor: ".cursor/mcp.json",
  windsurf: "~/.codeium/windsurf/mcp_config.json",
  gemini: ".gemini/settings.json",
};

export type ClientSetup = { id: ClientId; label: string; path: string; code: string; shell: boolean };

export function clientSetup(id: ClientId, options: { licenseKey?: string; registryUrl?: string } = {}): ClientSetup {
  const env = {
    ...(options.licenseKey && { [licenseEnvVar]: options.licenseKey }),
    ...(options.registryUrl && options.registryUrl !== defaultRegistryUrl && { [registryEnvVar]: options.registryUrl }),
  };
  const label = clients.find((client) => client.id === id)!.label;
  if (id === "claude") {
    const flags = Object.entries(env).map(([name, value]) => ` --env ${name}=${value}`).join("");
    return { id, label, path: paths.claude, shell: true, code: `claude mcp add ${brand.slug}${flags} -- npx -y ${runs.mcp}` };
  }
  const config = { mcpServers: { [brand.slug]: { command: "npx", args: ["-y", runs.mcp], ...(Object.keys(env).length > 0 && { env }) } } };
  // Short arrays stay on one line, the way people write them by hand.
  const code = JSON.stringify(config, null, 2).replace(/\[\s+([^\]]+?)\s+\]/g, (_, list: string) => `[${list.replace(/\s*\n\s*/g, " ")}]`);
  return { id, label, path: paths[id], shell: false, code };
}

export const allClientSetups = (options?: Parameters<typeof clientSetup>[1]) => clients.map((client) => clientSetup(client.id, options));
