<script lang="ts">
	import type { PageProps } from './$types';
	import { EDITION_META, formatEditionDate } from '#lib/editions.js';
	import { categoryColors, categoryLabel } from '#lib/categories.js';
	import { renderMarkdown } from '#lib/markdown.js';
	import { resolve } from '$app/paths';

	let { data }: PageProps = $props();
	const meta = $derived(EDITION_META[data.edition.type]);
</script>

<p><a href={resolve('/editions')}>← Toutes les éditions</a></p>

<h1>{data.edition.title}</h1>
<p>
	<strong>{meta.label}</strong> · {formatEditionDate(data.edition.date)} · {meta.hour}h ·
	{data.edition.language === 'fr' ? 'Français' : 'English'}
</p>

<div class="edition-body">
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- le HTML vient de renderMarkdown, qui échappe tout HTML du contenu LLM -->
	{@html renderMarkdown(data.edition.content)}
</div>

{#if data.articles.length > 0}
	<h2 class="section-title">Sources de cette édition</h2>
	<div class="article-list">
		{#each data.articles as article (article.id)}
			{@const colors = categoryColors(article.category)}
			<article class="article-card">
				<div class="article-meta">
					<span class="pill" style="--pill-bg: {colors.color}; --pill-bg-dark: {colors.colorDark}">
						{categoryLabel(article.category)}
					</span>
					<span class="lang-badge">{article.language}</span>
				</div>
				<h3><a href={resolve('/articles/[id]', { id: article.id })}>{article.title}</a></h3>
				{#if article.summary}
					<p>{article.summary.slice(0, 200)}{article.summary.length > 200 ? '…' : ''}</p>
				{/if}
			</article>
		{/each}
	</div>
{/if}
