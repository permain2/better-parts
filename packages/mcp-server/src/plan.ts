import { brand, licenseEnvVar, runs } from "../../../brand.config";
import { findItem, mergeDependencies, resolveTree, type Catalog, type CatalogItem } from "@ui/registry/catalog";
import { searchCatalog } from "./search";

/** Stems match from the start of a word, so "board" is not found in "dashboard". Add \\b to end one. */
const about = (...stems: string[]) => new RegExp(`\\b(?:${stems.join("|")})`);

/** Known pages. Anything else falls back to search. */
export const recipes: { id: string; match: RegExp; route: string; components: string[]; template?: string }[] = [
  { id: "finance-dashboard", match: about("financ", "fintech", "bank", "cash", "treasury", "ledger", "transaction", "accounting", "revenue", "expense"), route: "dashboard", components: ["app-sidebar", "source-freshness", "kpi-strip", "cashflow-chart", "ledger-table", "command-palette", "inbox-popover"], template: "finance-dashboard" },
  { id: "issue-tracker", match: about("issues?\\b", "tasks?\\b", "kanban", "projects?\\b", "sprint", "backlog", "boards?\\b", "todo", "crm", "(?:sales|deal) pipeline"), route: "issues", components: ["kanban-board", "issue-row", "status-picker", "command-palette", "toast-stack"], template: "issue-tracker" },
  { id: "developer-console", match: about("deploy", "developer", "api key", "webhook", "console", "devtool", "ci\\b", "build log"), route: "developers", components: ["deploy-timeline", "api-key-drawer", "code-tabs", "sparkline-card", "danger-confirm", "toast-stack"], template: "developer-console" },
  { id: "ai-workspace", match: about("ai\\b", "chat", "agent", "assistant", "copilot", "llm", "prompts?\\b"), route: "chat", components: ["app-sidebar", "ai-composer", "inbox-popover"], template: "ai-workspace" },
  { id: "pricing-page", match: about("pricing", "plans\\b", "upgrade", "paywall", "checkout", "billing"), route: "pricing", components: ["pricing-switcher", "proof-wall", "toast-stack"] },
  { id: "sign-in-page", match: about("sign.?in\\b", "log.?in\\b", "auth\\b", "authenticat", "passkey", "magic link"), route: "sign-in", components: ["sign-in-card", "toast-stack"] },
  { id: "onboarding", match: about("onboard", "getting started", "setup", "activation", "checklist"), route: "welcome", components: ["onboarding-steps", "code-tabs", "toast-stack"] },
  { id: "settings-page", match: about("setting", "account", "preference", "profile", "danger"), route: "settings", components: ["theme-switcher", "danger-confirm", "toast-stack"] },
  { id: "landing-page", match: about("landing", "marketing", "home ?page", "features", "bento"), route: "", components: ["bento-grid", "code-tabs", "proof-wall", "pricing-switcher"] },
];

export type PlanInput = {
  goal: string;
  components?: string[];
  framework: "next" | "vite";
  package_manager: "npm" | "pnpm" | "bun" | "yarn";
};

const install = { npm: "npm install", pnpm: "pnpm add", bun: "bun add", yarn: "yarn add" };
// Only npx and pnpm take a package from a URL, and npx comes with Node.
const run = { npm: "npx", pnpm: "pnpm dlx", bun: brand.npmPublished ? "bunx" : "npx", yarn: brand.npmPublished ? "yarn dlx" : "npx" };

/** Relative path from the project root, following the framework's default layout. */
const place = (path: string, framework: PlanInput["framework"]) => (framework === "vite" ? `src/${path}` : path);

function pageCode(items: CatalogItem[]) {
  const imports = items.map((item) => `import { ${item.meta!.exports[0]} } from "@/components/${item.name}";`).join("\n");
  const body = items.map((item) => `      {/* ${item.title}: ${item.meta!.guidelines[0]} */}\n      <${item.meta!.exports[0]} /* props: see get_component("${item.name}") */ />`).join("\n");
  return `${imports}\n\nexport default function Page() {\n  return (\n    <main className="mx-auto grid max-w-6xl gap-4 p-4 sm:p-6">\n${body}\n    </main>\n  );\n}\n`;
}

