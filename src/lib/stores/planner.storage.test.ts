import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planner } from './planner.svelte';

const saved = vi.hoisted(() => new Map<string, string>());

vi.mock('#lib/services/storage', () => ({
	storage: {
		get: (key: string) => saved.get(key) ?? null,
		set: (key: string, value: string) => Boolean(saved.set(key, value)),
		remove: (key: string) => void saved.delete(key),
		getJSON: (key: string, isValid: (value: unknown) => boolean) => {
			const value: unknown = JSON.parse(saved.get(key) ?? 'null');
			return isValid(value) ? value : null;
		},
		setJSON: (key: string, value: unknown) => Boolean(saved.set(key, JSON.stringify(value)))
	}
}));

const WEEK = 'galya_planner_week_v1';
const SET = 'galya_planner_set_v1';
const FAVORITES = 'galya_planner_favorites_v1';

describe('PlannerStore — збережений план', () => {
	beforeEach(() => {
		saved.clear();
		planner.loadFromStorage();
	});

	it('страву, якої вже немає в каталозі, не лічить, а решту плану береже', () => {
		saved.set(
			WEEK,
			JSON.stringify({ monday: { breakfast: ['removed-dish', 'syrnyky-vanilla'], lunch: 'gone' } })
		);
		saved.set(FAVORITES, JSON.stringify(['removed-dish', 'pelmeni-classic']));
		planner.loadFromStorage();

		expect(planner.week.monday.breakfast).toEqual(['syrnyky-vanilla']);
		expect(planner.totalDishesCount).toBe(1);
		expect(planner.getDayDishesCount('monday')).toBe(1);
		expect(planner.favorites).toEqual(['pelmeni-classic']);
	});

	it('активний набір переживає перезавантаження, лише поки план йому відповідає', () => {
		planner.loadSet('family-comfort', false);
		planner.loadFromStorage();
		expect(planner.activeSetId).toBe('family-comfort');

		const week = JSON.parse(saved.get(WEEK) ?? '{}');
		week.monday.breakfast = ['pelmeni-classic'];
		saved.set(WEEK, JSON.stringify(week));
		planner.loadFromStorage();
		expect(planner.activeSetId).toBeNull();

		saved.set(SET, 'removed-set');
		planner.loadFromStorage();
		expect(planner.activeSetId).toBeNull();
	});
});
