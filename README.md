# Ashen Path — Dark Top-Down ARPG MVP

A playable Path of Exile-inspired dark fantasy top-down ARPG built with **TypeScript**, **Vite**, **HTML5 Canvas**, and **Vitest**.

## Features
- **Top-Down Movement & Dark Crypt Arena**: Smooth WASD/Arrow movement and mouse click/hold-to-move with camera follow, flickering braziers, stone obstacles, and map boundary collision.
- **Skill & Flask Combat**:
  - **Cleave** (`Q` / `1` / `LMB` on enemy / `Shift+LMB`): Sweeping melee arc (0 Mana).
  - **Fireball** (`RMB` / `2`): Explosive spell projectile with AoE blast.
  - **Frost Nova** (`E` / `3`): Chilling AoE ring that damages and slows nearby foes.
  - **Flame Dash** (`Space` / `R` / `4`): Blink toward the cursor leaving embers and brief invulnerability.
  - **Life & Mana Flasks** (`F` / `G`): Charge-based flasks that refill as you slay monsters.
- **Escalating Monster Waves & Rare Elites**: Fight *Risen Thralls*, *Bone Archers*, *Crypt Brutes*, and golden-aura *Rare Elites* with modifiers (*Hasted*, *Armored*, *Deadly*, *Vampiric*).
- **Rarity Loot & Equipment**: Normal, Magic, and Rare item drops across `Weapon`, `Armor`, `Ring`, and `Amulet` slots with randomized affixes, ground loot beams/labels, hover tooltips, and instant stat recalculation on equip/unequip.
- **Leveling & Interactive Passive Skill Tree**: Earn Passive Skill Points as you level up and allocate nodes across a pan & zoom connected node graph featuring **Might**, **Precision**, and **Arcana** branches, **Notables**, and **Keystones** (with right-click refund support).

## Controls
| Action | Input |
| --- | --- |
| Move | `WASD` / `Arrow Keys` or `Left-Click / Hold` |
| Cleave (Melee Arc) | `Q`, `1`, `Shift + LMB`, or click nearby enemy |
| Fireball (AoE Projectile) | `Right-Click` or `2` |
| Frost Nova (Chill AoE) | `E` or `3` |
| Flame Dash (Blink) | `Space`, `R`, or `4` |
| Life / Mana Flask | `F` / `G` (or `5` / `6`) |
| Pick up Loot | Click ground loot label or press `Z` |
| Inventory & Equipment | `I` |
| Passive Skill Tree | `P` or `T` |
| Controls Guide | `H` |

## Running Locally
```bash
npm install
npm run dev
```

## Testing & Production Build
```bash
npm test
npm run build
```

## Project Structure
- `src/game/` — Modular pure simulation & domain logic (`types.ts`, `stats.ts`, `combat.ts`, `loot.ts`, `passiveTree.ts`, `world.ts`, `engine.ts`).
- `src/render/` — HTML5 Canvas 2D dark-fantasy renderer (`canvasRenderer.ts`).
- `src/ui/` — Classic ARPG HUD, Inventory/Equipment panel, Interactive Passive Skill Tree panel, and hover tooltips.
- `tests/` — Vitest unit tests covering stat aggregation, passive tree connectivity/allocation, loot generation, combat math, and collision resolution.
