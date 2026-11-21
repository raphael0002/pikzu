import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Accessibility gate (§11 Phase 6): axe on the key signed-out pages in light and dark.
 * Fails on serious or critical violations; minor/moderate ones are printed, not fatal.
 */
const PAGES = ['/explore', '/search?q=saree', '/c/thrift-ethnic', '/help', '/sign-in', '/sign-up', '/terms'];

for (const scheme of ['light', 'dark'] as const) {
  for (const path of PAGES) {
    test(`a11y ${scheme} ${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        // The Next.js dev overlay isn't part of the app.
        .exclude('nextjs-portal')
        .analyze();
      const fatal = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      for (const v of violations)
        console.warn(
          `[${v.impact}] ${v.id}: ${v.help}\n  ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join('\n  ')}`,
        );
      expect(fatal.map((v) => `${v.id} (${v.nodes.length})`)).toEqual([]);
    });
  }
}
