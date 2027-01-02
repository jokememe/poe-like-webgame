# AGENTS.md

Repository guidance for contributors and coding agents working on `jokememe/poe-like-webgame` (**Ashen Path**).

## Environment

- **Runtime**: Node.js 22 LTS (matching `.github/workflows/ci.yml`)
- **Package manager**: `npm` with deterministic installs backed by `package-lock.json` (`lockfileVersion: 3`)

## Local Verification (CI Parity)

Before opening or updating a pull request, run the exact commands executed by the `ci` job in `.github/workflows/ci.yml`:

```bash
npm ci
npm test
npm run build
```

What each command verifies:
- `npm ci` — Clean, deterministic dependency installation from `package-lock.json`.
- `npm test` — Runs the full Vitest unit test suite (`vitest run`) across `tests/`.
- `npm run build` — Runs strict TypeScript typechecking (`tsc`) followed by the Vite production bundle (`vite build`), outputting to `dist/`.

## Guardrails

- Do **not** weaken strict compiler options in `tsconfig.json` (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`).
- Do **not** skip or disable Vitest tests in `tests/` to work around failures.
- Keep `.github/workflows/ci.yml` free of path filters so required status checks are never skipped on pull requests.

## Maintainer Notes: Branch Protection for `main`

To prevent unverified changes from merging into `main`, configure branch protection (or a repository ruleset) for `main` in GitHub repository settings:

1. Navigate to **Settings → Branches** (or **Settings → Rules → Rulesets**) for `jokememe/poe-like-webgame`.
2. Target the `main` branch.
3. Enable **Require a pull request before merging**.
4. Enable **Require status checks to pass before merging** (and optionally **Require branches to be up to date before merging**).
5. Add the **`ci`** status check (reported by `.github/workflows/ci.yml`) as a required status check.
