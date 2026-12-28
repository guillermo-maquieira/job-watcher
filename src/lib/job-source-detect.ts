// Works out which public job source a careers link points at.

export type DetectedSource =
  | { kind: "greenhouse"; token: string }
  | { kind: "lever"; slug: string; eu: boolean }
  | { kind: "ashby"; org: string }
  | { kind: "workday"; host: string; tenant: string; site: string }
  | { kind: "smartrecruiters"; company: string }
  | { kind: "recruitee"; host: string }
  | { kind: "workable"; slug: string }
  | { kind: "linkedin" }
  | { kind: "generic"; url: string };

export const SOURCE_LABELS: Record<DetectedSource["kind"], string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workday: "Workday",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
  workable: "Workable",
  linkedin: "LinkedIn",
  generic: "Careers page",
};

export function detectSource(raw: string): DetectedSource | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  const first = parts[0];

  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return { kind: "linkedin" };

  if (host.endsWith("greenhouse.io")) {
    const forParam = url.searchParams.get("for");
    if (forParam) return { kind: "greenhouse", token: forParam };
    const boardsIdx = parts.indexOf("boards");
    const afterBoards = boardsIdx >= 0 ? parts[boardsIdx + 1] : undefined;
    if (host.startsWith("boards-api") && afterBoards) return { kind: "greenhouse", token: afterBoards };
    if (first && first !== "embed") return { kind: "greenhouse", token: first };
  }

  if (host.endsWith("lever.co")) {
    const eu = host.includes(".eu.");
    if (host.startsWith("api")) {
      const slug = parts[2];
      if (parts[1] === "postings" && slug) return { kind: "lever", slug, eu };
    } else if (first) {
      return { kind: "lever", slug: first, eu };
    }
  }

  if (host.endsWith("ashbyhq.com")) {
    if (host.startsWith("api")) {
      const org = parts[2];
      if (parts[1] === "job-board" && org) return { kind: "ashby", org };
    } else if (first) {
      return { kind: "ashby", org: first };
    }
  }

  if (host.endsWith("myworkdayjobs.com")) {
    const tenant = host.split(".")[0];
    let site: string | undefined;
    if (parts[0] === "wday" && parts[1] === "cxs") site = parts[3];
    else site = parts.find((part) => !/^[a-z]{2}-[A-Z]{2}$/.test(part));
    if (tenant && site) return { kind: "workday", host, tenant, site };
  }

  if (host.endsWith("smartrecruiters.com")) {
    if (host.startsWith("api")) {
      const company = parts[2];
      if (parts[1] === "companies" && company) return { kind: "smartrecruiters", company };
    } else if (first) {
      return { kind: "smartrecruiters", company: first };
    }
  }

  if (host.endsWith(".recruitee.com")) return { kind: "recruitee", host };

  if (host === "apply.workable.com") {
    const slug = parts[0] === "api" ? parts[4] : first;
    if (slug) return { kind: "workable", slug };
  }

  return { kind: "generic", url: url.toString() };
}