export function buildPlan(catalog: Catalog, input: PlanInput, licensed: boolean) {
  const goal = input.goal.toLowerCase();
  const recipe = input.components?.length ? undefined : recipes.find((entry) => entry.match.test(goal));
  const requested = input.components?.length ? input.components : (recipe?.components ?? searchCatalog(catalog, input.goal, 4).map((hit) => hit.item.name));
  const unknown = requested.filter((name) => !findItem(catalog, name)?.meta);
  const chosen = requested.filter((name) => !unknown.includes(name)).map((name) => findItem(catalog, name)!);

  const locked = licensed ? [] : chosen.filter((item) => item.tier === "pro");
  const lockedNames = new Set(locked.map((item) => item.name));
  const usable = chosen.filter((item) => !lockedNames.has(item.name));
  // A template already contains the page, so licensed users start from it.
  const template = licensed && recipe?.template ? findItem(catalog, recipe.template) : undefined;
  const targets = template ? [template] : usable;
  const tree = resolveTree(catalog, targets.map((item) => item.name));

  const needsLicense = targets.some((item) => item.tier === "pro");
  const dependencies = mergeDependencies(tree);
  const command = targets.length ? `${needsLicense ? `${licenseEnvVar}=<your key> ` : ""}${run[input.package_manager]} ${runs.cli} add ${targets.map((item) => item.name).join(" ")}` : null;
  const route = recipe?.route ?? "example";
  const pagePath = input.framework === "next" ? `app/${route ? `${route}/` : ""}page.tsx` : `src/pages/${route || "home"}.tsx`;

  const files = [
    ...tree.flatMap((item) =>
      item.files.length > 0
        ? item.files.map((file) => ({ path: place(file.path, input.framework), from: item.name, tier: item.tier }))
        : item.type === "registry:component" || item.type === "registry:block"
          ? [{ path: place(`components/${item.name}.tsx`, input.framework), from: item.name, tier: item.tier }]
          : [],
    ),
    { path: pagePath, from: "page", tier: "free" as const },
  ];

  return {
    goal: input.goal,
    recipe: recipe?.id ?? null,
    steps: [
      `If the project has no theme yet, run ${run[input.package_manager]} ${runs.cli} init. It adds the tokens and the cn helper.`,
      ...(command ? [`Run ${command}. This writes every file below except the page.`] : []),
      `Write ${pagePath} from the page code below and pass real data.`,
      "Call audit_ui on every file you wrote and fix what it reports.",
      "Check the page at 390 and 1440 pixels wide, in light and dark mode.",
    ],
    command,
    install_without_cli: Object.keys(dependencies).length ? `${install[input.package_manager]} ${Object.keys(dependencies).join(" ")}` : null,
    dependencies,
    files,
    components: targets.map((item) => ({ name: item.name, title: item.title, tier: item.tier, use_when: item.meta!.useWhen })),
    locked: locked.map((item) => ({ name: item.name, title: item.title, free_alternative: item.meta!.freeAlternative ?? null })),
    unknown,
    page: { path: pagePath, code: template ? template.example! : pageCode(targets) },
  };
}

export type InstallPlan = ReturnType<typeof buildPlan>;

export function planToMarkdown(plan: InstallPlan): string {
  const lines = [`# Install plan: ${plan.goal}`, "", ...plan.steps.map((step, index) => `${index + 1}. ${step}`), "", "## Files", "", ...plan.files.map((file) => `- \`${file.path}\`${file.tier === "pro" ? " (Pro)" : ""}`)];
  if (plan.install_without_cli) lines.push("", "## npm packages", "", "```sh", plan.install_without_cli, "```");
  lines.push("", `## ${plan.page.path}`, "", "```tsx", plan.page.code.trimEnd(), "```");
  if (plan.locked.length) {
    lines.push("", "## Not included: needs a Pro license", "", ...plan.locked.map((item) => `- ${item.title} (\`${item.name}\`)${item.free_alternative ? `. Free alternative: \`${item.free_alternative}\`` : ""}`), "", `Unlock at https://${brand.domain}/pricing, then set ${licenseEnvVar}.`);
  }
  if (plan.unknown.length) lines.push("", `Not in the catalog: ${plan.unknown.join(", ")}. Call search_components to find the right name.`);
  return lines.join("\n");
}
