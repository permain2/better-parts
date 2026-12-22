import { findItem, type Catalog, type CatalogItem } from "@ui/registry/catalog";

/** Result of asking for Pro source. `reason` is written for a person to read. */
export type Unlock = { ok: true; item: CatalogItem } | { ok: false; reason: string };

/**
 * Where the server gets components from.
 *
 * The npm package ships `publicSource`: its catalog has no Pro source at all,
 * so there is nothing to extract. Pro files come from the hosted registry, one
 * request per component, each checked against the license store.
 */
export type CatalogSource = {
  catalog: Catalog;
  /** Null when the key is valid. Used to describe the session, not to gate. */
  checkLicense: () => Promise<string | null>;
  unlock: (name: string) => Promise<Unlock>;
};

const NO_KEY = "No license key was sent.";

/** For our own servers, which hold the full catalog. */
export function hostedSource(options: { full: Catalog; free: Catalog; licenseKey?: string; verify: (key: string) => { ok: true } | { ok: false; reason: string } }): CatalogSource {
  const { full, free, licenseKey, verify } = options;
  const problem = () => {
    if (!licenseKey) return NO_KEY;
    const result = verify(licenseKey);
    return result.ok ? null : result.reason;
  };
  return {
    catalog: free,
    checkLicense: async () => problem(),
    unlock: async (name) => {
      const reason = problem();
      const item = findItem(full, name);
      if (reason) return { ok: false, reason };
      return item ? { ok: true, item } : { ok: false, reason: `Unknown component: ${name}` };
    },
  };
}

/** For the npm package. Talks to the hosted registry only when Pro source is requested. */
export function publicSource(options: { free: Catalog; registryUrl: string; licenseKey?: string; fetch?: typeof fetch }): CatalogSource {
  const { free, registryUrl, licenseKey, fetch: request = fetch } = options;
  const base = registryUrl.replace(/\/$/, "");
  const call = async (path: string) => {
    const response = await request(`${base}${path}`, { headers: { Authorization: `Bearer ${licenseKey}` }, signal: AbortSignal.timeout(15_000) });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return { response, body };
  };
  return {
    catalog: free,
    async checkLicense() {
      if (!licenseKey) return NO_KEY;
      try {
        const { response, body } = await call("/api/license");
        return response.ok ? null : (body.error ?? "The license server rejected this key.");
      } catch {
        return `Could not reach ${base} to check the license.`;
      }
    },
    async unlock(name) {
      if (!licenseKey) return { ok: false, reason: NO_KEY };
      try {
        const { response, body } = await call(`/api/registry/${encodeURIComponent(name)}`);
        return response.ok ? { ok: true, item: body as unknown as CatalogItem } : { ok: false, reason: body.error ?? "The license server rejected this key." };
      } catch {
        return { ok: false, reason: `Could not reach ${base} to check the license.` };
      }
    },
  };
}
