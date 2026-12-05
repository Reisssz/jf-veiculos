import { expect, test } from '@playwright/test';

test.describe('authentication (no backend required)', () => {
  test('redirects anonymous users to the login page', async ({ page }) => {
    await page.goto('/estoque');
    await expect(page).toHaveURL(/\/login\?returnUrl=%2Festoque/);
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  });

  test('shows validation messages on an empty login form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('Campo obrigatório').first()).toBeVisible();
  });

  test('register form enforces password rules and confirmation', async ({ page }) => {
    await page.goto('/cadastro');
    await page.getByLabel(/^Senha/).fill('abc');
    await page.getByLabel('Confirmar senha').fill('xyz');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText('Use ao menos 8 caracteres com letras e números')).toBeVisible();
  });

  test('dark mode toggle persists across reloads', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => localStorage.setItem('jf-theme', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});

// Needs a seeded Supabase project: E2E_EMAIL / E2E_PASSWORD
test.describe('authenticated flows', () => {
  test.skip(!process.env['E2E_EMAIL'], 'Set E2E_EMAIL and E2E_PASSWORD to run');

  test('login, open stock and create a vehicle', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(process.env['E2E_EMAIL']!);
    await page.getByLabel('Senha').fill(process.env['E2E_PASSWORD']!);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/dashboard/);

    await page.goto('/estoque/novo');
    await page.getByLabel('Marca').fill('Fiat');
    await page.getByLabel('Modelo').fill('Argo');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page).toHaveURL(/\/estoque\/[0-9a-f-]{36}/);
    await expect(page.getByRole('heading', { name: /Fiat Argo/ })).toBeVisible();
  });
});
