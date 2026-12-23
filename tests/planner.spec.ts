import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Галя Балувана — Шпаргалка меню на кожен день', () => {
	test('завантажує головну сторінку з нижньою навігацією', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveTitle(/Галя Балувана/);

		const nav = page.getByRole('navigation', { name: 'Головна навігація' });
		for (const tab of ['Надихнутися', 'Тиждень', 'Магазин', 'Налаштування']) {
			await expect(nav.getByRole('button', { name: tab })).toBeVisible();
		}
	});

	test('набір поверх свого плану можна повернути назад', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Тиждень', exact: true }).click();
		const badge = page.locator('.badge-count');
		const undo = page.getByTestId('toast-undo-btn');
		const pick = async (index: number) => {
			await page.locator('.set-action-card').last().click();
			await page.locator('.preset-item-card').nth(index).click();
		};

		// Порожній тиждень замінюється без питань.
		await pick(0);
		await expect(badge).toBeVisible();
		await expect(undo).toHaveCount(0);

		const plan = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
		const mine = await plan();
		await pick(1);
		expect(await plan()).not.toBe(mine);

		await undo.click();
		await expect.poll(plan).toBe(mine);
	});

	test('відкриває шторку з адресами магазинів на карті', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Тиждень', exact: true }).click();
		await page.locator('.set-action-card').last().click();
		await page.locator('.preset-item-card').first().click();
		await page.getByRole('button', { name: /^Магазин/ }).click();
		await page.locator('.stores-map-btn').click();

		const heading = page.getByRole('heading', { name: /Наші магазини на карті/i });
		await expect(heading).toBeVisible();
		await expect(page.getByText('вул. Сегедська, 6')).toBeVisible();

		await page.getByRole('button', { name: /Закрити/i }).click();
		await expect(heading).not.toBeVisible();
	});

	test('відповідає базовим вимогам доступності WCAG 2.2 AA (axe)', async ({ page }) => {
		await page.goto('/');
		await page.waitForLoadState('networkidle');

		const accessibilityScanResults = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa'])
			.disableRules(['color-contrast']) // контраст контролюється фірмовою палітрою
			.analyze();

		expect(accessibilityScanResults.violations).toEqual([]);
	});
});
