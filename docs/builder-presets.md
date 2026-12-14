# Builder presets

Install the official Claude Code or Codex CLI and sign in to the CLI directly with your own subscription. Start agentWatch from a shell where the CLI is on `PATH`. The presets use the saved CLI login. Their subprocess environment includes the standard environment needed to locate the executable and its saved login.

Choose the preset under **Settings → Builder**. Leave the Build model empty to use the CLI default, or supply a model available to your login. A Challenge uses `sonnet` by default for Claude Code and `gpt-6-luna` for Codex. Set a different Challenge model if your login requires one. [Claude Code CLI flags](https://code.claude.com/docs/en/cli-reference), [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode), [Models available in Codex](https://learn.chatgpt.com/docs/models?surface=cli).

Choose **Custom command** to select another trusted local executable. Enter its name or absolute path followed by its arguments, one per line. The executable runs in the temporary worktree and receives one JSON object on standard input with the procedure and its context. It returns one JSON Revision, Codebase map, or Challenge verdict on standard output. The procedure identifies the requested object. An explicitly configured model is included as `model`, and Challenges always receive their own `model` value.

Custom commands receive the same limited environment as the presets. Configure their login separately from agentWatch using the executable's own credential storage.

## Verify with a real PR

1. Start with a new data directory, using `npm run build` and `npm start -- --data-dir <directory>`. Add PathwaysAI as a Watched repo and set its Base branch to `qa`.
2. Select **Claude Code** and save. Optionally set the absolute path to your existing PathwaysAI clone. Choose an application-code PR and confirm you can read it in GitHub under your own login.
3. Open the PR in agentWatch, choose **Refresh**, and start from the Build estimate. Confirm the Build finishes and that the Explanation shows a passing Check, the PR head, numbered Revision, and Claude Code provenance. Open one cited line to verify that it loads. If the Build produces a high-severity Risk, check that each surviving high-severity Risk is marked Challenged.
4. Switch the Builder to **Codex**, save, and use the full rebuild option on the same PR. Confirm the new numbered Revision also passes its Check and displays Codex provenance.
5. If you provided a clone path, confirm your branch and working tree are intact with `git -C <clone> status --short --branch`. Confirm the temporary checkout was removed with `git -C <clone> worktree list`.

The integration tests exercise the HTTP API with fake executables and real temporary repositories. Run the steps above with the two signed-in CLIs to verify provider behavior.
