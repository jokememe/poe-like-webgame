import type { EquipmentSlot, SkillId } from '../game/types';

export const SKILL_SVG_ICONS: Record<SkillId, string> = {
  cleave: `
    <svg class="svg-icon skill-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M5 24 C10 10, 20 6, 27 8" stroke="#f2cf84" stroke-width="2.4" stroke-linecap="round" opacity="0.5"/>
      <path d="M6 26 C12 13, 21 9, 28 11" stroke="#fff0c4" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M9 23 L23 7 L26 6 L25 9 L11 25 Z" fill="#d9dfe8" stroke="#3a2f24" stroke-width="1.2"/>
      <path d="M12 19 L23 7" stroke="#ffffff" stroke-width="1" opacity="0.8"/>
      <path d="M7 20 L13 26" stroke="#c79b52" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M5 27 L9 23" stroke="#7d5932" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
  fireball: `
    <svg class="svg-icon skill-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 4 C20 9, 25 11, 24 19 C23.5 24.5, 20 28, 15.5 28 C10.5 28, 7 24, 7.5 18.5 C8 13, 12 10.5, 11.5 6.5 C13.5 7.5, 15 9.5, 16 4 Z" fill="#e8581c" stroke="#ffb35c" stroke-width="1.3"/>
      <path d="M16 10 C19 13.5, 21 16, 20.5 20.5 C20 24, 18 26, 15.5 26 C12.5 26, 11 23.5, 11.5 20 C12 16.5, 14.5 14, 16 10 Z" fill="#ff9f38"/>
      <circle cx="15.8" cy="20.5" r="3.4" fill="#fff3c4"/>
    </svg>`,
  frostNova: `
    <svg class="svg-icon skill-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="10.5" stroke="#62c9f5" stroke-width="1.4" stroke-dasharray="3 2.5" opacity="0.7"/>
      <path d="M16 3 L18 11 L26 6 L21 14 L29 16 L21 18 L26 26 L18 21 L16 29 L14 21 L6 26 L11 18 L3 16 L11 14 L6 6 L14 11 Z" fill="#9be8ff" stroke="#2c75a8" stroke-width="1.1"/>
      <circle cx="16" cy="16" r="3.2" fill="#e8fbff"/>
    </svg>`,
  flameDash: `
    <svg class="svg-icon skill-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M4 22 C10 21, 14 18, 22 10" stroke="#ff7a2b" stroke-width="2.6" stroke-linecap="round" opacity="0.7"/>
      <path d="M6 15 C11 14, 15 12, 20 7" stroke="#ffb85c" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
      <path d="M12 26 C18 24, 23 19, 27 8 C21 10, 16 12, 13 17 L18 17 L12 26 Z" fill="#ff9638" stroke="#ffe19e" stroke-width="1.2" stroke-linejoin="round"/>
      <circle cx="24" cy="11" r="2.2" fill="#fff5cc"/>
    </svg>`,
};

export const FLASK_SVG_ICONS: Record<'life' | 'mana', string> = {
  life: `
    <svg class="svg-icon flask-svg" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="11" y="3" width="6" height="3.5" rx="1" fill="#b89456" stroke="#47341a" stroke-width="1"/>
      <path d="M11.5 6.5 L11.5 10.5 L6.8 17.5 C5.6 19.3, 6.2 23.5, 9.5 24.5 L18.5 24.5 C21.8 23.5, 22.4 19.3, 21.2 17.5 L16.5 10.5 L16.5 6.5 Z" fill="#211018" stroke="#9e7f50" stroke-width="1.4"/>
      <path d="M8 17.5 L20 17.5 L20.6 18.8 C21.2 20.4, 20.5 22.8, 18.2 23.4 L9.8 23.4 C7.5 22.8, 6.8 20.4, 7.4 18.8 Z" fill="#d92b3f"/>
      <path d="M9.5 18.5 C12 17.6, 16 19.2, 18.5 18.3" stroke="#ff8291" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M10 13.5 L8.8 16.5" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.45"/>
    </svg>`,
  mana: `
    <svg class="svg-icon flask-svg" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="11" y="3" width="6" height="3.5" rx="1" fill="#b89456" stroke="#47341a" stroke-width="1"/>
      <path d="M11.5 6.5 L11.5 10.5 L6.8 17.5 C5.6 19.3, 6.2 23.5, 9.5 24.5 L18.5 24.5 C21.8 23.5, 22.4 19.3, 21.2 17.5 L16.5 10.5 L16.5 6.5 Z" fill="#0d1528" stroke="#9e7f50" stroke-width="1.4"/>
      <path d="M8 17.5 L20 17.5 L20.6 18.8 C21.2 20.4, 20.5 22.8, 18.2 23.4 L9.8 23.4 C7.5 22.8, 6.8 20.4, 7.4 18.8 Z" fill="#2c74e8"/>
      <path d="M9.5 18.5 C12 17.6, 16 19.2, 18.5 18.3" stroke="#8cc4ff" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M10 13.5 L8.8 16.5" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.45"/>
    </svg>`,
};

export const SLOT_SVG_ICONS: Record<EquipmentSlot, string> = {
  weapon: `
    <svg class="svg-icon slot-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 17 L18 4 L20 4 L20 6 L9 19 Z" fill="#ced5e0" stroke="#362c22" stroke-width="1.1"/>
      <path d="M5.5 14.5 L10.5 19.5" stroke="#c79e54" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M4 20 L7.5 16.5" stroke="#7d5834" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  armor: `
    <svg class="svg-icon slot-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 6 L9 4 L12 6.5 L15 4 L19 6 L18 13 C17.5 17, 15 19.5, 12 21 C9 19.5, 6.5 17, 6 13 Z" fill="#4f5666" stroke="#c79e54" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M12 7 L12 20" stroke="#222530" stroke-width="1.2"/>
      <path d="M7.5 11.5 L16.5 11.5" stroke="#8f98ab" stroke-width="1.1"/>
    </svg>`,
  ring: `
    <svg class="svg-icon slot-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="13.5" r="6.5" stroke="#d4ab59" stroke-width="2.5"/>
      <path d="M9.5 6.8 L12 4 L14.5 6.8 L12 9.2 Z" fill="#6cb4ff" stroke="#ffe7a6" stroke-width="1"/>
    </svg>`,
  amulet: `
    <svg class="svg-icon slot-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 4 C7 9, 10 11, 12 11 C14 11, 17 9, 17 4" stroke="#b59050" stroke-width="1.5" fill="none"/>
      <path d="M12 10 L16.5 14.8 L12 20.5 L7.5 14.8 Z" fill="#b82e44" stroke="#e8c26d" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="12" cy="15" r="1.8" fill="#ffb8c4"/>
    </svg>`,
};

export const HUD_SVG_ICONS = {
  inventory: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="6" width="14" height="11" rx="2" fill="#2c2436" stroke="#c9a15a" stroke-width="1.4"/>
      <path d="M3 10 L17 10" stroke="#c9a15a" stroke-width="1.2"/>
      <rect x="8.5" y="8.5" width="3" height="3.2" rx="0.6" fill="#e9c46a"/>
      <path d="M7 6 L7 4.5 C7 3.7, 7.7 3, 8.5 3 L11.5 3 C12.3 3, 13 3.7, 13 4.5 L13 6" stroke="#c9a15a" stroke-width="1.3"/>
    </svg>`,
  passives: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 16 L10 10 M10 10 L5.5 6 M10 10 L14.5 6 M10 10 L10 4" stroke="#9e8250" stroke-width="1.4"/>
      <circle cx="10" cy="16" r="2.2" fill="#e9c46a"/>
      <circle cx="10" cy="10" r="2" fill="#d9a648"/>
      <circle cx="5.5" cy="6" r="2" fill="#d14b4b"/>
      <circle cx="14.5" cy="6" r="2" fill="#4b8ee8"/>
      <circle cx="10" cy="4" r="1.8" fill="#49bd76"/>
    </svg>`,
  help: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" stroke="#c9a15a" stroke-width="1.4" fill="#231c2c"/>
      <path d="M7.8 7.8 C7.8 6.4, 8.8 5.6, 10.1 5.6 C11.4 5.6, 12.3 6.4, 12.3 7.6 C12.3 8.7, 11.4 9.2, 10.5 9.8 C10 10.2, 9.8 10.6, 9.8 11.4" stroke="#f0d28b" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="10" cy="14.3" r="1.1" fill="#f0d28b"/>
    </svg>`,
  audioOn: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3.5 7.5 L7 7.5 L11 4 L11 16 L7 12.5 L3.5 12.5 Z" fill="#c9a15a" stroke="#47341a" stroke-width="0.9"/>
      <path d="M13.5 7.2 C14.8 8.4, 14.8 11.6, 13.5 12.8" stroke="#f0d28b" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M15.8 5 C18 7.4, 18 12.6, 15.8 15" stroke="#e9c46a" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    </svg>`,
  audioOff: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3.5 7.5 L7 7.5 L11 4 L11 16 L7 12.5 L3.5 12.5 Z" fill="#7a6d62" stroke="#2c2420" stroke-width="0.9"/>
      <path d="M13.5 7.2 L17.5 12.8 M17.5 7.2 L13.5 12.8" stroke="#e05656" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`,
  gems: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 2.5 L16.5 7.2 L14 16.5 L6 16.5 L3.5 7.2 Z" fill="#253b4a" stroke="#62d4ff" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M10 2.5 L10 16.5 M3.5 7.2 L16.5 7.2" stroke="#9be8ff" stroke-width="0.9" opacity="0.7"/>
      <circle cx="10" cy="9.5" r="2" fill="#e9c46a"/>
    </svg>`,
  map: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 5 L7.5 3.5 L12.5 5.5 L17 4 L17 15 L12.5 16.5 L7.5 14.5 L3 16 Z" fill="#231c2c" stroke="#c9a15a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M7.5 3.5 L7.5 14.5 M12.5 5.5 L12.5 16.5" stroke="#c9a15a" stroke-width="1" opacity="0.65"/>
      <circle cx="10" cy="9.8" r="1.6" fill="#ff5a42"/>
    </svg>`,
  restart: `
    <svg class="svg-icon nav-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.6 9.5 A5.8 5.8 0 1 1 6.2 14.1" stroke="#ffb3ae" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M3.2 6.4 L4.4 10.2 L8.1 8.9" stroke="#edc06b" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  skull: `
    <svg class="svg-icon death-section-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 2.5 C6 2.5, 3.5 5.4, 3.5 9.2 C3.5 11.4, 4.6 13.1, 6.2 14.1 L6.2 16.8 C6.2 17.3, 6.6 17.7, 7.1 17.7 L12.9 17.7 C13.4 17.7, 13.8 17.3, 13.8 16.8 L13.8 14.1 C15.4 13.1, 16.5 11.4, 16.5 9.2 C16.5 5.4, 14 2.5, 10 2.5 Z" stroke="#edc06b" stroke-width="1.4" fill="rgba(237, 192, 107, 0.1)"/>
      <circle cx="7.4" cy="9.5" r="1.5" fill="#edc06b"/>
      <circle cx="12.6" cy="9.5" r="1.5" fill="#edc06b"/>
      <path d="M8.5 14.8 L8.5 17.4 M11.5 14.8 L11.5 17.4" stroke="#edc06b" stroke-width="1.2"/>
    </svg>`,
  swords: `
    <svg class="svg-icon death-section-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 16 L15 4 L17 3 L16 5 L5 17 Z" fill="#edc06b" opacity="0.85"/>
      <path d="M16 16 L5 4 L3 3 L4 5 L15 17 Z" fill="#d2c5b2" opacity="0.85"/>
      <path d="M3.5 13 L7 16.5 M16.5 13 L13 16.5" stroke="#edc06b" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
};

