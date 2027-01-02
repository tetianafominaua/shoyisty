// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { exportPlannerData, validateAndParseBackup } from './backup';
import type { WeekPlan } from '#lib/types';

function createMockWeek(): WeekPlan {
	return {
		monday: { breakfast: ['syrnyky-vanilla'], lunch: [], dinner: [], snack: [] },
		tuesday: { breakfast: [], lunch: ['borscht-ukrainian'], dinner: [], snack: [] },
		wednesday: { breakfast: [], lunch: [], dinner: ['pelmeni-classic'], snack: [] },
		thursday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		friday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		saturday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		sunday: { breakfast: [], lunch: [], dinner: [], snack: [] }
	};
}

describe('Backup & Portability Service (backup.ts)', () => {
	it('успішно експортує та відновлює дані тижневого плану у форматі v1', () => {
		const json = exportPlannerData(createMockWeek(), 3, {
			packOverrides: { Сирники: 2 },
			checkedItems: { galya_Сирники: true },
			activeSetId: 'family-comfort',
			favorites: ['syrnyky-vanilla', 'removed-dish'],
			locale: 'en'
		});

		const parsed = validateAndParseBackup(json);
		expect(parsed).not.toBeNull();
		expect(parsed?.version).toBe(1);
		expect(parsed?.familySize).toBe(3);
		expect(parsed?.week.monday.breakfast).toEqual(['syrnyky-vanilla']);
		expect(parsed?.week.tuesday.lunch).toEqual(['borscht-ukrainian']);
		expect(parsed?.packOverrides).toEqual({ Сирники: 2 });
		expect(parsed?.checkedItems).toEqual({ galya_Сирники: true });
		expect(parsed?.activeSetId).toBe('family-comfort');
		expect(parsed?.favorites).toEqual(['syrnyky-vanilla']);
		expect(parsed?.locale).toBe('en');
	});

	it('відхиляє некоректний JSON або пошкоджену структуру без падіння', () => {
		expect(validateAndParseBackup('not-a-json')).toBeNull();
		expect(validateAndParseBackup('{}')).toBeNull();
		expect(validateAndParseBackup('null')).toBeNull();
		expect(validateAndParseBackup('[]')).toBeNull();
		expect(validateAndParseBackup('{"version": 1}')).toBeNull();
		expect(validateAndParseBackup('{"version": 2, "week": {}}')).toBeNull();
		expect(validateAndParseBackup('{"version": 1, "week": { "monday": null }}')).toBeNull();

		const badMeal = createMockWeek();
		const invalidMealJson = JSON.stringify({
			version: 1,
			week: { ...badMeal, monday: { breakfast: 'syrnyky-vanilla', lunch: [], dinner: [] } }
		});
		expect(validateAndParseBackup(invalidMealJson)).toBeNull();
	});

	it('безпечно нормалізує некоректний розмір родини до 2 за замовчуванням', () => {
		for (const familySize of [0, 6, 99, 2.5, '3', null]) {
			const parsed = validateAndParseBackup(
				JSON.stringify({ version: 1, week: createMockWeek(), familySize })
			);
			expect(parsed?.familySize).toBe(2);
		}
	});

	it('відфільтровує невідомі страви, невідомий набір та захищає від prototype pollution', () => {
		const rawWeek = createMockWeek();
		rawWeek.monday.breakfast.push('non-existent-dish');

		const malicious = `{
			"version": 1,
			"exportedAt": "not-a-date",
			"familySize": 4,
			"week": ${JSON.stringify({ ...rawWeek, extraKey: 'ignored' })},
			"packOverrides": { "__proto__": 99, "constructor": 5, "prototype": 3, "Bad": -1, "Nan": "x", "Good": 2.9 },
			"checkedItems": { "__proto__": true, "constructor": true, "valid": true, "invalid": "yes" },
			"activeSetId": "unknown-set",
			"favorites": ["pelmeni-classic", "removed-dish", 123],
			"locale": "de"
		}`;

		const parsed = validateAndParseBackup(malicious);
		expect(parsed).not.toBeNull();
		expect(parsed?.week.monday.breakfast).toEqual(['syrnyky-vanilla']);
		expect(Object.hasOwn(parsed?.week ?? {}, 'extraKey')).toBe(false);
		expect(parsed?.packOverrides).toEqual({ Good: 2 });
		expect(Object.hasOwn(parsed?.packOverrides ?? {}, 'constructor')).toBe(false);
		expect(Object.prototype).not.toHaveProperty('polluted');
		expect(parsed?.checkedItems).toEqual({ valid: true });
		expect(parsed?.activeSetId).toBeNull();
		expect(parsed?.favorites).toEqual(['pelmeni-classic']);
		expect(parsed?.locale).toBeUndefined();
		expect(Number.isNaN(Date.parse(parsed?.exportedAt ?? ''))).toBe(false);
	});
});
