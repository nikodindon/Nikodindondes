import type { AppConfig } from '../config';
import { enqueueArticles, type SummaryQueueDb } from '../llm/queue';
import type { FeedConfig } from './config';
import { ingestAll, type IngestDb, type IngestSummary } from './ingest';

/** Un flux, avec la date de son dernier fetch connu en base. */
export interface FeedState {
	url: string;
	lastFetchedAt: Date | null;
}

/**
 * Choisit le prochain lot de flux à fetcher : les moins récemment
 * fetchés d'abord, les flux jamais fetchés (null) en tête. Fonction pure,
 * testable sans base.
 */
export function selectNextFeeds(
	feedConfigs: FeedConfig[],
	states: FeedState[],
	batchSize: number
): FeedConfig[] {
	const lastFetched = new Map(states.map((state) => [state.url, state.lastFetchedAt]));
	const sorted = [...feedConfigs].sort((a, b) => {
		const aTime = lastFetched.get(a.url)?.getTime() ?? -Infinity;
		const bTime = lastFetched.get(b.url)?.getTime() ?? -Infinity;
		if (aTime !== bTime) return aTime - bTime;
		return a.url.localeCompare(b.url);
	});
	return sorted.slice(0, batchSize);
}

export interface FetchLoopOnceResult {
	ingest: IngestSummary;
	enqueued: number;
}

export interface FetchLoopOptions {
	/** Fetch injectable (tests) — par défaut le `fetch` global. */
	fetchFn?: (url: string, init?: RequestInit) => Promise<Response>;
	/** Horloge injectable (tests). */
	now?: () => Date;
	/** Mise en file des nouveaux articles (tests) — par défaut `enqueueArticles`. */
	enqueue?: (
		db: SummaryQueueDb,
		inserted: { id: string; category: string; publishedAt: Date | null; fetchedAt: Date }[],
		now: Date
	) => Promise<number>;
}

/**
 * Un tour de fetch : choisit le lot de flux les moins récemment fetchés,
 * les ingère (upsert + fetch + déduplication, voir `ingestAll`), puis met
 * en file de résumé les articles nouvellement insérés. Un flux en erreur
 * n'interrompt pas le tour.
 */
export async function fetchLoopOnce(
	ingestDb: IngestDb,
	queueDb: SummaryQueueDb,
	feedConfigs: FeedConfig[],
	config: AppConfig,
	options: FetchLoopOptions = {}
): Promise<FetchLoopOnceResult> {
	const now = options.now ?? (() => new Date());
	const states = await ingestDb.listFeedStates();
	const batch = selectNextFeeds(feedConfigs, states, config.feedsPerFetchBatch);
	const ingest = await ingestAll(ingestDb, batch, {
		fetchFn: options.fetchFn,
		now
	});
	const enqueue = options.enqueue ?? enqueueArticles;
	const enqueued = await enqueue(queueDb, ingest.insertedArticles, now());
	return { ingest, enqueued };
}