export function createGlobeBezelSvg(kind: 'life' | 'mana'): string {
  const id = kind;
  const bounceColor = kind === 'life' ? '#a62834' : '#3566b8';
  return `
  <svg class="globe-bezel-svg" viewBox="0 0 132 132" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="ironOuter-${id}" x1="18" y1="10" x2="114" y2="122" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#585d6a"/>
        <stop offset="28%" stop-color="#2e313b"/>
        <stop offset="62%" stop-color="#171920"/>
        <stop offset="88%" stop-color="#323640"/>
        <stop offset="100%" stop-color="#4b505c"/>
      </linearGradient>
      <linearGradient id="ironInner-${id}" x1="110" y1="18" x2="22" y2="114" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#15171d"/>
        <stop offset="45%" stop-color="#393d47"/>
        <stop offset="100%" stop-color="#1c1e26"/>
      </linearGradient>
      <linearGradient id="bronzeTrim-${id}" x1="20" y1="14" x2="112" y2="118" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#877255"/>
        <stop offset="40%" stop-color="#4d3f2e"/>
        <stop offset="72%" stop-color="#2c241b"/>
        <stop offset="100%" stop-color="#766248"/>
      </linearGradient>
      <linearGradient id="glassCrescent-${id}" x1="24" y1="22" x2="72" y2="62" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.26"/>
        <stop offset="45%" stop-color="#e8eef8" stop-opacity="0.1"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="glassBounce-${id}" x1="106" y1="104" x2="74" y2="86" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${bounceColor}" stop-opacity="0.28"/>
        <stop offset="55%" stop-color="#c9d4e8" stop-opacity="0.09"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
    </defs>

    <!-- Crisp optical glass specular crescent (upper-left) & subtle secondary arc -->
    <path
      d="M 27.5 54.5 A 41.5 41.5 0 0 1 77.5 25.5 A 44.5 44.5 0 0 0 32.5 58.5 Z"
      fill="url(#glassCrescent-${id})"
    />
    <path
      d="M 33 43 A 37 37 0 0 1 65 27.5"
      stroke="#ffffff"
      stroke-width="1.15"
      stroke-linecap="round"
      opacity="0.2"
    />
    <!-- Faint lower-right internal bounce reflection -->
    <path
      d="M 103 77 A 41 41 0 0 1 74 104.5"
      stroke="url(#glassBounce-${id})"
      stroke-width="2.2"
      stroke-linecap="round"
    />

    <!-- Cast-iron outer recess shadow & primary forged-iron bevel ring -->
    <circle cx="66" cy="66" r="61.5" stroke="#08080c" stroke-width="3.2"/>
    <circle cx="66" cy="66" r="57.6" stroke="url(#ironOuter-${id})" stroke-width="4.6"/>
    <!-- Dark recessed channel between outer and inner iron bevels -->
    <circle cx="66" cy="66" r="54.2" stroke="#0c0c11" stroke-width="2"/>
    <!-- Inner forged-iron collar -->
    <circle cx="66" cy="66" r="52.4" stroke="url(#ironInner-${id})" stroke-width="1.9"/>
    <!-- Subtle tarnished antique-bronze hairline accent lip -->
    <circle cx="66" cy="66" r="50.9" stroke="url(#bronzeTrim-${id})" stroke-width="1.05" opacity="0.88"/>
    <!-- Inner rim shadow against glass -->
    <circle cx="66" cy="66" r="49.7" stroke="#050508" stroke-width="1.2" opacity="0.85"/>

    <!-- Slim gothic forged-iron clasps at N / S / E / W -->
    <path d="M66 3.5 L69.8 11.5 L66 16.2 L62.2 11.5 Z" fill="url(#ironOuter-${id})" stroke="#0b0b10" stroke-width="1"/>
    <path d="M66 5.5 L66 14" stroke="#7d6a50" stroke-width="0.8" opacity="0.7"/>

    <path d="M66 128.5 L69.8 120.5 L66 115.8 L62.2 120.5 Z" fill="url(#ironOuter-${id})" stroke="#0b0b10" stroke-width="1"/>
    <path d="M66 126.5 L66 118" stroke="#6b5943" stroke-width="0.8" opacity="0.65"/>

    <path d="M3.5 66 L11.5 62.2 L16.2 66 L11.5 69.8 Z" fill="url(#ironOuter-${id})" stroke="#0b0b10" stroke-width="1"/>
    <path d="M5.5 66 L14 66" stroke="#7d6a50" stroke-width="0.8" opacity="0.65"/>

    <path d="M128.5 66 L120.5 62.2 L115.8 66 L120.5 69.8 Z" fill="url(#ironOuter-${id})" stroke="#0b0b10" stroke-width="1"/>
    <path d="M126.5 66 L118 66" stroke="#6b5943" stroke-width="0.8" opacity="0.65"/>

    <!-- Subtle diagonal forged-iron rivets with faint bronze heads -->
    <circle cx="25.2" cy="25.2" r="2.3" fill="#2c2f38" stroke="#0b0b10" stroke-width="1"/>
    <circle cx="24.7" cy="24.7" r="0.8" fill="#826f55" opacity="0.8"/>

    <circle cx="106.8" cy="25.2" r="2.3" fill="#2c2f38" stroke="#0b0b10" stroke-width="1"/>
    <circle cx="106.3" cy="24.7" r="0.8" fill="#826f55" opacity="0.75"/>

    <circle cx="25.2" cy="106.8" r="2.3" fill="#242730" stroke="#0b0b10" stroke-width="1"/>
    <circle cx="24.7" cy="106.3" r="0.8" fill="#6e5c45" opacity="0.7"/>

    <circle cx="106.8" cy="106.8" r="2.3" fill="#242730" stroke="#0b0b10" stroke-width="1"/>
    <circle cx="106.3" cy="106.3" r="0.8" fill="#6e5c45" opacity="0.65"/>
  </svg>
`;
}
