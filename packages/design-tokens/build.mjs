// Generates dist/tokens.css (web) and the Android Tokens.kt from tokens.json.
// `--check` validates the token file without writing (used by lint/test).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const tokens = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url), 'utf8'));
const hex = /^#[0-9A-F]{6}([0-9A-F]{2})?$/;
const groups = { color: '', colorLight: 'light', prism: 'prism' };
for (const [name, spec] of Object.entries(tokens.type)) {
  if (spec.length !== 4) throw new Error(`type.${name} must be [size, weight, lineHeight, tracking]`);
}
for (const group of Object.keys(groups)) {
  for (const [name, value] of Object.entries(tokens[group])) {
    if (!hex.test(value)) throw new Error(`${group}.${name} must be #RRGGBB[AA], got ${value}`);
  }
}
/** Every color with its group prefix: accent, lightBg, prismLilac, … */
const colors = Object.entries(groups).flatMap(([group, prefix]) =>
  Object.entries(tokens[group]).map(([k, v]) => [prefix ? prefix + k[0].toUpperCase() + k.slice(1) : k, v]),
);
if (tokens.size.touchTarget < 44) throw new Error('touch targets must be at least 44px');
if (tokens.size.bodyMin < 15) throw new Error('body text must be at least 15px');
if (process.argv.includes('--check')) process.exit(0);

const kebab = (s) => s.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`);

/**
 * A Compose-style spring (unit mass, stiffness k, damping ratio z) sampled into a CSS `linear()`
 * easing plus the time it takes to settle, so web motion matches Motion.kt.
 */
export function springToCss({ stiffness: k, damping: z }) {
  const c = 2 * z * Math.sqrt(k);
  const dt = 1 / 1000;
  let x = 0;
  let v = 0;
  let t = 0;
  const samples = [0];
  for (let step = 1; step < 3000; step++) {
    v += (-k * (x - 1) - c * v) * dt;
    x += v * dt;
    t = step * dt;
    if (step % 12 === 0) samples.push(x);
    if (t > 0.05 && Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) break;
  }
  samples.push(1);
  return { easing: `linear(${samples.map((s) => +s.toFixed(3)).join(', ')})`, ms: Math.round(t * 1000) };
}

const m = tokens.motion;
const springs = Object.entries(m.springs).map(([name, spec]) => [name, springToCss(spec)]);
const css = [
  ':root {',
  ...colors.map(([k, v]) => `  --pz-color-${kebab(k)}: ${v};`),
  `  --pz-font: '${tokens.font.latin}', '${tokens.font.devanagari}', system-ui, sans-serif;`,
  `  --pz-space: ${tokens.space.unit}px;`,
  ...Object.entries(tokens.radius).map(([k, v]) => `  --pz-radius-${kebab(k)}: ${v}px;`),
  `  --pz-touch-target: ${tokens.size.touchTarget}px;`,
  `  --pz-text-body-min: ${tokens.size.bodyMin}px;`,
  `  --pz-motion-fast: ${m.fastMs}ms;`,
  `  --pz-motion-base: ${m.baseMs}ms;`,
  `  --pz-dur-fade-in: ${m.fadeInMs}ms;`,
  `  --pz-dur-fade-out: ${m.fadeOutMs}ms;`,
  `  --pz-dur-nav: ${m.navMs}ms;`,
  `  --pz-dur-nav-back: ${m.navBackMs}ms;`,
  `  --pz-dur-sheet-out: ${m.sheetOutMs}ms;`,
  `  --pz-ease-enter: cubic-bezier(${m.easeEnter.join(', ')});`,
  `  --pz-ease-exit: cubic-bezier(${m.easeExit.join(', ')});`,
  ...springs.flatMap(([name, s]) => [
    `  --pz-spring-${name}: ${s.easing};`,
    `  --pz-spring-${name}-dur: ${s.ms}ms;`,
  ]),
  ...Object.entries(tokens.type).flatMap(([name, [size, weight, lh, track]]) => [
    `  --pz-type-${kebab(name)}-size: ${size}px;`,
    `  --pz-type-${kebab(name)}-weight: ${weight};`,
    `  --pz-type-${kebab(name)}-lh: ${lh};`,
    `  --pz-type-${kebab(name)}-track: ${track}em;`,
  ]),
  '}',
  '',
].join('\n');

const argb = (v) =>
  `0x${(v.length === 9 ? v.slice(7, 9) : 'FF') + v.slice(1, 7)}`.toUpperCase().replace('0X', '0x');
const kotlin = `// Generated from packages/design-tokens/tokens.json. Do not edit.
package com.pikzu.core.designsystem

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object PikzuTokens {
${colors.map(([k, v]) => `    val ${k[0].toUpperCase() + k.slice(1)} = Color(${argb(v)})`).join('\n')}
    val SpaceUnit = ${tokens.space.unit}.dp
${Object.entries(tokens.radius)
  .map(([k, v]) => `    val Radius${k[0].toUpperCase() + k.slice(1)} = ${v}.dp`)
  .join('\n')}
    val TouchTarget = ${tokens.size.touchTarget}.dp
    val BodyMin = ${tokens.size.bodyMin}.sp
    const val MotionFastMs = ${tokens.motion.fastMs}
    const val MotionBaseMs = ${tokens.motion.baseMs}
}
`;

mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('./dist/tokens.css', import.meta.url), css);
// Kotlin goes straight into the Android design system module (committed) so Gradle needs no Node.
const kotlinDir = new URL(
  '../../android/core/designsystem/src/main/kotlin/com/pikzu/core/designsystem/',
  import.meta.url,
);
mkdirSync(kotlinDir, { recursive: true });
writeFileSync(new URL('./Tokens.kt', kotlinDir), kotlin);
console.warn('design tokens: dist/tokens.css, android/core/designsystem/.../Tokens.kt');
