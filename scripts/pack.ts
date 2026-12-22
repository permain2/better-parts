/**
 * Builds the two npm packages into dist-npm/ under their public names.
 * Nothing is published. The build fails if Pro source ends up in either one.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { brand, mcpRegistryName, packages } from "../brand.config";
import type { Catalog } from "../packages/registry/src/catalog";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist-npm");
const { version } = JSON.parse(readFileSync(join(root, "packages/registry/package.json"), "utf8")) as { version: string };
// The public repository has no full catalog, so there is nothing to leak from there.
const fullCatalog = join(root, "packages/registry/dist/data/full.json");
const pro = existsSync(fullCatalog) ? (JSON.parse(readFileSync(fullCatalog, "utf8")) as Catalog).items.filter((entry) => entry.tier === "pro") : [];

const targets = [
  { folder: "cli", name: packages.cli, bin: brand.slug, entry: "packages/cli/src/bin.ts", description: `Add ${brand.name} components to your project` },
  { folder: "mcp", name: packages.mcp, bin: `${brand.slug}-mcp`, entry: "packages/mcp-server/src/stdio.ts", description: `MCP server for ${brand.name}` },
];

rmSync(out, { recursive: true, force: true });
for (const target of targets) {
  const folder = join(out, target.folder);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "index.js");
  await build({
    entryPoints: [join(root, target.entry)],
    outfile: file,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    minifySyntax: true,
    legalComments: "none",
    logLevel: "warning",
    banner: { js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  });
  chmodSync(file, 0o755);

  const code = readFileSync(file, "utf8");
  for (const item of pro) {
    // The teaser shows the first lines on purpose. Anything after it is a leak.
    const secret = item.files.at(-1)!.content.split("\n").slice(-12, -4).join("\n");
    if (code.includes(JSON.stringify(secret).slice(1, -1)) || code.includes(secret)) throw new Error(`${target.name} contains Pro source: ${item.name}`);
  }

  writeFileSync(
    join(folder, "package.json"),
    `${JSON.stringify({ name: target.name, version, description: target.description, license: "MIT", type: "module", bin: { [target.bin]: "index.js" }, files: ["index.js", "README.md", "LICENSE"], engines: { node: ">=20" }, publishConfig: { access: "public" }, ...(target.folder === "mcp" && { mcpName: mcpRegistryName }) }, null, 2)}\n`,
  );
  writeFileSync(join(folder, "LICENSE"), readFileSync(join(root, "LICENSE"), "utf8").split("\n----\n")[0]!);
  writeFileSync(join(folder, "README.md"), `# ${target.name}\n\n${target.description}.\n\n\`\`\`sh\nnpx ${target.name}${target.folder === "cli" ? " add kpi-strip" : ""}\n\`\`\`\n`);
  console.log(`${target.name} ${version}: ${(code.length / 1024).toFixed(0)} kB, no Pro source`);
}
