import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/**
 * Signed-in buyer journeys against the running stack (web 3000 + API 4000 + infra). They change
 * data, so they run once (desktop) and clean up after themselves. Account: E2E_EMAIL /
 * E2E_PASSWORD (defaults to the local dev test buyer).
 */
const EMAIL = process.env.E2E_EMAIL ?? 'web.ux.buyer@pikzu.test';
const PASSWORD = process.env.E2E_PASSWORD ?? 'Dev-Pass-2026!';

interface Card {
  id: string;
  status: string;
  totalFromPaisa: number;
  seller: { mine?: boolean };
}

/** An item the buyer can buy, with the default address; `cod` = cash on delivery allowed. */
async function pickItem(page: Page, { cod = false } = {}) {
  const [{ items }, addresses] = await Promise.all([
    page.request
      .get('/v1/search?q=&sort=newest&limit=40')
      .then((r) => r.json() as Promise<{ items: Card[] }>),
    page.request.get('/v1/addresses').then((r) => r.json() as Promise<{ id: string; isDefault: boolean }[]>),
  ]);
  const address = addresses.find((a) => a.isDefault) ?? addresses[0];
  expect(address, 'test buyer needs an address').toBeTruthy();
  for (const item of items.filter((i) => i.status === 'active' && !i.seller.mine)) {
    if (!cod) return { item, addressId: address!.id };
    const quote = await page.request
      .post('/v1/orders/quote', { data: { listingIds: [item.id], addressId: address!.id } })
      .then((r) => r.json() as Promise<{ codAvailable?: boolean }>);
    if (quote.codAvailable) return { item, addressId: address!.id };
  }
  throw new Error('no buyable item (with cash on delivery) found');
}

test.describe('buyer flows', () => {
  test.skip(({ isMobile }) => isMobile, 'stateful flows run once, on desktop');
  // One sign-in for the whole file (sign-in is rate limited); each test reuses the session.
  test.describe.configure({ mode: 'serial' });
  let session: { name: string; value: string } | null = null;
  test.beforeAll(async ({ playwright }, testInfo) => {
    // beforeAll runs even when the tests skip: only the desktop project signs in.
    if (testInfo.project.name !== 'desktop') return;
    const api = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const res = await api.post('/v1/auth/sign-in/email', {
      data: { email: EMAIL, password: PASSWORD },
      headers: { origin: 'http://localhost:3000' },
    });
    expect(res.ok(), `sign in as ${EMAIL}: ${res.status()}`).toBeTruthy();
    const cookie = res
      .headersArray()
      .filter((h) => h.name.toLowerCase() === 'set-cookie')
      .map((h) => h.value.split(';')[0]!)
      .find((c) => c.startsWith('pikzu.session_token='));
    expect(cookie, 'session cookie').toBeTruthy();
    const [name, ...rest] = cookie!.split('=');
    session = { name: name!, value: rest.join('=') };
    await api.dispose();
  });
  test.beforeEach(async ({ context }) => {
    await context.addCookies([{ ...session!, domain: 'localhost', path: '/' }]);
  });

  test('cash on delivery: checkout places an order the buyer can cancel', async ({ page }) => {
    const { item } = await pickItem(page, { cod: true });
    await page.goto(`/checkout/${item.id}`);
    await page.getByRole('radio', { name: /Cash on delivery/ }).click();
    await page
      .getByRole('button', { name: /Place order/ })
      .last()
      .click();
    await page.waitForURL(/\/orders\/[0-9a-f-]+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel order' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByText('Reason: Cancelled by the buyer')).toBeVisible();
    // The item is back on sale.
    const after = await page.request.get(`/v1/listings/${item.id}`).then((r) => r.json() as Promise<Card>);
    expect(after.status).toBe('active');
  });

  test('wallet checkout left unpaid can be resumed, not blocked', async ({ page }) => {
    const { item, addressId } = await pickItem(page);
    const order = (paymentMethod: string, key = randomUUID()) =>
      page.request
        .post('/v1/orders', {
          headers: { 'idempotency-key': key },
          data: { listingIds: [item.id], addressId, paymentMethod },
        })
        .then(async (r) => ({
          status: r.status(),
          body: (await r.json()) as { id: string; paymentMethod: string },
        }));
    const first = await order('esewa');
    expect(first.status).toBe(201);
    try {
      // Came back from the wallet without paying, then tapped Buy again.
      const again = await order('esewa');
      expect(again.body.id).toBe(first.body.id);
      // Same screen, switched wallet.
      const key = randomUUID();
      await order('esewa', key);
      const switched = await order('khalti', key);
      expect(switched.body.id).toBe(first.body.id);
      expect(switched.body.paymentMethod).toBe('khalti');
      // The item page offers to finish, instead of "Reserved".
      await page.goto(`/listings/${item.id}`);
      await expect(page.getByRole('link', { name: 'Finish checkout' }).first()).toBeVisible();
    } finally {
      await page.request.post(`/v1/orders/${first.body.id}/cancel`, { data: { reason: 'e2e cleanup' } });
    }
  });

  test('chat: ask a shop about an item and see the message in the thread', async ({ page }) => {
    const { item } = await pickItem(page);
    await page.goto(`/listings/${item.id}`);
    await page.getByRole('button', { name: /^Ask$/ }).first().click();
    await page.waitForURL(/\/inbox\/[0-9a-f-]+/);
    const text = `Is this still available? (${Date.now().toString(36)})`;
    await page.getByRole('textbox', { name: 'Message' }).fill(text);
    await page.getByRole('textbox', { name: 'Message' }).press('Enter');
    await expect(page.getByText(text).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(text).first()).toBeVisible();
  });
});
