/** Catégories d'actualités de Nikodindondes (22, issues de `config/feeds.yaml`). */

export interface CategoryInfo {
	/** Identifiant de la catégorie (clé du YAML). */
	id: string;
	/** Libellé affiché, en français. */
	label: string;
	/** Couleur de la pastille (fond clair, texte sombre en clair / clair en sombre). */
	color: string;
	/** Couleur du texte sur la pastille en thème sombre. */
	colorDark: string;
}

export const CATEGORIES: CategoryInfo[] = [
	{ id: 'france', label: 'France', color: '#dbeafe', colorDark: '#1e3a5f' },
	{ id: 'monde', label: 'Monde', color: '#e0e7ff', colorDark: '#2e2a6b' },
	{ id: 'geopolitique', label: 'Géopolitique', color: '#ede9fe', colorDark: '#3b2d6b' },
	{ id: 'europe', label: 'Europe', color: '#fef3c7', colorDark: '#5b430a' },
	{ id: 'economie', label: 'Économie', color: '#d1fae5', colorDark: '#0f3d2e' },
	{ id: 'tech', label: 'Tech', color: '#cffafe', colorDark: '#0e3a45' },
	{ id: 'science', label: 'Sciences', color: '#ccfbf1', colorDark: '#0d3b33' },
	{ id: 'sante', label: 'Santé', color: '#fce7f3', colorDark: '#5b1a3a' },
	{ id: 'environnement', label: 'Environnement', color: '#dcfce7', colorDark: '#14532d' },
	{ id: 'culture', label: 'Culture', color: '#fae8ff', colorDark: '#4a1d5e' },
	{ id: 'societe', label: 'Société', color: '#ffedd5', colorDark: '#5b2d0e' },
	{ id: 'sciences_humaines', label: 'Sciences humaines', color: '#e7e5e4', colorDark: '#3f3a36' },
	{ id: 'sport', label: 'Sport', color: '#fee2e2', colorDark: '#5b1a1a' },
	{ id: 'gaming', label: 'Gaming', color: '#ddd6fe', colorDark: '#2e1a5e' },
	{ id: 'auto', label: 'Auto', color: '#d9f99d', colorDark: '#2d3d0a' },
	{ id: 'crypto', label: 'Crypto', color: '#fde68a', colorDark: '#4a3405' },
	{ id: 'afrique', label: 'Afrique', color: '#fed7aa', colorDark: '#5b2d0e' },
	{ id: 'amerique_latine', label: 'Amérique latine', color: '#fbcfe8', colorDark: '#5b1a3a' },
	{ id: 'asie', label: 'Asie', color: '#fecaca', colorDark: '#5b1a1a' },
	{ id: 'eurasie', label: 'Eurasie', color: '#c7d2fe', colorDark: '#1e2a5e' },
	{ id: 'monde_arabe', label: 'Monde arabe', color: '#fde68a', colorDark: '#4a3405' },
	{ id: 'regions', label: 'Régions', color: '#bbf7d0', colorDark: '#14532d' }
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

/** Libellé d'une catégorie, ou l'identifiant brut si inconnue. */
export function categoryLabel(id: string): string {
	return BY_ID.get(id)?.label ?? id;
}

/** Couleurs d'une catégorie, ou un gris neutre si inconnue. */
export function categoryColors(id: string): { color: string; colorDark: string } {
	const found = BY_ID.get(id);
	return found
		? { color: found.color, colorDark: found.colorDark }
		: { color: '#e5e7eb', colorDark: '#374151' };
}
