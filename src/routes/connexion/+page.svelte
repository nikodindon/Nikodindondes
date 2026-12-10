<script lang="ts">
	import { authClient } from '#lib/auth-client.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	let email = $state('');
	let password = $state('');
	let errorMessage = $state('');
	let loading = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		errorMessage = '';
		const { error } = await authClient.signIn.email({ email, password });
		loading = false;
		if (error) {
			errorMessage = error.message ?? 'Connexion impossible. Vérifiez vos identifiants.';
			return;
		}
		await goto(resolve('/'));
	}
</script>

<div class="form-card">
	<h1>Se connecter</h1>
	<p>Retrouvez vos éditions et vos préférences.</p>
	<form onsubmit={submit}>
		<label for="email">Email</label>
		<input id="email" type="email" required autocomplete="email" bind:value={email} />
		<label for="password">Mot de passe</label>
		<input
			id="password"
			type="password"
			required
			autocomplete="current-password"
			bind:value={password}
		/>
		<button
			class="primary"
			type="submit"
			disabled={loading}
			style="margin-top: 1.2rem; width: 100%"
		>
			{loading ? 'Connexion…' : 'Se connecter'}
		</button>
	</form>
	{#if errorMessage}
		<p class="form-error">{errorMessage}</p>
	{/if}
	<p>Pas encore de compte ? <a href={resolve('/inscription')}>S'inscrire</a></p>
</div>
