import { expect, test } from '@playwright/test';
import { mockBackend } from './mock-api';

// Runs the real UI against a mocked Supabase API: guards, shell, dashboard and stock screens
test.describe('authenticated shell (mocked API)', () => {
  test.beforeEach(async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/WebSocket|Failed to load resource|net::ERR/.test(m.text()) && errors.push(m.text()));
    (page as unknown as { __errors: string[] }).__errors = errors;
    await mockBackend(page);
  });

  test.afterEach(async ({ page }) => {
    expect((page as unknown as { __errors: string[] }).__errors).toEqual([]);
  });

  test('dashboard shows KPIs and the four charts', async ({ page }, testInfo) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Veículos em estoque')).toBeVisible();
    await expect(page.getByText('Patrimônio em estoque')).toBeVisible();
    await expect(page.getByText('Saldo do período')).toBeVisible();
    await expect(page.getByText('Entradas R$').first()).toBeVisible();
    await expect(page.getByRole('img', { name: /pizza/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /barras/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /linha/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /Funil/ })).toBeVisible();
    await page.screenshot({ path: `test-results/dashboard-${testInfo.project.name}.png`, fullPage: true });
  });

  test('stock list filters by search and switches to table', async ({ page, isMobile }) => {
    await page.goto('/estoque');
    await expect(page.getByText('4 de 4 veículos')).toBeVisible();
    await page.getByLabel('Buscar veículos').fill('corolla');
    await expect(page.getByText('1 de 4 veículos')).toBeVisible();
    await page.getByRole('button', { name: 'Tabela' }).click();
    await expect(isMobile ? page.locator('dt', { hasText: 'Custo total' }).first() : page.getByRole('columnheader', { name: /Custo total/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/stock.png', fullPage: true });
  });

  test('stock list separates sold vehicles into their own tab', async ({ page }) => {
    await page.goto('/estoque');
    await expect(page.getByRole('tab', { name: /Em estoque/ })).toContainText('4');
    await expect(page.getByRole('tab', { name: /Vendidos/ })).toContainText('1');
    await expect(page.getByText('Vendido em 01/12/2026')).toHaveCount(0);
    await page.getByRole('tab', { name: /Vendidos/ }).click();
    await expect(page.getByText('1 de 1 veículos vendidos')).toBeVisible();
    await expect(page.getByText('Vendido em 01/12/2026')).toBeVisible();
    await expect(page.getByLabel('Situação')).toHaveCount(0);
  });

  test('command palette opens with Ctrl+K and navigates', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForSelector('app-shell');
    await page.keyboard.press('Control+k');
    await page.getByRole('searchbox', { name: 'Buscar' }).fill('relat');
    await page.getByRole('option', { name: /Relatórios/ }).click();
    await expect(page).toHaveURL(/relatorios/);
  });

  test('theme toggle and sidebar collapse work', async ({ page }, testInfo) => {
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Ativar modo escuro' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    if (testInfo.project.name === 'desktop') {
      await page.getByRole('button', { name: 'Recolher menu' }).click();
      await expect(page.getByRole('button', { name: 'Expandir menu' })).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'Abrir menu' }).click();
      await expect(page.locator('aside').getByRole('link', { name: 'Estoque' })).toBeVisible();
    }
    await page.screenshot({ path: `test-results/dark-${testInfo.project.name}.png` });
  });

  test('new vehicle form validates required fields', async ({ page }) => {
    await page.goto('/estoque/novo');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Campo obrigatório').first()).toBeVisible();
    await page.getByLabel(/^Placa/).fill('ab');
    await page.getByLabel(/^Placa/).blur();
    await expect(page.getByText('Placa inválida')).toBeVisible();
  });

  test('vehicle detail: financial summary, tabs, status modal and damage editor', async ({ page }) => {
    await page.goto('/estoque/v-0');
    await expect(page.getByRole('heading', { name: /Volkswagen Gol/ })).toBeVisible();
    await expect(page.getByText('Composição de custo')).toBeVisible();
    await expect(page.getByText('Custo total', { exact: true })).toBeVisible();
    for (const tab of ['Fotos', 'Documentos', 'Custos', 'Histórico']) {
      await page.getByRole('tab', { name: tab }).click();
    }
    await page.getByRole('tab', { name: 'Avarias' }).click();
    await page.getByRole('button', { name: 'Registrar avaria' }).click();
    await expect(page.getByRole('heading', { name: 'Registrar avaria' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Resumo' }).click();
    await page.getByRole('button', { name: 'Alterar situação' }).click();
    await expect(page.getByRole('heading', { name: 'Alterar situação' })).toBeVisible();
  });

  test('vehicle detail: mark as sold without creating a negotiation', async ({ page }) => {
    await page.goto('/estoque/v-0');
    await page.getByRole('button', { name: 'Marcar como vendido' }).click();
    await expect(page.getByRole('heading', { name: 'Marcar como vendido' })).toBeVisible();
    const [request] = await Promise.all([
      page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/rest/v1/vehicles')),
      page.getByRole('button', { name: 'Confirmar venda' }).click(),
    ]);
    const body = request.postDataJSON();
    expect(body).toMatchObject({ status: 'sold', sale_price: 52000 });
    expect(body.sold_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('customer modal validates CPF and masks input', async ({ page }) => {
    await page.goto('/clientes');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await page.getByLabel(/^CPF/).fill('11111111111');
    await expect(page.getByLabel(/^CPF/)).toHaveValue('111.111.111-11');
    await page.getByLabel(/^Nome completo/).fill('Maria Silva');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('CPF/CNPJ inválido')).toBeVisible();
  });

  test('accounts form opens and enforces required fields', async ({ page }) => {
    await page.goto('/financeiro/contas');
    await page.getByRole('button', { name: 'Nova conta a pagar' }).click();
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Campo obrigatório').first()).toBeVisible();
    await page.getByLabel(/^Valor/).first().fill('150000');
    await expect(page.getByLabel(/^Valor/).first()).toHaveValue(/1\.500,00/);
  });

  test('report builder generates the stock report', async ({ page }) => {
    await page.goto('/relatorios');
    await page.getByRole('button', { name: /^Estoque/ }).click();
    await page.getByRole('button', { name: 'Gerar relatório' }).click();
    await expect(page.getByRole('heading', { name: 'Relatório de estoque' })).toBeVisible();
    await expect(page.getByText('Veículos em estoque', { exact: true })).toBeVisible();
  });

  test('every module route renders without runtime errors', async ({ page }) => {
    for (const path of ['/financeiro/contas', '/financeiro/lancamentos', '/financeiro/fluxo-de-caixa', '/financeiro/dre', '/financeiro/conciliacao', '/negociacoes', '/negociacoes/nova', '/oficina', '/clientes', '/relatorios', '/configuracoes']) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible();
    }
  });
});
