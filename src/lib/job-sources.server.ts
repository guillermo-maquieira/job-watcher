// Fetches public job listings for one company. Never fetches LinkedIn.
import { detectSource, SOURCE_LABELS, type DetectedSource } from "./job-source-detect";
import type { RawJob } from "./job-matching";

export type SourceResult = {
  status: "ok" | "needs_manual" | "error";
  source: string;
  message: string | null;
  jobs: RawJob[];
};

const USER_AGENT = "JobWatcher/1.0 (personal job tracker)";
const TIMEOUT_MS = 12_000;
const MAX_BYTES = 8_000_000;
const MAX_JOBS = 2000;

class BlockedError extends Error {}
class SourceError extends Error {}

function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SourceError("That link isn't a valid web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new SourceError("Only http and https links can be checked.");
  }
  const host = url.hostname.toLowerCase();
  const privateHost =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.includes(":") ||
    host.startsWith("[") ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    !host.includes(".");
  if (privateHost) throw new SourceError("That link points to a private address.");
  return url;
}

async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = assertPublicUrl(current);
    if (detectSource(url.toString())?.kind === "linkedin") {
      throw new BlockedError("This link redirects to LinkedIn, which doesn't allow automated checks.");
    }
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json, application/xml, text/xml, text/html;q=0.9, */*;q=0.5",
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new SourceError(timedOut ? "The source took too long to answer." : "The source couldn't be reached.");
    }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) throw new SourceError("The source redirected without a destination.");
      current = new URL(next, url).toString();
      continue;
    }
    if ([401, 403, 407, 429, 451].includes(response.status)) {
      throw new BlockedError(`This source blocks automated checks (${response.status}).`);
    }
    if (response.status === 404) throw new SourceError("Nothing found at this link (404). Check the address.");
    if (!response.ok) throw new SourceError(`The source answered with an error (${response.status}).`);
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > MAX_BYTES) throw new SourceError("The source is too large to read.");
    return response;
  }
  throw new SourceError("The source redirected too many times.");
}

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await safeFetch(url, init);
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new SourceError("The source didn't return readable job data.");
  }
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const EMPLOYMENT_KEYS = ["employmentType", "employment_type", "employmenttype", "commitment", "jobType", "job_type", "contractType", "contract_type", "typeOfEmployment", "type_of_employment", "workType", "work_type"];

function textValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" / ");
  if (isObj(value)) return str(value["label"]) || str(value["name"]) || str(value["value"]) || str(value["id"]);
  return str(value);
}

/** Boards use different names and shapes for the same contract field. */
function employmentText(item: Obj): string {
  for (const key of EMPLOYMENT_KEYS) {
    const value = textValue(item[key]);
    if (value) return value;
  }
  for (const field of arr(item["metadata"])) {
    if (isObj(field) && /employment|contract|commitment|job type/i.test(str(field["name"]))) return textValue(field["value"]);
  }
  return "";
}

