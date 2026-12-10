import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config';
import { DEFAULT_APP_CONFIG } from '../config';
import {
	buildSummaryMessages,
	createOpenAiChatClient,
	summarizeArticle,
	type LlmChatClient
} from './client';

const FR_ARTICLE = {
	title: 'Un titre français',
	contentSnippet: 'Un extrait en français, assez long pour être résumé.',
	language: 'fr' as const
};
const EN_ARTICLE = {
	title: 'An English title',
	contentSnippet: 'An English excerpt, long enough to summarise.',
	language: 'en' as const
};

function mockLlmClient(summary: string): LlmChatClient & { calls: number } {
	const client = {
		calls: 0,
		chat: (): Promise<string> => {
			client.calls += 1;
			return Promise.resolve(summary);
		}
	};
	return client;
}

describe('buildSummaryMessages', () => {
	it('rédige le prompt en français pour un article français', () => {
		const messages = buildSummaryMessages(FR_ARTICLE);
		expect(messages[0].role).toBe('system');
		expect(messages[0].content).toContain('en français');
		expect(messages[1].content).toContain('Un titre français');
		expect(messages[1].content).toContain('Résume cet article en français');
	});

	it('rédige le prompt en anglais pour un article anglais', () => {
		const messages = buildSummaryMessages(EN_ARTICLE);
		expect(messages[0].content).toContain('in English');
		expect(messages[1].content).toContain('Summarise this article in English');
	});

	it('n’invente pas d’extrait quand il est absent', () => {
		const messages = buildSummaryMessages({ ...FR_ARTICLE, contentSnippet: null });
		expect(messages[1].content).toContain('aucun extrait disponible');
	});
});

describe('createOpenAiChatClient', () => {
	function okClient(body: unknown): (url: string, init?: RequestInit) => Promise<Response> {
		return (url, init) => {
			const requestBody = typeof init?.body === 'string' ? init.body : '{}';
			const parsed = JSON.parse(requestBody) as {
				model?: unknown;
				max_tokens?: unknown;
			};
			expect(url).toContain('/v1/chat/completions');
			expect(parsed.model).toBe('ornith-test');
			expect(parsed.max_tokens).toBe(250);
			expect(init?.headers).not.toHaveProperty('Authorization');
			return Promise.resolve(
				new Response(JSON.stringify(body), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);
		};
	}

	it('appelle /v1/chat/completions sans clé et retourne le contenu', async () => {
		const client = createOpenAiChatClient('http://localhost:8080/v1', 'ornith-test', {
			fetchFn: okClient({ choices: [{ message: { content: '  Un résumé.  ' } }] })
		});
		await expect(client.chat(buildSummaryMessages(FR_ARTICLE), 250)).resolves.toBe('Un résumé.');
	});

	it('réessaie une fois sur erreur réseau puis réussit', async () => {
		let calls = 0;
		const flaky = (): Promise<Response> => {
			calls += 1;
			if (calls === 1) return Promise.reject(new Error('ECONNREFUSED'));
			return Promise.resolve(
				new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);
		};
		const client = createOpenAiChatClient('http://localhost:8080/v1', 'ornith-test', {
			fetchFn: flaky,
			sleep: async () => {}
		});
		await expect(client.chat(buildSummaryMessages(FR_ARTICLE), 250)).resolves.toBe('OK');
		expect(calls).toBe(2);
	});

	it('échoue après 2 tentatives sur erreur 500', async () => {
		let calls = 0;
		const failing = (): Promise<Response> => {
			calls += 1;
			return Promise.resolve(
				new Response('Erreur serveur', { status: 500, statusText: 'Server Error' })
			);
		};
		const client = createOpenAiChatClient('http://localhost:8080/v1', 'ornith-test', {
			fetchFn: failing,
			sleep: async () => {}
		});
		await expect(client.chat(buildSummaryMessages(FR_ARTICLE), 250)).rejects.toThrow('HTTP 500');
		expect(calls).toBe(2);
	});

	it('n’essaie pas de réessayer sur une 400', async () => {
		let calls = 0;
		const failing = (): Promise<Response> => {
			calls += 1;
			return Promise.resolve(
				new Response('Bad request', { status: 400, statusText: 'Bad Request' })
			);
		};
		const client = createOpenAiChatClient('http://localhost:8080/v1', 'ornith-test', {
			fetchFn: failing,
			sleep: async () => {}
		});
		await expect(client.chat(buildSummaryMessages(FR_ARTICLE), 250)).rejects.toThrow('HTTP 400');
		expect(calls).toBe(1);
	});

	it('rejette une réponse sans contenu', async () => {
		const client = createOpenAiChatClient('http://localhost:8080/v1', 'ornith-test', {
			fetchFn: okClient({ choices: [{ message: { content: '   ' } }] })
		});
		await expect(client.chat(buildSummaryMessages(FR_ARTICLE), 250)).rejects.toThrow(
			'réponse vide'
		);
	});
});

describe('summarizeArticle', () => {
	it('retourne le résumé du LLM mocké', async () => {
		const llm = mockLlmClient('Résumé mocké.');
		const config: AppConfig = { ...DEFAULT_APP_CONFIG };
		await expect(summarizeArticle(FR_ARTICLE, llm, config.summaryMaxTokens)).resolves.toBe(
			'Résumé mocké.'
		);
		expect(llm.calls).toBe(1);
	});
});
