import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('сповіщення', () => {
	it('центрується без transform, який перезаписує анімація появи', () => {
		const source = readFileSync('src/lib/components/Toast.svelte', 'utf8');
		const appCss = readFileSync('src/app.css', 'utf8');
		const wrapper = /\.toast-wrapper \{([^}]*)\}/.exec(source)?.[1] ?? '';

		expect(source).toContain('class="toast-wrapper animate-slide-up"');
		expect(appCss).toMatch(/@keyframes slideUp \{[^@]*transform:/);
		expect(wrapper).toMatch(/margin-inline: auto;/);
		expect(wrapper).not.toMatch(/^\s*transform:/m);
	});
});
