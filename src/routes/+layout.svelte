<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { authClient } from '#lib/auth-client.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let theme = $state('light');

	onMount(() => {
		theme = document.documentElement.dataset.theme ?? 'light';
	});

	function toggleTheme() {
		const next = theme === 'dark' ? 'light' : 'dark';
		theme = next;
		document.documentElement.dataset.theme = next;
		try {
			localStorage.setItem('nikodindondes-theme', next);
		} catch {
			/* localStorage indisponible : le thème ne persiste pas. */
		}
	}

	async function signOut() {
		await authClient.signOut();
		await goto(resolve('/'));
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<header class="site-header">
	<div class="site-header-inner">
		<a class="brand" href={resolve('/')}>Nikodindondes</a>
		<nav class="site-nav" aria-label="Navigation principale">
			<a href={resolve('/')}>Accueil</a>
			<a href={resolve('/editions')}>Éditions</a>
		</nav>
		<span class="header-spacer"></span>
		{#if data.user}
			<span class="header-user">{data.user.name}</span>
			<a class="button" href={resolve('/profil')}>Mon compte</a>
			<button type="button" onclick={signOut}>Se déconnecter</button>
		{:else}
			<a class="button" href={resolve('/connexion')}>Se connecter</a>
			<a class="button primary" href={resolve('/inscription')}>S'inscrire</a>
		{/if}
		<button type="button" onclick={toggleTheme} aria-label="Changer de thème">
			{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
		</button>
	</div>
</header>

<main>
	{@render children()}
</main>

<footer class="site-footer">
	Nikodindondes — actualités et radio générées, en français et en anglais. La radio arrive bientôt.
</footer>
