import type { Database } from "bun:sqlite";
import type { Attachments } from "./attachments";
import { requestFollowUp, reviewNumber } from "./follow-up";

type Draft = {
	result: number;
	revision: number;
	answered: string;
	changes: string;
	later: string;
	submitted: number;
};

export class ReviewFeedback {
	constructor(
		private db: Database,
		private attachments: Attachments,
	) {
		db.exec(`CREATE TABLE IF NOT EXISTS review_feedback(
			result INTEGER PRIMARY KEY REFERENCES results(number), revision INTEGER NOT NULL,
			answered TEXT NOT NULL, changes TEXT NOT NULL, later TEXT NOT NULL,
			submitted INTEGER NOT NULL DEFAULT 0
		);`);
	}

	private check(id: string, value: unknown, latest = false) {
		const number = reviewNumber(value);
		const saved = this.db
			.query<{ number: number }, [string, number]>(
				latest
					? "SELECT max(number) AS number FROM results WHERE objective=? AND number>=?"
					: "SELECT number FROM results WHERE objective=? AND number=?",
			)
			.get(id, number);
		if (saved?.number !== number)
			throw Error(
				latest ? "Open the latest review to edit feedback." : "Unknown review.",
			);
		return number;
	}

	private withFiles(draft: Draft) {
		const files = this.attachments.list("feedback", String(draft.result));
		return {
			...draft,
			files: files.map((file) =>
				this.attachments.locate(file) ? file : { ...file, unavailable: true },
			),
		};
	}

	list(id: string) {
		return this.db
			.query<Draft, [string]>(
				"SELECT f.* FROM review_feedback f JOIN results r ON r.number=f.result WHERE r.objective=? ORDER BY result DESC",
			)
			.all(id)
			.map((draft) => this.withFiles(draft));
	}

	read(id: string, value: unknown) {
		const number = this.check(id, value);
		return this.withFiles(
			this.db
				.query<Draft, [number]>("SELECT * FROM review_feedback WHERE result=?")
				.get(number) ?? {
				result: number,
				revision: 0,
				answered: "",
				changes: "",
				later: "",
				submitted: 0,
			},
		);
	}

	save(id: string, p: Record<string, unknown>) {
		const { answered, changes, later } = p;
		if (
			![answered, changes, later].every(
				(field) => typeof field === "string" && field.length <= 16000,
			)
		)
			throw Error("Feedback fields must be text of at most 16,000 characters.");
		return this.db
			.transaction(() => {
				const number = this.check(id, p.result, true);
				const draft = this.read(id, number);
				if (draft.submitted)
					throw Error("Feedback has already been submitted.");
				const files =
					p.fileIds === undefined
						? draft.files
						: this.attachments.validate(p.fileIds);
				if (
					JSON.stringify(draft.files.map(({ id }) => id)) ===
						JSON.stringify(files.map(({ id }) => id)) &&
					draft.answered === answered &&
					draft.changes === changes &&
					draft.later === later
				)
					return draft;
				if (draft.revision !== p.revision)
					throw Error("Feedback draft changed. Reopen this review.");
				this.db
					.query(`INSERT INTO review_feedback VALUES(?,?,?,?,?,0)
				ON CONFLICT(result) DO UPDATE SET revision=excluded.revision,answered=excluded.answered,changes=excluded.changes,later=excluded.later`)
					.run(
						number,
						draft.revision + 1,
						answered as string,
						changes as string,
						later as string,
					);
				this.attachments.link("feedback", String(number), files);
				return this.read(id, number);
			})
			.immediate();
	}

	submit(id: string, p: Record<string, unknown>) {
		return this.db
			.transaction(() => {
				const number = this.check(id, p.result, true);
				const draft = this.read(id, number);
				if (draft.submitted) return draft;
				if (draft.revision !== p.revision)
					throw Error("Feedback draft changed. Reopen this review.");
				if (
					!draft.files.length &&
					![draft.answered, draft.changes, draft.later].some((field) =>
						field.trim(),
					)
				)
					throw Error("Enter some feedback before submitting it.");
				this.attachments.validate(draft.files.map(({ id }) => id));
				const changes = draft.changes.trim();
				if (changes) requestFollowUp(this.db, id, number, changes);
				this.db
					.query("UPDATE review_feedback SET submitted=1 WHERE result=?")
					.run(number);
				return this.read(id, number);
			})
			.immediate();
	}
}
