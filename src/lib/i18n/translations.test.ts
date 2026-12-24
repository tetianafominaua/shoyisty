import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';
import { render } from 'svelte/server';
import type { Component } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BottomNav from '#lib/components/BottomNav.svelte';
import CartView from '#lib/components/CartView.svelte';
import DishModal from '#lib/components/DishModal.svelte';
import Header from '#lib/components/Header.svelte';
import InspireView from '#lib/components/InspireView.svelte';
import LocationsModal from '#lib/components/LocationsModal.svelte';
import SetsView from '#lib/components/SetsView.svelte';
import SettingsView from '#lib/components/SettingsView.svelte';
import WeekPlanner from '#lib/components/WeekPlanner.svelte';
import { APP_VERSION } from '#lib/config/version';
import { DISHES } from '#lib/data/dishes';
import { READY_MADE_SETS } from '#lib/data/sets';
import { planner } from '#lib/stores/planner.svelte';
import { TRANSLATIONS, t, tn } from './translations';

const CYRILLIC = /[А-Яа-яІіЇїЄєҐґ]/;

/** Каталог страв і наборів не перекладаємо, тож у тексті він лишається українським. */
const catalogue = [...new Set(strings([DISHES, READY_MADE_SETS]))].sort(
	(a, b) => b.length - a.length
);

function strings(value: unknown): string[] {
	if (typeof value === 'string') return CYRILLIC.test(value) ? [value] : [];
	if (!value || typeof value !== 'object') return [];
	// Одиниці виміру («г», «уп.») перекладаємо, тож ховати їх від перевірки не можна.
	const scalable = 'scalable' in value && value.scalable;
	return Object.entries(value)
		.filter(([key]) => key !== 'unit' && !(scalable && key === 'amount'))
		.flatMap(([, item]) => strings(item));
}

function withoutCatalogue(text: string): string {
	return catalogue.reduce((rest, name) => rest.replaceAll(name, ''), text);
}

function ukrainianLines(text: string): string[] {
	return withoutCatalogue(text)
		.split('\n')
		.filter((line) => CYRILLIC.test(line));
}

function screen(component: Component): string[] {
	const html = render(component)
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replaceAll('&amp;', '&')
		.replace(/ (href|style|class)="[^"]*"/g, '');
	return ukrainianLines(html.replace(/>/g, '>\n').replace(/</g, '\n<'));
}

