import { browser } from '$app/env';
import { STORAGE_PREFIX } from './storagePrefix';

export { STORAGE_PREFIX };

type StoreArea = 'localStorage' | 'sessionStorage';

function createStore(area: StoreArea) {
	let available = true;

	function open(): Storage | null {
		if (!browser || !available) return null;
		try {
			return window[area];
		} catch (error) {
			available = false;
			console.warn(`[storage] ${area} is unavailable`, error);
			return null;
		}
	}

	return {
		get(key: string): string | null {
			const store = open();
			if (!store) return null;
			try {
				return store.getItem(STORAGE_PREFIX + key);
			} catch (error) {
				available = false;
				console.warn(`[storage] Read failed for "${key}"`, error);
				return null;
			}
		},

		set(key: string, value: string): boolean {
			const store = open();
			if (!store) return false;
			try {
				store.setItem(STORAGE_PREFIX + key, value);
				return true;
			} catch (error) {
				available = false;
				console.warn(`[storage] Write failed for "${key}"`, error);
				return false;
			}
		},

		remove(key: string): void {
			const store = open();
			if (!store) return;
			try {
				store.removeItem(STORAGE_PREFIX + key);
			} catch (error) {
				available = false;
				console.warn(`[storage] Remove failed for "${key}"`, error);
			}
		},

		clear(): number {
			const store = open();
			if (!store) return 0;
			try {
				const ownKeys: string[] = [];
				for (let index = 0; index < store.length; index++) {
					const key = store.key(index);
					if (key?.startsWith(STORAGE_PREFIX)) ownKeys.push(key);
				}
				for (const key of ownKeys) store.removeItem(key);
				return ownKeys.length;
			} catch (error) {
				available = false;
				console.warn(`[storage] Clear failed for ${STORAGE_PREFIX}`, error);
				return 0;
			}
		},

		getJSON<T>(key: string, isValid: (value: unknown) => value is T): T | null {
			const raw = this.get(key);
			if (raw === null) return null;
			try {
				const value: unknown = JSON.parse(raw);
				return isValid(value) ? value : null;
			} catch {
				return null;
			}
		},

		setJSON(key: string, value: unknown): boolean {
			try {
				const raw = JSON.stringify(value);
				return typeof raw === 'string' && this.set(key, raw);
			} catch (error) {
				console.warn(`[storage] Serialization failed for "${key}"`, error);
				return false;
			}
		}
	};
}

export const storage = createStore('localStorage');
export const sessionStore = createStore('sessionStorage');

const MIGRATION_MARK = '__migrated_v1';

export function migrateLegacyKeys(
	owned: Readonly<Record<string, string>>,
	copyOnly: Readonly<Record<string, string>> = {}
): void {
	if (!browser || storage.get(MIGRATION_MARK) !== null) return;
	try {
		const legacyStore = window.localStorage;
		const migrate = (from: string, to: string, removeOriginal: boolean) => {
			const value = legacyStore.getItem(from);
			if (value === null) return;
			if (legacyStore.getItem(STORAGE_PREFIX + to) === null) {
				legacyStore.setItem(STORAGE_PREFIX + to, value);
			}
			if (removeOriginal) legacyStore.removeItem(from);
		};

		for (const [from, to] of Object.entries(owned)) migrate(from, to, true);
		for (const [from, to] of Object.entries(copyOnly)) migrate(from, to, false);
		storage.set(MIGRATION_MARK, '1');
	} catch (error) {
		console.warn('[storage] Legacy key migration failed', error);
	}
}
