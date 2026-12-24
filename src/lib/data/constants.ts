import type { AppLocale, DayInfo, MealInfo, FamilySize } from '#lib/types';
import { tn } from '#lib/i18n/translations';

export const FAMILY_SIZE_OPTIONS: Array<{ value: FamilySize; shortLabel: string }> = [
	{ value: 1, shortLabel: '1' },
	{ value: 2, shortLabel: '2' },
	{ value: 3, shortLabel: '3' },
	{ value: 4, shortLabel: '4' },
	{ value: 5, shortLabel: '5+' }
];

export function getFamilySizeLabel(size: FamilySize, locale: AppLocale = 'uk'): string {
	const n = FAMILY_SIZE_OPTIONS.find((opt) => opt.value === size)?.shortLabel ?? size;
	return tn('count.people', size, locale, { n });
}

export const DAYS_LIST: DayInfo[] = [
	{ key: 'monday', shortName: 'Пн', fullName: 'Понеділок', accentEmoji: '' },
	{ key: 'tuesday', shortName: 'Вт', fullName: 'Вівторок', accentEmoji: '' },
	{ key: 'wednesday', shortName: 'Ср', fullName: 'Середа', accentEmoji: '' },
	{ key: 'thursday', shortName: 'Чт', fullName: 'Четвер', accentEmoji: '' },
	{ key: 'friday', shortName: 'Пт', fullName: 'Пʼятниця', accentEmoji: '' },
	{ key: 'saturday', shortName: 'Сб', fullName: 'Субота', accentEmoji: '' },
	{ key: 'sunday', shortName: 'Нд', fullName: 'Неділя', accentEmoji: '' }
];

export const MEALS_LIST: MealInfo[] = [
	{
		key: 'breakfast',
		label: 'Сніданок',
		icon: 'sun',
		suggestedTime: '08:00 - 10:00',
		description: 'Заряд енергії: сирнички, млинчики, гаряча випічка'
	},
	{
		key: 'lunch',
		label: 'Обід',
		icon: 'soup',
		suggestedTime: '13:00 - 15:00',
		description: 'Ситна основа дня: наваристий борщ, солянка або крем-суп'
	},
	{
		key: 'dinner',
		label: 'Вечеря',
		icon: 'utensils',
		suggestedTime: '18:30 - 20:30',
		description: 'Затишна сімейна вечеря без втоми та гори брудного посуду'
	},
	{
		key: 'snack',
		label: 'Перекус',
		icon: 'cookie',
		suggestedTime: '16:00 - 17:30',
		description: 'Смачний перекус: млинчики, десерти або легкі страви'
	}
];

/** Порядок відділів у списку покупок; назви — у перекладах, `grocery.*`. */
export const GROCERY_CATEGORIES = [
	'dairy',
	'produce',
	'bakery',
	'grocery',
	'sauces',
	'other'
] as const;
