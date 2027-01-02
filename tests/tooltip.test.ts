import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SKILLS } from '../src/game/combat';
import { SUPPORT_GEMS } from '../src/game/gems';
import type { EffectiveSkillStats, Item, PassiveNode } from '../src/game/types';
import { TooltipController } from '../src/ui/tooltip';

interface MockTooltipElement {
  className: string;
  innerHTML: string;
  style: {
    transform: string;
    left: string;
    top: string;
  };
  classList: {
    add: (cls: string) => void;
    remove: (cls: string) => void;
    contains: (cls: string) => boolean;
  };
  getBoundingClientRect: () => { width: number; height: number };
  // Test instrumentation
  innerHTMLWrites: number;
  classNameWrites: number;
  rectReads: number;
  hideAddCalls: number;
  mockWidth: number;
  mockHeight: number;
}

function createMockElement(): MockTooltipElement {
  const classes = new Set<string>();
  let html = '';

  const el: MockTooltipElement = {
    style: {
      transform: '',
      left: '',
      top: '',
    },
    innerHTMLWrites: 0,
    classNameWrites: 0,
    rectReads: 0,
    hideAddCalls: 0,
    mockWidth: 240,
    mockHeight: 180,
    get className(): string {
      return Array.from(classes).join(' ');
    },
    set className(val: string) {
      el.classNameWrites++;
      classes.clear();
      for (const token of val.trim().split(/\s+/)) {
        if (token) classes.add(token);
      }
    },
    get innerHTML(): string {
      return html;
    },
    set innerHTML(val: string) {
      el.innerHTMLWrites++;
      html = val;
    },
    classList: {
      add(cls: string) {
        if (cls === 'hidden') el.hideAddCalls++;
        classes.add(cls);
      },
      remove(cls: string) {
        classes.delete(cls);
      },
      contains(cls: string) {
        return classes.has(cls);
      },
    },
    getBoundingClientRect() {
      el.rectReads++;
      // Mirrors .hidden { display: none !important; } returning 0x0
      if (classes.has('hidden')) {
        return { width: 0, height: 0 };
      }
      return { width: el.mockWidth, height: el.mockHeight };
    },
  };

  return el;
}

function makeItem(id: string, name: string, attackDamage: number): Item {
  return {
    id,
    name,
    baseType: 'Runed Blade',
    slot: 'weapon',
    rarity: 'rare',
    itemLevel: 10,
    implicit: {
      id: `${id}-imp`,
      label: '+12% Crit Chance',
      modifier: { stat: 'critChance', type: 'flat', value: 0.12 },
    },
    affixes: [
      {
        id: `${id}-aff1`,
        label: `+${attackDamage} Attack Damage`,
        modifier: { stat: 'attackDamage', type: 'flat', value: attackDamage },
      },
    ],
  };
}

function makePassiveNode(id: string, name: string): PassiveNode {
  return {
    id,
    name,
    tier: 'notable',
    branch: 'might',
    x: 0,
    y: 0,
    description: '+25% Attack Damage and +30 Max Life',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.25 },
      { stat: 'maxLife', type: 'flat', value: 30 },
    ],
    neighbors: [],
  };
}

