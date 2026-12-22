/**
 * Design tokens. One source for tokens.css, the shadcn `theme` registry item
 * and the MCP `get_design_tokens` tool.
 *
 * Names follow the shadcn/ui convention, so components drop into any project
 * that already uses it. The additions are brand, success, warning and motion.
 *
 * The accent has one job. `brand` marks what is selected, focused or being
 * pointed at. It is never decoration, and primary buttons are ink.
 */
export type TokenSet = Record<string, string>;

export const lightTokens: TokenSet = {
  background: "oklch(0.991 0.001 260)",
  foreground: "oklch(0.21 0.008 265)",
  card: "oklch(1 0 0)",
  "card-foreground": "oklch(0.21 0.008 265)",
  popover: "oklch(1 0 0)",
  "popover-foreground": "oklch(0.21 0.008 265)",
  primary: "oklch(0.225 0.008 265)",
  "primary-foreground": "oklch(0.985 0.001 260)",
  secondary: "oklch(0.958 0.002 260)",
  "secondary-foreground": "oklch(0.27 0.008 265)",
  muted: "oklch(0.968 0.002 260)",
  "muted-foreground": "oklch(0.485 0.012 262)",
  accent: "oklch(0.952 0.003 260)",
  "accent-foreground": "oklch(0.21 0.008 265)",
  border: "oklch(0.914 0.003 260)",
  input: "oklch(0.862 0.005 260)",
  ring: "oklch(0.54 0.2 259)",
  brand: "oklch(0.54 0.2 259)",
  "brand-foreground": "oklch(0.99 0.002 260)",
  "brand-soft": "oklch(0.958 0.02 259)",
  destructive: "oklch(0.545 0.195 25)",
  "destructive-foreground": "oklch(0.99 0.004 25)",
  "destructive-soft": "oklch(0.965 0.016 25)",
  success: "oklch(0.515 0.115 158)",
  "success-soft": "oklch(0.962 0.028 158)",
  warning: "oklch(0.545 0.115 68)",
  "warning-soft": "oklch(0.966 0.032 80)",
  "chart-1": "oklch(0.54 0.2 259)",
  "chart-2": "oklch(0.62 0.15 50)",
  "chart-3": "oklch(0.56 0.11 185)",
  "chart-4": "oklch(0.62 0.125 92)",
  "chart-5": "oklch(0.55 0.17 335)",
  "shadow-color": "oklch(0.295 0.035 304)",
};

export const darkTokens: TokenSet = {
  background: "oklch(0.152 0.004 262)",
  foreground: "oklch(0.95 0.002 260)",
  card: "oklch(0.18 0.005 262)",
  "card-foreground": "oklch(0.95 0.002 260)",
  popover: "oklch(0.21 0.006 262)",
  "popover-foreground": "oklch(0.95 0.002 260)",
  primary: "oklch(0.95 0.002 260)",
  "primary-foreground": "oklch(0.19 0.006 262)",
  secondary: "oklch(0.242 0.006 262)",
  "secondary-foreground": "oklch(0.93 0.002 260)",
  muted: "oklch(0.215 0.005 262)",
  "muted-foreground": "oklch(0.7 0.01 262)",
  accent: "oklch(0.25 0.007 262)",
  "accent-foreground": "oklch(0.96 0.002 260)",
  border: "oklch(0.27 0.006 262)",
  input: "oklch(0.335 0.008 262)",
  ring: "oklch(0.68 0.16 256)",
  brand: "oklch(0.68 0.16 256)",
  "brand-foreground": "oklch(0.16 0.02 262)",
  "brand-soft": "oklch(0.265 0.055 259)",
  destructive: "oklch(0.7 0.17 22)",
  "destructive-foreground": "oklch(0.16 0.02 22)",
  "destructive-soft": "oklch(0.262 0.055 22)",
  success: "oklch(0.765 0.14 160)",
  "success-soft": "oklch(0.262 0.045 160)",
  warning: "oklch(0.8 0.13 80)",
  "warning-soft": "oklch(0.275 0.045 75)",
  "chart-1": "oklch(0.68 0.16 256)",
  "chart-2": "oklch(0.7 0.145 52)",
  "chart-3": "oklch(0.64 0.11 185)",
  "chart-4": "oklch(0.7 0.13 92)",
  "chart-5": "oklch(0.64 0.17 335)",
  "shadow-color": "oklch(0.11 0.02 300)",
};

/** Theme-independent tokens. */
export const baseTokens: TokenSet = {
  radius: "0.5rem",
  "ease-out-quint": "cubic-bezier(0.22, 1, 0.36, 1)",
  "pop-shadow":
    "0 1px 2px color-mix(in oklab, var(--shadow-color) 6%, transparent), 0 10px 28px -10px color-mix(in oklab, var(--shadow-color) 22%, transparent)",
};

/** Tailwind v4 `@theme inline` mapping. */
export const themeMap: TokenSet = {
  ...Object.fromEntries(
    Object.keys(lightTokens)
      .filter((name) => name !== "shadow-color")
      .map((name) => [`color-${name}`, `var(--${name})`]),
  ),
  "radius-sm": "calc(var(--radius) - 4px)",
  "radius-md": "calc(var(--radius) - 2px)",
  "radius-lg": "var(--radius)",
  "radius-xl": "calc(var(--radius) + 4px)",
  "shadow-pop": "var(--pop-shadow)",
};

