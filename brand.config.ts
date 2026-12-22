/**
 * The only file to edit when the product gets its real name.
 *
 * Everything reads from here: site copy, CLI name, npm package names, the
 * license key prefix, env var names, registry URLs, MCP server id and emails.
 * After editing, run `pnpm brand:check` (it fails if the old name survives
 * anywhere) and `pnpm build`.
 */
export const brand = {
  /** Display name, as written in a sentence. */
  name: "Better Parts",
  /** Short name used in the logo lockup. */
  shortName: "Better Parts",
  /** Lowercase slug: CLI binary, MCP server id, registry namespace (@slug). */
  slug: "betterparts",
  /** npm scope for the published packages. */
  npmScope: "@betterparts",
  /** Which address the commands use: npm when true, our own domain when false. README, "Going live", step 7. */
  npmPublished: false as boolean,
  /** Registered at Cloudflare on 22 December 2026. */
  domain: "betterparts.dev",
  /** While null, the site hides every GitHub link. */
  githubUrl: "https://github.com/permain2/better-parts" as string | null,
  supportEmail: "support@betterparts.dev",
  /** Prefix on every signed license key: ui_pro_<payload>.<signature> */
  licensePrefix: "ui_pro_",
  tagline: "Interface components your coding agent can actually use.",
  pricing: {
    currency: "usd",
    annual: { amount: 149, label: "Annual" },
    lifetime: { amount: 249, label: "Lifetime", badge: "Most popular" },
    team: { amount: 599, label: "Team", people: 10 },
  },
  /** Who sells it, shown on /terms. The health check asks for the name and the address. */
  legal: {
    seller: "Interactive Apps LLC" as string | null,
    address: "1309 Coffeen Avenue STE 1200, Sheridan, Wyoming 82801, United States" as string | null,
    /** Days to ask for the money back. Null shows no promise. */
    refundDays: 14 as number | null,
  },
} as const;

/** <SLUG>_LICENSE_KEY, derived so a rename never leaves a stale variable behind. */
export const licenseEnvVar = `${brand.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_LICENSE_KEY`;
export const registryEnvVar = `${brand.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_REGISTRY_URL`;
export const defaultRegistryUrl = `https://${brand.domain}`;
export const packages = {
  cli: brand.slug,
  mcp: `${brand.npmScope}/mcp`,
} as const;

/** What people type after npx. deploy/release.sh puts the two files on the site. */
export const runs = brand.npmPublished ? packages : { cli: `${defaultRegistryUrl}/cli.tgz`, mcp: `${defaultRegistryUrl}/mcp.tgz` };

/** Name in the public MCP registry. It wants the domain backwards, proved with a DNS record. */
export const mcpRegistryName = `${brand.domain.split(".").reverse().join(".")}/mcp`;

export type Brand = typeof brand;
