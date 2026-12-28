import { describe, expect, it } from "vitest";

import { cityOf, countryOf, dedupeJobs, roleOf, matchesPlace, matchesWatch, normalizeJobUrl, type RawJob } from "@/lib/job-matching";
import { COUNTRIES, isCountry } from "@/lib/countries";
import { detectSource } from "@/lib/job-source-detect";
import { parseFeed } from "@/lib/job-sources.server";

const make = (over: Partial<RawJob> = {}): RawJob => ({
  title: "Senior Product Designer",
  url: "https://boards.greenhouse.io/acme/jobs/1",
  location: "Buenos Aires, Argentina",
  postedAt: null,
  remote: false,
  ...over,
});

describe("matching a listing to a watch", () => {
  it("keeps only listings in the chosen location", () => {
    const watch = { location: "Buenos Aires", includeRemote: false, keywords: "" };
    expect(matchesWatch(make(), watch)).toBe(true);
    expect(matchesWatch(make({ location: "Berlin, Germany" }), watch)).toBe(false);
  });

  it("ignores accents and case in locations", () => {
    expect(matchesWatch(make({ location: "São Paulo, Brazil" }), { location: "sao paulo", includeRemote: false, keywords: "" })).toBe(true);
  });

  it("includes remote roles only when the watch asks for them", () => {
    const remote = make({ location: "Remote - EMEA" });
    expect(matchesWatch(remote, { location: "Buenos Aires", includeRemote: true, keywords: "" })).toBe(true);
    expect(matchesWatch(remote, { location: "Buenos Aires", includeRemote: false, keywords: "" })).toBe(false);
    expect(matchesWatch(make(), { location: "", includeRemote: true, keywords: "" })).toBe(false);
  });

  it("treats keywords as optional and matches any of them in the title", () => {
    expect(matchesWatch(make(), { location: "", includeRemote: false, keywords: "" })).toBe(true);
    expect(matchesWatch(make(), { location: "", includeRemote: false, keywords: "engineer, designer" })).toBe(true);
    expect(matchesWatch(make(), { location: "", includeRemote: false, keywords: "engineer" })).toBe(false);
  });
});

describe("deduplicating listings", () => {
  it("skips a listing whose URL is already saved, ignoring tracking params", () => {
    const existing = [{ url: "https://boards.greenhouse.io/acme/jobs/1", title: "Old title", location: "X" }];
    expect(dedupeJobs("Acme", [make({ url: "https://boards.greenhouse.io/acme/jobs/1?utm_source=x#apply" })], existing)).toEqual([]);
  });

  it("skips a listing with the same title, company and location under a new URL", () => {
    const existing = [{ url: "https://old.example.com/1", title: "senior product designer", location: "Buenos Aires, Argentina" }];
    expect(dedupeJobs("Acme", [make()], existing)).toEqual([]);
  });

  it("keeps new listings and drops repeats within the same check", () => {
    const fresh = dedupeJobs("Acme", [make(), make(), make({ title: "Data Engineer", url: "https://boards.greenhouse.io/acme/jobs/2" })], []);
    expect(fresh.map((item) => item.title)).toEqual(["Senior Product Designer", "Data Engineer"]);
  });

  it("normalizes URLs", () => {
    expect(normalizeJobUrl("https://Jobs.Lever.co/acme/abc/?utm_medium=x")).toBe("https://jobs.lever.co/acme/abc");
  });
});

