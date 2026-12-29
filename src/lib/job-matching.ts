// Pure rules for matching listings to a watch or a country and for spotting duplicates.
import { COUNTRIES, COUNTRY_ALIASES, COUNTRY_CITIES, COUNTRY_REGIONS, LATAM, LATAM_PLACES, type Country } from "./countries";

export type RawJob = {
  title: string;
  url: string;
  location: string;
  postedAt: string | null;
  remote: boolean;
  employmentType: string | null;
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
  if (/\b(remote|remot[oa]|teletrabajo|anywhere|work from home|wfh|distributed)\b/.test(normalizeText(job.location))) return true;
  return /\b(remote|remot[oa])\b/.test(normalizeText(job.title));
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

/** City shown in the location pick-list for listings that name no covered city but are remote. */
export const REMOTE_CITY = "Remote";

/** One pattern for many whole-word names, longest first so "Santiago de Compostela" is not read as "Santiago". */
function namesPattern(names: Iterable<string>): RegExp {
  const terms = [...names].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<![a-z0-9])(?:${terms.join("|")})(?![a-z0-9])`, "g");
}

// Names that contain a covered country or city but are in the United States.
const ELSEWHERE = ["new mexico", "panama city beach", "panama city, fl", "panama city, florida", "lima, oh", "lima, ohio"];

type PlaceEntry = { country: Country; city: string | null; shared: boolean };
const countryNames = new Map<string, Country>();
const placeNames = new Map<string, PlaceEntry[]>();
for (const country of COUNTRIES) {
  for (const name of [country, ...(COUNTRY_ALIASES[country] ?? [])]) countryNames.set(normalizeText(name), country);
  const add = (name: string, entry: PlaceEntry) => placeNames.set(normalizeText(name), [...(placeNames.get(normalizeText(name)) ?? []), entry]);
  for (const name of COUNTRY_REGIONS[country] ?? []) add(name, { country, city: null, shared: false });
  for (const entry of COUNTRY_CITIES[country]) for (const name of entry.names ?? [entry.city]) add(name, { country, city: entry.city, shared: entry.shared ?? false });
}
const ELSEWHERE_PATTERN = namesPattern(ELSEWHERE);
const COUNTRY_PATTERN = namesPattern(countryNames.keys());
const PLACE_PATTERN = namesPattern(placeNames.keys());
const REGION_PATTERN = /\b(latam|latin america|latinoamerica|america latina|south america|sudamerica|central america)\b/;

export type Places = { countries: string[]; cities: string[] };

/**
 * Every covered country and city a listing is in; both empty when it is in none.
 * A country named in the listing wins over city names ("Córdoba, Argentina" is not Spain).
 * A listing open to the whole region without naming a country is filed under "LATAM".
 */
export function placesOf(job: Pick<RawJob, "location" | "title">): Places {
  const countries = new Set<string>();
  const cities = new Set<string>();
  let region = false;
  for (const part of job.location.split(/[;|/•\n]|\s+or\s+/i)) {
    const text = normalizeText(part).replace(ELSEWHERE_PATTERN, " ");
    const named = new Set((text.match(COUNTRY_PATTERN) ?? []).flatMap((name) => countryNames.get(name) ?? []));
    const found = (text.match(PLACE_PATTERN) ?? [])
      .flatMap((name) => placeNames.get(name) ?? [])
      .filter((entry) => (named.size > 0 ? named.has(entry.country) : !entry.shared));
    for (const country of [...named, ...found.map((entry) => entry.country)]) countries.add(country);
    const partCities = found.flatMap((entry) => entry.city ?? []);
    for (const city of partCities) cities.add(city);
    const inRegion = REGION_PATTERN.test(text);
    region ||= inRegion;
    if (partCities.length === 0 && (named.size > 0 || found.length > 0 || inRegion) && isRemoteJob({ location: part, title: "", remote: false })) cities.add(REMOTE_CITY);
  }
  if (region && !LATAM_PLACES.some((place) => countries.has(place))) countries.add(LATAM);
  if (countries.size === 0) return { countries: [], cities: [] };
  if (cities.size === 0 && isRemoteJob({ ...job, remote: false })) cities.add(REMOTE_CITY);
  return { countries: [...countries], cities: [...cities] };
}

/**
 * Role groups for the role pick-list, in matching order: the first group with a term in the
 * title wins, so "Technical Recruiter" is People & HR and "Data Engineer" is Data & AI.
 * Terms are English, Spanish and Portuguese, written without accents.
 */
export const ROLES = [
  { role: "People & HR", emoji: "🧑‍💼", terms: ["recruit", "talent", "people", "hr", "human resources", "recursos humanos", "rrhh", "seleccion", "rh", "recrutador"] },
  { role: "Data & AI", emoji: "📊", terms: ["data", "datos", "dados", "analytics", "machine learning", "ml", "ai", "ia", "scientist", "business intelligence", "bi"] },
  {
    role: "Engineering",
    emoji: "💻",
    terms: ["engineer", "ingenier", "engenh", "desenvolved", "developer", "desarrollador", "programador", "software", "devops", "sre", "qa", "frontend", "backend", "front end", "back end", "fullstack", "full stack", "architect", "arquitect", "cybersecurity", "ciberseguridad", "tech lead", "android", "ios", "cloud", "infrastructure", "infraestructura", "tester", "sysadmin"],
  },
  { role: "Design", emoji: "🎨", terms: ["design", "diseno", "disenador", "ux", "ui", "creative", "creativo", "illustrat", "art director"] },
  { role: "Marketing", emoji: "📣", terms: ["marketing", "growth", "seo", "sem", "content", "contenido", "brand", "marca", "social media", "community", "comunicacion", "communications", "copywriter"] },
  { role: "Sales", emoji: "🤝", terms: ["sales", "ventas", "vendedor", "account executive", "account manager", "ejecutivo de cuentas", "business development", "bdr", "sdr", "comercial", "vendas", "partnerships", "revenue"] },
  { role: "Customer Support", emoji: "🎧", terms: ["support", "soporte", "customer success", "customer service", "customer experience", "customer care", "atencion al cliente", "atendimento", "suporte", "help desk"] },
  { role: "Finance", emoji: "💰", terms: ["finance", "finanzas", "financas", "financeiro", "contabil", "financial", "financiero", "accountant", "accounting", "contable", "contador", "tax", "treasury", "tesoreria", "payroll", "controller", "audit", "billing", "facturacion"] },
  { role: "Legal", emoji: "⚖️", terms: ["legal", "counsel", "lawyer", "abogad", "compliance", "paralegal", "privacy"] },
  { role: "Product", emoji: "🧭", terms: ["product", "producto", "produto", "program manager", "project manager", "scrum", "agile"] },
  { role: "Operations", emoji: "⚙️", terms: ["operations", "operaciones", "operacoes", "ops", "logistic", "supply chain", "administra", "office", "assistant", "asistente", "procurement", "compras", "strategy", "estrategia"] },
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

/** Contract groups for the contract pick-list. Null means the source did not specify one. */
export const CONTRACTS = [
  { type: "Full-time", emoji: "🕒" },
  { type: "Part-time", emoji: "🌗" },
  { type: "Contractor", emoji: "📄" },
  { type: "Internship", emoji: "🎓" },
  { type: "Temporary", emoji: "⏳" },
  { type: "Other", emoji: "🗂️" },
] as const;
export type Contract = (typeof CONTRACTS)[number]["type"];

const CONTRACT_TERMS: Record<Contract, string[]> = {
  "Full-time": ["full time", "fulltime", "tiempo completo", "jornada completa"],
  "Part-time": ["part time", "parttime", "medio tiempo", "media jornada", "jornada parcial", "tiempo parcial", "meio periodo", "tempo parcial"],
  Contractor: ["contractor", "contract", "freelance", "freelancer", "consultant", "contratista", "autonomo", "prestacion de servicios", "prestador de servicios"],
  Internship: ["internship", "intern", "practicas", "becario", "beca", "estagio", "estagiario", "trainee"],
  Temporary: ["temporary", "temp", "temporal", "interino", "interina", "temporario", "fixed term"],
  Other: ["other", "volunteer", "voluntario", "per diem"],
};

// Temporary contract must win over the generic word contract.
const CONTRACT_MATCH_ORDER: Contract[] = ["Full-time", "Part-time", "Internship", "Temporary", "Contractor", "Other"];

/** Contract terms are whole words: "intern" must not match "international". */
function contractHasTerm(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text);
}

/** Read a board's contract field, with a conservative title/location fallback for older feeds. */
export function contractOf(job: { title: string; location: string; employmentType?: string | null }): Contract | null {
  const explicit = normalizeText(job.employmentType ?? "").replace(/[_-]/g, " ");
  for (const type of CONTRACT_MATCH_ORDER) {
    if (CONTRACT_TERMS[type].some((term) => contractHasTerm(explicit, term))) return type;
  }
  const text = normalizeText(`${job.title} ${job.location}`).replace(/[_-]/g, " ");
  for (const type of CONTRACT_MATCH_ORDER) {
    // "Contract Manager" and "Consultant" are roles, not necessarily contractor offers.
    const terms = type === "Contractor" ? CONTRACT_TERMS[type].filter((term) => term !== "contract" && term !== "consultant") : CONTRACT_TERMS[type];
    if (terms.some((term) => contractHasTerm(text, term))) return type;
  }
  return null;
}

export function contractEmoji(contract: string | null): string {
  return CONTRACTS.find((group) => group.type === contract)?.emoji ?? "📄";
}
