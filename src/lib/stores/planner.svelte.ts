import type {
	DayKey,
	MealKey,
	WeekPlan,
	Dish,
	FamilySize,
	ReadyMadeSet,
	ShoppingCartGrouped,
	ActiveTab,
	AppLocale
} from '#lib/types';
import { DISHES } from '#lib/data/dishes';
import { READY_MADE_SETS } from '#lib/data/sets';
import { DAYS_LIST, GROCERY_CATEGORIES, getFamilySizeLabel } from '#lib/data/constants';
import { t, tn } from '#lib/i18n/translations';
import { storage } from '#lib/services/storage';

const STORAGE_KEY_WEEK = 'galya_planner_week_v1';
const STORAGE_KEY_SET = 'galya_planner_set_v1';
const STORAGE_KEY_CHECKED = 'galya_planner_checked_v1';
const STORAGE_KEY_FAMILY = 'galya_planner_family_v1';
const STORAGE_KEY_OVERRIDES = 'galya_planner_pack_overrides_v1';
const STORAGE_KEY_FAVORITES = 'galya_planner_favorites_v1';
const STORAGE_KEY_LOCALE = 'galya_planner_locale_v1';

function createEmptyWeek(): WeekPlan {
	return {
		monday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		tuesday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		wednesday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		thursday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		friday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		saturday: { breakfast: [], lunch: [], dinner: [], snack: [] },
		sunday: { breakfast: [], lunch: [], dinner: [], snack: [] }
	};
}

function normalizeSlotDishes(slot: unknown): string[] {
	if (Array.isArray(slot)) {
		return slot.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
	}
	if (typeof slot === 'string' && slot.trim().length > 0) {
		return [slot];
	}
	return [];
}

function isKnownDish(id: string): boolean {
	return DISHES.some((dish) => dish.id === id);
}

/** Тиждень рівно такий, як його розкладає готовий набір. */
function createSetWeek(set: ReadyMadeSet): WeekPlan {
	const week = createEmptyWeek();
	for (const { key } of DAYS_LIST) {
		const dayPlan = set.plan[key];
		if (!dayPlan) continue;
		week[key] = {
			breakfast: normalizeSlotDishes(dayPlan.breakfast),
			lunch: normalizeSlotDishes(dayPlan.lunch),
			dinner: normalizeSlotDishes(dayPlan.dinner),
			snack: normalizeSlotDishes(dayPlan.snack)
		};
	}
	return week;
}

