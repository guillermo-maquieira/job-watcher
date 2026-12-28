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
- Companies and offers are public: pages under `src/routes/_browse/` (client-rendered) are open to everyone and read through the browser Cloud client with anon SELECT policies; there is no admin section. Signed-in people add companies (they own those rows), keep private marks in `job_marks`, and trigger `refreshOffers`, the server function (with `requireSupabaseAuth`) that writes shared offers through the service role.
- Only Argentina and Spain are covered (`src/lib/countries.ts`); `countryOf` in `job-matching.ts` decides which listings are kept.
- Company suggestions (`src/lib/company-suggestions.server.ts`) ask the Lovable AI Gateway (with web search) for candidates, then keep only those whose job board was fetched and has listings in the country: model output is never shown unverified.
