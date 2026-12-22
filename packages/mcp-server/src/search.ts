import type { Catalog, CatalogItem } from "@ui/registry/catalog";
import type { ComponentMeta } from "@ui/registry";

/** What people say on the left, what the catalog says on the right. */
const synonyms: Record<string, string[]> = {
  auth: ["login", "sign in", "authentication"],
  login: ["auth", "sign in"],
  signin: ["sign in", "auth"],
  signup: ["sign in", "onboarding"],
  modal: ["dialog", "confirm", "slide over"],
  popup: ["popover", "dialog"],
  sheet: ["drawer", "slide over"],
  navbar: ["navigation", "sidebar"],
  header: ["kpi", "navigation"],
  stats: ["kpi", "metric"],
  metrics: ["kpi", "metric"],
  graph: ["chart"],
  plot: ["chart"],
  grid: ["bento", "table"],
  datagrid: ["table"],
  banking: ["fintech", "transactions"],
  finance: ["fintech", "cashflow", "ledger"],
  payments: ["transactions", "checkout"],
  billing: ["pricing", "invoice"],
  subscription: ["pricing", "annual"],
  tasks: ["task", "issue", "kanban"],
  todo: ["task", "issue"],
  board: ["kanban"],
  jira: ["issue", "kanban"],
  chatbot: ["chat", "ai"],
  agent: ["ai", "chat"],
  copilot: ["ai", "chat"],
  darkmode: ["dark mode", "theme"],
  reviews: ["testimonial", "social proof"],
  testimonials: ["testimonial"],
  alerts: ["notification", "toast"],
  notifications: ["notification", "inbox"],
  ci: ["deploy", "build"],
  delete: ["danger", "destructive"],
  terminal: ["cli", "code"],
  wizard: ["onboarding", "steps"],
};

const stop = new Set(["a", "an", "and", "the", "with", "for", "of", "to", "in", "on", "my", "that", "i", "need", "want", "build", "make", "create", "component", "ui", "some", "like", "style", "page", "screen", "app"]);

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9+ ]+/g, " ").split(/\s+/).filter(Boolean);
/** Folds plurals and -ing forms, enough for interface vocabulary. */
const stem = (word: string) => (word.length > 4 ? word.replace(/(ies)$/, "y").replace(/(?:ing|es|s)$/, "") : word);

function score(meta: ComponentMeta, terms: string[], phrase: string): number {
  const fields: [string, number][] = [
    [meta.title, 10],
    [meta.name.replaceAll("-", " "), 10],
    [meta.keywords.join(" "), 7],
    [meta.inspiration.join(" "), 5],
    [meta.category, 4],
    [meta.description, 3],
    [meta.useWhen, 2],
  ];
  const stems = fields.map(([text, weight]) => [new Set(words(text).map(stem)), weight] as const);
  let total = 0;
  let matched = 0;
  for (const term of terms) {
    const options = [[term, 1] as const, ...(synonyms[term] ?? []).map((word) => [word, 0.6] as const)];
    let best = 0;
    for (const [option, factor] of options) {
      const parts = words(option).map(stem);
      for (const [set, weight] of stems) {
        if (parts.every((part) => set.has(part))) best = Math.max(best, weight * factor);
      }
    }
    if (best > 0) matched += 1;
    total += best;
  }
  if (!matched) return 0;
  if (meta.keywords.some((keyword) => keyword.includes(" ") && phrase.includes(keyword))) total += 8;
  // Covering the whole request beats a strong hit on one word of it.
  return total * (0.45 + 0.55 * (matched / terms.length));
}

export type SearchHit = { item: CatalogItem; score: number };

export function searchCatalog(catalog: Catalog, query: string, limit = 6): SearchHit[] {
  const phrase = words(query).join(" ");
  const all = words(query);
  const useful = all.filter((word) => !stop.has(word));
  const terms = useful.length ? useful : all;
  if (terms.length === 0) return [];
  const wantsPage = /\b(page|screen|dashboard|app|whole|full|template)\b/.test(phrase);

  return catalog.items
    .flatMap((item) => {
      if (!item.meta) return [];
      const base = score(item.meta, terms, phrase);
      const value = item.meta.kind === "template" ? base * (wantsPage ? 1.15 : 0.7) : base;
      return value > 1.5 ? [{ item, score: Math.round(value * 10) / 10 }] : [];
    })
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    .slice(0, limit);
}
