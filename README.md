# demo-agentconnect-undici

Commitkin demo for **Undici** and **agentconnect** maintainers.

- **Producer repo (supplies the library change):** [`commitkin/demo-undici`](https://github.com/commitkin/demo-undici)
- **Consumer repo (runs the downstream check):** `commitkin/demo-agentconnect-undici` (this repo)
- **Commitkin:** https://www.commitkin.com

## Upstream and downstream incident

- Upstream introducing PR: https://github.com/nodejs/undici/pull/5811 (`fix: preserve HTTP/2 for non-upgrade legacy requests`)
  - Introducing commit: `073c88f9f0a61d1d5679a096c111b481aa7231e6` (`2026-09-14`)
  - Commit parent (base): `bda81132bacebca531b4c3c82c048ee297c6e12a`
  - Released in `v8.11.0`; reverted in https://github.com/nodejs/undici/pull/5860 (`1d4ea0a883bf33275d00c4db55377892180b2747`, shipped in `v8.11.1`)
  - Upstream issue: https://github.com/nodejs/undici/issues/5858
- Downstream fix PR: https://github.com/agentconnect-md/agentconnect/pull/2514 (`d74ff39a84033a5f78da0673e563d9b28be771f8` → `37d72abee4acf285357afb1eaa348b42c6751a1b`)
- Secondary public impact: https://github.com/cloudflare/workers-sdk/issues/15811

## Important disclosures

1. **Reconstructed test (not copied verbatim from `agentconnect`):** `agentconnect` PR #2514 explicitly notes that it had no pre-existing HTTP/2 regression test because its unit tests use mocks/HTTP/1.1. The test in `test/global-fetch-h2-bridge.test.mjs` reproduces the reported legacy dispatcher bridge failure offline (gzip JSON parsing error and unfollowed 302 redirect) using `import 'undici'` and Node's `globalThis.fetch`, modeled on `undici`'s own `test/fixtures/global-fetch-redirect.js` (added in revert PR #5860) and `agentconnect`'s `GithubReviewClient` response handling.
2. **Reconstructed lockfile:** `agentconnect` uses a pnpm workspace and retained `undici@8.11.0` under a dev dependency (`promptfoo`). This demo uses a standalone npm v3 `package-lock.json` containing a single registry copy of `undici@8.10.2`.
3. **Producer packaging adjustment:** `commitkin/demo-undici` removes `scripts.prepare` (`husky && node ./scripts/platform-shell.js`) from `package.json` on both base and candidate so `npm pack --offline` succeeds without dev dependencies. `scripts/platform-shell.js` only writes a Windows `.npmrc`.
4. **Node.js runtime:** Runs on `node:24.24.0-bookworm` (bundled `undici 7.30.4`), matching `agentconnect`'s `engines.node >= 24.12.0` and PR #2514's Node 24.16 reproduction. (Node 26 bundles `undici` v8 and does not route `globalThis.fetch` through `Dispatcher1Wrapper`.)
