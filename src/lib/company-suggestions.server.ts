// Asks for companies hiring in a country. The answers are only candidates: company-discovery.server.ts
// lists a company after its public job board was read and has openings there. Never fetches LinkedIn.
import { GatewayError, PaymentRequiredError, RateLimitError, streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";

import { normalizeJobUrl } from "./job-matching";
import { detectSource } from "./job-source-detect";

export type Candidate = { name: string; careersUrl: string };

// Kept small: the search must finish within the short time a scheduled call may run.
const MAX_CANDIDATES = 20;

const candidateSchema = z.object({
  companies: z.array(z.object({ name: z.string().min(1).max(120), careers_url: z.string().max(500) })).max(60),
});

type Candidates = z.infer<typeof candidateSchema>;

async function askForCandidates(country: string, known: string[]): Promise<Candidates> {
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
          (known.length > 0 ? `Leave out these companies, which are already listed: ${known.slice(0, 300).join(", ")}. ` : "") +
          "Return JSON.",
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
          required: ["companies"],
          properties: {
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

export type CandidateResult = { candidates: Candidate[]; error: null } | { candidates: []; error: string; paused: boolean };

/**
 * One model call: companies worth trying in a country, as unverified candidates. Nothing here
 * is shown to anyone; each candidate's job board is read before the company is listed.
 */
export async function findCandidates(country: string, known: string[]): Promise<CandidateResult> {
  let found: Candidates;
  try {
    found = await askForCandidates(country, known);
  } catch (error) {
    console.error("company suggestions failed", error);
    if (error instanceof PaymentRequiredError) return { candidates: [], error: "The workspace is out of AI credits.", paused: true };
    if (error instanceof GatewayError && error.httpStatus === 403) return { candidates: [], error: "AI suggestions aren't available for this workspace.", paused: true };
    if (error instanceof RateLimitError) return { candidates: [], error: "The AI service was busy.", paused: false };
    return { candidates: [], error: "The search didn't complete.", paused: false };
  }

  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const item of found.companies) {
    const source = detectSource(item.careers_url);
    if (!source || source.kind === "linkedin" || source.kind === "generic") continue;
    const key = normalizeJobUrl(item.careers_url).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ name: item.name.trim(), careersUrl: normalizeJobUrl(item.careers_url) });
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  return { candidates, error: null };
}
