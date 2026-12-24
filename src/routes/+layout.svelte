<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';
	import ErrorFallback from '#lib/components/ErrorFallback.svelte';
	import JsonLd from '#lib/components/JsonLd.svelte';
	import { t } from '#lib/i18n/translations';
	import { planner } from '#lib/stores/planner.svelte';

	let { children }: { children: Snippet } = $props();

	const schema = {
		'@context': 'https://schema.org',
		'@type': 'WebApplication',
		name: 'Галя Балувана — Шпаргалка меню на кожен день',
		description:
			'Конструктор щотижневого меню з домашніх напівфабрикатів ручної ліпки «Галя Балувана» (Одеса та Південне).',
		applicationCategory: 'LifestyleApplication',
		operatingSystem: 'All',
		offers: {
			'@type': 'Offer',
			price: '0',
			priceCurrency: 'UAH'
		}
	};
</script>

<svelte:head>
	<title>Галя Балувана — Планувальник меню на тиждень</title>
</svelte:head>

<JsonLd {schema} />

<a class="skip-link" href="#main-content">{t('nav.skip', planner.locale)}</a>

<svelte:boundary>
	{@render children()}
	{#snippet failed(error, reset)}
		<ErrorFallback {error} {reset} />
	{/snippet}
</svelte:boundary>
