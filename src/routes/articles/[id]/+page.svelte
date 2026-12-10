<script lang="ts">
	import type { PageProps } from './$types';
	import { categoryColors, categoryLabel } from '#lib/categories.js';
	import { resolve } from '$app/paths';

	let { data }: PageProps = $props();
	const article = $derived(data.article);
	const colors = $derived(categoryColors(article.category));

	function formatTime(value: Date | string | null): string {
		if (!value) return '';
		const date = value instanceof Date ? value : new Date(value);
		return new Intl.DateTimeFormat('fr-FR', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			timeZone: 'Europe/Paris'
		}).format(date);
	}
</script>

<p><a href={resolve('/')}>← Retour à l'accueil</a></p>

<div class="article-meta">
	<span class="pill" style="--pill-bg: {colors.color}; --pill-bg-dark: {colors.colorDark}">
		{categoryLabel(article.category)}
	</span>
	<span class="lang-badge">{article.language}</span>
	<span>{formatTime(article.publishedAt ?? article.fetchedAt)}</span>
</div>

<h1>{article.title}</h1>

{#if article.summary}
	<div class="article-body">
		<p>{article.summary}</p>
	</div>
{:else}
	<div class="empty-state">
		<p>Le résumé de cet article n'a pas encore été généré.</p>
	</div>
{/if}

<p>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- lien externe vers la source de l’article -->
	<a class="button primary" href={article.link} target="_blank" rel="noreferrer">
		Lire l'article original
	</a>
</p>
