import { execFileSync } from "node:child_process";
import { git } from "./project";
import { markdown, type Review } from "./review";

export function publish(
	root: string,
	id: string,
	title: string,
	base: string,
	result: Review,
	previous: string | undefined,
	recordPush: () => void,
) {
	if (!base) throw Error("The objective needs a named target branch.");
	if (result.stale !== false || result.checks.some((c) => !c.passed))
		throw Error(
			"Refresh the review and resolve failing checks before publishing.",
		);
	if (!result.patch) throw Error("The objective contains no code changes.");
	const origin = git(root, "remote", "get-url", "--push", "origin").trim();
	const match = origin.match(
		/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/,
	);
	if (!match)
		throw Error(
			"Publishing requires a GitHub origin and an authenticated gh CLI.",
		);
	const repo = match[1];
	const branch = `kiros/${id.replace(/[A-Z]/g, (c) => `+${c.toLowerCase()}`)}`;
	function gh(args: string[], body?: string) {
		return execFileSync("gh", [...args, "--repo", repo], {
			cwd: root,
			encoding: "utf8",
			input: body,
			stdio: ["pipe", "pipe", "pipe"],
		}).trim();
	}
	const prs = JSON.parse(
		gh([
			"pr",
			"list",
			"--head",
			branch,
			"--base",
			base,
			"--state",
			"open",
			"--json",
			"url,isCrossRepository",
		]),
	) as { url: string; isCrossRepository: boolean }[];
	const existing = prs.find((pr) => !pr.isCrossRepository);
	const ref = `refs/heads/${branch}`;
	git(
		root,
		"push",
		"origin",
		`--force-with-lease=${ref}:${previous ?? ""}`,
		`${result.head}:${ref}`,
	);
	recordPush();
	if (existing) {
		gh(["pr", "edit", existing.url, "--body-file", "-"], markdown(result));
		return existing.url;
	}
	return gh(
		[
			"pr",
			"create",
			"--draft",
			"--base",
			base,
			"--head",
			branch,
			"--title",
			title,
			"--body-file",
			"-",
		],
		markdown(result),
	);
}
