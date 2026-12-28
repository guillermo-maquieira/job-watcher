// Pure rules for matching listings to a watch or a country and for spotting duplicates.
import { COUNTRIES, COUNTRY_CITIES, COUNTRY_PLACES, type Country } from "./countries";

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

/** City shown in the location pick-list for listings that name no covered city but are remote. */
export const REMOTE_CITY = "Remote";

/** The covered city a listing is in, "Remote" for a remote one that names none, else null. */
export function cityOf(job: Pick<RawJob, "location" | "title">): string | null {
  for (const country of COUNTRIES) {
    for (const entry of COUNTRY_CITIES[country]) {
      if (matchesPlace(job.location, entry.names ?? [entry.city])) return entry.city;
    }
  }
  return isRemoteJob({ ...job, remote: false }) ? REMOTE_CITY : null;
}

/**
 * Role groups for the role pick-list, in matching order: the first group with a term in the
 * title wins, so "Technical Recruiter" is People & HR and "Data Engineer" is Data & AI.
 * Terms are English and Spanish, written without accents.
 */
export const ROLES = [
  { role: "People & HR", emoji: "🧑‍💼", terms: ["recruit", "talent", "people", "hr", "human resources", "recursos humanos", "rrhh", "seleccion"] },
  { role: "Data & AI", emoji: "📊", terms: ["data", "datos", "analytics", "machine learning", "ml", "ai", "ia", "scientist", "business intelligence", "bi"] },
  {
    role: "Engineering",
    emoji: "💻",
    terms: ["engineer", "ingenier", "developer", "desarrollador", "programador", "software", "devops", "sre", "qa", "frontend", "backend", "front end", "back end", "fullstack", "full stack", "architect", "arquitect", "cybersecurity", "ciberseguridad", "tech lead", "android", "ios", "cloud", "infrastructure", "infraestructura", "tester", "sysadmin"],
  },
  { role: "Design", emoji: "🎨", terms: ["design", "diseno", "disenador", "ux", "ui", "creative", "creativo", "illustrat", "art director"] },
  { role: "Marketing", emoji: "📣", terms: ["marketing", "growth", "seo", "sem", "content", "contenido", "brand", "marca", "social media", "community", "comunicacion", "communications", "copywriter"] },
  { role: "Sales", emoji: "🤝", terms: ["sales", "ventas", "vendedor", "account executive", "account manager", "ejecutivo de cuentas", "business development", "bdr", "sdr", "comercial", "partnerships", "revenue"] },
  { role: "Customer Support", emoji: "🎧", terms: ["support", "soporte", "customer success", "customer service", "customer experience", "customer care", "atencion al cliente", "help desk"] },
  { role: "Finance", emoji: "💰", terms: ["finance", "finanzas", "financial", "financiero", "accountant", "accounting", "contable", "contador", "tax", "treasury", "tesoreria", "payroll", "controller", "audit", "billing", "facturacion"] },
  { role: "Legal", emoji: "⚖️", terms: ["legal", "counsel", "lawyer", "abogad", "compliance", "paralegal", "privacy"] },
  { role: "Product", emoji: "🧭", terms: ["product", "producto", "program manager", "project manager", "scrum", "agile"] },
  { role: "Operations", emoji: "⚙️", terms: ["operations", "operaciones", "ops", "logistic", "supply chain", "administra", "office", "assistant", "asistente", "procurement", "compras", "strategy", "estrategia"] },
] as const;

export const OTHER_ROLE = { role: "Other", emoji: "🗂️" } as const;
export type Role = (typeof ROLES)[number]["role"] | typeof OTHER_ROLE.role;

/** Short terms ("ai", "qa") must be whole words; longer ones may start a word ("design" in "designer"). */
function titleHasTerm(title: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}${term.length <= 3 ? "($|[^a-z0-9])" : ""}`).test(title);
}

/** Which role group a job title belongs to. */
export function roleOf(title: string): Role {
  const text = normalizeText(title);
  for (const group of ROLES) if (group.terms.some((term) => titleHasTerm(text, term))) return group.role;
  return OTHER_ROLE.role;
}

export function roleEmoji(role: string | null): string {
  return ROLES.find((group) => group.role === role)?.emoji ?? OTHER_ROLE.emoji;
}
