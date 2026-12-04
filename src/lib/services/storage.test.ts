import { beforeEach, describe, expect, it, vi } from 'vitest';

const browserState = vi.hoisted(() => ({ value: true }));

vi.mock('$app/env', () => ({
	get browser() {
		return browserState.value;
	}
}));

function memoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		key: (index) => [...values.keys()][index] ?? null,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, String(value)),
		removeItem: (key) => void values.delete(key),
		clear: () => values.clear()
	};
}

describe('storage facade', () => {
	beforeEach(() => {
		vi.resetModules();
		browserState.value = true;
		vi.stubGlobal('window', {
			localStorage: memoryStorage(),
			sessionStorage: memoryStorage()
		});
	});

	it('prefixes all keys and clears only this project namespace', async () => {
		const local = window.localStorage;
		local.setItem('another-app_theme', 'light');
		const { storage, STORAGE_PREFIX } = await import('./storage');

		expect(storage.set('theme', 'dark')).toBe(true);
		expect(local.getItem(`${STORAGE_PREFIX}theme`)).toBe('dark');
		expect(storage.clear()).toBe(1);
		expect(local.getItem('another-app_theme')).toBe('light');
	});

	it('does not throw when writes exceed quota', async () => {
		const quotaExceeded = () => {
			throw new DOMException('quota', 'QuotaExceededError');
		};
		vi.stubGlobal('window', {
			localStorage: { ...memoryStorage(), setItem: quotaExceeded },
			sessionStorage: memoryStorage()
		});
		const { storage } = await import('./storage');

		expect(storage.set('key', 'value')).toBe(false);
	});

	it('does not access browser storage during SSR', async () => {
		browserState.value = false;
		let accesses = 0;
		vi.stubGlobal('window', {
			get localStorage() {
				accesses++;
				return memoryStorage();
			}
		});
		const { storage } = await import('./storage');

		expect(storage.get('key')).toBeNull();
		expect(storage.set('key', 'value')).toBe(false);
		expect(accesses).toBe(0);
	});

	it('returns safely when the browser blocks storage access', async () => {
		vi.stubGlobal('window', {
			get localStorage() {
				throw new DOMException('denied', 'SecurityError');
			}
		});
		const { storage } = await import('./storage');

		expect(storage.get('key')).toBeNull();
		expect(storage.set('key', 'value')).toBe(false);
	});

	it('rejects JSON values that do not match the supplied validator', async () => {
		const local = memoryStorage();
		local.setItem('shoyisty-settings', '{"zoom":"large"}');
		vi.stubGlobal('window', { localStorage: local, sessionStorage: memoryStorage() });
		const { storage } = await import('./storage');

		const isSettings = (value: unknown): value is { zoom: number } =>
			typeof value === 'object' &&
			value !== null &&
			'zoom' in value &&
			typeof value.zoom === 'number';

		expect(storage.getJSON('settings', isSettings)).toBeNull();
	});

	it('moves known legacy planner keys once without overwriting newer values', async () => {
		const local = memoryStorage();
		local.setItem('galya_planner_week_v1', '{"monday":{}}');
		vi.stubGlobal('window', { localStorage: local, sessionStorage: memoryStorage() });
		const { migrateLegacyKeys, STORAGE_PREFIX, storage } = await import('./storage');

		migrateLegacyKeys({ galya_planner_week_v1: 'galya_planner_week_v1' });
		expect(local.getItem(`${STORAGE_PREFIX}galya_planner_week_v1`)).toBe('{"monday":{}}');
		expect(local.getItem('galya_planner_week_v1')).toBeNull();

		local.setItem('galya_planner_week_v1', 'new legacy write');
		migrateLegacyKeys({ galya_planner_week_v1: 'galya_planner_week_v1' });
		expect(local.getItem('galya_planner_week_v1')).toBe('new legacy write');
		expect(storage.get('galya_planner_week_v1')).toBe('{"monday":{}}');
	});
});
