import type { Database } from "bun:sqlite";
import { type PullRequestObservation, readPullRequest } from "./github";

type PublishedState =
	| PullRequestObservation
	| { state: "unknown"; reason: null };
export type PullRequest =
	| { state: "unpublished"; review: number | null }
	| (PublishedState & {
			review: number;
			url: string;
			checkedAt: string | null;
			stale: boolean;
	  });

type CachedObservation = {
	observation: string | null;
	checkedAt: number | null;
	attemptedAt: number;
};

const refreshInterval = 60_000;
const staleAfter = 5 * refreshInterval;
const concurrency = 3;
const githubPullRequest =
	/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*\/?$/i;

export class PullRequests {
	private refreshing = 0;
	private pending = new Set<string>();
	private refreshEnabled = false;
	private timer?: ReturnType<typeof setInterval>;

	constructor(
		private db: Database,
		private root: string,
	) {
		db.exec(`CREATE TABLE IF NOT EXISTS pull_request_observations(
			url TEXT PRIMARY KEY, observation TEXT, checkedAt INTEGER, attemptedAt INTEGER NOT NULL
		)`);
	}

	start(background: boolean) {
		this.refreshEnabled = true;
		if (!background || this.timer) return;
		this.refreshPublished();
		this.timer = setInterval(() => this.refreshPublished(), refreshInterval);
		this.timer.unref();
	}
	close() {
		this.refreshEnabled = false;
		this.pending.clear();
		clearInterval(this.timer);
	}
	private refreshPublished() {
		const published = this.db
			.query<{ number: number; url: string }, []>(`
 SELECT number,json_extract(data,'$.url') AS url FROM results
 WHERE number IN (
   SELECT max(number) FROM results JOIN objectives ON objectives.id=results.objective
   WHERE objectives.status NOT IN ('deleted','stopped') AND json_extract(data,'$.url') IS NOT NULL
   GROUP BY objective
 )`)
			.all();
		for (const { number, url } of published) this.read(number, url);
	}
	read(review: number, url: string, refresh = true): PullRequest {
		const key = githubPullRequest.test(url) ? url.replace(/\/$/, "") : null;
		const cached = key
			? this.db
					.query<CachedObservation, [string]>(
						"SELECT observation, checkedAt, attemptedAt FROM pull_request_observations WHERE url=?",
					)
					.get(key)
			: null;
		const state: PublishedState = cached?.observation
			? JSON.parse(cached.observation)
			: { state: "unknown", reason: null };
		const now = Date.now();
		if (
			refresh &&
			key &&
			this.refreshEnabled &&
			(state.state !== "merged" || !("mergedAt" in state)) &&
			(!cached || now - cached.attemptedAt >= refreshInterval)
		) {
			this.pending.add(key);
			this.drain();
		}
		const checkedAt = cached?.checkedAt ?? null;
		return {
			...state,
			review,
			url,
			checkedAt: checkedAt === null ? null : new Date(checkedAt).toISOString(),
			stale:
				checkedAt !== null &&
				state.state !== "merged" &&
				now - checkedAt >= staleAfter,
		};
	}

	private drain() {
		while (this.refreshEnabled && this.refreshing < concurrency) {
			const next = this.pending.values().next();
			if (next.done) return;
			this.pending.delete(next.value);
			this.refresh(next.value, Date.now());
		}
	}
	private refresh(url: string, now: number) {
		const claim = this.db
			.query(`INSERT INTO pull_request_observations(url, attemptedAt)
			VALUES (?, ?) ON CONFLICT(url) DO UPDATE SET attemptedAt=excluded.attemptedAt
			WHERE attemptedAt <= ?`)
			.run(url, now, now - refreshInterval);
		if (!claim.changes) return;

		this.refreshing++;
		void readPullRequest(this.root, url)
			.then((state) => {
				if (this.refreshEnabled)
					this.db
						.query(`UPDATE pull_request_observations SET observation=?, checkedAt=?
						WHERE url=? AND attemptedAt=?`)
						.run(JSON.stringify(state), Date.now(), url, now);
			})
			.catch(() => {})
			.finally(() => {
				this.refreshing--;
				this.drain();
			});
	}
}