function toIso(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function job(title: string, url: string, location: string, postedAt: string | null, remote = false, employmentType: string | null = null): RawJob | null {
  if (!title || !/^https?:\/\//i.test(url)) return null;
  return { title: title.slice(0, 300), url: url.slice(0, 1000), location: location.slice(0, 300), postedAt, remote, employmentType };
}

const compact = (jobs: (RawJob | null)[]): RawJob[] => jobs.filter((item): item is RawJob => item !== null).slice(0, MAX_JOBS);

async function fromGreenhouse(token: string): Promise<RawJob[]> {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs`);
  return compact(
    arr(isObj(data) ? data["jobs"] : undefined).map((item) => {
      if (!isObj(item)) return null;
      const location = isObj(item["location"]) ? str(item["location"]["name"]) : "";
      return job(str(item["title"]), str(item["absolute_url"]), location, toIso(item["first_published"] ?? item["updated_at"]), false, employmentText(item) || null);
    }),
  );
}

async function fromLever(slug: string, eu: boolean): Promise<RawJob[]> {
  const base = eu ? "https://api.eu.lever.co" : "https://api.lever.co";
  const data = await getJson(`${base}/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  return compact(
    arr(data).map((item) => {
      if (!isObj(item)) return null;
      const categories = isObj(item["categories"]) ? item["categories"] : {};
      const all = arr(categories["allLocations"]).map(str).filter(Boolean);
      const location = all.length > 0 ? all.join(" / ") : str(categories["location"]);
      return job(str(item["text"]), str(item["hostedUrl"]), location, toIso(item["createdAt"]), str(item["workplaceType"]) === "remote", str(categories["commitment"]) || employmentText(item) || null);
    }),
  );
}

async function fromAshby(org: string): Promise<RawJob[]> {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(org)}`);
  return compact(
    arr(isObj(data) ? data["jobs"] : undefined).map((item) => {
      if (!isObj(item)) return null;
      const extra = arr(item["secondaryLocations"]).map((loc) => (isObj(loc) ? str(loc["location"]) : "")).filter(Boolean);
      const location = [str(item["location"]), ...extra].filter(Boolean).join(" / ");
      return job(str(item["title"]), str(item["jobUrl"]), location, toIso(item["publishedAt"]), item["isRemote"] === true, employmentText(item) || null);
    }),
  );
}

function workdayPosted(text: string): string | null {
  const lower = text.toLowerCase();
  const day = 86_400_000;
  if (lower.includes("today")) return new Date().toISOString();
  if (lower.includes("yesterday")) return new Date(Date.now() - day).toISOString();
  const match = /(\d+)\+?\s+days?\s+ago/.exec(lower);
  const days = match?.[1];
  return days ? new Date(Date.now() - Number(days) * day).toISOString() : null;
}

async function fromWorkday(source: Extract<DetectedSource, { kind: "workday" }>, searchText: string): Promise<{ jobs: RawJob[]; note: string | null }> {
  const endpoint = `https://${source.host}/wday/cxs/${source.tenant}/${source.site}/jobs`;
  const jobs: (RawJob | null)[] = [];
  let total = 0;
  const pageSize = 20;
  for (let page = 0; page < 10; page++) {
    const data = await getJson(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appliedFacets: {}, limit: pageSize, offset: page * pageSize, searchText }),
    });
    if (!isObj(data)) break;
    if (page === 0) total = Number(data["total"] ?? 0);
    const postings = arr(data["jobPostings"]);
    for (const item of postings) {
      if (!isObj(item)) continue;
      const path = str(item["externalPath"]);
      jobs.push(job(str(item["title"]), path ? `https://${source.host}/${source.site}${path}` : "", str(item["locationsText"]), workdayPosted(str(item["postedOn"])), false, employmentText(item) || null));
    }
    if (postings.length < pageSize) break;
  }
  const found = compact(jobs);
  return { jobs: found, note: total > found.length ? `Read the first ${found.length} of ${total} listings.` : null };
}

async function fromSmartRecruiters(company: string): Promise<RawJob[]> {
  const jobs: (RawJob | null)[] = [];
  const readPage = async (page: number): Promise<number> => {
    const data = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings?limit=100&offset=${page * 100}`);
    for (const item of arr(isObj(data) ? data["content"] : undefined)) {
      if (!isObj(item)) continue;
      const loc = isObj(item["location"]) ? item["location"] : {};
      const location = str(loc["fullLocation"]) || [str(loc["city"]), str(loc["region"]), str(loc["country"]).toUpperCase()].filter(Boolean).join(", ");
      const id = str(item["id"]);
      jobs.push(job(str(item["name"]), id ? `https://jobs.smartrecruiters.com/${encodeURIComponent(company)}/${id}` : "", location, toIso(item["releasedDate"]), loc["remote"] === true, employmentText(item) || null));
    }
    return Number(isObj(data) ? (data["totalFound"] ?? 0) : 0);
  };
  // Large boards list thousands of openings: the first page tells how many, the rest are read four at a time.
  const pages = Math.min(Math.ceil((await readPage(0)) / 100), MAX_JOBS / 100);
  for (let page = 1; page < pages; page += 4) {
    await Promise.all(Array.from({ length: Math.min(4, pages - page) }, (_, index) => readPage(page + index)));
  }
  return compact(jobs);
}

async function fromRecruitee(host: string): Promise<RawJob[]> {
  const data = await getJson(`https://${host}/api/offers/`);
  return compact(
    arr(isObj(data) ? data["offers"] : undefined).map((item) => {
      if (!isObj(item)) return null;
      const location = str(item["location"]) || [str(item["city"]), str(item["country"])].filter(Boolean).join(", ");
      return job(str(item["title"]), str(item["careers_url"]), location, toIso(item["published_at"] ?? item["created_at"]), item["remote"] === true, employmentText(item) || null);
    }),
  );
}

