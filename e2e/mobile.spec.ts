import { expect, test } from '@playwright/test';
import { mockBackend } from './mock-api';

test.describe('mobile experience (mocked API)', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile viewport only');

  test.beforeEach(async ({ page }) => {
    await mockBackend(page);
  });

  test('viewport blocks zoom and inputs are 16px to avoid focus zoom', async ({ page }) => {
    await page.goto('/estoque/novo');
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /user-scalable=no/);
    await page.locator('input.input').first().waitFor();
    const sizes = await page.locator('input.input, select.input').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  });

  test('bottom navigation is visible and navigates', async ({ page }) => {
    await page.goto('/dashboard');
    const nav = page.getByRole('navigation', { name: 'Atalhos' });
    await expect(nav).toBeVisible();
    await nav.getByRole('link', { name: 'Estoque' }).click();
    await expect(page).toHaveURL(/estoque/);
  });

  test('no page scrolls horizontally', async ({ page }, testInfo) => {
    const paths = ['/dashboard', '/estoque', '/estoque/v-0', '/estoque/novo', '/financeiro/contas', '/financeiro/lancamentos', '/financeiro/fluxo-de-caixa', '/financeiro/dre',
      '/negociacoes', '/negociacoes/nova', '/oficina', '/clientes', '/relatorios', '/configuracoes'];
    const overflowing: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await page.locator('main').first().waitFor();
      await page.waitForTimeout(250);
      const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
      if (scroll > width) overflowing.push(`${path} (${scroll}px > ${width}px)`);
      if (['/estoque', '/financeiro/contas', '/dashboard'].includes(path)) await page.screenshot({ path: `test-results/m-${path.replace(/\W+/g, '_')}-${testInfo.project.name}.png`, fullPage: true });
    }
    expect(overflowing).toEqual([]);
  });

  test('modals open as a bottom sheet that fits the screen', async ({ page }) => {
    await page.goto('/clientes');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    const box = await page.locator('dialog[open]').boundingBox();
    const viewport = page.viewportSize()!;
    expect(box!.width).toBeGreaterThanOrEqual(viewport.width - 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    await page.screenshot({ path: 'test-results/m-modal.png' });
  });
});