/** The rules an agent must follow when it writes UI with these tokens. */
export const tokenRules = [
  "Use token utilities (bg-card, text-muted-foreground, border-border). Never write a raw hex, rgb or oklch value in a component.",
  "The accent `brand` means selected, focused or pointed at. Primary buttons are ink (`bg-primary`), never brand.",
  "Separate regions with one hairline (`border-border`) or a surface step. Never both a border and a large shadow on the same box.",
  "Radius: controls rounded-lg (8px), cards and panels rounded-xl (12px), items inside a panel rounded-md (6px). Full pills only for status chips and switches.",
  "Interface text is 13px, supporting text 12px, page titles 20px or more at weight 500 to 600. Inputs are 16px below the sm breakpoint so iOS does not zoom.",
  "Chart series take chart-1 to chart-5 in that order, which keeps neighbours apart for colour-blind readers. A series that is only context is `muted-foreground`, not a colour.",
  "Every number that can change or be compared uses tabular-nums.",
  "Success, warning and destructive are for state only and always come with an icon or a word.",
  "No gradients on text, buttons or backgrounds. No glow. No emoji as icons.",
  "Motion is 120 to 260ms on transform, opacity or clip-path with --ease-out-quint, and it stops under prefers-reduced-motion.",
] as const;

/** Every component relies on this rule instead of repeating it. */
export const reducedMotion = {
  "@media (prefers-reduced-motion: reduce)": {
    "*, *::before, *::after": {
      "animation-duration": "1ms !important",
      "animation-iteration-count": "1 !important",
      "transition-duration": "1ms !important",
      "scroll-behavior": "auto !important",
    },
  },
};

const reducedMotionCss = Object.entries(reducedMotion)
  .map(([query, rules]) => `  ${query} {\n${Object.entries(rules).map(([selector, styles]) => `    ${selector} { ${Object.entries(styles).map(([name, value]) => `${name}: ${value};`).join(" ")} }`).join("\n")}\n  }`)
  .join("\n");

const block = (selector: string, tokens: TokenSet) =>
  `${selector} {\n${Object.entries(tokens)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join("\n")}\n}`;

/** The complete stylesheet a project needs, ready to paste under `@import "tailwindcss"`. */
export function tokensCss(): string {
  return [
    "/* Design tokens. Paste after @import \"tailwindcss\"; dark mode is the .dark class on <html>. */",
    "@custom-variant dark (&:where(.dark, .dark *));",
    block(":root", { ...baseTokens, ...lightTokens, "color-scheme": "light" }).replace(
      "--color-scheme",
      "color-scheme",
    ),
    block(".dark", { ...darkTokens, "color-scheme": "dark" }).replace("--color-scheme", "color-scheme"),
    block("@theme inline", themeMap),
    [
      "@layer base {",
      "  * { border-color: var(--border); }",
      "  body { background: var(--background); color: var(--foreground); }",
      "  :focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }",
      reducedMotionCss,
      "}",
    ].join("\n"),
  ].join("\n\n") + "\n";
}

const only = (tokens: TokenSet, keep: (name: string, value: string) => boolean): TokenSet => Object.fromEntries(Object.entries(tokens).filter(([name, value]) => keep(name, value)));

const blocks = (keepToken: (name: string) => boolean, keepMapping: (name: string, value: string) => boolean) =>
  ([[":root", only({ ...baseTokens, ...lightTokens }, keepToken)], [".dark", only(darkTokens, keepToken)], ["@theme inline", only(themeMap, keepMapping)]] as const)
    .filter(([, tokens]) => Object.keys(tokens).length > 0)
    .map(([selector, tokens]) => block(selector, tokens));

/**
 * What a project that already has a shadcn theme is missing. Its own colours
 * stay as they are. Null when it has everything.
 */
export function missingTokensCss(css: string): string | null {
  const missing = (name: string) => !new RegExp(`--${name}\\s*:`).test(css);
  const parts = blocks(missing, missing);
  if (!/@custom-variant\s+dark\b/.test(css)) parts.unshift("@custom-variant dark (&:where(.dark, .dark *));");
  if (!css.includes("prefers-reduced-motion")) parts.push(`@layer base {\n${reducedMotionCss}\n}`);
  return parts.length ? `${["/* Design tokens. Only what this theme did not have yet. */", ...parts].join("\n\n")}\n` : null;
}

/** The tokens a component uses, read from its utilities and var() calls, as CSS. */
export function tokensUsedBy(source: string): { names: string[]; css: string } {
  const uses = (name: string) => new RegExp(`-${name}(?![\\w-])`).test(source);
  const used = new Set(Object.keys({ ...baseTokens, ...lightTokens }).filter(uses));
  if (uses("pop")) used.add("pop-shadow").add("shadow-color");
  if (/\brounded-(?:sm|md|lg|xl)\b/.test(source)) used.add("radius");
  return {
    names: [...used],
    css: `${blocks((name) => used.has(name), (_, value) => [...used].some((name) => value.includes(`var(--${name})`))).join("\n\n")}\n`,
  };
}
