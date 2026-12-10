<script lang="ts">
	import { authClient } from '#lib/auth-client.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	let name = $state('');
	let email = $state('');
	let password = $state('');
	let errorMessage = $state('');
	let loading = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		errorMessage = '';
		const { error } = await authClient.signUp.email({ email, password, name });
		loading = false;
		if (error) {
			errorMessage = error.message ?? 'Inscription impossible. Réessayez.';
			return;
		}
		await goto(resolve('/profil'));
	}
</script>

<div class="form-card">
	<h1>Créer un compte</h1>
	<p>Un compte pour personnaliser vos langues, vos catégories et votre thème.</p>
	<form onsubmit={submit}>
		<label for="name">Nom</label>
		<input id="name" type="text" required autocomplete="name" bind:value={name} />
		<label for="email">Email</label>
		<input id="email" type="email" required autocomplete="email" bind:value={email} />
		<label for="password">Mot de passe</label>
		<input
			id="password"
			type="password"
			required
			minlength={8}
			autocomplete="new-password"
			bind:value={password}
		/>
		<button
			class="primary"
			type="submit"
			disabled={loading}
			style="margin-top: 1.2rem; width: 100%"
		>
			{loading ? 'Création…' : "S'inscrire"}
		</button>
	</form>
	{#if errorMessage}
		<p class="form-error">{errorMessage}</p>
	{/if}
	<p>Déjà un compte ? <a href={resolve('/connexion')}>Se connecter</a></p>
</div>
