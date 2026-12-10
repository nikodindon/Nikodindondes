import { describe, expect, it } from 'vitest';
import { parseLocale, parseTheme } from './profile';

describe('parseLocale', () => {
	it('accepts fr, en and ja', () => {
		expect(parseLocale('fr')).toBe('fr');
		expect(parseLocale('en')).toBe('en');
		expect(parseLocale('ja')).toBe('ja');
	});

	it('falls back to fr for unknown or missing values', () => {
		expect(parseLocale('de')).toBe('fr');
		expect(parseLocale(null)).toBe('fr');
		expect(parseLocale(undefined)).toBe('fr');
	});
});

describe('parseTheme', () => {
	it('accepts light, dark and system', () => {
		expect(parseTheme('light')).toBe('light');
		expect(parseTheme('dark')).toBe('dark');
		expect(parseTheme('system')).toBe('system');
	});

	it('falls back to system for unknown or missing values', () => {
		expect(parseTheme('pink')).toBe('system');
		expect(parseTheme(null)).toBe('system');
	});
});
