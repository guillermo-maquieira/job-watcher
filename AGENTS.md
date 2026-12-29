<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Job Watcher architecture

- Job sources are fetched only on the server (`src/lib/job-sources.server.ts`), from public ATS APIs, RSS/JSON feeds or careers pages. LinkedIn URLs are never fetched: scraping it is blocked and against the user's instruction.
- Matching and dedupe rules are pure functions in `src/lib/job-matching.ts` with tests in `src/test/`; change the rule and its test together.
- There is no sign-in and no admin: pages under `src/routes/_browse/` (client-rendered) read through the browser Cloud client with anon SELECT policies, and no role but the service role may write. Never add auth, user-owned rows or write grants: the user wants everything public.
- All writes happen in scheduled routes under `src/routes/api/public/` (verified with `authenticateCronRequest`, created with the schedule tools): hourly `jobs/refresh` (`refresh-offers.server.ts`) checks a small batch of the least recently checked companies; long work is handed off with `respondAndFinish` (`background.server.ts`) because the scheduler stops waiting after seconds.
- Filters are pick-lists only: each offer stores `role`, `countries`, `cities` and `employment_type`, computed by `roleOf`/`placesOf`/`contractOf` in `job-matching.ts` and re-applied to saved offers on every refresh, so a rule change needs no backfill.
- Latin America and Spain are covered (`src/lib/countries.ts`); `placesOf` in `job-matching.ts` decides which listings are kept and fills `jobs.countries`/`jobs.cities` (arrays, because one listing can be open in several countries). The single `country`/`city` columns are deprecated. "LATAM" is a pick and also the stored place of region-wide listings.
- Filter counts and pick-lists come from the `job_place_counts` view, never from loading all offers; company choices for a country or city come from the public `job_company_counts` view.
- Company discovery: `companies/discover` runs daily and searches one country per call in turn (least recently searched first), to keep AI cost to one model call a day (locked per country and week by a `discovery_runs` row; a cut-off run is retried, at most 3 attempts). It stores unverified candidates in the private `company_candidates` table; the hourly refresh lists a candidate only after its job board was fetched and has listings in a covered country. Model output is never shown unverified.
