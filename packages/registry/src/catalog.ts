import type { ComponentMeta, Tier } from "./manifest";

export type CatalogFile = {
  /** Where the file goes in the user's project, relative to the source root. */
  path: string;
  type: "registry:component" | "registry:hook" | "registry:lib";
  content: string;
};

/** One exported type: a component's props, or a shape they are made of. */
export type ApiType = {
  name: string;
  component: boolean;
  fields: { name: string; type: string; required: boolean; about: string }[];
};

/** One installable unit. Support items (hooks, tokens) have no meta. */
export type CatalogItem = {
  name: string;
  tier: Tier;
  type: "registry:component" | "registry:block" | "registry:hook" | "registry:lib" | "registry:theme";
  title: string;
  description: string;
  meta?: ComponentMeta;
  /** Empty in the public catalog when the item is Pro. */
  files: CatalogFile[];
  /** npm packages with versions. */
  dependencies: Record<string, string>;
  /** Other items in this catalog. */
  registryDependencies: string[];
  /** Working usage example. Free for every item: it only shows the public API. */
  example?: string;
  /** First lines of a Pro file, shown on the locked code tab. */
  teaser?: string;
  /** Props and types, for the page of the part. Pro items lose it in the public catalog. */
  api?: ApiType[];
  bytes: number;
  lines: number;
  cssVars?: { theme?: Record<string, string>; light?: Record<string, string>; dark?: Record<string, string> };
  /** Extra rules, in the nested form the shadcn CLI merges into the global stylesheet. */
  css?: Record<string, unknown>;
};

export type Catalog = {
  version: string;
  tokensCss: string;
  tokenRules: string[];
  items: CatalogItem[];
};

export function findItem(catalog: Catalog, name: string) {
  return catalog.items.find((item) => item.name === name);
}

/** The item and everything it needs, dependencies first. */
export function resolveTree(catalog: Catalog, names: string[]): CatalogItem[] {
  const seen = new Set<string>();
  const ordered: CatalogItem[] = [];
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    const item = findItem(catalog, name);
    if (!item) throw new Error(`Unknown component: ${name}`);
    item.registryDependencies.forEach(visit);
    ordered.push(item);
  };
  names.forEach(visit);
  return ordered;
}

export function mergeDependencies(items: CatalogItem[]): Record<string, string> {
  return Object.assign({}, ...items.map((item) => item.dependencies));
}
