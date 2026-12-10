<script lang="ts">
	import type { PageProps } from './$types';
	import { EDITION_META, formatEditionDate } from '#lib/editions.js';
	import { resolve } from '$app/paths';

	let { data }: PageProps = $props();

	const byDate = $derived(
		data.editions.reduce<Record<string, typeof data.editions>>((acc, edition) => {
			(acc[edition.date] ??= []).push(edition);
			return acc;
		}, {})
	);
	const dates = $derived(Object.keys(byDate).sort().reverse());
</script>

<h1>Toutes les éditions</h1>
<p>Matin, midi, soir et global de la journée, en français et en anglais.</p>

{#if data.editions.length === 0}
	<div class="empty-state">
		<p><strong>Aucune édition publiée pour le moment.</strong></p>
		<p>La première édition apparaîtra ici dès sa génération par le worker.</p>
	</div>
{:else}
	{#each dates as date (date)}
		<h2 class="section-title">{formatEditionDate(date)}</h2>
		<div class="edition-grid">
			{#each byDate[date] as edition (edition.id)}
				{@const meta = EDITION_META[edition.type]}
				<a
					class="edition-card"
					style="--edition-accent: {meta.accent}"
					href={edition.language === 'en'
						? resolve('/editions/[type]/[date]?lang=en', {
								type: edition.type,
								date: edition.date
							})
						: resolve('/editions/[type]/[date]?lang=fr', {
								type: edition.type,
								date: edition.date
							})}
				>
					<span class="edition-time">
						{meta.hour}h — {meta.label} · {edition.language.toUpperCase()}
					</span>
					<h3>{edition.title}</h3>
				</a>
			{/each}
		</div>
	{/each}
{/if}
