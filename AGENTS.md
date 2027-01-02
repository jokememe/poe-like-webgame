# AGENTS.md

Instructions for developers and coding agents working in `ashen-path-arpg`.

## Project Overview

Ashen Path is a dark fantasy 2.5D isometric ARPG built with TypeScript, Three.js / WebGL, Vite, Web Audio API, and Vitest.

- `src/game/` — Modular pure simulation and domain logic (`types.ts`, `stats.ts`, `combat.ts`, `gems.ts`, `dungeon.ts`, `loot.ts`, `passiveTree.ts`, `world.ts`, `engine.ts`).
- `src/render/` — Three.js 2.5D isometric WebGL renderer and 2D screen-space overlay (`threeRenderer.ts`, `canvasRenderer.ts`, `entitySprites.ts`).
- `src/audio/` — Procedural Web Audio synthesizer (`sfx.ts`).
- `src/ui/` — HUD, minimap, gem linking panel, inventory/equipment panel, passive skill tree panel, SVG icons, and tooltips.
- `tests/` — Vitest unit tests covering dungeon generation, Fog of War, support gem linking, boss fights, stat aggregation, passive tree, loot, combat math, and polish.

## Quality Checks & Commands

Run all of the following commands locally before committing or opening a pull request:

```bash
npm run lint
npm run format:check
npm test
npm run build
```

To auto-format source, test, and stylesheet files with Biome:

```bash
npm run format
```

## Tooling & Guardrails

- **Linter & Formatter**: Biome (`biome.json`) checks TypeScript and CSS files in `src/`, `tests/`, and `vite.config.ts` while ignoring `dist/`, `node_modules/`, `.vite/`, and `coverage/`.
- **Code Style**: 2-space indentation, single quotes, semicolons, and ES5 trailing commas.
- **Git Hooks**: Lefthook (`lefthook.yml`) runs `npx biome check --no-errors-on-unmatched --files-ignore-unknown=true {staged_files}` on `pre-commit`. Run `npm run prepare` (automatically triggered by `npm install`) to install hooks.
- **TypeScript Strictness**: Preserve all strict compiler flags in `tsconfig.json` (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noEmit`). Do not suppress lint or type errors with blanket disable comments.
