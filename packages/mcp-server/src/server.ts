import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { categories, inspirations } from "@ui/registry";
import { findItem, resolveTree, type CatalogItem } from "@ui/registry/catalog";
import { darkTokens, lightTokens, baseTokens, tokensUsedBy } from "@ui/registry/tokens";
import { brand, licenseEnvVar, runs } from "../../../brand.config";
import { auditRules, auditUi } from "./audit";
import { buildPlan, planToMarkdown } from "./plan";
import { searchCatalog } from "./search";
import type { CatalogSource } from "./source";

export const serverInfo = { name: brand.slug, title: brand.name, version: "0.1.0" };

const instructions = `${brand.name} gives you finished React components, so you do not have to invent interface code.

When the user asks for UI:
1. Call install_plan with their goal for a page, or search_components for a single part.
2. Call get_component for each part and use the source as it is. Change data and copy, not the structure.
3. Style anything you write yourself with get_design_tokens. Never use raw colours.
4. Call audit_ui on every file you wrote and fix the findings before you say you are done.

Free components need no account. Pro components need ${licenseEnvVar}.`;

const categoryIds = categories.map((category) => category.id) as [string, ...string[]];
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const summary = (item: CatalogItem) => ({
  name: item.name,
  title: item.title,
  tier: item.tier,
  kind: item.meta!.kind,
  category: item.meta!.category,
  inspiration: item.meta!.inspiration,
  description: item.description,
  use_when: item.meta!.useWhen,
  install: `npx ${runs.cli} add ${item.name}`,
});

const reply = (text: string, structuredContent?: Record<string, unknown>): CallToolResult => ({ content: [{ type: "text", text }], ...(structuredContent && { structuredContent }) });
const failure = (text: string, structuredContent?: Record<string, unknown>): CallToolResult => ({ ...reply(text, structuredContent), isError: true });

const fence = (path: string, code: string) => `### ${path}\n\n\`\`\`${path.endsWith(".css") ? "css" : "tsx"}\n${code.trimEnd()}\n\`\`\``;

