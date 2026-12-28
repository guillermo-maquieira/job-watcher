# Job Watcher

Build a small web app called "Job Watch" using React, Vite, Tailwind, shadcn/ui, and Supabase.

Purpose: pick a location (and optionally a role/keyword), and the app finds new LinkedIn job offers for companies I care about and tells me when new offers are published.

Features:
- Email sign-in/out with Supabase, RLS so each user only sees their own data.
- Companies list: add/edit/delete a company with name, LinkedIn company URL, and careers/ATS/job-feed URL, plus optional notes.
- Watch settings: choose location (city/country or remote), optional keywords/role, and optionally choose which companies to watch. Save these as a watch.
- "Find jobs" button: fetches jobs for the chosen location/keywords from each watched company's public source (careers page, ATS feed like Greenhouse/Lever/Ashby/Workday if available, RSS, or public job API).
- App parses listings and saves them as jobs with title, company, location, URL, posted date, and status (new, saved, applied, ignored).
- Dashboard: list of new offers found since last check, filter by company, location, status, and date. Highlight new  jobs and show counts.
- Deduplicate jobs by URL/title+company so repeat checks don't create duplicates.
- Show which companies were checked successfully and which need a manual link because their source blocks automated fetching.
- If LinkedIn blocks scraping, don't scrape it; use company careers pages, ATS feeds, RSS, or public job APIs, and link each result to its original job page.
- Keep it simple: no background cron needed for MVP; a "Check now" button is enough.

Test: pick a location, add a company with a public ATS/RSS/careers feed, click "Find jobs," and confirm matching listings appear and are marked as new.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/edb633b1-5cd0-4ee9-90cd-4b809d843a80).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
