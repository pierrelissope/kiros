import template from "../skills/kiros-feature-review/review-template.html" with {
	type: "text",
};
import type { Deliverable } from "./deliverables";
import type { RiskAssessment } from "./pr-risk";
import type { MergeProof } from "./pr-risk-proof";
import type { snapshot } from "./workspace";

const templateStyles =
	String(template).match(/<style>[\s\S]*?<\/style>/g) ?? [];
export function checkReviewTemplate(html: string) {
	const normalized = html.replaceAll("\r\n", "\n");
	if (
		!templateStyles.length ||
		!templateStyles.every((style) => normalized.includes(style)) ||
		!normalized.includes("<main>") ||
		!normalized.includes("<h1>")
	)
		throw Error(
			"Copy review-template.html next to the file printed by kiros skill kiros-feature-review. Preserve both style blocks, fonts, main and h1.",
		);
}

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
