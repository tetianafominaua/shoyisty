import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planner } from '#lib/stores/planner.svelte';
import ErrorPage from './routes/+error.svelte';

vi.mock('$app/state', () => ({ page: { status: 404, error: null } }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => `/shoyisty${path}` }));

describe('сторінка 404', () => {
	afterEach(() => planner.setLocale('uk'));

	it('повертає до застосунку, а не в корінь домену', () => {
		expect(render(ErrorPage).body).toContain('href="/shoyisty/"');
	});

	it('говорить обраною мовою', () => {
		expect(render(ErrorPage).body).toContain('Сторінку не знайдено');
		planner.setLocale('en');
		expect(render(ErrorPage).body).toContain('Page not found');
		expect(render(ErrorPage).body).not.toMatch(/[А-Яа-яІіЇїЄєҐґ]/);
	});
});
