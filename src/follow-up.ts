import type { Database } from "bun:sqlite";
import { readPlan } from "./plan";
import { required } from "./project";

export type FollowUp = {
	objective: string;
	review: number;
	text: string;
	previousPlaybook: string | null;
	playbook: string | null;
	dispatch: "pending" | "unconfirmed" | "sent";
	answer: number | null;
};

export function currentFollowUp(db: Database, id: string) {
	return db
		.query<FollowUp, [string]>(
			"SELECT * FROM follow_ups WHERE objective=? ORDER BY review DESC LIMIT 1",
		)
		.get(id);
}

export function reviewNumber(review: unknown) {
	if (typeof review !== "number" || !Number.isSafeInteger(review) || review < 1)
		throw Error("Specify the saved review number.");
	return review;
}

export function requestFollowUp(
	db: Database,
	id: string,
	number: unknown,
	message: unknown,
) {
	const review = reviewNumber(number);
	const text = required(message, "follow-up request");
	return db
		.transaction(() => {
			if (
				db
					.query(
						"SELECT 1 FROM objectives WHERE id=? AND status IN ('stopped','deleted')",
					)
					.get(id)
			)
				throw Error("Objective is stopped or deleted.");
			const old = db
				.query<FollowUp, [number, string]>(
					"SELECT * FROM follow_ups WHERE review=? AND objective=?",
				)
				.get(review, id);
			if (old) {
				if (old.text !== text)
					throw Error("This review already has a different follow-up.");
				return old;
			}
			const latest = db
				.query<{ number: number }, [string]>(
					"SELECT number FROM results WHERE objective=? ORDER BY number DESC LIMIT 1",
				)
				.get(id);
			if (latest?.number !== review)
				throw Error("Follow up on the latest saved review.");
			db.query(
				"INSERT INTO follow_ups(objective,review,text,previousPlaybook) VALUES(?,?,?,?)",
			).run(id, review, text, readPlan(db, id)?.playbook ?? null);
			db.query("UPDATE objectives SET status='active' WHERE id=?").run(id);
			return currentFollowUp(db, id) as FollowUp;
		})
		.immediate();
}

export const claudeRouting =
	"If this arrived as pasted text, read the SKILL.md path printed by kiros skill poteto-mode and its Claude Code adapter directly. Apply the routing instructions as written without invoking the Skill tool or asking for a second slash command. Record objective.plan with the selected playbook and steps, then call step.start before working.";

export function routerInvocation(runtime: "codex" | "claude") {
	return runtime === "codex" ? "$poteto-mode" : `/poteto-mode ${claudeRouting}`;
}

export function routingPrompt(runtime: "codex" | "claude", f: FollowUp) {
	return `${routerInvocation(runtime)} Follow the runtime adapter. Select the playbook anew for this Kiros follow-up. Read kiros show ${f.objective} and kiros review ${f.objective} ${f.review} in the objective checkout. The previous playbook (${f.previousPlaybook ?? "none"}) is context only. You may select it again. Record the router's actual selection via objective.plan with id ${f.objective}, followUpOf ${f.review}, playbook, current revision and the updated steps. If the router cannot run, report the blocker and stop before execution. Follow-up request: ${JSON.stringify(f.text)}`;
}

export function requireRoute(f: FollowUp | null) {
	if (f && !f.playbook)
		throw Error(
			`Run poteto-mode and record its selected playbook for review ${f.review} first.`,
		);
}
