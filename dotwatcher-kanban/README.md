# DotWatcher Kanban | standalone source handoff

This is the board UI and data contract extracted from DotWatcher, plus a safe sample data route. It is not a copy of the private site or an OpenAI product component.

## Try it
Use Node.js 22.13+ and npm. Run `npm install`, then `npm run dev` and open http://localhost:3000. For a production check, use `npm run build` then `npm start`.

The demo has four synthetic tasks. It shows the status groups, project filter, progress dialogs, activity log, ETA ranges and a freshness indicator. It polls `GET /api/board` every five seconds while the tab is visible and refreshes on return. Polling only reads the last saved state. It does not discover tasks, run agents, or wake a Dot.

## Hook it up to your tasks
- `app/page.tsx`: board UI; `lib/board-types.ts`: response contract; `app/api/board/route.ts`: replaceable demo data source.
- `reference/board-store.cloudflare.ts` and `reference/schema.sql`: original Cloudflare D1 storage reference, including revision checks, deduplicated update receipts and an activity log. Bind a **new** D1 database as `DB` and apply the schema if you use it. For other hosts, implement the contract with your own persistence. The reference is not wired into the local demo or compiled by Next.
- For live updates, have your own authorized task runner post milestones through a protected write path. The UI treats “active now” as a recently confirmed working state with an expiration. A waiting task is not active, and an ETA is not a deadline.
- The demo endpoint has no sign-in because it serves only sample data. Before adding real records, enforce server-side read/write authentication and per-user authorization, store secrets server-side, and restrict access to the deployment. Do not paste tokens into the frontend.
- No private site identity, credentials, historical task data, or ChatGPT handoff/comment integration is included. The live board used separate hosting authentication and platform-specific messaging, neither of which a copy inherits. This is a source handoff, not a turnkey Slack/Dot integration.
