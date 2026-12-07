# agentWatch is local-first: no server, built with the viewer's own logins

agentWatch runs entirely on the machine of the person using it. It reads GitHub with that person's own GitHub login, and every Build and Challenge runs in a fresh session of their own coding agent (Claude Code, Codex, Hermes or another that follows the published procedure) under their own subscription. There is no hosted server, no organisation-wide GitHub App and no shared credential. Whoever presses Refresh builds the Revision; it need not be the PR's author. We chose this so that anyone, including people on other teams outside Actual Reality, can try agentWatch with exactly the access they already have on their own computer and nothing more, and so that nobody has to run or pay for infrastructure.

## Considered Options

- **Hosted server with a GitHub App and API-key builds** (about $130–$550 a month at 20 Explanations a day). Rejected: it needs organisation approval and a running service, and it gives the tool more access than any one user has.
- **Hosted server that stores Explanations, with builds on users' machines.** Rejected for the same approval and hosting burden.
- **A server using users' subscription logins.** Never an option: Anthropic's terms prohibit an app from collecting, storing or proxying Claude subscription credentials, and both Anthropic and OpenAI prohibit sharing one person's login.

## Consequences

- agentWatch only ever invokes the unmodified agent CLI under the user's own login. It never reads, stores or forwards a subscription token.
- Without a server, Revisions are not automatically shared, and two Teammates may see different Explanations of the same PR; we accept that. To share, a Teammate sends an Explanation file (for example over Slack), which the recipient opens in their own agentWatch.
- Anthropic's docs say headless mode will in future default to requiring an API key. If that removes subscription login from headless runs, the Claude Code builder will need an interactive or API-key path.
- An API-key builder remains possible later as just another builder.
