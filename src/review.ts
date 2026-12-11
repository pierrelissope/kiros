import type { Deliverable } from "./deliverables";
import type { RiskAssessment } from "./pr-risk";
import type { MergeProof } from "./pr-risk-proof";
import type { snapshot } from "./workspace";

export type Review = ReturnType<typeof snapshot> & {
	review: string;
	html?: string;
	deliverables: Deliverable[];
	url?: string;
	stale: boolean | null;
	number: number;
	followUpOf?: number;
	risk?: RiskAssessment;
	mergeProof?: MergeProof;
};

export function reviewPath(id: string, number: number) {
	return `/review?${new URLSearchParams({ objective: id, number: String(number) })}`;
}

export function markdown(result: Review) {
	const tests = result.checks.map(
		(c) => `- ${c.passed ? "PASS" : "FAIL"} · ${c.command}`,
	);
	return `${[
		result.review,
		...result.deliverables.map((item) => {
			if (item.kind === "pr" && result.url)
				return `Pull request: ${result.url}`;
			return item.body
				? `## ${item.title ?? item.kind}\n\n${item.body}`
				: `- ${item.title ?? item.kind}`;
		}),
		"## Verification",
		`Review #${result.number}${result.followUpOf ? ` · follows #${result.followUpOf}` : ""} · commit \`${result.head}\` · base \`${result.base}\``,
		tests.join("\n") || "No project checks were configured.",
		result.stale ? "The objective checkout has changed since this review." : "",
	]
		.filter(Boolean)
		.join("\n\n")}\n`;
}
