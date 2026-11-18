// Generates dist/tokens.css (web) and the Android Tokens.kt from tokens.json.
// `--check` validates the token file without writing (used by lint/test).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const tokens = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url), 'utf8'));
const hex = /^#[0-9A-F]{6}([0-9A-F]{2})?$/;
const groups = { color: '', colorLight: 'light', prism: 'prism' };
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
const css = [
  ':root {',
  ...colors.map(([k, v]) => `  --pz-color-${kebab(k)}: ${v};`),
  `  --pz-radius-sheet: ${tokens.radius.sheet}px;`,
  `  --pz-font: '${tokens.font.latin}', '${tokens.font.devanagari}', system-ui, sans-serif;`,
  `  --pz-space: ${tokens.space.unit}px;`,
  `  --pz-radius-card: ${tokens.radius.card}px;`,
  `  --pz-radius-pill: ${tokens.radius.pill}px;`,
  `  --pz-touch-target: ${tokens.size.touchTarget}px;`,
  `  --pz-text-body-min: ${tokens.size.bodyMin}px;`,
  `  --pz-motion-fast: ${tokens.motion.fastMs}ms;`,
  `  --pz-motion-base: ${tokens.motion.baseMs}ms;`,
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
    val RadiusCard = ${tokens.radius.card}.dp
    val RadiusSheet = ${tokens.radius.sheet}.dp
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