async function fromWorkable(slug: string): Promise<RawJob[]> {
  const data = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=false`);
  return compact(
    arr(isObj(data) ? data["jobs"] : undefined).map((item) => {
      if (!isObj(item)) return null;
      const location = [str(item["city"]), str(item["state"]), str(item["country"])].filter(Boolean).join(", ");
      return job(str(item["title"]), str(item["url"]) || str(item["shortlink"]), location, toIso(item["published_on"] ?? item["created_at"]), item["telecommuting"] === true, employmentText(item) || null);
    }),
  );
}

// ---------- generic sources: RSS/Atom, JSON, HTML ----------

function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, names: string[]): string {
  for (const name of names) {
    const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block);
    const value = match?.[1];
    if (value) return decodeEntities(value);
  }
  return "";
}

export function parseFeed(xml: string, baseUrl: string): RawJob[] {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  return compact(
    blocks.map((block) => {
      let link = tag(block, ["link", "guid"]);
      if (!/^https?:/i.test(link)) {
        const href = /<link[^>]*href=["']([^"']+)["']/i.exec(block)?.[1];
        if (href) link = decodeEntities(href);
      }
      try {
        link = new URL(link, baseUrl).toString();
      } catch {
        return null;
      }
      const location = tag(block, ["location", "job:location", "job_listing:location", "georss:featurename", "region", "city"]);
      const posted = toIso(tag(block, ["pubDate", "published", "dc:date", "updated"]));
      const employmentType = tag(block, ["employmentType", "employment_type", "job:employmenttype", "job:employment_type", "commitment", "contractType", "job:type"]);
      return job(tag(block, ["title"]), link, location, posted, false, employmentType || null);
    }),
  );
}

const TITLE_KEYS = ["title", "name", "text", "job_title", "jobTitle", "position"];
const URL_KEYS = ["url", "absolute_url", "hostedUrl", "jobUrl", "job_url", "link", "apply_url", "applyUrl", "careers_url", "href"];
const LOCATION_KEYS = ["location", "locations", "locationsText", "city", "office", "candidate_required_location"];
const DATE_KEYS = ["publishedAt", "published_at", "posted_at", "postedAt", "datePosted", "date", "created_at", "createdAt", "updated_at", "publication_date"];

function pick(item: Obj, keys: string[]): unknown {
  for (const key of keys) if (item[key] != null && item[key] !== "") return item[key];
  return undefined;
}

function locationText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(locationText).filter(Boolean).join(" / ");
  if (isObj(value)) return str(value["name"]) || str(value["location"]) || [str(value["city"]), str(value["country"])].filter(Boolean).join(", ");
  return "";
}

export function parseGenericJson(data: unknown, baseUrl: string): RawJob[] {
  let best: RawJob[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 5) return;
    if (Array.isArray(node)) {
      const found = compact(
        node.map((item) => {
          if (!isObj(item)) return null;
          let link = str(pick(item, URL_KEYS));
          try {
            link = link ? new URL(link, baseUrl).toString() : "";
          } catch {
            link = "";
          }
          const place = locationText(pick(item, LOCATION_KEYS));
          return job(str(pick(item, TITLE_KEYS)), link, place, toIso(pick(item, DATE_KEYS)), item["remote"] === true || item["isRemote"] === true, employmentText(item) || null);
        }),
      );
      if (found.length > best.length) best = found;
      for (const item of node.slice(0, 50)) if (isObj(item)) visit(item, depth + 1);
    } else if (isObj(node)) {
      for (const value of Object.values(node)) visit(value, depth + 1);
    }
  };
  visit(data, 0);
  return best;
}

function parseJsonLd(html: string, pageUrl: string): RawJob[] {
  const out: (RawJob | null)[] = [];
  const scripts = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isObj(node)) return;
    if (node["@graph"]) visit(node["@graph"]);
    if (node["itemListElement"]) visit(node["itemListElement"]);
    if (node["item"]) visit(node["item"]);
    const type = node["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) {
      const places = (Array.isArray(node["jobLocation"]) ? node["jobLocation"] : [node["jobLocation"]])
        .map((place) => {
          const address = isObj(place) && isObj(place["address"]) ? place["address"] : {};
          const country = isObj(address["addressCountry"]) ? str(address["addressCountry"]["name"]) : str(address["addressCountry"]);
          return [str(address["addressLocality"]), str(address["addressRegion"]), country].filter(Boolean).join(", ");
        })
        .filter(Boolean);
      let link = str(node["url"]) || pageUrl;
      try {
        link = new URL(link, pageUrl).toString();
      } catch {
        link = pageUrl;
      }
      out.push(job(decodeEntities(str(node["title"])), link, places.join(" / "), toIso(node["datePosted"]), str(node["jobLocationType"]).toUpperCase() === "TELECOMMUTE", textValue(node["employmentType"]) || null));
    }
  };
  for (const script of scripts) {
    const body = script.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    try {
      visit(JSON.parse(body) as unknown);
    } catch {
      // ignore malformed blocks
    }
  }
  return compact(out);
}

function findEmbeddedSource(html: string): DetectedSource | null {
  const links = html.match(/https?:\/\/(?:[\w-]+\.)*(?:greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workable\.com|recruitee\.com|smartrecruiters\.com)\/[^\s"'<>\\)]*/gi) ?? [];
  for (const link of [...new Set(links)].slice(0, 20)) {
    const found = detectSource(link.replace(/&amp;/g, "&"));
    if (found && found.kind !== "generic" && found.kind !== "linkedin") return found;
  }
  return null;
}

async function fromKnownSource(source: DetectedSource, searchText: string): Promise<{ jobs: RawJob[]; note: string | null }> {
  switch (source.kind) {
    case "greenhouse":
      return { jobs: await fromGreenhouse(source.token), note: null };
    case "lever":
      return { jobs: await fromLever(source.slug, source.eu), note: null };
    case "ashby":
      return { jobs: await fromAshby(source.org), note: null };
    case "workday":
      return fromWorkday(source, searchText);
    case "smartrecruiters":
      return { jobs: await fromSmartRecruiters(source.company), note: null };
    case "recruitee":
      return { jobs: await fromRecruitee(source.host), note: null };
    case "workable":
      return { jobs: await fromWorkable(source.slug), note: null };
    default:
      return { jobs: [], note: null };
  }
}

const NEEDS_LINK = "Listings on this page couldn't be read automatically. Add the company's job board link (Greenhouse, Lever, Ashby, Workday…) or an RSS feed.";

/** `searchText` is only used by sources that search on their side (Workday). */
export async function fetchCompanyJobs(careersUrl: string | null, searchText: string): Promise<SourceResult> {
  if (!careersUrl?.trim()) {
    return { status: "needs_manual", source: "No link", message: "Add a careers page or job feed link for this company.", jobs: [] };
  }
  const source = detectSource(careersUrl);
  if (!source) return { status: "error", source: "Unknown", message: "That link isn't a valid web address.", jobs: [] };
  if (source.kind === "linkedin") {
    return { status: "needs_manual", source: "LinkedIn", message: "LinkedIn doesn't allow automated checks. Add the company's own careers page or job board link instead.", jobs: [] };
  }

  let label = SOURCE_LABELS[source.kind];
  try {
    if (source.kind !== "generic") {
      const { jobs, note } = await fromKnownSource(source, searchText);
      return { status: "ok", source: label, message: note, jobs };
    }

    const response = await safeFetch(source.url);
    const type = (response.headers.get("content-type") ?? "").toLowerCase();
    const body = (await response.text()).slice(0, MAX_BYTES);
    const head = body.slice(0, 600).trimStart().toLowerCase();

    if (type.includes("json") || head.startsWith("{") || head.startsWith("[")) {
      label = "Job feed (JSON)";
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new SourceError("The feed isn't valid JSON.");
      }
      const jobs = parseGenericJson(parsed, source.url);
      if (jobs.length === 0) return { status: "needs_manual", source: label, message: NEEDS_LINK, jobs: [] };
      return { status: "ok", source: label, message: null, jobs };
    }

    if (type.includes("xml") || head.startsWith("<?xml") || head.includes("<rss") || head.includes("<feed")) {
      label = "RSS feed";
      return { status: "ok", source: label, message: null, jobs: parseFeed(body, source.url) };
    }

    const embedded = findEmbeddedSource(body);
    if (embedded) {
      label = `${SOURCE_LABELS[embedded.kind]} (found on careers page)`;
      const { jobs, note } = await fromKnownSource(embedded, searchText);
      return { status: "ok", source: label, message: note, jobs };
    }

    const structured = parseJsonLd(body, source.url);
    if (structured.length > 0) return { status: "ok", source: label, message: null, jobs: structured };

    return { status: "needs_manual", source: label, message: NEEDS_LINK, jobs: [] };
  } catch (error) {
    if (error instanceof BlockedError) return { status: "needs_manual", source: label, message: error.message, jobs: [] };
    if (error instanceof SourceError) return { status: "error", source: label, message: error.message, jobs: [] };
    console.error("fetchCompanyJobs failed", error);
    return { status: "error", source: label, message: "Something went wrong reading this source.", jobs: [] };
  }
}