function isWeekOfSet(week: WeekPlan, setId: string | null): boolean {
	const set = READY_MADE_SETS.find((s) => s.id === setId);
	if (!set) return false;
	const original = createSetWeek(set);
	return DAYS_LIST.every(({ key }) =>
		(['breakfast', 'lunch', 'dinner', 'snack'] as const).every(
			(meal) => week[key][meal].join() === original[key][meal].join()
		)
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBooleanRecord(value: unknown): value is Record<string, boolean> {
	return isRecord(value) && Object.values(value).every((item) => typeof item === 'boolean');
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isNumberRecord(value: unknown): value is Record<string, number> {
	return (
		isRecord(value) &&
		Object.values(value).every(
			(item) => typeof item === 'number' && Number.isFinite(item) && item >= 1
		)
	);
}

/** Одиниці з каталогу страв → ключі перекладів. */
const UNIT_KEYS: Record<string, string> = {
	шт: 'unit.pcs',
	'уп.': 'unit.pack',
	'пуч.': 'unit.bunch',
	'бух.': 'unit.loaf',
	пачка: 'unit.packet',
	баночка: 'unit.jar',
	пляшка: 'unit.bottle',
	'набір (по 1 шт)': 'unit.each'
};

function formatScaledAmount(qty: number, unit: string, locale: AppLocale): string {
	if (unit === 'г' || unit === 'мл') {
		const [small, large] = unit === 'г' ? ['unit.g', 'unit.kg'] : ['unit.ml', 'unit.l'];
		if (qty >= 1000) {
			const rounded = Math.round(qty / 50) * 50;
			return t(large, locale, { n: Number((rounded / 1000).toFixed(2)) });
		}
		return t(small, locale, { n: Math.max(10, Math.round(qty / 10) * 10) });
	}

	const count = Math.max(1, Math.ceil(qty - 1e-9));
	const key = UNIT_KEYS[unit];
	return key ? tn(key, count, locale) : `${count} ${unit}`;
}

function calculatePlanCart(
	plan: WeekPlan | ReadyMadeSet['plan'],
	familySize: FamilySize,
	getDish: (id: string | null) => Dish | undefined,
	locale: AppLocale,
	overrides: Record<string, number> = {}
): ShoppingCartGrouped {
	const galyaMap = new Map<
		string,
		{
			product: NonNullable<Dish['galyaProduct']>;
			occurrences: number;
			totalServingsNeeded: number;
			packUnitsRaw: number;
			servingsPerPack: number;
			uniformServings: boolean;
			dishesNames: Set<string>;
		}
	>();

	const groceryMap = new Map<
		string,
		{
			name: string;
			category: string;
			scalable: boolean;
			totalQty: number;
			unit: string | null;
			fallbackAmounts: Set<string>;
			dishesNames: Set<string>;
		}
	>();

	for (const day of DAYS_LIST) {
		const dayPlan = plan[day.key];
		if (!dayPlan) continue;

		const slotDishes: string[] = [
			...normalizeSlotDishes(dayPlan.breakfast),
			...normalizeSlotDishes(dayPlan.lunch),
			...normalizeSlotDishes(dayPlan.dinner),
			...normalizeSlotDishes('snack' in dayPlan ? dayPlan.snack : null)
		];

		const mealDishes = slotDishes
			.map((id) => getDish(id))
			.filter((d): d is Dish => d !== undefined);

		const addGalyaProduct = (
			prod: NonNullable<Dish['galyaProduct']>,
			packServings: number,
			dishName: string
		) => {
			const effServings = packServings > 0 ? packServings : 1;
			const portionScale = familySize / effServings;
			const existing = galyaMap.get(prod.name);
			if (existing) {
				existing.occurrences += 1;
				existing.totalServingsNeeded += familySize;
				existing.packUnitsRaw += portionScale;
				if (existing.servingsPerPack !== effServings) {
					existing.uniformServings = false;
				}
				existing.dishesNames.add(dishName);
			} else {
				galyaMap.set(prod.name, {
					product: prod,
					occurrences: 1,
					totalServingsNeeded: familySize,
					packUnitsRaw: portionScale,
					servingsPerPack: effServings,
					uniformServings: true,
					dishesNames: new Set([dishName])
				});
			}
		};

		for (const dish of mealDishes) {
			const servingsPerPack = dish.servings > 0 ? dish.servings : 1;
			const portionScale = familySize / servingsPerPack;

			if (dish.isGalyaProduct && dish.galyaProduct) {
				addGalyaProduct(dish.galyaProduct, servingsPerPack, dish.name);
			}

			for (const extra of dish.extraGalyaProducts ?? []) {
				addGalyaProduct(extra.product, extra.servingsPerPack ?? servingsPerPack, dish.name);
			}

			for (const item of dish.groceryItems) {
				const normName = item.name.trim();
				const existing = groceryMap.get(normName);
				const isScalable = Boolean(item.scalable && item.baseQty !== undefined && item.unit);

				if (existing) {
					if (isScalable && existing.scalable && existing.unit === item.unit) {
						existing.totalQty += (item.baseQty ?? 0) * portionScale;
					} else {
						existing.fallbackAmounts.add(item.amount);
					}
					existing.dishesNames.add(dish.name);
				} else {
					groceryMap.set(normName, {
						name: normName,
						category: item.category,
						scalable: isScalable,
						totalQty: isScalable ? (item.baseQty ?? 0) * portionScale : 0,
						unit: isScalable ? (item.unit ?? null) : null,
						fallbackAmounts: new Set(isScalable ? [] : [item.amount]),
						dishesNames: new Set([dish.name])
					});
				}
			}
		}
	}

	let totalEstimatedGalyaPrice = 0;
	let totalGalyaUnits = 0;
	let totalRecommendedGalyaUnits = 0;
	let hasManualOverrides = false;

	const galyaItems = Array.from(galyaMap.values()).map((item) => {
		const rawPacks = item.uniformServings
			? item.totalServingsNeeded / item.servingsPerPack
			: item.packUnitsRaw;
		const recommendedCount = Math.max(1, Math.ceil(rawPacks - 1e-9));
		const overrideVal = overrides[item.product.name];
		const isOverridden =
			typeof overrideVal === 'number' &&
			Number.isFinite(overrideVal) &&
			overrideVal >= 1 &&
			Math.floor(overrideVal) !== recommendedCount;
		const count = isOverridden ? Math.floor(overrideVal) : recommendedCount;
		const totalPrice = count * item.product.priceUah;

		totalEstimatedGalyaPrice += totalPrice;
		totalGalyaUnits += count;
		totalRecommendedGalyaUnits += recommendedCount;
		if (isOverridden) hasManualOverrides = true;

		return {
			product: item.product,
			recommendedCount,
			count,
			isOverridden,
			servingsPerPack: item.servingsPerPack,
			totalServingsNeeded: item.totalServingsNeeded,
			occurrences: item.occurrences,
			totalPrice,
			dishesNames: Array.from(item.dishesNames)
		};
	});

	const groceryItems = Array.from(groceryMap.values()).map((item) => {
		const amountLabel =
			item.scalable && item.unit
				? formatScaledAmount(item.totalQty, item.unit, locale)
				: Array.from(item.fallbackAmounts).join(', ');
		return {
			name: item.name,
			amountLabel,
			quantity: item.scalable ? item.totalQty : item.dishesNames.size,
			category: item.category,
			dishesNames: Array.from(item.dishesNames),
			scalable: item.scalable
		};
	});

	return {
		galyaItems,
		groceryItems,
		familySize,
		totalEstimatedGalyaPrice,
		totalGalyaUnits,
		totalRecommendedGalyaUnits,
		totalGroceryUnits: groceryItems.length,
		hasManualOverrides
	};
}

/** Скільки чого треба купити: ключі ті самі, що у відміток кошика. */
function neededAmounts(cart: ShoppingCartGrouped): Map<string, number> {
	return new Map([
		...cart.galyaItems.map((item) => [`galya_${item.product.name}`, item.count] as const),
		...cart.groceryItems.map((item) => [`grocery_${item.name}`, item.quantity] as const)
	]);
}

/** Час, за який можна передумати: коротке повідомлення про заміну людина не встигає й прочитати. */
const UNDO_MS = 10_000;

class PlannerStore {
	week = $state<WeekPlan>(createEmptyWeek());
	familySize = $state<FamilySize>(2);
	packOverrides = $state<Record<string, number>>({});
	activeTab = $state<ActiveTab>('inspire');
	selectedDay = $state<DayKey>('monday');
	activeModal = $state<{ day: DayKey; meal: MealKey; replaceIndex?: number } | null>(null);
	previewSetId = $state<string | null>(null);
	selectedSetId = $state<string | null>(null);
	activeSetId = $state<string | null>(null);
	checkedItems = $state<Record<string, boolean>>({});
	favorites = $state<string[]>([]);
	locale = $state<AppLocale>('uk');
	isLocationsOpen = $state<boolean>(false);
	isDayPresetOpen = $state<boolean>(false);
	isWeekPresetOpen = $state<boolean>(false);
	toastMessage = $state<string | null>(null);
	toastUndo = $state<(() => void) | null>(null);

	private toastTimer: ReturnType<typeof setTimeout> | null = null;

	constructor() {
		if (typeof window !== 'undefined') {
			this.loadFromStorage();
		}
	}

	loadFromStorage() {
		const savedWeek = storage.getJSON(STORAGE_KEY_WEEK, isRecord);
		const week = createEmptyWeek();
		// Страви, якої вже немає в каталозі, не видно ні в плані, ні в кошику — тож і лічити її не можна.
		const knownDishes = (slot: unknown) => normalizeSlotDishes(slot).filter(isKnownDish);
		if (savedWeek) {
			for (const day of DAYS_LIST) {
				const savedDay = savedWeek[day.key];
				if (isRecord(savedDay)) {
					week[day.key] = {
						breakfast: knownDishes(savedDay.breakfast),
						lunch: knownDishes(savedDay.lunch),
						dinner: knownDishes(savedDay.dinner),
						snack: knownDishes(savedDay.snack)
					};
				}
			}
		}
		this.week = week;

		const savedSetId = storage.get(STORAGE_KEY_SET);
		this.activeSetId = isWeekOfSet(week, savedSetId) ? savedSetId : null;

		const savedChecked = storage.getJSON(STORAGE_KEY_CHECKED, isBooleanRecord);
		if (savedChecked) this.checkedItems = savedChecked;

		const savedFavorites = storage.getJSON(STORAGE_KEY_FAVORITES, isStringArray);
		if (savedFavorites) this.favorites = savedFavorites.filter(isKnownDish);

		const savedLocale = storage.get(STORAGE_KEY_LOCALE);
		if (savedLocale === 'uk' || savedLocale === 'en') this.locale = savedLocale;

		const savedFamily = Number(storage.get(STORAGE_KEY_FAMILY));
		if (
			savedFamily === 1 ||
			savedFamily === 2 ||
			savedFamily === 3 ||
			savedFamily === 4 ||
			savedFamily === 5
		) {
			this.familySize = savedFamily;
		}

		const savedOverrides = storage.getJSON(STORAGE_KEY_OVERRIDES, isNumberRecord);
		if (savedOverrides) {
			this.packOverrides = Object.fromEntries(
				Object.entries(savedOverrides).map(([key, value]) => [key, Math.floor(value)])
			);
		}
	}

	saveToStorage() {
		storage.setJSON(STORAGE_KEY_WEEK, this.week);
		if (this.activeSetId) storage.set(STORAGE_KEY_SET, this.activeSetId);
		else storage.remove(STORAGE_KEY_SET);
		storage.setJSON(STORAGE_KEY_CHECKED, this.checkedItems);
		storage.setJSON(STORAGE_KEY_FAVORITES, this.favorites);
		storage.set(STORAGE_KEY_LOCALE, this.locale);
		storage.set(STORAGE_KEY_FAMILY, String(this.familySize));
		if (Object.keys(this.packOverrides).length > 0) {
			storage.setJSON(STORAGE_KEY_OVERRIDES, this.packOverrides);
		} else {
			storage.remove(STORAGE_KEY_OVERRIDES);
		}
	}

	toggleFavorite(dishId: string) {
		if (this.favorites.includes(dishId)) {
			this.favorites = this.favorites.filter((id) => id !== dishId);
		} else {
			this.favorites = [dishId, ...this.favorites];
		}
		this.saveToStorage();
	}

	isFavorite(dishId: string): boolean {
		return this.favorites.includes(dishId);
	}

	setLocale(locale: AppLocale) {
		this.locale = locale;
		this.saveToStorage();
	}

	showToast(message: string, undo: (() => void) | null = null) {
		this.toastMessage = message;
		this.toastUndo = undo;
		if (this.toastTimer) clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(
			() => {
				this.toastMessage = null;
				this.toastUndo = null;
			},
			undo ? UNDO_MS : 3000
		);
	}

	/** Стан плану до заміни — і як до нього повернутися. Порожнього повертати нема чого. */
	private undoReplacing(hadDishes: boolean): (() => void) | null {
		if (!hadDishes) return null;
		const before = $state.snapshot({
			week: this.week,
			activeSetId: this.activeSetId,
			checkedItems: this.checkedItems,
			packOverrides: this.packOverrides
		});
		return () => {
			this.week = before.week;
			this.activeSetId = before.activeSetId;
			this.checkedItems = before.checkedItems;
			this.packOverrides = before.packOverrides;
			this.saveToStorage();
			this.showToast(t('toast.restored', this.locale));
		};
	}

	/**
	 * Єдиний шлях для змін, від яких залежить кошик. Відмітка «куплено» лишається,
	 * поки товару треба не більше, ніж тоді: інакше людина прийде без нього.
	 */
	private changePlan(apply: () => void) {
		const before = neededAmounts(this.getCartGrouped());
		apply();
		if (this.activeSetId && !isWeekOfSet(this.week, this.activeSetId)) this.activeSetId = null;
		const after = neededAmounts(this.getCartGrouped());
		this.checkedItems = Object.fromEntries(
			Object.entries(this.checkedItems).filter(
				([key]) => (after.get(key) ?? Infinity) <= (before.get(key) ?? 0) + 1e-9
			)
		);
		this.saveToStorage();
	}

	getDish = (id: string | null): Dish | undefined => {
		if (!id) return undefined;
		return DISHES.find((d) => d.id === id);
	};

	setFamilySize(size: FamilySize) {
		if (this.familySize === size) return;
		this.changePlan(() => {
			this.familySize = size;
			// Clear stale manual overrides so recommendations refresh cleanly for the new family size
			this.packOverrides = {};
		});
	}

	setPackCount(productName: string, nextCount: number, recommendedCount: number) {
		const clamped = Math.max(1, Math.floor(nextCount));
		const nextOverrides = { ...this.packOverrides };
		if (clamped === recommendedCount) {
			delete nextOverrides[productName];
		} else {
			nextOverrides[productName] = clamped;
		}
		this.changePlan(() => {
			this.packOverrides = nextOverrides;
		});
	}

	resetPackOverrides() {
		this.changePlan(() => {
			this.packOverrides = {};
		});
		this.showToast(t('toast.packsReset', this.locale));
	}

	getDishPackHint(dish: Dish, size: FamilySize = this.familySize): string {
		const servings = dish.servings > 0 ? dish.servings : 1;
		if (size === 1 && servings > 1) {
			if (Number.isInteger(servings)) {
				return tn('hint.packForMeals', servings, this.locale);
			}
			return t('hint.packEnough', this.locale);
		}
		if (size < servings) {
			return t('hint.packEnough', this.locale);
		}
		const ratio = size / servings;
		const nearestInt = Math.round(ratio);
		if (Math.abs(ratio - nearestInt) < 1e-6) {
			return t('hint.packsPerMeal', this.locale, { n: nearestInt });
		}
		const approx = Number(ratio.toFixed(1));
		return t('hint.packsPerMeal', this.locale, { n: `~${approx}` });
	}

	private clearOverridesForProducts(dishes: (Dish | undefined)[]) {
		const affectedNames = dishes
			.flatMap((d) => [
				d?.galyaProduct?.name,
				...(d?.extraGalyaProducts?.map((e) => e.product.name) ?? [])
			])
			.filter((name): name is string => Boolean(name));

		if (affectedNames.length > 0) {
			const nextOverrides = { ...this.packOverrides };
			for (const name of affectedNames) {
				delete nextOverrides[name];
			}
			this.packOverrides = nextOverrides;
		}
	}

	addDish(day: DayKey, meal: MealKey, dishId: string) {
		const nextDish = this.getDish(dishId);
		if (!nextDish) return;
		this.changePlan(() => {
			this.clearOverridesForProducts([nextDish]);
			this.week[day][meal] = [...this.week[day][meal], dishId];
		});
		this.showToast(t('toast.added', this.locale, { name: nextDish.name }));
	}

	removeDishAt(day: DayKey, meal: MealKey, index: number) {
		const current = this.week[day][meal];
		if (index < 0 || index >= current.length) return;
		const removedDish = this.getDish(current[index]);
		this.changePlan(() => {
			this.clearOverridesForProducts([removedDish]);
			this.week[day][meal] = current.filter((_, idx) => idx !== index);
		});
		if (removedDish) {
			this.showToast(t('toast.removed', this.locale, { name: removedDish.name }));
		}
	}

	replaceDishAt(day: DayKey, meal: MealKey, index: number, newDishId: string) {
		const current = this.week[day][meal];
		if (index < 0 || index >= current.length) return;
		const oldDish = this.getDish(current[index]);
		const newDish = this.getDish(newDishId);
		if (!newDish) return;
		const updated = [...current];
		updated[index] = newDishId;
		this.changePlan(() => {
			this.clearOverridesForProducts([oldDish, newDish]);
			this.week[day][meal] = updated;
		});
		this.showToast(t('toast.replaced', this.locale, { name: newDish.name }));
	}

	setDish(day: DayKey, meal: MealKey, dishId: string | null) {
		if (dishId === null) {
			const oldDishes = this.week[day][meal].map((id) => this.getDish(id));
			this.changePlan(() => {
				this.clearOverridesForProducts(oldDishes);
				this.week[day][meal] = [];
			});
			return;
		}

		// Backward compatibility: if empty, set single, otherwise append
		if (this.week[day][meal].length === 0) {
			this.addDish(day, meal, dishId);
		} else {
			this.addDish(day, meal, dishId);
		}
	}

	loadSet(setId: string, showNotification = true, message?: string) {
		const targetSet = READY_MADE_SETS.find((s) => s.id === setId);
		if (!targetSet) return;

		const undo = this.undoReplacing(this.totalDishesCount > 0);
		this.week = createSetWeek(targetSet);
		this.activeSetId = setId;
		this.checkedItems = {};
		this.packOverrides = {};
		this.saveToStorage();

		if (showNotification) {
			this.showToast(
				message ??
					t('toast.setLoaded', this.locale, {
						name: targetSet.title,
						family: getFamilySizeLabel(this.familySize, this.locale)
					}),
				undo
			);
		}
	}

	loadDayPreset(day: DayKey, presetId: 'classic' | 'express' | 'light' = 'classic') {
		const presets = {
			classic: {
				breakfast: 'syrnyky-vanilla',
				lunch: 'borscht-ukrainian',
				dinner: 'kotlety-kyiv',
				snack: 'mlyntsi-cherry'
			},
			express: {
				breakfast: 'khachapuri-adjarian',
				lunch: 'soup-pea-smoked',
				dinner: 'pelmeni-classic',
				snack: 'chebureki-crimean'
			},
			light: {
				breakfast: 'varenyky-sweet-cottage-cheese',
				lunch: 'soup-rabbit-meatballs',
				dinner: 'varenyky-potato-mushrooms',
				snack: 'mlyntsi-chicken-mushrooms'
			}
		};

		const chosen = presets[presetId] ?? presets.classic;
		const undo = this.undoReplacing(this.getDayDishesCount(day) > 0);
		const replaced = Object.values(this.week[day]).flat();
		const added = Object.values(chosen);
		this.changePlan(() => {
			this.clearOverridesForProducts([...replaced, ...added].map((id) => this.getDish(id)));
			this.week[day] = {
				breakfast: [chosen.breakfast],
				lunch: [chosen.lunch],
				dinner: [chosen.dinner],
				snack: [chosen.snack]
			};
		});
		this.showToast(t('toast.daySetLoaded', this.locale), undo);
	}

	clearWeek() {
		const undo = this.undoReplacing(this.totalDishesCount > 0);
		this.week = createEmptyWeek();
		this.activeSetId = null;
		this.checkedItems = {};
		this.packOverrides = {};
		this.saveToStorage();
		this.showToast(t('toast.weekCleared', this.locale), undo);
	}

	toggleChecked(itemKey: string) {
		this.checkedItems[itemKey] = !this.checkedItems[itemKey];
		this.saveToStorage();
	}

	// Statistics
	get totalDishesCount(): number {
		let count = 0;
		for (const day of DAYS_LIST) {
			count += this.week[day.key].breakfast.length;
			count += this.week[day.key].lunch.length;
			count += this.week[day.key].dinner.length;
			count += this.week[day.key].snack.length;
		}
		return count;
	}

	getDayDishesCount(day: DayKey): number {
		return (
			this.week[day].breakfast.length +
			this.week[day].lunch.length +
			this.week[day].dinner.length +
			this.week[day].snack.length
		);
	}

	getSetSummary(set: ReadyMadeSet, size: FamilySize = this.familySize): ShoppingCartGrouped {
		return calculatePlanCart(set.plan, size, this.getDish, this.locale);
	}

	// Cart Calculation
	getCartGrouped(): ShoppingCartGrouped {
		return calculatePlanCart(
			this.week,
			this.familySize,
			this.getDish,
			this.locale,
			this.packOverrides
		);
	}

	generateTelegramText(): string {
		const cart = this.getCartGrouped();
		const { locale } = this;
		const dateStr = new Date().toLocaleDateString(locale === 'en' ? 'en-GB' : 'uk-UA', {
			day: 'numeric',
			month: 'long'
		});
		const family = getFamilySizeLabel(cart.familySize, locale);
		const packs = (n: number) => t('unit.pack', locale, { n });

		let text = `*${t('list.title', locale)}* (${dateStr})\n`;
		text += `${t('list.planner', locale, { family })}\n\n`;

		text += `*${t('list.galyaHeading', locale)}* (${packs(cart.totalGalyaUnits)}, ~${cart.totalEstimatedGalyaPrice} ₴):\n`;
		if (cart.galyaItems.length === 0) {
			text += `_(${t('list.galyaEmpty', locale)})_\n`;
		} else {
			cart.galyaItems.forEach((item, idx) => {
				text += `${idx + 1}. [ ] *${item.product.name}* — ${packs(item.count)} (${item.product.weightText}) ~ ${item.totalPrice} ₴\n`;
			});
		}

		text += `\n*${t('list.groceryHeading', locale)}* (${cart.totalGroceryUnits} ${t('common.items', locale)}):\n`;
		if (cart.groceryItems.length === 0) {
			text += `_(${t('list.groceryEmpty', locale)})_\n`;
		} else {
			for (const cat of GROCERY_CATEGORIES) {
				const itemsInCat = cart.groceryItems.filter((i) => i.category === cat);
				if (itemsInCat.length > 0) {
					text += `\n*${t(`grocery.${cat}`, locale)}*:\n`;
					itemsInCat.forEach((item) => {
						text += `  • [ ] ${item.name} (${item.amountLabel})\n`;
					});
				}
			}
		}

		text += `\n_${t('list.wish', locale)}_`;
		return text;
	}
}

export const planner = new PlannerStore();
