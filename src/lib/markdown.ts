/**
 * Rendu markdown minimal et sûr, pour le contenu des éditions générées
 * par le LLM (titres, paragraphes, listes, gras, italique). Le HTML est
 * échappé avant tout : le contenu du LLM ne doit jamais pouvoir injecter
 * de balise. Seul le markdown simple décrit ci-dessous est interprété.
 */

export function escapeHtml(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function renderInline(text: string): string {
	// Le texte est déjà échappé : on ne remplace que les marqueurs.
	return escapeHtml(text)
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** Convertit un texte markdown simple en HTML sûr. */
export function renderMarkdown(markdown: string): string {
	const lines = markdown.split('\n');
	const html: string[] = [];
	let inList = false;

	const closeList = () => {
		if (inList) {
			html.push('</ul>');
			inList = false;
		}
	};

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line) {
			closeList();
			continue;
		}
		if (line.startsWith('### ')) {
			closeList();
			html.push(`<h3>${renderInline(line.slice(4).trim())}</h3>`);
		} else if (line.startsWith('## ')) {
			closeList();
			html.push(`<h2>${renderInline(line.slice(3).trim())}</h2>`);
		} else if (line.startsWith('# ')) {
			closeList();
			html.push(`<h2>${renderInline(line.slice(2).trim())}</h2>`);
		} else if (line.startsWith('- ') || line.startsWith('* ')) {
			if (!inList) {
				html.push('<ul>');
				inList = true;
			}
			html.push(`<li>${renderInline(line.slice(2).trim())}</li>`);
		} else {
			closeList();
			html.push(`<p>${renderInline(line)}</p>`);
		}
	}
	closeList();
	return html.join('\n');
}
