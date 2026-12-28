// Pure rules for matching listings to a watch or a country and for spotting duplicates.
import { COUNTRIES, COUNTRY_PLACES, type Country } from "./countries";

export type RawJob = {
  title: string;
  url: string;
  location: string;
  postedAt: string | null;
  remote: boolean;
};

export type WatchRule = {
  location: string;
  includeRemote: boolean;
  keywords: string;
};

/** Lowercase, strip accents and collapse whitespace so "São Paulo" matches "sao paulo". */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Split a comma or semicolon separated list into normalized terms. */
export function parseTerms(value: string): string[] {
  return value
    .split(/[,;\n]/)
    .map(normalizeText)
    .filter((term) => term.length > 0);
}

export function isRemoteJob(job: Pick<RawJob, "location" | "remote" | "title">): boolean {
  if (job.remote) return true;
  if (/\b(remote|anywhere|work from home|wfh|distributed)\b/.test(normalizeText(job.location))) return true;
  return /\bremote\b/.test(normalizeText(job.title));
}

/**
 * Keywords: any term must appear in the title (no keywords = every title).
 * Location: any term must appear in the job location, or the job is remote and the
 * watch includes remote. No location and no remote = every location.
 */
export function matchesWatch(job: RawJob, watch: WatchRule): boolean {
  const keywords = parseTerms(watch.keywords);
  if (keywords.length > 0) {
    const title = normalizeText(job.title);
    if (!keywords.some((term) => title.includes(term))) return false;
  }

  const places = parseTerms(watch.location);
  if (places.length === 0 && !watch.includeRemote) return true;
  if (watch.includeRemote && isRemoteJob(job)) return true;
  const location = normalizeText(job.location);
  return places.some((term) => location.includes(term));
}

const TRACKING_PARAMS = /^(utm_|gh_src$|lever-source|source$|ref$|src$)/i;

/** Same posting, same URL: drop tracking params, hash and trailing slash. */
export function normalizeJobUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase();
    let out = url.toString();
    if (out.endsWith("/")) out = out.slice(0, -1);
    return out;
  } catch {
    return raw.trim();
  }
}

/** Fallback identity when the URL changed: same title at the same company and place. */
export function titleKey(company: string, title: string, location: string): string {
  return [company, title, location].map(normalizeText).join("|");
}

/** Keep only listings not already known, by URL or by title + company + location. */
export function dedupeJobs(
  company: string,
  incoming: RawJob[],
  existing: { url: string; title: string; location: string }[],
): RawJob[] {
  const urls = new Set(existing.map((job) => normalizeJobUrl(job.url)));
  const keys = new Set(existing.map((job) => titleKey(company, job.title, job.location)));
  const fresh: RawJob[] = [];
  for (const job of incoming) {
    const url = normalizeJobUrl(job.url);
    const key = titleKey(company, job.title, job.location);
    if (urls.has(url) || keys.has(key)) continue;
    urls.add(url);
    keys.add(key);
    fresh.push({ ...job, url });
  }
  return fresh;
}

/**
 * Whole-word place match, used when checking which listings are in a country:
 * "UK" matches "London, UK" but not "Dukinfield", "Peru" does not match "Perugia".
 */
export function matchesPlace(location: string, places: string[]): boolean {
  const text = normalizeText(location);
  return places.some((raw) => {
    const term = normalizeText(raw);
    if (term.length < 2) return false;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text);
  });
}

/** Which covered country a listing is in, or null when it is in neither. */
export function countryOf(location: string): Country | null {
  // The country's own name wins over a city name ("Córdoba, Argentina", "Barcelona, Spain").
  for (const country of COUNTRIES) if (matchesPlace(location, [country])) return country;
  for (const country of COUNTRIES) if (matchesPlace(location, COUNTRY_PLACES[country])) return country;
  return null;
}
