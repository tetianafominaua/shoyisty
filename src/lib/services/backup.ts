/**
 * Backup and Data Portability Service (LOCAL-FIRST & SCALABILITY)
 * Чисті функції серіалізації та суворої валідації JSON-бекапів планувальника меню.
 * Не звертається до Web Storage напряму.
 */
import type { AppLocale, DayKey, DayMeals, FamilySize, MealKey, WeekPlan } from '#lib/types';
import { DAYS_LIST } from '#lib/data/constants';
import { DISHES } from '#lib/data/dishes';
import { READY_MADE_SETS } from '#lib/data/sets';

const CURRENT_BACKUP_VERSION = 1;
const MEAL_KEYS: readonly MealKey[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KNOWN_DISH_IDS = new Set(DISHES.map((dish) => dish.id));
const KNOWN_SET_IDS = new Set(READY_MADE_SETS.map((set) => set.id));

export interface PlannerBackupData {
	version: number;
	exportedAt: string;
	familySize: FamilySize;
	week: WeekPlan;
	packOverrides: Record<string, number>;
	checkedItems: Record<string, boolean>;
	activeSetId: string | null;
	favorites?: string[];
	locale?: AppLocale;
}

export interface ExportPlannerOptions {
	packOverrides?: Record<string, number>;
	checkedItems?: Record<string, boolean>;
	activeSetId?: string | null;
	favorites?: string[];
	locale?: AppLocale;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeKey(key: string): boolean {
	return key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

function sanitizeNumberRecord(value: unknown): Record<string, number> {
	if (!isRecord(value)) return {};
	const result: Record<string, number> = {};
	for (const key of Object.keys(value)) {
		if (!isSafeKey(key)) continue;
		const entry = value[key];
		if (typeof entry === 'number' && Number.isFinite(entry) && entry >= 1) {
			result[key] = Math.floor(entry);
		}
	}
	return result;
}

function sanitizeBooleanRecord(value: unknown): Record<string, boolean> {
	if (!isRecord(value)) return {};
	const result: Record<string, boolean> = {};
	for (const key of Object.keys(value)) {
		if (!isSafeKey(key)) continue;
		const entry = value[key];
		if (typeof entry === 'boolean') {
			result[key] = entry;
		}
	}
	return result;
}

function sanitizeDishList(value: unknown): string[] | null {
	if (!Array.isArray(value)) return null;
	return value
		.filter((id): id is string => typeof id === 'string' && KNOWN_DISH_IDS.has(id.trim()))
		.map((id) => id.trim());
}

function parseWeekPlan(rawWeek: unknown): WeekPlan | null {
	if (!isRecord(rawWeek)) return null;

	const week = {} as WeekPlan;
	for (const { key } of DAYS_LIST) {
		if (!Object.hasOwn(rawWeek, key)) return null;
		const rawDay = rawWeek[key];
		if (!isRecord(rawDay)) return null;

		const dayMeals = {} as DayMeals;
		for (const meal of MEAL_KEYS) {
			if (!Object.hasOwn(rawDay, meal)) {
				if (meal === 'snack') {
					dayMeals.snack = [];
					continue;
				}
				return null;
			}
			const parsedSlot = sanitizeDishList(rawDay[meal]);
			if (parsedSlot === null) return null;
			dayMeals[meal] = parsedSlot;
		}
		week[key as DayKey] = dayMeals;
	}

	return week;
}

function parseFamilySize(value: unknown): FamilySize {
	if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) {
		return value as FamilySize;
	}
	return 2;
}

export function exportPlannerData(
	week: WeekPlan,
	familySize: FamilySize,
	options: ExportPlannerOptions = {}
): string {
	const payload: PlannerBackupData = {
		version: CURRENT_BACKUP_VERSION,
		exportedAt: new Date().toISOString(),
		familySize,
		week,
		packOverrides: sanitizeNumberRecord(options.packOverrides),
		checkedItems: sanitizeBooleanRecord(options.checkedItems),
		activeSetId:
			typeof options.activeSetId === 'string' && KNOWN_SET_IDS.has(options.activeSetId)
				? options.activeSetId
				: null,
		...(Array.isArray(options.favorites)
			? { favorites: options.favorites.filter((id) => KNOWN_DISH_IDS.has(id)) }
			: {}),
		...(options.locale === 'uk' || options.locale === 'en' ? { locale: options.locale } : {})
	};
	return JSON.stringify(payload, null, 2);
}

export function validateAndParseBackup(jsonString: string): PlannerBackupData | null {
	if (typeof jsonString !== 'string') return null;
	try {
		const data: unknown = JSON.parse(jsonString);
		if (!isRecord(data)) return null;
		if (data.version !== CURRENT_BACKUP_VERSION) return null;

		const week = parseWeekPlan(data.week);
		if (!week) return null;

		const exportedAt =
			typeof data.exportedAt === 'string' &&
			data.exportedAt.length > 0 &&
			!Number.isNaN(Date.parse(data.exportedAt))
				? data.exportedAt
				: new Date().toISOString();

		const activeSetId =
			typeof data.activeSetId === 'string' && KNOWN_SET_IDS.has(data.activeSetId)
				? data.activeSetId
				: null;

		const result: PlannerBackupData = {
			version: CURRENT_BACKUP_VERSION,
			exportedAt,
			familySize: parseFamilySize(data.familySize),
			week,
			packOverrides: sanitizeNumberRecord(data.packOverrides),
			checkedItems: sanitizeBooleanRecord(data.checkedItems),
			activeSetId
		};

		if (Array.isArray(data.favorites)) {
			result.favorites = data.favorites.filter(
				(id): id is string => typeof id === 'string' && KNOWN_DISH_IDS.has(id)
			);
		}
		if (data.locale === 'uk' || data.locale === 'en') {
			result.locale = data.locale;
		}

		return result;
	} catch {
		return null;
	}
}
