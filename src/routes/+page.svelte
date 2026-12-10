<script lang="ts">
	import type { PageProps } from './$types';
	import { EDITION_META, EDITION_TYPES, formatEditionDate, todayParis } from '#lib/editions.js';
	import { categoryColors, categoryLabel } from '#lib/categories.js';
	import { resolve } from '$app/paths';

	let { data }: PageProps = $props();

	const today = todayParis();
	const todayLabel = formatEditionDate(today);
	const hour = new Date().getHours();
	const greeting = hour < 12 ? 'Bonjour' : hour < 19 ? 'Bonjour' : 'Bonsoir';

	let search = $state('');
	let categoryFilter = $state('all');
	let langFilter = $state<'all' | 'fr' | 'en'>('all');

	const filteredArticles = $derived(
		data.articles.filter((article) => {
			if (categoryFilter !== 'all' && article.category !== categoryFilter) return false;
			if (langFilter !== 'all' && article.language !== langFilter) return false;
			if (search.trim()) {
				const needle = search.trim().toLowerCase();
				if (!article.title.toLowerCase().includes(needle)) return false;
			}
			return true;
		})
	);

	function editionFor(type: (typeof EDITION_TYPES)[number]) {
		return data.editions.find((e) => e.type === type && e.date === today && e.language === 'fr');
	}

	function formatTime(value: Date | string | null): string {
		if (!value) return '';
		const date = value instanceof Date ? value : new Date(value);
		return new Intl.DateTimeFormat('fr-FR', {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			timeZone: 'Europe/Paris'
		}).format(date);
	}
</script>

<section class="hero">
	<p class="hero-date">{todayLabel}</p>
	<h1>{greeting}, bienvenue sur Nikodindondes</h1>
	<p>
		Les actualités du monde entier, résumées par un LLM local, en français et en anglais — avec une
		édition le matin, à midi, le soir, et le global de la journée.
	</p>
</section>

<h2 class="section-title">Les éditions du jour</h2>
<div class="edition-grid">
	{#each EDITION_TYPES as type (type)}
		{@const meta = EDITION_META[type]}
		{@const edition = editionFor(type)}
		<a
			class="edition-card"
			style="--edition-accent: {meta.accent}"
			href={edition
				? resolve('/editions/[type]/[date]?lang=fr', { type, date: today })
				: resolve('/editions')}
		>
			<span class="edition-time">{meta.hour}h — {meta.label}</span>
			<h3>{edition ? edition.title : meta.label}</h3>
			<p>{edition ? meta.description : 'Pas encore publiée pour aujourd’hui.'}</p>
		</a>
	{/each}
</div>

<h2 class="section-title">Dernières actualités résumées</h2>

<div class="filters">
	<input
		type="search"
		placeholder="Rechercher un titre…"
		aria-label="Rechercher un titre"
		bind:value={search}
	/>
	<select bind:value={categoryFilter} aria-label="Filtrer par catégorie">
		<option value="all">Toutes les catégories</option>
		{#each data.categories as category (category.id)}
			<option value={category.id}>{category.label}</option>
		{/each}
	</select>
	<div class="lang-toggle" role="group" aria-label="Filtrer par langue">
		<button type="button" aria-pressed={langFilter === 'all'} onclick={() => (langFilter = 'all')}>
			Toutes
		</button>
		<button type="button" aria-pressed={langFilter === 'fr'} onclick={() => (langFilter = 'fr')}>
			FR
		</button>
		<button type="button" aria-pressed={langFilter === 'en'} onclick={() => (langFilter = 'en')}>
			EN
		</button>
	</div>
</div>

{#if data.articles.length === 0}
	<div class="empty-state">
		<p><strong>Aucune actualité résumée pour le moment.</strong></p>
		<p>
			L'ingestion et les résumés démarrent avec le premier run réel. En attendant, les éditions du
			jour apparaîtront ici dès leur génération.
		</p>
	</div>
{:else if filteredArticles.length === 0}
	<div class="empty-state">
		<p>Aucun article ne correspond à ces filtres.</p>
	</div>
{:else}
	<div class="article-list">
		{#each filteredArticles as article (article.id)}
			{@const colors = categoryColors(article.category)}
			<article class="article-card">
				<div class="article-meta">
					<span class="pill" style="--pill-bg: {colors.color}; --pill-bg-dark: {colors.colorDark}">
						{categoryLabel(article.category)}
					</span>
					<span class="lang-badge">{article.language}</span>
					<span>{formatTime(article.publishedAt ?? article.fetchedAt)}</span>
				</div>
				<h3><a href={resolve('/articles/[id]', { id: article.id })}>{article.title}</a></h3>
				{#if article.summary}
					<p>{article.summary.slice(0, 220)}{article.summary.length > 220 ? '…' : ''}</p>
				{/if}
			</article>
		{/each}
	</div>
{/if}
