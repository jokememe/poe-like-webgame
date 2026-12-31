import type { Enemy, PlayerState } from '../game/types';

/**
 * Draws the Player (Exile):
 * - Billowing dark crimson/charcoal cloak
 * - Riveted dark-iron pauldrons
 * - Hooded dark-iron helm with subtle glowing eyes
 * - Directional greatsword (swings across arc on Cleave) & offhand arcane focus
 * - Subtle breathing & walk bobbing
 */
export function drawExileSprite(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  time: number
): void {
  const isMoving = Math.hypot(player.vx, player.vy) > 12;
  const breath = Math.sin(time * 2.8) * 0.7;
  const walkBob = isMoving ? Math.sin(player.walkPhase * 2.2) * 1.8 : 0;
  const walkSway = isMoving ? Math.sin(player.walkPhase * 1.1) * 0.08 : 0;

  // Animation progress (0 -> 1)
  const animProgress =
    player.attackAnimTimer > 0 && player.attackAnimDuration > 0
      ? 1 - player.attackAnimTimer / player.attackAnimDuration
      : 0;
  const isCleaving = player.attackAnimKind === 'cleave' && player.attackAnimTimer > 0;
  const isCasting = player.attackAnimKind === 'cast' && player.attackAnimTimer > 0;

  const hitFlash = player.hitFlashTimer > 0;

  ctx.save();
  ctx.translate(player.x, player.y);

  // Subtle warm torchlight aura around the Exile
  const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, 128);
  aura.addColorStop(0, 'rgba(255, 206, 138, 0.17)');
  aura.addColorStop(0.55, 'rgba(190, 120, 62, 0.06)');
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.fill();

  // Invulnerability ring (Flame Dash)
  if (player.invulnTimer > 0) {
    ctx.strokeStyle = 'rgba(255, 178, 88, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground cast shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.ellipse(2, 12, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -Math.abs(walkBob) * 0.5);
  ctx.rotate(player.facing + walkSway);

  // 1. Trailing tattered dark-crimson cloak
  const cloakWave = Math.sin(time * 5 + player.walkPhase * 1.4) * 2.5;
  ctx.fillStyle = hitFlash ? '#ffaaaa' : player.dead ? '#2b181c' : '#3a111a';
  ctx.strokeStyle = '#18090d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-4, -12);
  ctx.quadraticCurveTo(-18, -14 + cloakWave * 0.4, -23 - breath, -7 + cloakWave);
  ctx.lineTo(-19, 0 + cloakWave * 0.5);
  ctx.lineTo(-23 - breath, 8 + cloakWave * 0.7);
  ctx.quadraticCurveTo(-17, 14, -4, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cloak crimson highlight fold
  if (!hitFlash && !player.dead) {
    ctx.strokeStyle = 'rgba(138, 36, 52, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(-18, -4 + cloakWave * 0.5);
    ctx.moveTo(-6, 5);
    ctx.lineTo(-18, 5 + cloakWave * 0.5);
    ctx.stroke();
  }

  // 2. Offhand arcane focus / buckler (left arm, y < 0)
  const castThrust = isCasting ? Math.sin(animProgress * Math.PI) * 7 : 0;
  ctx.save();
  ctx.translate(9 + castThrust, -12);
  // Gauntlet
  ctx.fillStyle = hitFlash ? '#ffffff' : '#3c3746';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Arcane focus orb
  const focusR = isCasting ? 6.5 : 4.2;
  const focusGlow = ctx.createRadialGradient(3, -1, 0.5, 3, -1, focusR * 2.2);
  focusGlow.addColorStop(0, '#fff2c4');
  focusGlow.addColorStop(0.45, isCasting ? '#ff9d42' : '#69a8ff');
  focusGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = focusGlow;
  ctx.beginPath();
  ctx.arc(3, -1, focusR * 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isCasting ? '#ffd180' : '#9ed0ff';
  ctx.beginPath();
  ctx.arc(3, -1, focusR * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Directional Greatsword (right arm, y > 0)
  ctx.save();
  let swordAngle = -0.35 + breath * 0.03;
  let swordOffsetX = 6;
  let swordOffsetY = 12;
  if (isCleaving) {
    // Sweeping greatsword arc from +1.25 rad across front to -1.35 rad
    const sweep = -1.35 + (1 - animProgress) * 2.6;
    swordAngle = sweep;
    swordOffsetX = 8;
    swordOffsetY = 6;
  } else if (isCasting) {
    swordAngle = 0.45;
  }
  ctx.translate(swordOffsetX, swordOffsetY);
  ctx.rotate(swordAngle);

  // Pommel & leather grip
  ctx.fillStyle = '#5e462d';
  ctx.fillRect(-7, -1.8, 8, 3.6);
  ctx.fillStyle = '#b58d4d';
  ctx.beginPath();
  ctx.arc(-8, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Ornate bronze crossguard
  ctx.fillStyle = hitFlash ? '#ffffff' : '#c9a058';
  ctx.fillRect(0, -6.5, 3.2, 13);

  // Beveled steel greatsword blade
  const bladeGrad = ctx.createLinearGradient(3, -3, 32, 3);
  bladeGrad.addColorStop(0, hitFlash ? '#ffffff' : '#b7bcc9');
  bladeGrad.addColorStop(0.5, '#f2ede0');
  bladeGrad.addColorStop(1, '#8c94a8');
  ctx.fillStyle = bladeGrad;
  ctx.beginPath();
  ctx.moveTo(3, -3.2);
  ctx.lineTo(27, -2.1);
  ctx.lineTo(34, 0);
  ctx.lineTo(27, 2.1);
  ctx.lineTo(3, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 18, 26, 0.75)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Blade fuller line
  ctx.strokeStyle = 'rgba(42, 46, 58, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(24, 0);
  ctx.stroke();
  ctx.restore();

  // 4. Armored Torso & Dark-Iron Pauldrons
  ctx.fillStyle = hitFlash ? '#ffd0d0' : '#26222e';
  ctx.beginPath();
  ctx.ellipse(0, 0, 11.5, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right layered iron pauldrons with bronze trim
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-1, side * 10.5);
    const pGrad = ctx.createLinearGradient(-7, -5, 7, 5);
    pGrad.addColorStop(0, hitFlash ? '#ffffff' : '#585266');
    pGrad.addColorStop(0.6, '#2d2938');
    pGrad.addColorStop(1, '#191620');
    ctx.fillStyle = pGrad;
    ctx.strokeStyle = '#b89456';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 5.5, side * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rivet glint
    ctx.fillStyle = '#e6c88a';
    ctx.beginPath();
    ctx.arc(2, side * 1.2, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Hooded Dark-Iron Helm
  const hoodGrad = ctx.createRadialGradient(2, -2, 1, 1, 0, 10);
  hoodGrad.addColorStop(0, hitFlash ? '#ffffff' : '#4a4357');
  hoodGrad.addColorStop(0.7, '#221e2b');
  hoodGrad.addColorStop(1, '#110e17');
  ctx.fillStyle = hoodGrad;
  ctx.strokeStyle = '#9e7e49';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.quadraticCurveTo(6, -8.5, -5, -7.5);
  ctx.quadraticCurveTo(-10, 0, -5, 7.5);
  ctx.quadraticCurveTo(6, 8.5, 9, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing Exile eyes beneath the hood brim
  if (!player.dead) {
    ctx.fillStyle = '#ffe18c';
    ctx.fillRect(5.2, -3.4, 2.8, 1.9);
    ctx.fillRect(5.2, 1.5, 2.8, 1.9);
  }

  ctx.restore();
}

/**
 * Draws Enemies (Risen Thrall, Bone Archer, Crypt Brute) + Rare Elite aura/crown/modifier cues.
 */
export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  isHovered: boolean,
  time: number
): void {
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // 1. Rare Elite rotating golden/runic ground aura
  if (enemy.isElite) {
    drawEliteGroundAura(ctx, enemy, time);
  }

  // 2. Hovered target ring
  if (isHovered) {
    ctx.strokeStyle = 'rgba(255, 102, 88, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Cast ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
  ctx.beginPath();
  ctx.ellipse(2, enemy.radius * 0.65, enemy.radius * 0.96, enemy.radius * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  const isChilled = enemy.chillTimer > 0;
  const hitFlash = enemy.hitFlashTimer > 0;
  const stride = Math.sin(enemy.walkPhase * 1.8);
  const bob = Math.abs(stride) * (enemy.kind === 'brute' ? 2.2 : 1.3);

  ctx.save();
  ctx.translate(0, -bob * 0.5);
  ctx.rotate(enemy.facing + stride * (enemy.kind === 'thrall' ? 0.14 : 0.06));

  if (enemy.kind === 'thrall') {
    drawRisenThrallBody(ctx, enemy, hitFlash, isChilled, stride);
  } else if (enemy.kind === 'archer') {
    drawBoneArcherBody(ctx, enemy, hitFlash, isChilled, time);
  } else {
    drawCryptBruteBody(ctx, enemy, hitFlash, isChilled, stride);
  }

  // Elite golden crown / horns crest
  if (enemy.isElite) {
    drawEliteCrown(ctx, enemy.radius);
  }

  ctx.restore();

  // 4. Chilled frost crystal aura on slowed enemies
  if (isChilled) {
    drawChillAura(ctx, enemy.radius, time);
  }

  // 5. Subtle elite modifier cues
  if (enemy.isElite && enemy.eliteModifiers.length > 0) {
    drawEliteModifierCues(ctx, enemy, time);
  }

  ctx.restore();

  // 6. Floating enemy health bar
  if (enemy.life < enemy.maxLife || enemy.isElite || isHovered) {
    const barW = enemy.isElite ? 52 : 38;
    const barH = enemy.isElite ? 6 : 5;
    const bx = enemy.x - barW / 2;
    const by = enemy.y - enemy.radius - 16;
    const pct = Math.max(0, enemy.life / enemy.maxLife);

    ctx.fillStyle = 'rgba(8, 6, 12, 0.9)';
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.strokeStyle = enemy.isElite ? '#c99b38' : '#4a232a';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);

    const hpGrad = ctx.createLinearGradient(bx, by, bx + barW, by);
    if (enemy.isElite) {
      hpGrad.addColorStop(0, '#c27b18');
      hpGrad.addColorStop(1, '#ffd052');
    } else {
      hpGrad.addColorStop(0, '#8f1b26');
      hpGrad.addColorStop(1, '#db3746');
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(bx, by, barW * pct, barH);
  }
}

function drawRisenThrallBody(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  hitFlash: boolean,
  isChilled: boolean,
  stride: number
): void {
  const s = enemy.radius / 16;
  ctx.scale(s, s);

  const skin = hitFlash ? '#ffffff' : isChilled ? '#5c93ad' : '#6f7d65';
  const rag = hitFlash ? '#ffdede' : isChilled ? '#2d4c63' : '#2e332b';

  // Reaching bony claws (shambling lunge)
  const leftReach = 13 + stride * 3;
  const rightReach = 13 - stride * 3;
  ctx.strokeStyle = skin;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, -9);
  ctx.lineTo(leftReach, -7);
  ctx.moveTo(2, 9);
  ctx.lineTo(rightReach, 7);
  ctx.stroke();

  // Sharp claw tips
  ctx.strokeStyle = hitFlash ? '#ffffff' : '#c8c2b0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(leftReach, -7);
  ctx.lineTo(leftReach + 4, -8.5);
  ctx.moveTo(leftReach, -7);
  ctx.lineTo(leftReach + 4.5, -5.5);
  ctx.moveTo(rightReach, 7);
  ctx.lineTo(rightReach + 4, 8.5);
  ctx.moveTo(rightReach, 7);
  ctx.lineTo(rightReach + 4.5, 5.5);
  ctx.stroke();

  // Tattered burial rags trailing behind
  ctx.fillStyle = rag;
  ctx.beginPath();
  ctx.moveTo(-2, -12);
  ctx.lineTo(-15, -9);
  ctx.lineTo(-12, -2);
  ctx.lineTo(-16, 4);
  ctx.lineTo(-11, 11);
  ctx.lineTo(2, 11);
  ctx.closePath();
  ctx.fill();

  // Hunched decaying torso
  ctx.fillStyle = hitFlash ? '#ffffff' : isChilled ? '#3f6f8a' : '#4a5743';
  ctx.strokeStyle = '#1d221b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 10, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Gaunt skull / head leaning forward
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(4.5, 0, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#242921';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Glowing undead eyes
  ctx.fillStyle = enemy.isElite ? '#ffde66' : '#ff4747';
  ctx.fillRect(7.2, -3.2, 2.5, 2);
  ctx.fillRect(7.2, 1.2, 2.5, 2);
}

function drawBoneArcherBody(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  hitFlash: boolean,
  isChilled: boolean,
  time: number
): void {
  const s = enemy.radius / 15;
  ctx.scale(s, s);

  const bone = hitFlash ? '#ffffff' : isChilled ? '#a4d9f2' : '#d5ccb8';
  const hood = hitFlash ? '#ffe0ff' : isChilled ? '#2c4f6e' : '#3a244a';
  const trim = hitFlash ? '#ffffff' : '#8d5db8';

  // Taut dark-wood recurve bow held in front
  ctx.strokeStyle = '#5e3c26';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(11, -13);
  ctx.quadraticCurveTo(18, 0, 11, 13);
  ctx.stroke();

  // Bowstring pulled back slightly
  ctx.strokeStyle = 'rgba(215, 205, 190, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(11, -13);
  ctx.lineTo(5, 0);
  ctx.lineTo(11, 13);
  ctx.stroke();

  // Notched arrow with glowing tip (brightens as shot is ready)
  const charge = 1 - Math.min(1, enemy.attackTimer / Math.max(0.2, enemy.attackCooldown));
  ctx.strokeStyle = '#cfc2a8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(20, 0);
  ctx.stroke();

  const tipColor = enemy.isElite ? '#ffcb47' : '#d482ff';
  ctx.fillStyle = tipColor;
  ctx.beginPath();
  ctx.arc(20, 0, 2.2 + charge * 1.8 + Math.sin(time * 12) * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Skeletal arms & visible ribcage shoulders
  ctx.strokeStyle = bone;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(12, -4);
  ctx.moveTo(0, 8);
  ctx.lineTo(6, 1);
  ctx.stroke();

  // Tattered violet cowl & cloak
  ctx.fillStyle = hood;
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.quadraticCurveTo(4, -10.5, -8, -10);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-8, 10);
  ctx.quadraticCurveTo(4, 10.5, 6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ribcage accent stripes on back/shoulders
  ctx.strokeStyle = bone;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(-1, -5);
  ctx.moveTo(-5, 0);
  ctx.lineTo(-1, 0);
  ctx.moveTo(-4, 5);
  ctx.lineTo(-1, 5);
  ctx.stroke();

  // Skull face inside hood
  ctx.fillStyle = bone;
  ctx.beginPath();
  ctx.arc(3.5, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Glowing violet/gold archer eyes
  ctx.fillStyle = enemy.isElite ? '#ffdf6b' : '#e08aff';
  ctx.fillRect(5.6, -2.6, 2.2, 1.8);
  ctx.fillRect(5.6, 0.8, 2.2, 1.8);
}

function drawCryptBruteBody(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  hitFlash: boolean,
  isChilled: boolean,
  stride: number
): void {
  const s = enemy.radius / 23;
  ctx.scale(s, s);

  const armorDark = hitFlash ? '#ffffff' : isChilled ? '#2c546e' : '#3d2224';
  const armorPlate = hitFlash ? '#ffe8e8' : isChilled ? '#4e83a6' : '#57484d';
  const ironRim = hitFlash ? '#ffffff' : '#9c7d65';

  // Heavy cleaver / maul in right hand
  ctx.save();
  ctx.translate(8, 14 + stride * 2);
  ctx.rotate(-0.25 + stride * 0.12);
  // Shaft
  ctx.fillStyle = '#473326';
  ctx.fillRect(-10, -2.5, 28, 5);
  // Heavy notched iron cleaver head
  ctx.fillStyle = hitFlash ? '#ffffff' : '#85808a';
  ctx.strokeStyle = '#1b161c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(10, -3);
  ctx.lineTo(26, -5);
  ctx.lineTo(29, 4);
  ctx.lineTo(14, 9);
  ctx.lineTo(10, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Bloodied edge highlight
  ctx.strokeStyle = '#b52830';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(15, 8);
  ctx.lineTo(28, 3.5);
  ctx.stroke();
  ctx.restore();

  // Hulking armored torso
  ctx.fillStyle = armorDark;
  ctx.strokeStyle = '#1a1114';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 16, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Massive spiked iron pauldrons
  for (const side of [-1, 1]) {
    ctx.fillStyle = armorPlate;
    ctx.strokeStyle = ironRim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-1, side * 15, 10.5, 7.5, side * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Shoulder spike
    ctx.fillStyle = '#c4bab2';
    ctx.beginPath();
    ctx.moveTo(-2, side * 20);
    ctx.lineTo(1, side * 25.5);
    ctx.lineTo(4, side * 19.5);
    ctx.closePath();
    ctx.fill();
  }

  // Horned dark-iron helm
  ctx.fillStyle = hitFlash ? '#ffffff' : '#292228';
  ctx.strokeStyle = ironRim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(5, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Curved bull horns
  ctx.strokeStyle = hitFlash ? '#ffffff' : '#cfc2ab';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, -7);
  ctx.quadraticCurveTo(10, -16, 15, -12);
  ctx.moveTo(4, 7);
  ctx.quadraticCurveTo(10, 16, 15, 12);
  ctx.stroke();

  // Burning crimson eyes
  ctx.fillStyle = enemy.isElite ? '#ffe066' : '#ff3838';
  ctx.fillRect(9.5, -4, 3.4, 2.5);
  ctx.fillRect(9.5, 1.5, 3.4, 2.5);
}

function drawEliteGroundAura(ctx: CanvasRenderingContext2D, enemy: Enemy, time: number): void {
  const outerR = enemy.radius + 11;
  const innerR = enemy.radius + 5;

  // Soft golden floor radiance
  const glow = ctx.createRadialGradient(0, 0, enemy.radius * 0.4, 0, 0, outerR + 10);
  glow.addColorStop(0, 'rgba(255, 206, 78, 0.28)');
  glow.addColorStop(0.65, 'rgba(230, 158, 36, 0.12)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, outerR + 10, 0, Math.PI * 2);
  ctx.fill();

  // Rotating runic dashed outer ring
  ctx.save();
  ctx.rotate(time * 0.9);
  ctx.strokeStyle = 'rgba(255, 212, 86, 0.78)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4 cardinal runic diamonds
  ctx.fillStyle = '#ffe285';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const rx = Math.cos(a) * outerR;
    const ry = Math.sin(a) * outerR;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 3);
    ctx.lineTo(rx + 3, ry);
    ctx.lineTo(rx, ry + 3);
    ctx.lineTo(rx - 3, ry);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Counter-rotating inner ring
  ctx.save();
  ctx.rotate(-time * 1.4);
  ctx.strokeStyle = 'rgba(255, 180, 56, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawEliteCrown(ctx: CanvasRenderingContext2D, radius: number): void {
  const offset = radius * 0.15;
  ctx.save();
  ctx.translate(offset, 0);
  ctx.fillStyle = '#ffd559';
  ctx.strokeStyle = '#6e470e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2, -6);
  ctx.lineTo(3, -8.5);
  ctx.lineTo(2, -3);
  ctx.lineTo(6, 0);
  ctx.lineTo(2, 3);
  ctx.lineTo(3, 8.5);
  ctx.lineTo(-2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawEliteModifierCues(ctx: CanvasRenderingContext2D, enemy: Enemy, time: number): void {
  const r = enemy.radius + 9;
  for (const mod of enemy.eliteModifiers) {
    if (mod === 'vampiric') {
      // Orbiting dark-crimson blood wisps
      for (let i = 0; i < 2; i++) {
        const a = time * 2.6 + i * Math.PI;
        ctx.fillStyle = 'rgba(215, 34, 58, 0.85)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mod === 'armored') {
      // Metallic hex glint arcs
      ctx.strokeStyle = 'rgba(186, 206, 232, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 3, -0.5, 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 3, Math.PI - 0.5, Math.PI + 0.5);
      ctx.stroke();
    } else if (mod === 'hasted') {
      // Amber speed streaks trailing behind
      ctx.strokeStyle = 'rgba(255, 206, 92, 0.55)';
      ctx.lineWidth = 1.6;
      const backX = -Math.cos(enemy.facing);
      const backY = -Math.sin(enemy.facing);
      ctx.beginPath();
      ctx.moveTo(backX * enemy.radius, backY * enemy.radius);
      ctx.lineTo(backX * (enemy.radius + 11), backY * (enemy.radius + 11));
      ctx.stroke();
    } else if (mod === 'deadly') {
      // Subtle crimson aura edge pulse
      ctx.strokeStyle = `rgba(255, 74, 74, ${0.35 + Math.sin(time * 7) * 0.2})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawChillAura(ctx: CanvasRenderingContext2D, radius: number, time: number): void {
  ctx.save();
  ctx.rotate(time * 0.8);
  ctx.strokeStyle = 'rgba(138, 230, 255, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
  ctx.stroke();

  // 6 tiny crystalline frost spikes around chilled enemy
  ctx.fillStyle = 'rgba(182, 242, 255, 0.85)';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x1 = Math.cos(a) * (radius + 1);
    const y1 = Math.sin(a) * (radius + 1);
    const x2 = Math.cos(a) * (radius + 7);
    const y2 = Math.sin(a) * (radius + 7);
    ctx.beginPath();
    ctx.moveTo(x1 - Math.sin(a) * 2, y1 + Math.cos(a) * 2);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x1 + Math.sin(a) * 2, y1 - Math.cos(a) * 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
