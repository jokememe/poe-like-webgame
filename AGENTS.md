# Repository Instructions

## Local Verification Commands

Run the same commands locally that `.github/workflows/deploy.yml` executes in CI:

```bash
npm ci
npm test
npm run build
```

- `npm ci` — Performs a clean, reproducible dependency install from `package-lock.json`.
- `npm test` — Runs the full Vitest test suite (`vitest run`).
- `npm run build` — Runs TypeScript typechecking (`tsc`) followed by the Vite production bundle (`vite build`) into `dist/`.

## Subpath Hosting & Base Path

`vite.config.ts` sets `base: process.env.VITE_BASE_PATH ?? './'` so production builds emit subpath-safe relative asset paths by default (compatible with GitHub Pages subpath hosting such as `/poe-like-webgame/`). Override `VITE_BASE_PATH` only when targeting a specific fixed mount path.

## Guardrails

- Do not skip, weaken, or mask existing Vitest tests or `tsc` typecheck errors.
- Keep GitHub Actions workflow permissions minimal (`contents: read` at workflow level; write permissions scoped only to the `deploy` job).
