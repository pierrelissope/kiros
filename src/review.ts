import type { snapshot } from "./workspace";

export type Review = ReturnType<typeof snapshot> & {
	review: string;
	stale: boolean | null;
	number: number;
};
export function markdown(result: Review) {
	const tests = result.checks.map(
		(c) => `- ${c.passed ? "PASS" : "FAIL"} · ${c.command}`,
	);
	return `${[
		result.review,
		"## Verification",
		`Commit \`${result.head}\` · base \`${result.base}\``,
		tests.join("\n") || "No project checks were configured.",
		result.stale ? "The objective checkout has changed since this review." : "",
	]
		.filter(Boolean)
		.join("\n\n")}\n`;
}
