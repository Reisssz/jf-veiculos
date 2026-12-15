import { expect, test } from '@playwright/test';
import { mockBackend } from './mock-api';

test.describe('page scrolling (mocked API)', () => {
  test.beforeEach(async ({ page }) => {
    await mockBackend(page);
  });

  test('long pages scroll with the wheel and keep the header sticky', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByText('Top 5 veículos mais lucrativos')).toBeAttached();
    await page.waitForTimeout(500);

    const scrollable = await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight);
    expect(scrollable).toBeGreaterThan(200);

    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);

    const headerTop = await page.locator('header').first().evaluate((el) => el.getBoundingClientRect().top);
    expect(Math.round(headerTop)).toBe(0);
  });

  test('scroll is restored after closing a modal and the mobile drawer', async ({ page, isMobile }) => {
    await page.goto('/clientes');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await page.keyboard.press('Escape');
    if (isMobile) {
      await page.getByRole('button', { name: 'Abrir menu' }).click();
      await page.locator('aside a', { hasText: 'Estoque' }).click();
      await expect(page).toHaveURL(/estoque/);
    }
    const overflow = await page.evaluate(() => getComputedStyle(document.body).overflow + '|' + document.body.style.overflow);
    expect(overflow).not.toContain('hidden|hidden');
    await page.goto('/dashboard');
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 600));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  });
});
