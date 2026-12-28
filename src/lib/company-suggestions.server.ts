// Suggests companies hiring in a country, then keeps only the ones whose public
// job board was actually read and lists openings there. Never fetches LinkedIn.
import { GatewayError, PaymentRequiredError, RateLimitError, streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";

import { matchesPlace, normalizeJobUrl } from "./job-matching";
import { detectSource } from "./job-source-detect";
import { fetchCompanyJobs } from "./job-sources.server";

export type SuggestedCompany = {
  name: string;
  careersUrl: string;
  source: string;
  inCountry: number;
  sampleTitles: string[];
};

export type SuggestionResult = {
  country: string;
  checked: number;
  suggestions: SuggestedCompany[];
  error: string | null;
};

const MAX_CANDIDATES = 36;
const CONCURRENCY = 5;
const VERIFY_BUDGET_MS = 45_000;

const COUNTRY_ALIASES: Record<string, string[]> = {
  "United Kingdom": ["UK", "U.K.", "Great Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  "United States": ["USA", "US", "U.S.", "United States of America"],
  "United Arab Emirates": ["UAE"],
  "Czech Republic": ["Czechia"],
  "South Korea": ["Korea", "Republic of Korea"],
  Netherlands: ["The Netherlands", "Holland"],
  Turkey: ["Türkiye"],
};

const candidateSchema = z.object({
  places: z.array(z.string()).max(40),
  companies: z.array(z.object({ name: z.string().min(1).max(120), careers_url: z.string().max(500) })).max(60),
});

type Candidates = z.infer<typeof candidateSchema>;

async function askForCandidates(country: string): Promise<Candidates> {
  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    reasoning: { effort: "low" },
    // Web search grounds the links: without it most guessed boards don't exist.
    tools: [{ type: "web_search" }],
    instructions:
      "You help a job seeker build a list of employers to follow. Only name real companies. " +
      "Only give job board links you are confident exist; every link is checked afterwards and wrong ones are discarded.",
    input: [
      {
        role: "user",
        content:
          `List ${MAX_CANDIDATES} companies that employ people in ${country} (local companies and international ones with offices or remote hires there) ` +
          "and publish their openings on a public job board hosted by Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee or Workday. " +
          "Prefer companies that hire regularly there, across different industries and sizes. " +
          "For each give the company name and the direct job board link, for example https://boards.greenhouse.io/<board>, https://jobs.lever.co/<company>, " +
          "https://jobs.ashbyhq.com/<company>, https://jobs.smartrecruiters.com/<Company>, https://apply.workable.com/<company>, https://<company>.recruitee.com " +
          "or https://<tenant>.wd<N>.myworkdayjobs.com/<site>. Never give a LinkedIn link. " +
          `Also return "places": the names a job listing would use for a location in ${country}: the country name in English and in the local language, ` +
          "and its 20 largest cities and tech hubs. Leave out abbreviations and any city whose name is shared with a well-known place in another country. Return JSON.",
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "company_candidates",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["places", "companies"],
          properties: {
            places: { type: "array", items: { type: "string" } },
            companies: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["name", "careers_url"],
                properties: { name: { type: "string" }, careers_url: { type: "string" } },
              },
            },
          },
        },
      },
    },
  });

  let text = "";
  let completed = false;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
    if (event.type === "response.completed") completed = true;
  }
  if (!completed) throw new Error("The suggestion request did not complete.");
  return candidateSchema.parse(JSON.parse(text));
}

export async function suggestCompaniesForCountry(country: string): Promise<SuggestionResult> {
  let candidates: Candidates;
  try {
    candidates = await askForCandidates(country);
  } catch (error) {
    console.error("company suggestions failed", error);
    let message = "Couldn't get suggestions right now. Try again in a moment.";
    if (error instanceof PaymentRequiredError) message = "Suggestions are paused because this workspace is out of AI credits.";
    else if (error instanceof RateLimitError) message = "Suggestions are busy right now. Try again in a minute.";
    else if (error instanceof GatewayError && error.httpStatus === 403) message = "Suggestions aren't available for this workspace right now.";
    return { country, checked: 0, suggestions: [], error: message };
  }

  // Short codes are ambiguous ("AR" is also Arkansas), so only vetted ones are used.
  const places = [country, ...(COUNTRY_ALIASES[country] ?? []), ...candidates.places.filter((place) => place.trim().length >= 4)];
  const seen = new Set<string>();
  const queue = candidates.companies
    .filter((item) => {
      const source = detectSource(item.careers_url);
      if (!source || source.kind === "linkedin" || source.kind === "generic") return false;
      const key = normalizeJobUrl(item.careers_url).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_CANDIDATES);

  const suggestions: SuggestedCompany[] = [];
  const deadline = Date.now() + VERIFY_BUDGET_MS;
  let next = 0;
  let checked = 0;
  // Limit lives inside the request: at most CONCURRENCY boards in flight.
  const worker = async () => {
    while (next < queue.length && Date.now() < deadline) {
      const candidate = queue[next++];
      if (!candidate) continue;
      const result = await fetchCompanyJobs(candidate.careers_url, country);
      checked++;
      if (result.status !== "ok") continue;
      const local = result.jobs.filter((item) => matchesPlace(item.location, places));
      if (local.length === 0) continue;
      suggestions.push({
        name: candidate.name.trim(),
        careersUrl: candidate.careers_url.trim(),
        source: result.source,
        inCountry: local.length,
        sampleTitles: [...new Set(local.map((item) => item.title))].slice(0, 3),
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

  suggestions.sort((a, b) => b.inCountry - a.inCountry || a.name.localeCompare(b.name));
  return { country, checked, suggestions, error: null };
}
