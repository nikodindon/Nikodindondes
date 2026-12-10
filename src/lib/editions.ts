/** Types d'éditions quotidiennes de Nikodindondes (heures Europe/Paris, config). */

export const EDITION_TYPES = ['morning', 'noon', 'evening', 'daily'] as const;
export type EditionType = (typeof EDITION_TYPES)[number];

export interface EditionMeta {
	type: EditionType;
	/** Libellé affiché. */
	label: string;
	/** Heure de parution (Europe/Paris). */
	hour: number;
	/** Couleur d'accent de la carte. */
	accent: string;
	/** Couleur d'accent en thème sombre. */
	accentDark: string;
	/** Description courte. */
	description: string;
}

export const EDITION_META: Record<EditionType, EditionMeta> = {
	morning: {
		type: 'morning',
		label: 'Édition du matin',
		hour: 7,
		accent: '#f59e0b',
		accentDark: '#fbbf24',
		description: 'Les infos de la nuit et du petit matin, pour bien commencer la journée.'
	},
	noon: {
		type: 'noon',
		label: 'Édition de midi',
		hour: 12,
		accent: '#0ea5e9',
		accentDark: '#38bdf8',
		description: 'Le point de la mi-journée, les actus fraîches de la matinée.'
	},
	evening: {
		type: 'evening',
		label: 'Édition du soir',
		hour: 19,
		accent: '#8b5cf6',
		accentDark: '#a78bfa',
		description: 'Le bilan de la journée, à lire tranquillement le soir.'
	},
	daily: {
		type: 'daily',
		label: 'Le global de la journée',
		hour: 23,
		accent: '#ec4899',
		accentDark: '#f472b6',
		description: 'La synthèse complète du jour, toutes éditions confondues.'
	}
};

export function isEditionType(value: string): value is EditionType {
	return (EDITION_TYPES as readonly string[]).includes(value);
}

/** Normalise un type d'édition demandé : retombe sur `morning` si inconnu. */
export function parseEditionType(value: string | null | undefined): EditionType {
	return value && isEditionType(value) ? value : 'morning';
}

/** Date du jour en Europe/Paris, au format `YYYY-MM-DD`. */
export function todayParis(now: Date = new Date()): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Paris',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

/** Libellé lisible d'une date `YYYY-MM-DD`, en français. */
export function formatEditionDate(date: string): string {
	const parsed = new Date(`${date}T12:00:00Z`);
	if (Number.isNaN(parsed.getTime())) return date;
	return new Intl.DateTimeFormat('fr-FR', {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'Europe/Paris'
	}).format(parsed);
}
