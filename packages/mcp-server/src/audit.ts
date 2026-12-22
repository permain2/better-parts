/**
 * Finds the habits that make generated interfaces look generated. Every rule
 * is a plain text check, so the same input always gives the same answer.
 */
export type AuditRule = {
  id: string;
  title: string;
  severity: "fix" | "consider";
  fix: string;
  /** A component from the catalog that solves it. */
  component?: string;
  test: (code: string) => number[];
};

export type AuditFinding = { rule: string; title: string; severity: "fix" | "consider"; lines: number[]; fix: string; component?: string };

// The hosted server runs these checks on code it did not write. Every pattern
// below has a fixed reach, so no input can keep the server busy.

let lineStarts: { code: string; starts: number[] } = { code: "", starts: [0] };
function lineAt(code: string, index: number) {
  if (lineStarts.code !== code) {
    const starts = [0];
    for (let at = code.indexOf("\n"); at !== -1; at = code.indexOf("\n", at + 1)) starts.push(at + 1);
    lineStarts = { code, starts };
  }
  const { starts } = lineStarts;
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (starts[middle]! <= index) low = middle + 1;
    else high = middle;
  }
  return low;
}
const find = (pattern: RegExp) => (code: string) => [...code.matchAll(pattern)].map((match) => lineAt(code, match.index));

const TAG_REACH = 3000;
/** Opening tags with their attributes. Reads quotes and braces, because both may contain `>`. */
function tags(code: string, name: string) {
  return [...code.matchAll(new RegExp(`<${name}\\b`, "g"))].flatMap(({ index }) => {
    let depth = 0;
    let quote = "";
    for (let at = index + name.length + 1; at < Math.min(code.length, index + TAG_REACH); at++) {
      const char = code[at]!;
      if (quote) {
        if (char === quote) quote = "";
      } else if (depth === 0 && (char === '"' || char === "'")) quote = char;
      else if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0) return [{ tag: code.slice(index, at + 1), index, end: at + 1 }];
    }
    return [];
  });
}

