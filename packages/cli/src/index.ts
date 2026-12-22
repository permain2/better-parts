/**
 * npx <brand> init | add | list | mcp
 *
 * Free components are inside the package, so adding them needs no network
 * beyond npm. Pro components are fetched with the license key.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { mergeDependencies, resolveTree, type Catalog, type CatalogItem } from "@ui/registry/catalog";
import free from "@ui/registry/data/free.json";
import { missingTokensCss } from "@ui/registry/tokens";
import { brand, defaultRegistryUrl, licenseEnvVar, registryEnvVar, runs } from "../../../brand.config";
import { clientSetup, clients, type ClientId } from "./clients";

const catalog = free as unknown as Catalog;

export class CliError extends Error {}

const color = (code: number) => (text: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\u001b[${code}m${text}\u001b[0m` : text);
const dim = color(2);
const bold = color(1);
const say = (line = "") => process.stdout.write(`${line}\n`);

const help = `${bold(brand.name)}

  npx ${runs.cli} init                 Add the design tokens and the cn helper
  npx ${runs.cli} add <name...>        Copy components into your project
  npx ${runs.cli} list                 Show every component
  npx ${runs.cli} mcp [client]         Print the MCP setup (${clients.map((client) => client.id).join(", ")})

  --cwd <path>       Project folder
  --key <license>    Pro license key. Defaults to ${licenseEnvVar}
  --overwrite        Replace files you have changed
  --dry-run          Show what would be written
  --no-install       Skip installing npm packages`;

type Project = { cwd: string; source: string; cssFile: string | null; packageManager: "npm" | "pnpm" | "bun" | "yarn" };

function readProject(cwd: string): Project {
  if (!existsSync(join(cwd, "package.json"))) throw new CliError(`No package.json in ${cwd}. Run this inside your project.`);
  const source = existsSync(join(cwd, "src")) ? join(cwd, "src") : cwd;
  const cssFile = ["app/globals.css", "src/app/globals.css", "src/styles/globals.css", "styles/globals.css", "src/index.css", "src/app.css", "app/app.css", "src/style.css"].map((path) => join(cwd, path)).find((path) => existsSync(path)) ?? null;
  const packageManager = existsSync(join(cwd, "pnpm-lock.yaml")) ? "pnpm" : existsSync(join(cwd, "bun.lock")) || existsSync(join(cwd, "bun.lockb")) ? "bun" : existsSync(join(cwd, "yarn.lock")) ? "yarn" : "npm";
  return { cwd, source, cssFile, packageManager };
}

function init(project: Project, dryRun: boolean) {
  const { cssFile, cwd, source } = project;
  if (!cssFile) throw new CliError('No global stylesheet found. Create one with `@import "tailwindcss";` and run init again.');
  const css = readFileSync(cssFile, "utf8");
  if (!/@import\s+["']tailwindcss["']/.test(css)) throw new CliError(`${relative(cwd, cssFile)} does not import Tailwind CSS v4. Add \`@import "tailwindcss";\` first.`);

  // `--primary` marks a real theme. A new Next.js app only has --background and --foreground, and no dark class to go with them.
  const hasTheme = /--primary\s*:/.test(css);
  const addition = hasTheme ? missingTokensCss(css) : catalog.tokensCss;
  const file = relative(cwd, cssFile);
  if (!addition) {
    say(`${file} already has the tokens.`);
  } else {
    if (!dryRun) writeFileSync(cssFile, `${css.trimEnd()}\n\n${addition}`);
    say(hasTheme ? `Kept your theme. ${dryRun ? "Would add" : "Added"} the missing tokens to ${file}` : `${dryRun ? "Would add" : "Added"} tokens to ${file}`);
  }
  const utils = catalog.items.find((item) => item.name === "utils")!;
  writeFiles(project, [utils], { overwrite: false, dryRun });
  return utils.dependencies;
}

async function unlock(name: string, key: string | undefined, registryUrl: string): Promise<CatalogItem> {
  const pricing = `https://${brand.domain}/pricing`;
  if (!key) throw new CliError(`${name} is a Pro component. Set ${licenseEnvVar} or pass --key. Licenses: ${pricing}`);
  let response: Response;
  try {
    response = await fetch(`${registryUrl.replace(/\/$/, "")}/api/registry/${encodeURIComponent(name)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new CliError(`Could not reach ${registryUrl} to fetch ${name}. Check your connection and try again.`);
  }
  const body = (await response.json().catch(() => ({}))) as CatalogItem & { error?: string };
  if (!response.ok) throw new CliError(`${name}: ${body.error ?? `the registry answered ${response.status}`}`);
  return body;
}

type WriteResult = { written: string[]; unchanged: string[]; kept: string[] };

function writeFiles(project: Project, items: CatalogItem[], options: { overwrite: boolean; dryRun: boolean }): WriteResult {
  const result: WriteResult = { written: [], unchanged: [], kept: [] };
  for (const file of items.flatMap((item) => item.files)) {
    // Paths come from a remote registry. Accept only the folders we publish to.
    if (!/^(components|hooks|lib)\/[a-z0-9-]+\.tsx?$/.test(file.path)) throw new CliError(`Refusing to write outside the project: ${file.path}`);
    const target = join(project.source, file.path);
    const shown = relative(project.cwd, target);
    if (existsSync(target)) {
      if (readFileSync(target, "utf8") === file.content) {
        result.unchanged.push(shown);
        continue;
      }
      if (!options.overwrite) {
        result.kept.push(shown);
        continue;
      }
    }
    if (!options.dryRun) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
    result.written.push(shown);
  }
  return result;
}

function installPackages(project: Project, dependencies: Record<string, string>) {
  const pkg = JSON.parse(readFileSync(join(project.cwd, "package.json"), "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const missing = Object.entries(dependencies).filter(([name]) => !pkg.dependencies?.[name] && !pkg.devDependencies?.[name]);
  if (missing.length === 0) return;
  const specs = missing.map(([name, version]) => `${name}@${version}`);
  say(dim(`Installing ${missing.map(([name]) => name).join(", ")}`));
  const run = spawnSync(project.packageManager, [project.packageManager === "npm" ? "install" : "add", ...specs], { cwd: project.cwd, stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32" });
  if (run.status !== 0) throw new CliError(`Could not install packages. Run: ${project.packageManager} ${project.packageManager === "npm" ? "install" : "add"} ${specs.join(" ")}`);
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      cwd: { type: "string" },
      key: { type: "string" },
      registry: { type: "string" },
      overwrite: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "no-install": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, ...names] = positionals;
  const dryRun = values["dry-run"];
  const registryUrl = values.registry ?? process.env[registryEnvVar] ?? defaultRegistryUrl;
  const key = values.key ?? process.env[licenseEnvVar];

  if (!command || values.help) {
    say(help);
    return 0;
  }

  if (command === "list") {
    for (const tier of ["free", "pro"] as const) {
      say(bold(tier === "free" ? "Free, MIT license" : "Pro"));
      for (const item of catalog.items.filter((entry) => entry.meta && entry.tier === tier)) say(`  ${item.name.padEnd(20)} ${dim(item.description)}`);
      say();
    }
    return 0;
  }

  if (command === "mcp") {
    const wanted = names[0] as ClientId | undefined;
    if (wanted && !clients.some((client) => client.id === wanted)) throw new CliError(`Unknown client "${wanted}". Choose ${clients.map((client) => client.id).join(", ")}.`);
    for (const { id } of wanted ? [{ id: wanted }] : clients) {
      const setup = clientSetup(id, { licenseKey: key, registryUrl });
      say(`${bold(setup.label)} ${dim(setup.path)}\n${setup.code}\n`);
    }
    return 0;
  }

  const project = readProject(values.cwd ?? process.cwd());

  if (command === "init") {
    const dependencies = init(project, dryRun);
    if (!values["no-install"] && !dryRun) installPackages(project, dependencies);
    say(`Next: npx ${runs.cli} add kpi-strip`);
    return 0;
  }

  if (command === "add") {
    if (names.length === 0) throw new CliError(`Name at least one component. See npx ${runs.cli} list.`);
    const unknown = names.filter((name) => !catalog.items.some((item) => item.name === name));
    if (unknown.length) throw new CliError(`No component called ${unknown.join(", ")}. See npx ${runs.cli} list.`);

    // Fetch everything first, so a license problem never leaves half an install.
    const tree = await Promise.all(resolveTree(catalog, names).map((item) => (item.tier === "pro" ? unlock(item.name, key, registryUrl) : item)));
    const result = writeFiles(project, tree, { overwrite: values.overwrite, dryRun });
    for (const path of result.written) say(`${dryRun ? "Would write" : "Wrote"} ${path}`);
    for (const path of result.kept) say(`Kept your version of ${path}. Use --overwrite to replace it.`);
    if (result.written.length === 0 && result.kept.length === 0) say("Everything is already up to date.");
    if (!values["no-install"] && !dryRun) installPackages(project, mergeDependencies(tree));

    const hasTokens = project.cssFile && /--brand-soft\s*:/.test(readFileSync(project.cssFile, "utf8"));
    if (!hasTokens) say(`\nThe design tokens are missing. Run: npx ${runs.cli} init`);
    return 0;
  }

  throw new CliError(`Unknown command "${command}". Run npx ${runs.cli} --help.`);
}
