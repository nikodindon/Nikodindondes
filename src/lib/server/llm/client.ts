/**
 * Client LLM OpenAI-compatible pour llama.cpp (Ornith 1.5 35B MoE).
 *
 * llama.cpp expose `/v1/chat/completions` sans clé d'API : le client
 * n'envoie donc pas d'en-tête `Authorization`. Une seule requête à la
 * fois côté serveur (`-np 1`) : le worker résume les articles un par un,
 * il n'y a pas de parallélisme à gérer ici.
 */

export type LlmFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Un article à résumer (titre + extrait, langue de l'article). */
export interface ArticleToSummarize {
	title: string;
	contentSnippet: string | null;
	language: 'fr' | 'en';
}

/** Message d'une conversation chat (format OpenAI). */
export interface ChatMessage {
	role: 'system' | 'user';
	content: string;
}

/** Client chat minimal, injectable pour les tests (LLM mocké). */
export interface LlmChatClient {
	chat(messages: ChatMessage[], maxTokens: number): Promise<string>;
}

export interface OpenAiChatClientOptions {
	/** Timeout par tentative, en ms (défaut 300 000). */
	timeoutMs?: number;
	/** Fetch injectable (tests) — par défaut le `fetch` global. */
	fetchFn?: LlmFetchFn;
	/** Délai entre les tentatives, en ms (défaut 1 000). */
	retryDelayMs?: number;
	/** Horloge injectable (tests) — par défaut `setTimeout` réel. */
	sleep?: (ms: number) => Promise<void>;
}

const sleepDefault = (ms: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Construit les messages de résumé pour un article. Le résumé est rédigé
 * dans la langue de l'article, en ~150-200 mots, sans inventer de faits :
 * uniquement ce que disent le titre et l'extrait fournis.
 */
export function buildSummaryMessages(article: ArticleToSummarize): ChatMessage[] {
	const isFrench = article.language === 'fr';
	const system = isFrench
		? 'Tu es un journaliste qui résume des articles d’actualité en français. Rédige un résumé clair et fidèle, en 150 à 200 mots, en français, en texte brut sans titre ni liste à puces. Ne rajoute aucun fait qui ne figure pas dans le titre ou l’extrait fourni. Si l’extrait est trop court pour résumer, dis-le en une phrase.'
		: 'You are a journalist summarising news articles in English. Write a clear, faithful summary, 150 to 200 words, in English, as plain text with no heading or bullet list. Do not add any fact that is not in the provided title or excerpt. If the excerpt is too short to summarise, say so in one sentence.';
	const excerpt = article.contentSnippet?.trim() || '(aucun extrait disponible)';
	const user = isFrench
		? `Titre : ${article.title}\nExtrait : ${excerpt}\n\nRésume cet article en français.`
		: `Title: ${article.title}\nExcerpt: ${excerpt}\n\nSummarise this article in English.`;
	return [
		{ role: 'system', content: system },
		{ role: 'user', content: user }
	];
}

interface ChatCompletionResponse {
	choices?: { message?: { content?: string | null } }[];
}

/** Client HTTP OpenAI-compatible (`/v1/chat/completions`), sans clé. */
export function createOpenAiChatClient(
	baseUrl: string,
	model: string,
	options: OpenAiChatClientOptions = {}
): LlmChatClient {
	const timeoutMs = options.timeoutMs ?? 300_000;
	const fetchFn = options.fetchFn ?? fetch;
	const retryDelayMs = options.retryDelayMs ?? 1000;
	const sleep = options.sleep ?? sleepDefault;
	const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

	return {
		async chat(messages, maxTokens) {
			let lastError: Error | null = null;
			// 2 tentatives au total (1 retry) sur erreur réseau ou 5xx.
			// Les 4xx ne sont pas réessayées : la requête est fautive.
			for (let attempt = 1; attempt <= 2; attempt += 1) {
				const controller = new AbortController();
				const timer = setTimeout(() => controller.abort(), timeoutMs);
				let response: Response;
				try {
					response = await fetchFn(url, {
						method: 'POST',
						signal: controller.signal,
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({
							model,
							messages,
							max_tokens: maxTokens,
							temperature: 0.3
						})
					});
				} catch (error) {
					clearTimeout(timer);
					if (error instanceof Error && error.name === 'AbortError') {
						throw new Error(`LLM : timeout après ${timeoutMs} ms`, { cause: error });
					}
					if (attempt === 2) throw error;
					lastError = error instanceof Error ? error : new Error(String(error));
					await sleep(retryDelayMs);
					continue;
				} finally {
					clearTimeout(timer);
				}
				if (!response.ok) {
					const error = new Error(`LLM HTTP ${response.status} ${response.statusText}`);
					if (response.status < 500 || attempt === 2) throw error;
					lastError = error;
					await sleep(retryDelayMs);
					continue;
				}
				const data = (await response.json()) as ChatCompletionResponse;
				const content = data.choices?.[0]?.message?.content?.trim() ?? '';
				if (!content) {
					throw new Error('LLM : réponse vide (aucun contenu généré)');
				}
				return content;
			}
			throw lastError ?? new Error('LLM : échec inconnu');
		}
	};
}

/**
 * Résume un article avec le LLM : construit les messages (langue de
 * l'article) et appelle le client. Lève une erreur si le LLM échoue —
 * c'est le worker qui marque alors l'entrée `failed` sans planter.
 */
export async function summarizeArticle(
	article: ArticleToSummarize,
	llm: LlmChatClient,
	maxTokens: number
): Promise<string> {
	return llm.chat(buildSummaryMessages(article), maxTokens);
}
