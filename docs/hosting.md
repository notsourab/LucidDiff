# Hosting

The public site is the landing page at `https://luciddiff.sourab.tech/`. It is the Vite client build: the interactive sample review is bundled in the browser and does not call the local API. The review workspace stays on loopback.

This follows the Strafe site at `https://strafe.sourab.tech/`. Create a separate Vercel project. Leave the portfolio project that serves `sourab.tech` and the `strafe-website` project unchanged.

| Setting | Value |
| --- | --- |
| Root Directory | Repository root |
| Framework Preset | Other |
| Node.js Version | 22.x |
| Install Command | `npm ci` (from `vercel.json`) |
| Build Command | `npm run build:site` (from `vercel.json`) |
| Output Directory | `dist/client` (from `vercel.json`) |

`vercel.json` is at the repository root, so Vercel reads it when the root directory is the repository root. The site needs no environment variables. Leave **Include source files outside of the Root Directory in the Build Step** disabled.

After the generated deployment URL serves the landing page:

1. Open the project's **Settings → Domains** and add `luciddiff.sourab.tech` to production.
2. The `sourab.tech` zone already uses Vercel nameservers (`ns1.vercel-dns.com` and `ns2.vercel-dns.com`). In that zone's DNS, `*.sourab.tech` already points at Vercel, which is why an unassigned name returns Vercel's deployment-not-found page. If the Domains panel reports a valid configuration, do not add another record.
3. If the panel asks for a record, add it on the Vercel DNS zone for `sourab.tech` (the same place as the `strafe` record). Use the name `luciddiff` and the exact type and target the panel shows. Keep the apex and `www` records as they are. No nameserver change is needed.
4. Wait until Vercel reports a valid configuration and HTTPS, then open `https://luciddiff.sourab.tech/` and use **See example**, the cited risk, and the quiz.

The canonical URL, social metadata, robots file, and sitemap use `https://luciddiff.sourab.tech/`. Update them together if the production domain changes. Vercel adds `X-Robots-Tag: noindex` to preview deployments; keep that default so previews stay out of search results.

`/workspace` on the public host redirects to `/`. On a local install, `http://127.0.0.1:4317/workspace` is still the review queue.

See [Vercel build settings](https://vercel.com/docs/project-configuration) and [custom domain setup](https://vercel.com/docs/domains/working-with-domains/add-a-domain).
