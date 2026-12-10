/** Locales d'interface et de contenu supportées par Nikodindondes. */
export const SUPPORTED_LOCALES = ['fr', 'en', 'ja'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Thèmes d'interface supportés. */
export const SUPPORTED_THEMES = ['light', 'dark', 'system'] as const;
export type SupportedTheme = (typeof SUPPORTED_THEMES)[number];

export function isSupportedLocale(value: string): value is SupportedLocale {
	return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function isSupportedTheme(value: string): value is SupportedTheme {
	return (SUPPORTED_THEMES as readonly string[]).includes(value);
}

/** Normalise une langue demandée : retombe sur `fr` si inconnue. */
export function parseLocale(value: string | null | undefined): SupportedLocale {
	return value && isSupportedLocale(value) ? value : 'fr';
}

/** Normalise un thème demandé : retombe sur `system` si inconnu. */
export function parseTheme(value: string | null | undefined): SupportedTheme {
	return value && isSupportedTheme(value) ? value : 'system';
}