describe("recognising job sources", () => {
  it("detects the common job boards", () => {
    expect(detectSource("https://boards.greenhouse.io/stripe")).toEqual({ kind: "greenhouse", token: "stripe" });
    expect(detectSource("https://job-boards.greenhouse.io/embed/job_board?for=acme")).toEqual({ kind: "greenhouse", token: "acme" });
    expect(detectSource("https://jobs.lever.co/acme")).toEqual({ kind: "lever", slug: "acme", eu: false });
    expect(detectSource("https://jobs.ashbyhq.com/acme")).toEqual({ kind: "ashby", org: "acme" });
    expect(detectSource("https://acme.wd5.myworkdayjobs.com/en-US/Careers")).toEqual({ kind: "workday", host: "acme.wd5.myworkdayjobs.com", tenant: "acme", site: "Careers" });
  });

  it("never treats LinkedIn as a source to fetch", () => {
    expect(detectSource("https://www.linkedin.com/company/acme/jobs")).toEqual({ kind: "linkedin" });
  });

  it("reads listings from an RSS feed", () => {
    const xml = `<rss><channel><item><title><![CDATA[QA &amp; Test Lead]]></title><link>https://acme.com/jobs/9</link><pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate><location>Madrid</location></item></channel></rss>`;
    expect(parseFeed(xml, "https://acme.com/feed")).toEqual([
      { title: "QA & Test Lead", url: "https://acme.com/jobs/9", location: "Madrid", postedAt: "2026-12-21T10:00:00.000Z", remote: false },
    ]);
  });
});

describe("matchesPlace", () => {
  it("matches whole place names, ignoring accents and case", () => {
    expect(matchesPlace("San Isidro, Provincia de Buenos Aires, Argentina", ["Argentina"])).toBe(true);
    expect(matchesPlace("Remote - São Paulo", ["Sao Paulo"])).toBe(true);
    expect(matchesPlace("London, UK", ["UK"])).toBe(true);
  });

  it("does not match inside longer words", () => {
    expect(matchesPlace("Perugia, Italy", ["Peru"])).toBe(false);
    expect(matchesPlace("Dukinfield", ["UK"])).toBe(false);
    expect(matchesPlace("Dublin, Ireland", ["Argentina", "Buenos Aires"])).toBe(false);
  });
});

describe("countries covered", () => {
  it("only offers Argentina and Spain", () => {
    expect([...COUNTRIES]).toEqual(["Argentina", "Spain"]);
    expect(isCountry("Spain")).toBe(true);
    expect(isCountry("Germany")).toBe(false);
  });

  it("files a listing under Argentina or Spain, and drops the rest", () => {
    expect(countryOf("San Isidro, Provincia de Buenos Aires, Argentina")).toBe("Argentina");
    expect(countryOf("Remote - Buenos Aires")).toBe("Argentina");
    expect(countryOf("Madrid, Comunidad de Madrid")).toBe("Spain");
    expect(countryOf("Barcelona, España")).toBe("Spain");
    expect(countryOf("Córdoba, Argentina")).toBe("Argentina");
    expect(countryOf("Dublin, Ireland")).toBeNull();
    expect(countryOf("West Memphis, AR, United States")).toBeNull();
  });
});

describe("pick-list groups", () => {
  it("files a title under a role group", () => {
    expect(roleOf("Senior Software Engineer, Payments")).toBe("Engineering");
    expect(roleOf("Desarrollador Backend")).toBe("Engineering");
    expect(roleOf("Data Engineer")).toBe("Data & AI");
    expect(roleOf("Technical Recruiter")).toBe("People & HR");
    expect(roleOf("Diseñador UX")).toBe("Design");
    expect(roleOf("Product Marketing Manager")).toBe("Marketing");
    expect(roleOf("Account Executive, Iberia")).toBe("Sales");
    expect(roleOf("Product Manager")).toBe("Product");
    expect(roleOf("Customer Success Manager")).toBe("Customer Support");
    expect(roleOf("Chef")).toBe("Other");
  });

  it("only matches short terms as whole words", () => {
    expect(roleOf("Maintenance Technician")).toBe("Other");
    expect(roleOf("AI Researcher")).toBe("Data & AI");
  });

  it("files a location under one city name", () => {
    expect(cityOf({ location: "CABA, Argentina", title: "Chef" })).toBe("Buenos Aires");
    expect(cityOf({ location: "Seville, Spain", title: "Chef" })).toBe("Sevilla");
    expect(cityOf({ location: "Remote - Spain", title: "Chef" })).toBe("Remote");
    expect(cityOf({ location: "Spain", title: "Chef" })).toBeNull();
  });
});