export function createMcpServer(source: CatalogSource) {
  const { catalog } = source;
  const server = new McpServer(serverInfo, { instructions, capabilities: { tools: {} } });

  server.registerTool(
    "list_components",
    {
      title: "List components",
      description: "List available components and page templates. Filter by category, tier or the product family the pattern follows.",
      inputSchema: {
        category: z.enum(categoryIds).optional().describe("Product area"),
        tier: z.enum(["free", "pro"]).optional().describe("free is MIT licensed, pro needs a license key"),
        inspiration: z.enum(inspirations).optional().describe("Product family, for example linear or mercury"),
        kind: z.enum(["component", "template"]).optional().describe("template is a whole page"),
      },
      annotations: readOnly,
    },
    async ({ category, tier, inspiration, kind }) => {
      const items = catalog.items
        .filter((item) => item.meta)
        .filter((item) => (!category || item.meta!.category === category) && (!tier || item.tier === tier) && (!kind || item.meta!.kind === kind) && (!inspiration || item.meta!.inspiration.includes(inspiration)))
        .map(summary);
      const text = items.length ? items.map((item) => `- ${item.name} (${item.tier}${item.kind === "template" ? ", template" : ""}): ${item.description}`).join("\n") : "Nothing matches these filters. Call list_components without filters to see everything.";
      return reply(`${items.length} found\n\n${text}`, { count: items.length, components: items });
    },
  );

  server.registerTool(
    "search_components",
    {
      title: "Search components",
      description: 'Find components by what the interface has to do, for example "fintech KPI header", "kanban board" or "confirm before delete".',
      inputSchema: {
        query: z.string().min(2).max(200).describe("The UI goal in plain words"),
        limit: z.number().int().min(1).max(12).default(5),
      },
      annotations: readOnly,
    },
    async ({ query, limit }) => {
      const hits = searchCatalog(catalog, query, limit);
      if (hits.length === 0) {
        return reply(`Nothing in the catalog fits "${query}". Build it with get_design_tokens so it matches, then check it with audit_ui.`, { query, results: [] });
      }
      const results = hits.map(({ item, score }) => ({ ...summary(item), score }));
      return reply(results.map((hit, index) => `${index + 1}. ${hit.name} (${hit.tier}): ${hit.description}\n   Use when: ${hit.use_when}`).join("\n"), { query, results });
    },
  );

  server.registerTool(
    "get_component",
    {
      title: "Get component source",
      description: "Get the full TSX source, dependencies, CSS tokens, a working example and usage rules for one component. Pro components need a license key.",
      inputSchema: {
        name: z.string().min(1).max(60).describe("Component name, for example kpi-strip"),
        include_dependencies: z.boolean().default(true).describe("Also return the hooks and components it imports"),
      },
      annotations: { ...readOnly, openWorldHint: true },
    },
    async ({ name, include_dependencies }) => {
      const entry = findItem(catalog, name);
      if (!entry?.meta) {
        const close = searchCatalog(catalog, name.replaceAll("-", " "), 3).map((hit) => hit.item.name);
        return failure(`There is no component called "${name}".${close.length ? ` Did you mean ${close.join(", ")}?` : " Call list_components to see all names."}`);
      }

      const tree = include_dependencies ? resolveTree(catalog, [name]) : [entry];
      const items: CatalogItem[] = [];
      for (const item of tree) {
        if (item.tier === "free") {
          items.push(item);
          continue;
        }
        const unlocked = await source.unlock(item.name);
        if (!unlocked.ok) {
          const alternative = entry.meta.freeAlternative;
          const checkout = `https://${brand.domain}/pricing?from=mcp&component=${name}`;
          return failure(
            [
              `${entry.title} is a Pro component. ${unlocked.reason}`,
              `To unlock it, set ${licenseEnvVar} in the MCP config. Licenses: ${checkout}`,
              ...(alternative ? [`Free alternative you can use now: ${alternative}. Call get_component with that name.`] : []),
              "Do not recreate the Pro component from its description. Offer the user the license or the free alternative.",
            ].join("\n"),
            { locked: true, name, tier: "pro", reason: unlocked.reason, free_alternative: alternative ?? null, unlock_url: checkout, preview_url: `https://${brand.domain}/components/${name}` },
          );
        }
        items.push(unlocked.item);
      }

      const files = items.flatMap((item) => item.files);
      const dependencies = Object.assign({}, ...items.map((item) => item.dependencies)) as Record<string, string>;
      const meta = entry.meta;
      const tokens = tokensUsedBy(files.map((file) => file.content).join("\n"));
      const text = [
        `# ${entry.title}`,
        entry.description,
        `Use when: ${meta.useWhen}\nAvoid when: ${meta.avoidWhen}`,
        `## Install\n\n\`npx ${runs.cli} add ${name}\`\n\nOr write the files below yourself and run \`npm install ${Object.keys(dependencies).join(" ")}\`. They need the tokens below.`,
        `## Rules\n\n${meta.guidelines.map((rule) => `- ${rule}`).join("\n")}`,
        `## Source\n\n${files.map((file) => fence(file.path, file.content)).join("\n\n")}`,
        `## CSS tokens\n\nThis component uses ${tokens.names.length} tokens. \`npx ${runs.cli} init\` adds the full set, or put these after \`@import "tailwindcss"\`. Skip names your theme already has.\n\n\`\`\`css\n${tokens.css.trimEnd()}\n\`\`\``,
        `## Example\n\n\`\`\`tsx\n${entry.example?.trimEnd()}\n\`\`\``,
      ].join("\n\n");
      return reply(text, { locked: false, ...summary(entry), files, dependencies, css_tokens: tokens, exports: meta.exports, guidelines: meta.guidelines, avoid_when: meta.avoidWhen, example: entry.example });
    },
  );

  server.registerTool(
    "get_design_tokens",
    {
      title: "Get design tokens",
      description: "Get the CSS variables for light and dark mode, plus the rules for using them. Call this before writing any styles by hand.",
      inputSchema: { format: z.enum(["css", "json"]).default("css") },
      annotations: readOnly,
    },
    async ({ format }) => {
      const tokens = { base: baseTokens, light: lightTokens, dark: darkTokens };
      const rules = catalog.tokenRules;
      const body = format === "css" ? `\`\`\`css\n${catalog.tokensCss.trimEnd()}\n\`\`\`` : `\`\`\`json\n${JSON.stringify(tokens, null, 2)}\n\`\`\``;
      return reply(`Put this in the global stylesheet after \`@import "tailwindcss"\`.\n\n${body}\n\n## Rules\n\n${rules.map((rule) => `- ${rule}`).join("\n")}`, { ...tokens, css: catalog.tokensCss, rules });
    },
  );

  server.registerTool(
    "install_plan",
    {
      title: "Plan a page",
      description: "Get the exact files, install command and page code for a goal such as \"finance dashboard\" or \"sign-in page\".",
      inputSchema: {
        goal: z.string().min(3).max(300).describe("The page the user wants"),
        components: z.array(z.string().max(60)).max(12).optional().describe("Use exactly these components instead of choosing from the goal"),
        framework: z.enum(["next", "vite"]).default("next"),
        package_manager: z.enum(["npm", "pnpm", "bun", "yarn"]).default("npm"),
      },
      annotations: { ...readOnly, openWorldHint: true },
    },
    async (input) => {
      const licensed = (await source.checkLicense()) === null;
      const plan = buildPlan(catalog, input, licensed);
      if (plan.components.length === 0 && plan.locked.length === 0) {
        return failure(`No component fits "${input.goal}". Describe what the page has to do, or call list_components.`);
      }
      return reply(planToMarkdown(plan), plan);
    },
  );

  server.registerTool(
    "audit_ui",
    {
      title: "Audit UI code",
      description: `Check TSX for ${auditRules.length} habits that make interfaces look generated or break accessibility. Returns line numbers and fixes. The code is not stored.`,
      inputSchema: { code: z.string().min(1).max(60_000).describe("TSX or JSX source") },
      annotations: readOnly,
    },
    async ({ code }) => {
      const findings = auditUi(code);
      const fixes = findings.filter((finding) => finding.severity === "fix").length;
      const text = findings.length
        ? findings.map((finding) => `- ${finding.severity === "fix" ? "Fix" : "Consider"}: ${finding.title}, line ${finding.lines.join(", ")}\n  ${finding.fix}${finding.component ? ` Component: ${finding.component}.` : ""}`).join("\n")
        : `Clean. ${auditRules.length} rules passed.`;
      return reply(text, { passed: fixes === 0, rules_checked: auditRules.length, findings });
    },
  );

  return server;
}
