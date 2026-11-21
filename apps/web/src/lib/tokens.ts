import tokens from '@pikzu/design-tokens/tokens.json';

/** Raw token values for places CSS variables can't reach (meta theme-color, manifest, canvas). */
export const TOKENS = tokens;
export const THEME_COLOR = { light: tokens.colorLight.bg, dark: tokens.color.bg } as const;