describe('англійський інтерфейс', () => {
	beforeEach(() => {
		planner.setLocale('en');
		planner.loadSet('family-comfort', false);
	});

	afterEach(() => {
		planner.setLocale('uk');
		planner.clearWeek();
		planner.setFamilySize(2);
		planner.activeModal = null;
		planner.selectedSetId = null;
		planner.isLocationsOpen = false;
	});

	it('обидві мови мають ті самі ключі', () => {
		const keys = (locale: 'uk' | 'en') =>
			[
				...new Set(
					Object.keys(TRANSLATIONS[locale]).map((key) => key.replace(/\.(one|few|many|other)$/, ''))
				)
			].sort();
		expect(keys('en')).toEqual(keys('uk'));
		expect(ukrainianLines(Object.values(TRANSLATIONS.en).join('\n'))).toEqual([]);
	});

	it('числа узгоджено з іменником', () => {
		const dishes = (n: number) => [tn('count.dishes', n, 'uk'), tn('count.dishes', n, 'en')];
		expect([1, 2, 5, 11, 21].map(dishes)).toEqual([
			['1 страва', '1 dish'],
			['2 страви', '2 dishes'],
			['5 страв', '5 dishes'],
			['11 страв', '11 dishes'],
			['21 страва', '21 dishes']
		]);
		expect(tn('unit.pcs', 3, 'en')).toBe('3 pcs');
		expect(t('toast.added', 'en', { name: 'Сирники' })).toBe('Added: «Сирники»');
	});

	it('сповіщення й підказки англійські', () => {
		const actions = [
			() => planner.addDish('monday', 'lunch', 'borscht-ukrainian'),
			() => planner.replaceDishAt('monday', 'lunch', 0, 'solyanka-meat'),
			() => planner.removeDishAt('monday', 'lunch', 0),
			() => planner.loadDayPreset('monday'),
			() => planner.loadSet('express-busy'),
			() => planner.resetPackOverrides(),
			() => planner.clearWeek(),
			() => planner.toastUndo?.()
		];
		const toasts = actions.map((act) => {
			act();
			return planner.toastMessage ?? '';
		});
		expect(new Set(toasts).size).toBe(actions.length);
		expect(ukrainianLines(toasts.join('\n'))).toEqual([]);

		const hints = DISHES.flatMap((dish) =>
			([1, 2, 3, 4, 5] as const).map((size) => planner.getDishPackHint(dish, size))
		);
		expect(ukrainianLines(hints.join('\n'))).toEqual([]);
	});

	it('у списку для Telegram українські лише назви з каталогу', () => {
		for (const size of [1, 5] as const) {
			planner.setFamilySize(size);
			const text = planner.generateTelegramText();
			expect(text).toContain('*WEEKLY SHOPPING LIST*');
			expect(text).toContain('*1. BUY AT «GALYA BALUVANA»*');
			expect(ukrainianLines(text)).toEqual([]);
		}
		planner.clearWeek();
		expect(ukrainianLines(planner.generateTelegramText())).toEqual([]);
	});

	it('на екранах українські лише каталог і адреси', () => {
		planner.setLocale('uk');
		expect(screen(CartView).join('\n')).toContain('Орієнтовно');
		planner.setLocale('en');

		expect(screen(Header)).toEqual([]);
		expect(screen(BottomNav)).toEqual([]);
		expect(screen(CartView)).toEqual([]);
		expect(screen(WeekPlanner)).toEqual([]);
		planner.favorites = ['pelmeni-classic'];
		expect(screen(InspireView)).toEqual([]);
		planner.favorites = [];

		planner.activeModal = { day: 'monday', meal: 'dinner' };
		expect(screen(DishModal)).toEqual([]);

		expect(screen(SetsView)).toEqual([]);
		planner.selectedSetId = 'family-comfort';
		expect(screen(SetsView)).toEqual([]);

		const addresses = /^(вул\. .+|Українська)$/;
		expect(screen(SettingsView).filter((line) => !addresses.test(line.trim()))).toEqual([]);
		planner.isLocationsOpen = true;
		expect(screen(LocationsModal).filter((line) => !addresses.test(line.trim()))).toEqual([]);
	});

	it('місяць над тижнем — місяць обраного дня, а не вписаний назавжди', () => {
		vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
		try {
			planner.setLocale('uk');
			planner.selectedDay = 'thursday';
			expect(render(WeekPlanner).body).toContain('Грудень 2026');
			planner.selectedDay = 'friday';
			expect(render(WeekPlanner).body).toContain('Січень 2027');
			planner.setLocale('en');
			expect(render(WeekPlanner).body).toContain('January 2027');
		} finally {
			vi.useRealTimers();
			planner.selectedDay = 'monday';
		}
	});

	it('у налаштуваннях — справжня версія застосунку', () => {
		expect(render(SettingsView).body).toContain(`Version ${APP_VERSION} •`);
	});

	it('у розмітці компонентів немає вписаних українських написів', () => {
		const dir = 'src/lib/components';
		const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(
			// HomeHero ніде не показується.
			(file) => file.endsWith('.svelte') && !file.endsWith('HomeHero.svelte')
		);
		expect(files.length).toBeGreaterThan(10);

		const found = files.flatMap((file) => {
			const texts: string[] = [];
			const { fragment, instance } = parse(readFileSync(join(dir, file), 'utf8'), { modern: true });
			JSON.stringify([fragment, instance?.content.body], (key, node) => {
				const text =
					node?.type === 'Text'
						? node.data
						: node?.type === 'Literal'
							? String(node.value)
							: node?.type === 'TemplateElement'
								? node.value.raw
								: '';
				if (CYRILLIC.test(text)) texts.push(text.trim());
				// Коментарі людям не показуються.
				return key === 'leadingComments' || key === 'trailingComments' ? undefined : node;
			});
			return texts.map((text) => `${file}: ${text}`);
		});
		// Самоназва мови, адреси магазинів і три прев'ю денних наборів — назви страв із каталогу.
		const allowed = /: Українська$|: вул\. |: https:\/\/maps| • /;
		expect(found.some((line) => allowed.test(line))).toBe(true);
		expect(found.filter((line) => !allowed.test(line))).toEqual([]);
	});
});
