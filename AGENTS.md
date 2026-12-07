# AGENTS.md

Follow these guidelines alongside project-specific instructions. Favor caution when a mistake would be costly. Use judgment for trivial tasks.

## 1. Think before coding

- Read the relevant code and tests before proposing changes.
- State assumptions that affect the implementation.
- If the request has multiple plausible interpretations, explain how they differ. Ask a focused question before implementing anything that depends on the answer.
- Point out simpler approaches and explain meaningful tradeoffs. Push back when the requested approach adds avoidable complexity or risk.

## 2. Simplicity first

Write the smallest clear implementation that satisfies the request.

- Skip speculative features and configuration options.
- Avoid abstractions for single-use code.
- Handle realistic failure cases. Skip checks for states the code already rules out.
- If a much shorter solution is equally clear and correct, use it.

## 3. Surgical changes

Every changed line should trace directly to the request.

- Match the surrounding style and conventions.
- Leave unrelated code, comments, formatting, and existing user changes intact.
- Avoid unrelated refactors. Mention pre-existing dead code separately and leave it in place unless asked to remove it.
- Remove imports, variables, and functions that your changes made unused.
- Review the diff before finishing and undo any unrelated edits you introduced.

## 4. Goal-driven execution

Define success in terms you can verify. For multi-step tasks, share a brief plan that pairs each step with a check.

| Task | Verification |
| --- | --- |
| Add validation | Write tests for invalid inputs, make them pass, and confirm valid inputs still work. |
| Fix a bug | Reproduce the bug with a failing test, apply the fix, and rerun the test. |
| Refactor | Run relevant tests before and after the change and compare results. |

Use the project's existing commands for tests, linting, and builds as appropriate. If a check fails, investigate the cause, correct issues introduced by your changes, and rerun the check.

Finish with a brief summary of what changed, what you verified, and any checks you could not run or failures that remain.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
