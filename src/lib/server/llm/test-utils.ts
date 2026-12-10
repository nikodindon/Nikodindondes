import type { PendingItem, SummaryQueueDb } from './queue';

/**
 * Fausse base de file de résumés en mémoire, pour les tests : mêmes règles
 * que la vraie (unicité par article, statuts pending/processing/done/failed).
 * Partagée par `queue.spec.ts`, `worker.spec.ts` et `fetch-loop.spec.ts`.
 */
export class FakeSummaryDb implements SummaryQueueDb {
	readonly queued = new Map<string, { priority: number; status: string; attempts: number }>();
	readonly items = new Map<string, PendingItem>();
	readonly summaries = new Map<string, string>();
	readonly doneAt = new Map<string, { category: string; processedAt: Date }>();

	addPending(item: PendingItem): void {
		this.items.set(item.articleId, item);
		this.queued.set(item.articleId, { priority: item.priority, status: 'pending', attempts: 0 });
	}

	enqueue(articleId: string, priority: number): Promise<boolean> {
		if (this.queued.has(articleId)) return Promise.resolve(false);
		this.queued.set(articleId, { priority, status: 'pending', attempts: 0 });
		return Promise.resolve(true);
	}

	listPending(): Promise<PendingItem[]> {
		return Promise.resolve(
			[...this.items.values()].filter(
				(item) => this.queued.get(item.articleId)?.status === 'pending'
			)
		);
	}

	markProcessing(queueId: string): Promise<void> {
		const item = [...this.items.values()].find((candidate) => candidate.queueId === queueId);
		if (item) this.queued.get(item.articleId)!.status = 'processing';
		return Promise.resolve();
	}

	markDone(queueId: string, now: Date): Promise<void> {
		const item = [...this.items.values()].find((candidate) => candidate.queueId === queueId);
		if (item) {
			this.queued.get(item.articleId)!.status = 'done';
			this.doneAt.set(item.articleId, { category: item.category, processedAt: now });
		}
		return Promise.resolve();
	}

	markFailed(queueId: string): Promise<void> {
		const item = [...this.items.values()].find((candidate) => candidate.queueId === queueId);
		if (item) {
			const entry = this.queued.get(item.articleId)!;
			entry.status = 'failed';
			entry.attempts += 1;
		}
		return Promise.resolve();
	}

	setArticleSummary(articleId: string, summary: string): Promise<void> {
		this.summaries.set(articleId, summary);
		return Promise.resolve();
	}

	countDoneToday(dayStart: Date): Promise<number> {
		return Promise.resolve(
			[...this.doneAt.values()].filter((done) => done.processedAt >= dayStart).length
		);
	}

	countDoneByCategoryToday(dayStart: Date): Promise<Map<string, number>> {
		const counts = new Map<string, number>();
		for (const done of this.doneAt.values()) {
			if (done.processedAt >= dayStart) {
				counts.set(done.category, (counts.get(done.category) ?? 0) + 1);
			}
		}
		return Promise.resolve(counts);
	}
}
