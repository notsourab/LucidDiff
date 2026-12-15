# LucidDiff

Review agent-written pull requests in a local browser. Compare the linked Issue with what shipped, inspect cited code, explore a change diagram and see which files still need a human review. A passing Check verifies citations and structure. A plausible claim can still be wrong.

Choose a color scheme in the top bar. LucidDiff bundles thirteen [iTerm2 presets](https://github.com/mbadolato/iTerm2-Color-Schemes) and adapts their ANSI colors for readable text, diagrams and syntax highlighting. The browser remembers your choice for the current local address and port. Solarized Light is the default.

To bring your own scheme, choose **Import iTerm2 theme…** from the color menu and select an XML `.itermcolors` file. LucidDiff reads the background, foreground and six ANSI colors locally. Only the name and color values are saved in browser storage. Importing the same filename updates that custom theme. Built-in schemes stay separate. Select an imported theme to see the removal option.

## Try the offline demo

Use Node.js 22.13 or later and Git. From the repository root on `codex/1-prototype` or a checkout containing the merged prototype, run

```bash
npm ci
npm run demo
```

Open the printed loopback URL. The demo creates a temporary Git repository and uses synthetic GitHub and Builder responses. No login or model subscription is required. GitHub links in the demo are illustrative.

1. Open **#104**, choose **Side by side** to compare the database sizes. Select the resource to inspect its evidence.
2. Expand **Revision 1** below the review notes. Choose **Full rebuild** and **Start Build** to create a second Revision. Compare it with the first. The synthetic Builder is deterministic.
3. Open **#103** and follow the promotion to **#101**. Choose **Execution paths**, then **Cache hit** to see which operations are skipped. Switch to **Cache miss**, then **Show both**. Choose **Slideshow** to step through the change, inspect the cache Risk and try the Quiz.
4. Expand **Change details** to compare the request with the delivered changes. Use **Save file** under the revision controls and drop the JSON back into the browser to recheck it.

Use **Hide PR list** to focus on one review. On phones, **Workspace** opens repository controls, settings and the codebase map.

Ctrl+C stops the demo and removes its temporary checkout. For a noninteractive check, run `npm run demo -- --smoke`.

## Review a real repository

Install [GitHub CLI](https://cli.github.com) and sign in with `gh auth login`. Run `npm ci` once, then

```bash
npm run build
npm start
```

Add a Watched repo and its Base branch (for example, `qa`). Open and merged PRs use your existing GitHub access. Drafts are excluded from the review queue. LucidDiff has no controls to approve or merge PRs. Use the GitHub link for those actions.

Filter PRs by Explanation status to find reviews that need an update. If you switch PRs or reload the tab during a Build, reopen the PR to see progress while the local server is still running. Previously verified Explanations can appear from the local cache while LucidDiff refreshes GitHub details.

Choose a [Builder preset](docs/builder-presets.md) in Settings. Use a signed-in Codex or Claude Code CLI, or a trusted executable. You can supply a local clone. Builds use temporary worktrees. Your chosen provider can receive repository contents, Issue and PR context, and review evidence. Use a provider approved for that data. Review exported files before sharing since descriptions and generated text can include private information.

The Builder can draw a diagram from cited claims alone. It prefers a Codebase map matching the PR base commit for changes the map covers. Documented workflows show ordered steps without implying runtime changes. If the evidence is insufficient, the reader shows a file overview with available citations. To request a diagram for an existing file-only Revision at the same commit, choose Full rebuild. Open a PR, review the estimate and start the Build. Refresh can reuse an existing Revision or build incrementally. Full rebuild starts over and keeps previous Revisions. High-severity Risks undergo a separate Challenge.

Existing installations can keep using `$AGENTWATCH_HOME` when `$LUCIDDIFF_HOME` is unset. If neither is set and `~/.luciddiff` does not exist, LucidDiff reuses an existing `~/.agentwatch` directory.

Run `npm link` if you want the `luciddiff` command on your PATH. The landing page is at the local root URL. The same page is published at [luciddiff.sourab.tech](https://luciddiff.sourab.tech/); see [Hosting](docs/hosting.md). The CLI opens `/workspace` directly. The normal CLI starts on `http://127.0.0.1:4317` (or a free port) and opens the browser. Press Ctrl+C to stop it.

See the [review notes and PR order](docs/prototype-review.md), [file format](docs/explanation-file-v1.md), [evaluation procedure](evaluation/README.md), [glossary](GLOSSARY.md) and [architecture decisions](docs/adr/).

| Option | Meaning |
| --- | --- |
| `--port <n>` | Serve on this port |
| `--data-dir <dir>` | Keep settings here instead of `$LUCIDDIFF_HOME` or `~/.luciddiff` |
| `--no-open` | Don't open the browser |
| `--verbose` | Log every request (JSON, to stderr) |

LucidDiff only listens on `127.0.0.1`. It answers only requests addressed to its own host name and origin, so other web pages can't use it to read GitHub as you.

## Develop

GitHub Actions runs type checks, tests with server coverage, and the offline demo on Node.js 22.13.0 and 26.x for pull requests and pushes to `main`. The demo builds both the client and server. CI uses synthetic data and requires no Builder login.

```bash
npm test            # API tests against a fake GitHub
npm run typecheck
npm start -- --no-open   # in one terminal, after npm run build
npm run dev:client       # in another: Vite with hot reload, proxying /api
```

The code is organised as:

- `src/server/`: the local process. HTTP handlers (`http/`) call services (`services/`), which use the settings store (`repositories/`) and GitHub (`gateways/`). `app.ts` wires them together and `cli.ts` is the `luciddiff` command.
- `src/client/`: the browser app (React, built with Vite), the only caller of the local API.
- `test/`: every test calls the local HTTP API, the same one the browser app uses, and checks only its responses. GitHub is replaced by `test/support/fake-github.ts`, which serves synthetic PRs from `test/fixtures/github/` in the order `gh` lists them. The `gh` adapter itself is tested against real `gh` output recorded in `test/fixtures/gh/`.

## Licence

MIT. See [`LICENSE`](LICENSE).

### Reading cited code

Expand a source reference to see the original line numbers and syntax highlighting. Hover over or focus a symbol for details. Select it to pin the result, then use **Definition** to jump to its declaration when available. Dismiss the result to resume hover previews.

The browser runs a local language server for the cited excerpt. It loads language support on demand and never executes the excerpt. These features work with the code already displayed.

| Language | Available in the excerpt |
| --- | --- |
| Python | Function and class signatures, parameters, simple assignments and local definitions |
| TypeScript and JavaScript, including TSX and JSX | Inferred types and definitions through the TypeScript language service |
| HCL and Terraform | Common input variables, locals, modules, attributes, resources and data sources |
| Shell | Bash-style variable assignments and function declarations |
| CSS | Property documentation and custom property definitions |
| Dockerfile | Instructions, named build stages, ARG and ENV declarations |
| Cypher | Common graph bindings and query aliases |

HCL, Shell and Cypher use pattern matching and can miss complex declarations or confuse repeated names. Python uses a syntax tree and does not infer project types. The reader cannot follow imports outside the citation. Unknown languages and excerpts over 32,000 characters use plain text. The browser service uses TypeScript 5.9's JavaScript API, so build scripts explicitly invoke the project's TypeScript 7 compiler.
