import { expect, test } from '@playwright/test';

test('explore → item → watch page shows the purchase column', async ({ page, isMobile }) => {
  await page.goto('/explore');
  const fresh = page.getByRole('heading', { name: 'Fresh drops' });
  await expect(fresh).toBeVisible();
  // Fresh drops load when scrolled near.
  await fresh.scrollIntoViewIfNeeded();
  const tile = page.locator('.masonry-item article > a').first();
  // Lazy section (loads when scrolled near); allow for a busy dev server.
  await expect(tile).toBeVisible({ timeout: 15_000 });
  const href = await tile.getAttribute('href');
  await page.goto(href!);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Buy/ }).first()).toBeVisible();
  if (!isMobile) await expect(page.getByText('How Pikzu protects you')).toBeVisible();
});

test('search keeps filters in the URL', async ({ page }) => {
  await page.goto('/search?q=saree&sort=newest&max=5000');
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('saree');
  await expect(page).toHaveURL(/sort=newest/);
  await expect(page).toHaveURL(/max=5000/);
});

test('signed-out saved shows a sign-in prompt, not a blank page', async ({ page }) => {
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'Sign in to save' })).toBeVisible();
});

test('feed renders clips with a Buy action', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile)
    await expect(page.getByRole('button', { name: /^(Buy|Reserved|Sold)$/ }).first()).toBeVisible();
  else await expect(page.getByRole('link', { name: /^Buy · Rs/ })).toBeVisible();
});

test('filters and sort apply to a text search', async ({ page }) => {
  // The default Top tab must honour filters and sort (it once ignored them after a query).
  await page.goto('/search?q=saree&sort=price_asc');
  const prices = page.locator('.masonry-item article').getByText(/^Rs [\d,]+$/);
  await expect(prices.first()).toBeVisible();
  const values = (await prices.allTextContents()).map((t) => Number(t.replace(/\D/g, '')));
  expect(values).toEqual([...values].sort((a, b) => a - b));
  await page.goto('/search?q=saree&condition=like_new');
  await expect(page.getByText(/^Showing \d+ results?/)).toBeVisible({ timeout: 15_000 });
  const narrowed = await page.locator('.masonry-item article').count();
  await page.goto('/search?q=saree');
  await expect(page.getByText(/^Showing \d+ results?/)).toBeVisible({ timeout: 15_000 });
  expect(await page.locator('.masonry-item article').count()).toBeGreaterThan(narrowed);
});