const classLists = (code: string) => [...code.matchAll(/(?:className|class)=(?:"([^"]{0,2000})"|\{?`([^`]{0,2000})`|\{?cn\(([^)]{0,2000})\))/g)].map((match) => ({ value: match[1] ?? match[2] ?? match[3] ?? "", index: match.index }));

const insideLabel = (before: string) => before.lastIndexOf("<label") > before.lastIndexOf("</label>");

export const auditRules: AuditRule[] = [
  {
    id: "purple-gradient",
    title: "Purple or multi-colour gradient",
    severity: "fix",
    fix: "Use bg-primary for the main action and a flat surface token for areas.",
    test: (code) =>
      classLists(code)
        .filter(({ value }) => /\bbg-(?:gradient|linear)-to-/.test(value) && /\b(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink|blue|cyan)-/.test(value))
        .map(({ index }) => lineAt(code, index))
        .concat(find(/linear-gradient\([^)]{0,300}(?:#(?:667eea|764ba2|8b5cf6|a855f7|6366f1)|purple|violet)/gi)(code)),
  },
  {
    id: "gradient-text",
    title: "Gradient text",
    severity: "fix",
    fix: "Use weight or size for emphasis. Keep text in text-foreground.",
    test: (code) => classLists(code).filter(({ value }) => value.includes("bg-clip-text") && value.includes("text-transparent")).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "emoji-icon",
    title: "Emoji used as an icon",
    severity: "fix",
    fix: "Use one icon family. This library uses @phosphor-icons/react.",
    // Emoji that open a label or stand alone, in markup or in a string. (c) and (r) are pictographic too, but they are text.
    test: find(/[>"'`]\s*(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}/gu),
  },
  {
    id: "raw-colour",
    title: "Hard-coded colour",
    severity: "fix",
    fix: "Replace with a token utility such as bg-card, text-muted-foreground or border-border.",
    test: (code) => find(/(?:-\[#[0-9a-f]{3,8}\]|(?:color|background(?:Color)?|borderColor)\s*:\s*["']#[0-9a-f]{3,8})/gi)(code),
  },
  {
    id: "palette-utility",
    title: "Palette colour instead of a token",
    severity: "consider",
    fix: "bg-gray-100 breaks in dark mode. Use bg-muted, text-muted-foreground or border-border.",
    test: (code) => classLists(code).filter(({ value }) => /\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|stone|blue|green|red|indigo|purple)-\d{2,3}\b/.test(value) && !value.includes("dark:")).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "no-focus-style",
    title: "Focus outline removed",
    severity: "fix",
    fix: "Keep the outline, or add focus-visible:outline-2 focus-visible:outline-ring in the same class list.",
    test: (code) =>
      classLists(code)
        .filter(({ value }) => /\b(?:focus:)?outline-none\b/.test(value) && !/focus-visible:|focus-within:|focus:ring|focus:border/.test(value))
        // Fine when the box around it shows the focus, or when only script can focus it.
        .filter(({ index }) => !/focus-within:(?:border|ring|outline)/.test(code.slice(Math.max(0, index - 1600), index)) && !/tabIndex=\{-1\}/.test(code.slice(Math.max(code.lastIndexOf("<", index), index - 1600), index)))
        .map(({ index }) => lineAt(code, index)),
  },
  {
    id: "clickable-div",
    title: "Click handler on a div or span",
    severity: "fix",
    fix: "Use a button, or a link when it navigates. Then keyboard and screen readers work.",
    test: (code) => ["div", "span"].flatMap((name) => tags(code, name).filter(({ tag }) => /\bonClick=|\bcursor-pointer\b/.test(tag) && !/\brole=/.test(tag)).map(({ index }) => lineAt(code, index))),
  },
  {
    id: "unlabelled-button",
    title: "Icon button without a name",
    severity: "fix",
    fix: "Add aria-label that says what the button does.",
    test: (code) =>
      tags(code, "button")
        .filter(({ tag, end }) => !/aria-label|title=/.test(tag) && /^\s{0,80}<(?:[A-Z]\w{0,60}|svg)\b[^>]{0,600}\/>\s{0,80}<\/button>/.test(code.slice(end, end + 900)))
        .map(({ index }) => lineAt(code, index)),
  },
  {
    id: "placeholder-label",
    title: "Placeholder used as the label",
    severity: "fix",
    fix: "Add a visible label above the field, or aria-label for a search box.",
    test: (code) => tags(code, "input").filter(({ tag }) => /placeholder=/.test(tag) && !/aria-label|aria-labelledby|\bid=/.test(tag)).filter(({ index }) => !insideLabel(code.slice(Math.max(0, index - 4000), index))).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "missing-alt",
    title: "Image without alt text",
    severity: "fix",
    fix: "Describe the image, or set alt=\"\" when it is decoration.",
    test: (code) => tags(code, "img").filter(({ tag }) => !/\balt=/.test(tag)).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "no-reduced-motion",
    title: "Looping animation that ignores reduced motion",
    severity: "consider",
    fix: "Add motion-reduce:animate-none, or keep the reduced-motion rule from tokens.css.",
    test: (code) => classLists(code).filter(({ value }) => /\banimate-(?:bounce|ping|\[)/.test(value) && !/motion-(?:reduce|safe):/.test(value)).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "transition-all",
    title: "transition-all",
    severity: "consider",
    fix: "Name what moves: transition-colors, transition-opacity or transition-transform.",
    test: (code) => classLists(code).filter(({ value }) => /\btransition-all\b/.test(value)).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "heavy-shadow",
    title: "Large shadow on a resting surface",
    severity: "consider",
    fix: "Use one hairline (border border-border). Keep shadow-pop for things that float.",
    test: (code) => classLists(code).filter(({ value }) => /(?:^|\s)shadow-(?:lg|xl|2xl)\b/.test(value)).map(({ index }) => lineAt(code, index)),
  },
  {
    id: "stat-cards",
    title: "Separate card for every number",
    severity: "consider",
    fix: "Three or more equal cards that each hold one number read as filler. Use one strip.",
    component: "kpi-strip",
    test: (code) => {
      const cards = classLists(code).filter(({ value }) => /\brounded-/.test(value) && /\b(?:p|px)-[4-8]\b/.test(value) && /\b(?:shadow|border)/.test(value));
      const numbers = [...code.matchAll(/text-(?:2xl|3xl|4xl|5xl)[^>]{0,400}>\s{0,80}[$€£]?[\d,.]+/g)];
      return cards.length >= 3 && numbers.length >= 3 ? [lineAt(code, cards[0]!.index)] : [];
    },
  },
  {
    id: "browser-confirm",
    title: "Browser confirm or alert",
    severity: "fix",
    fix: "Use a dialog that names the action and its consequences.",
    component: "danger-confirm",
    test: find(/\b(?:window\.)?(?:confirm|alert)\(\s*["'`]/g),
  },
  {
    id: "lorem",
    title: "Placeholder copy",
    severity: "fix",
    fix: "Write the real label or realistic sample data. Layout breaks on real content, not on lorem ipsum.",
    test: find(/lorem ipsum|\bJohn Doe\b|\bJane Doe\b|\bAcme(?: Inc)?\b/gi),
  },
  {
    id: "jumping-numbers",
    title: "Changing numbers without tabular figures",
    severity: "consider",
    fix: "Add tabular-nums to the container so digits keep their width.",
    test: (code) => (/toLocaleString\(|NumberFormat|\.toFixed\(/.test(code) && !code.includes("tabular-nums") ? [1] : []),
  },
];

export function auditUi(code: string): AuditFinding[] {
  return auditRules.flatMap((rule) => {
    const lines = [...new Set(rule.test(code))].sort((a, b) => a - b);
    return lines.length ? [{ rule: rule.id, title: rule.title, severity: rule.severity, lines, fix: rule.fix, component: rule.component }] : [];
  });
}
