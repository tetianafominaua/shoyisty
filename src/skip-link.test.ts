import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import ErrorPage from './routes/+error.svelte';
import Layout from './routes/+layout.svelte';
import Page from './routes/+page.svelte';

vi.mock('$app/state', () => ({ page: { status: 404, error: null } }));

const TARGET = /<main id="main-content"[^>]* tabindex="-1"/;

describe('посилання «Перейти до вмісту» (A11Y-SKIP-LINK)', () => {
	it('стоїть першим на сторінці', () => {
		const children = createRawSnippet(() => ({ render: () => '<button>вміст</button>' }));
		const { body } = render(Layout, { props: { children } });
		const first = /<(a|button|input)\b[^>]*>[^<]*/.exec(body)?.[0] ?? '';

		expect(first).toContain('href="#main-content"');
		expect(first).toContain('Перейти до вмісту');
		expect(body).toContain('<button>вміст</button>');
	});

	it('веде до вмісту і в застосунку, і на сторінці помилки', () => {
		expect(render(Page).body).toMatch(TARGET);
		expect(render(ErrorPage).body).toMatch(TARGET);
	});
});
