# Ashen Path — Dark 2.5D Isometric ARPG

A Path of Exile-inspired dark fantasy **2.5D Isometric ARPG** built with **TypeScript**, **Three.js / WebGL**, **Vite**, **Web Audio API**, and **Vitest**.

## Key Features
- **Three.js 2.5D Isometric Renderer & Dynamic Lighting (`src/render/threeRenderer.ts`)**:
  - Classic ~45° isometric camera with smooth follow, screen shake, and exact ground-plane raycasting for aiming, click-to-move, enemy targeting, and loot pickup.
  - Procedural `CanvasTexture` stone flagstones and crypt brick walls with bump/roughness maps, extruded 3D stone walls, doorway archways, beveled pillars, ritual altars, destructible barrels/urns, chests, shrines, and a swirling Descent Portal.
  - Real dynamic Three.js `PointLight`s for flickering dungeon braziers, moving Fireballs, Frost Nova cyan flashes, Flame Dash embers, and crimson Boss telegraphs, enhanced with `FogExp2` and `EffectComposer` + `UnrealBloomPass` post-processing.
  - Articulated 3D procedural models for the **Exile**, **Risen Thralls**, **Bone Archers**, **Crypt Brutes**, **Rare Elites** (golden rotating halo + crown), and the **Dungeon Boss** (**Malakor, the Ashen Warden**).
- **Procedural Multi-Room Dungeon, Fog of War & Classic PoE `Tab` Overlay Minimap (`src/game/dungeon.ts`, `src/ui/minimap.ts`)**:
  - 6–8 interconnected crypt rooms (Entrance Sanctum, Guard Halls, Shrine Alcove, Treasure Vault, Corridors, and Boss Chamber) with destructible barrels/urns, interactive Shrines (*Frenzy*, *Brutality*, *Replenishment*), and Treasure Chests.
  - Tile-level Fog of War (`unexplored` / `explored` / `visible`) with Path of Exile's iconic **`Tab`-toggleable translucent overlay map** + compact corner minimap mode.
- **True Telegraphed Boss Fight**:
  - Battle **Malakor, the Ashen Warden** with a top-center Boss Health Bar, Phase indicator, and 3 telegraphed attacks (**Crimson Slam** circle AoE, **Sunder Wave** directional line, and **Phase II (<50% HP) Ashen Nova** 12-orb radial barrage).
  - Defeating Malakor drops guaranteed **Rare / Unique-tier Boss Loot** + a **Support Gem** and opens a **Descent Portal** to deeper dungeon floors.
- **PoE-Style Skill & Support Gem Linking System (`src/game/gems.ts`, `src/ui/gemPanel.ts`)**:
  - Link up to 3 Support Gems per active skill via the `K` panel (reflected as glowing pips on the skill bar):
    - **Lesser Multiple Projectiles (LMP)**: Fireball fires a **3-projectile fan volley**.
    - **Increased Area of Effect**: +35% larger Cleave, Fireball, Frost Nova, and Flame Dash AoE.
    - **Chain Support**: Fireball chains to +2 nearby enemies on impact.
    - **Rapid Mastery (Spell Echo)**: -25% skill cooldown.
    - **Increased Critical Strikes**: +15% flat crit chance & +35% crit multiplier.
    - **Concentrated Brutality**: +32% more damage (-15% AoE).
- **Ornate ARPG UI & Procedural Web Audio (`src/ui/`, `src/audio/sfx.ts`)**:
  - Ornate Life/Mana globes, custom SVG icons, zero-asset Web Audio synthesizer (`M` to mute), Inventory & Equipment panel (`I`) with **equipped-item stat comparison** in hover tooltips, and pan-and-zoom **Passive Skill Tree** (`P`/`T`).

## Controls
| Action | Input |
| --- | --- |
| Move (Isometric) | `WASD` / `Arrow Keys` or `Left-Click / Hold` |
| Cleave (Melee Arc) | `Q`, `1`, `Shift + LMB`, or click nearby enemy |
| Fireball (AoE Projectile) | `Right-Click` or `2` |
| Frost Nova / Interact | `E` (interacts with nearby Shrine/Chest/Portal, else casts Frost Nova) or `3` |
| Flame Dash (Blink + Invuln) | `Space`, `R`, or `4` |
| Life / Mana Flask | `F` / `G` (or `5` / `6`) |
| Pick up Loot / Support Gems | Click ground label or press `Z` |
| Toggle Overlay Minimap | `Tab` |
| Skill & Support Gems Panel | `K` |
| Inventory & Equipment | `I` |
| Passive Skill Tree | `P` or `T` |
| Controls Guide | `H` |
| Toggle Audio Mute | `M` |

## Running Locally
```bash
npm install
npm run dev
```

## Linting, Formatting, Testing & Production Build
```bash
npm run lint
npm run format:check
npm test
npm run build
```

To automatically format files with Biome, run `npm run format`. Local commits also run Biome on staged files via Lefthook (`lefthook.yml`).

## Project Structure
- `src/game/` — Modular pure simulation & domain logic (`types.ts`, `stats.ts`, `combat.ts`, `gems.ts`, `dungeon.ts`, `loot.ts`, `passiveTree.ts`, `world.ts`, `engine.ts`).
- `src/render/` — Three.js 2.5D Isometric WebGL renderer + 2D screen-space overlay (`threeRenderer.ts`).
- `src/audio/` — Procedural dark-fantasy Web Audio synthesizer (`sfx.ts`).
- `src/ui/` — Ornate ARPG HUD, Tab Overlay Minimap, Skill & Support Gems panel, Inventory/Equipment panel, Passive Skill Tree, custom SVG icons, and comparison tooltips.
- `tests/` — Vitest unit tests covering dungeon generation & Fog of War, Support Gem linking, Boss telegraphs & phases, stat aggregation, passive tree, loot, combat math, and game feel.
