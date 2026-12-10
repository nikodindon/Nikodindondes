<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>Nikodindondes</h1>
<p>
	Actualités et radio générées, publiques et multi-utilisateurs. Ce socle est en construction :
	l'authentification, la base de données et l'infrastructure sont en place, les flux RSS, le LLM, la
	radio et les illustrations arrivent ensuite.
</p>

{#if data.user}
	<p>Connecté en tant que <strong>{data.user.name}</strong> ({data.user.email}).</p>
{:else}
	<p>Vous n'êtes pas connecté. L'inscription et la connexion arrivent avec l'interface.</p>
{/if}
