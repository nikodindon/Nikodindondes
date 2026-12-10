<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';

	let { data, form }: PageProps = $props();
</script>

<div class="form-card" style="max-width: 620px">
	<h1>Mon compte</h1>
	<p>
		Connecté en tant que <strong>{data.user.name}</strong> ({data.user.email}).
	</p>

	<form method="POST" use:enhance>
		<label for="locale">Langue de l'interface</label>
		<select id="locale" name="locale">
			<option value="fr" selected={data.profile.locale === 'fr'}>Français</option>
			<option value="en" selected={data.profile.locale === 'en'}>English</option>
			<option value="ja" selected={data.profile.locale === 'ja'}>日本語</option>
		</select>

		<label for="theme">Thème</label>
		<select id="theme" name="theme">
			<option value="system" selected={data.profile.theme === 'system'}>Système</option>
			<option value="light" selected={data.profile.theme === 'light'}>Clair</option>
			<option value="dark" selected={data.profile.theme === 'dark'}>Sombre</option>
		</select>

		<fieldset style="border: none; padding: 0; margin-top: 1rem">
			<legend style="font-weight: 700">Catégories masquées sur l'accueil</legend>
			<div class="checkbox-grid">
				{#each data.categories as category (category.id)}
					<label>
						<input
							type="checkbox"
							name="hiddenCategories"
							value={category.id}
							checked={data.profile.hiddenCategories.includes(category.id)}
						/>
						{category.label}
					</label>
				{/each}
			</div>
		</fieldset>

		<button class="primary" type="submit" style="margin-top: 1.2rem; width: 100%">
			Enregistrer mes préférences
		</button>
	</form>

	{#if form?.success}
		<p style="color: #15803d; font-weight: 700">Préférences enregistrées.</p>
	{/if}
	{#if form?.message}
		<p class="form-error">{form.message}</p>
	{/if}

	<p style="margin-top: 1.5rem">
		La radio arrive bientôt. Pour l'instant, les éditions et les résumés sont générés par le LLM
		local.
	</p>
</div>
