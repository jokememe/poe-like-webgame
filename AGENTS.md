# AGENTS.md

Guidance for contributors and coding agents working in `jokememe/poe-like-webgame`.

## Local Verification

This repository uses Node.js 22 LTS with npm (`package-lock.json` lockfileVersion 3). Run the same commands executed by CI before pushing commits or opening a pull request:

```bash
npm ci
npm test
npm run build
```

- `npm ci` — Performs a clean, deterministic dependency install from `package-lock.json`.
- `npm test` — Runs the Vitest unit test suite (`vitest run`), matching the `unit-tests` CI job.
- `npm run build` — Runs strict TypeScript typechecking (`tsc`) and the production Vite bundle (`vite build`), matching the `typecheck-build` CI job.

Do not weaken strict TypeScript compiler options in `tsconfig.json` or bypass failing tests in `tests/`.

## Continuous Integration (`.github/workflows/ci.yml`)

Every `pull_request` targeting `main` and every `push` to `main` runs:

1. `unit-tests` — Runs `npm ci` and `npm test` on Node.js 22 LTS.
2. `typecheck-build` — Runs `npm ci` and `npm run build` on Node.js 22 LTS in parallel with `unit-tests`.
3. `ci-gate` — Aggregates both upstream jobs (`needs: [unit-tests, typecheck-build]`, `if: always()`) and fails if any upstream job has result `failure`, `cancelled`, or `skipped`.

### Expanding CI Checks

When adding future CI jobs (such as linting or formatting), add the job to `.github/workflows/ci.yml`, include it in `ci-gate`'s `needs` list, and verify its result equals `success` inside `ci-gate`. This keeps the required branch-protection check name stable.

## Branch Protection Setup (`main`)

Maintainers should protect `main` using a GitHub branch protection rule or repository ruleset with:

1. **Require status checks to pass before merging** enabled.
2. **Required status check**: `ci-gate` only (do not require `unit-tests` or `typecheck-build` individually, so future jobs added to `ci-gate` are enforced automatically without editing repository settings).
3. Optional recommended settings: require branches to be up to date before merging and require pull requests before merging to `main`.
