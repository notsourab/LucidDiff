# agentWatch

agentWatch helps a team whose PRs are written by coding agents understand each PR before approving it. It runs entirely on your own computer: it reads GitHub with your existing `gh` login, and nothing is hosted.

> Working title. See [`GLOSSARY.md`](GLOSSARY.md) for the vocabulary and [`docs/adr/`](docs/adr/) for the decisions behind it.

## What works today

- Point agentWatch at one or more **Watched repos**, each with the **Base branch** its PRs merge into (for PathwaysAI, `qa`), and switch between them.
- See each Watched repo's open PRs waiting for review (drafts left out), each marked **Not yet explained**, with a link to the PR on GitHub.
- See the Watched repo's merged PRs, most recently merged first.

Explanations themselves come in later work (see issue #1).

## Requirements

- Node.js 22.13 or later
- The [GitHub CLI](https://cli.github.com), logged in: `gh auth login`

agentWatch never asks for a token of its own and never writes to GitHub. It can only see the repos your `gh` login can see.

## Set up

```bash
git clone --recurse-submodules git@github.com:notsourab/agentWatch.git
cd agentWatch
npm install
npm run build
npm link        # puts the `agentwatch` command on your PATH
```

## Run

```bash
agentwatch
```

This starts agentWatch on `http://127.0.0.1:4317` (or a free port if that one is taken) and opens it in your browser. Press Ctrl+C to stop it.

| Option | Meaning |
| --- | --- |
| `--port <n>` | Serve on this port |
| `--data-dir <dir>` | Keep settings here instead of `$AGENTWATCH_HOME` or `~/.agentwatch` |
| `--no-open` | Don't open the browser |
| `--verbose` | Log every request (JSON, to stderr) |

agentWatch only listens on `127.0.0.1`. It answers only requests addressed to its own host name and origin, so other web pages can't use it to read GitHub as you.

## Develop

```bash
npm test            # API tests against a fake GitHub
npm run typecheck
npm start -- --no-open   # in one terminal, after npm run build
npm run dev:client       # in another: Vite with hot reload, proxying /api
```

The code is organised as:

- `src/server/`: the local process. HTTP handlers (`http/`) call services (`services/`), which use the settings store (`repositories/`) and GitHub (`gateways/`). `app.ts` wires them together and `cli.ts` is the `agentwatch` command.
- `src/client/`: the browser app (React, built with Vite), the only caller of the local API.
- `test/`: every test calls the local HTTP API, the same one the browser app uses, and checks only its responses. GitHub is replaced by `test/support/fake-github.ts`, which serves synthetic PRs from `test/fixtures/github/` in the order `gh` lists them. The `gh` adapter itself is tested against real `gh` output recorded in `test/fixtures/gh/`.

`dotwatcher-kanban/` is the earlier demo app, to be removed. `CodeBoarding/` is reference material only.

## Licence

MIT. See [`LICENSE`](LICENSE).
