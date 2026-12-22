import type { Catalog, CatalogItem } from "./catalog";

/**
 * Translates catalog items to the shadcn registry format.
 *
 * Free dependencies are absolute URLs, so `npx shadcn add <url>` works in any
 * project. Pro dependencies use the namespace, because the shadcn CLI only
 * sends the license header to a registry configured in components.json.
 */
export function toShadcnItem(catalog: Catalog, item: CatalogItem, options: { baseUrl: string; namespace: string }) {
  const { baseUrl, namespace } = options;
  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: item.name,
    type: item.type,
    title: item.title,
    description: item.description,
    dependencies: Object.entries(item.dependencies).map(([name, version]) => `${name}@${version}`),
    registryDependencies: item.registryDependencies
      // Every shadcn project already has lib/utils.ts with `cn`.
      .filter((name) => name !== "utils")
      .map((name) => {
        const dependency = catalog.items.find((entry) => entry.name === name);
        return dependency?.tier === "pro" ? `@${namespace}/${name}` : `${baseUrl}/r/${name}.json`;
      }),
    ...(item.files.length > 0 && {
      files: item.files.map((file) => ({ path: file.path, type: file.type, content: file.content })),
    }),
    ...(item.cssVars && { cssVars: item.cssVars }),
    ...(item.css && { css: item.css }),
    ...(item.meta && {
      categories: [item.meta.category],
      docs: `${baseUrl}/components/${item.name}`,
      meta: { tier: item.tier, inspiration: item.meta.inspiration, useWhen: item.meta.useWhen },
    }),
  };
}

/** The registry.json index: names and metadata only, never source. */
export function toShadcnIndex(catalog: Catalog, options: { name: string; homepage: string; baseUrl: string; namespace: string }) {
  return {
    $schema: "https://ui.shadcn.com/schema/registry.json",
    name: options.name,
    homepage: options.homepage,
    items: catalog.items.map((item) => {
      const { $schema: _schema, files, ...rest } = toShadcnItem(catalog, item, options);
      return { ...rest, files: files?.map(({ path, type }) => ({ path, type })) ?? [] };
    }),
  };
}