describe('TooltipController caching and transform positioning', () => {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;

  let mockEl: MockTooltipElement;
  let mockRoot: { appendChild: (child: unknown) => void };
  let tooltip: TooltipController;

  beforeEach(() => {
    mockEl = createMockElement();
    mockRoot = {
      appendChild: () => {},
    };

    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => mockEl,
    };
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
    };

    tooltip = new TooltipController(mockRoot as unknown as HTMLElement);
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = originalDocument;
    (globalThis as unknown as { window: unknown }).window = originalWindow;
  });

  it('skips innerHTML writes and getBoundingClientRect reads on repeated showItem calls for the same target', () => {
    const sword = makeItem('item-1', 'Ashen Cleaver', 24);

    tooltip.showItem(sword, 100, 120, 'Click to equip');
    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.rectReads).toBe(1);
    expect(mockEl.classList.contains('hidden')).toBe(false);
    expect(mockEl.style.transform).toBe('translate3d(116px, 136px, 0)');
    expect(mockEl.style.left).toBe('');
    expect(mockEl.style.top).toBe('');

    const classWritesAfterFirst = mockEl.classNameWrites;

    // Repeated mousemove over the same item
    tooltip.showItem(sword, 150, 200, 'Click to equip');
    tooltip.showItem(sword, 210, 240, 'Click to equip');
    tooltip.showItem(sword, 260, 280, 'Click to equip');

    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.classNameWrites).toBe(classWritesAfterFirst);
    expect(mockEl.rectReads).toBe(1);
    expect(mockEl.style.transform).toBe('translate3d(276px, 296px, 0)');
  });

  it('clamps tooltip coordinates inside viewport edges using cached dimensions', () => {
    const sword = makeItem('item-1', 'Ashen Cleaver', 24);
    mockEl.mockWidth = 240;
    mockEl.mockHeight = 180;

    // Near bottom-right corner (1280x720): x+16+240 > 1268 => flips left; y+16+180 > 708 => flips up
    tooltip.showItem(sword, 1200, 650);
    expect(mockEl.style.transform).toBe('translate3d(944px, 454px, 0)');

    // Near top-left corner where flipped coordinates would go below 8
    mockEl.mockWidth = 1270;
    mockEl.mockHeight = 710;
    tooltip.hide();
    tooltip.showItem(sword, 10, 10);
    expect(mockEl.style.transform).toBe('translate3d(8px, 8px, 0)');
  });

  it('invalidates cache when item, hintText, or equipped comparison item changes', () => {
    const swordA = makeItem('item-a', 'Iron Blade', 15);
    const swordB = makeItem('item-b', 'Steel Blade', 28);
    const eqSword = makeItem('item-eq', 'Worn Sword', 10);

    tooltip.showItem(swordA, 100, 100, 'Click to equip', eqSword);
    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.rectReads).toBe(1);
    expect(mockEl.innerHTML).toContain('Vs Equipped (Worn Sword)');

    // Same arguments -> cached
    tooltip.showItem(swordA, 120, 120, 'Click to equip', eqSword);
    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.rectReads).toBe(1);

    // Changing equippedCompare invalidates cache
    tooltip.showItem(swordA, 120, 120, 'Click to equip', swordB);
    expect(mockEl.innerHTMLWrites).toBe(2);
    expect(mockEl.rectReads).toBe(2);
    expect(mockEl.innerHTML).toContain('Vs Equipped (Steel Blade)');

    // Changing hintText invalidates cache
    tooltip.showItem(swordA, 120, 120, 'Right-click to sell', swordB);
    expect(mockEl.innerHTMLWrites).toBe(3);
    expect(mockEl.rectReads).toBe(3);

    // Changing item invalidates cache
    tooltip.showItem(swordB, 120, 120, 'Right-click to sell', eqSword);
    expect(mockEl.innerHTMLWrites).toBe(4);
    expect(mockEl.rectReads).toBe(4);
  });

  it('caches and invalidates showSupportGem, showSkill, and showPassiveNode properly', () => {
    // 1. Support Gem
    tooltip.showSupportGem(SUPPORT_GEMS.lmp, 100, 100, 'Click to socket');
    tooltip.showSupportGem(SUPPORT_GEMS.lmp, 140, 140, 'Click to socket');
    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.rectReads).toBe(1);
    expect(mockEl.style.transform).toBe('translate3d(156px, 156px, 0)');

    tooltip.showSupportGem(SUPPORT_GEMS.chain, 140, 140, 'Click to socket');
    expect(mockEl.innerHTMLWrites).toBe(2);
    expect(mockEl.rectReads).toBe(2);

    // 2. Skill with effective stats
    const baseEff: EffectiveSkillStats = {
      skill: SKILLS.fireball,
      manaCost: 14,
      cooldown: 0.6,
      damageMultiplier: 1.4,
      radius: 72,
      projectileCount: 1,
      chainCount: 0,
      bonusCritChance: 0,
      bonusCritMultiplier: 0,
      linkedGemKinds: [],
    };
    tooltip.showSkill(SKILLS.fireball, 200, 200, baseEff);
    tooltip.showSkill(SKILLS.fireball, 210, 210, baseEff);
    expect(mockEl.innerHTMLWrites).toBe(3);
    expect(mockEl.rectReads).toBe(3);

    const linkedEff: EffectiveSkillStats = {
      ...baseEff,
      manaCost: 20,
      projectileCount: 3,
      linkedGemKinds: ['lmp'],
    };
    tooltip.showSkill(SKILLS.fireball, 210, 210, linkedEff);
    expect(mockEl.innerHTMLWrites).toBe(4);
    expect(mockEl.rectReads).toBe(4);
    expect(mockEl.innerHTML).toContain('Fires 3 Projectiles in a Fan');

    // 3. Passive node + statusLabel
    const node = makePassiveNode('node-1', 'Brutal Precision');
    tooltip.showPassiveNode(node, 'Click to allocate', 300, 300);
    tooltip.showPassiveNode(node, 'Click to allocate', 320, 320);
    expect(mockEl.innerHTMLWrites).toBe(5);
    expect(mockEl.rectReads).toBe(5);
    expect(mockEl.style.transform).toBe('translate3d(336px, 336px, 0)');

    // Allocating changes statusLabel -> invalidates cache
    tooltip.showPassiveNode(node, 'Allocated', 320, 320);
    expect(mockEl.innerHTMLWrites).toBe(6);
    expect(mockEl.rectReads).toBe(6);
    expect(mockEl.innerHTML).toContain('Allocated');
  });

  it('invalidates cache on hide() and returns early when already hidden', () => {
    const sword = makeItem('item-1', 'Ashen Cleaver', 24);

    // Calling hide() while already hidden is a no-op
    tooltip.hide();
    expect(mockEl.hideAddCalls).toBe(0);

    tooltip.showItem(sword, 100, 100);
    expect(mockEl.innerHTMLWrites).toBe(1);
    expect(mockEl.rectReads).toBe(1);

    tooltip.hide();
    expect(mockEl.hideAddCalls).toBe(1);
    expect(mockEl.classList.contains('hidden')).toBe(true);

    // Second hide() is a no-op
    tooltip.hide();
    expect(mockEl.hideAddCalls).toBe(1);

    // Showing the same item again after hide() must re-render and re-measure
    tooltip.showItem(sword, 100, 100);
    expect(mockEl.innerHTMLWrites).toBe(2);
    expect(mockEl.rectReads).toBe(2);
    expect(mockEl.classList.contains('hidden')).toBe(false);
  });

  it('benchmark: eliminates redundant innerHTML writes and getBoundingClientRect calls over 1,000 mousemove calls', () => {
    const iterations = 1000;
    const sword = makeItem('bench-sword', 'Doomblade', 42);
    const equipped = makeItem('bench-eq', 'Rusty Dirk', 12);

    // Baseline uncached behavior (simulating pre-optimization: hide() forces rebuild & measure each move)
    const uncachedStart = performance.now();
    for (let i = 0; i < iterations; i++) {
      tooltip.hide();
      tooltip.showItem(sword, 100 + (i % 400), 100 + (i % 300), 'Click to equip', equipped);
    }
    const uncachedMs = performance.now() - uncachedStart;
    const uncachedHtmlWrites = mockEl.innerHTMLWrites;
    const uncachedRectReads = mockEl.rectReads;

    // Reset instrumentation & cache
    tooltip.hide();
    mockEl.innerHTMLWrites = 0;
    mockEl.rectReads = 0;

    // Cached hover behavior over 1,000 repeated mousemove calls
    const cachedStart = performance.now();
    for (let i = 0; i < iterations; i++) {
      tooltip.showItem(sword, 100 + (i % 400), 100 + (i % 300), 'Click to equip', equipped);
    }
    const cachedMs = performance.now() - cachedStart;
    const cachedHtmlWrites = mockEl.innerHTMLWrites;
    const cachedRectReads = mockEl.rectReads;

    expect(uncachedHtmlWrites).toBe(iterations);
    expect(uncachedRectReads).toBe(iterations);
    expect(cachedHtmlWrites).toBe(1);
    expect(cachedRectReads).toBe(1);
    expect(cachedMs).toBeLessThan(uncachedMs);
  });
});
