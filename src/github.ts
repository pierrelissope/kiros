import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { git } from "./project";
import { markdown, type Review } from "./review";

type TitleSources = { intent: string; planTitle?: string };

export function githubRepository(root: string) {
	const origin = git(root, "remote", "get-url", "--push", "origin").trim();
	const match = origin.match(
		/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/,
	);
	if (!match)
		throw Error("Expected a GitHub origin and an authenticated gh CLI.");
	return match[1];
}

type WaitReason =
	| "draft"
	| "ci"
	| "review"
	| "conflicts"
	| "behind"
	| "blocked";
export type PullRequestObservation =
	| { state: "open"; reason: WaitReason | null }
	| { state: "merged"; mergedAt: string | null; reason: null }
	| { state: "closed"; reason: null };

type Check = { status?: string; conclusion?: string; state?: string };

export async function readPullRequest(
	root: string,
	url: string,
): Promise<PullRequestObservation> {
	const view = (fields: string) =>
		promisify(execFile)("gh", ["pr", "view", url, "--json", fields], {
			cwd: root,
			timeout: 10000,
		});
	// GitHub may allow PR reads without granting access to check runs.
	const { stdout } = await view(
		"state,mergedAt,isDraft,reviewDecision,mergeStateStatus,statusCheckRollup",
	).catch(() => view("state,mergedAt,isDraft"));
	const pr = JSON.parse(stdout) as {
		state: string;
		mergedAt?: string;
		isDraft: boolean;
		reviewDecision: string;
		mergeStateStatus: string;
		statusCheckRollup: Check[] | null;
	};
	if (pr.state === "MERGED")
		return { state: "merged", mergedAt: pr.mergedAt ?? null, reason: null };
	if (pr.state === "CLOSED") return { state: "closed", reason: null };
	if (pr.state !== "OPEN") throw Error("Unknown GitHub pull request state.");

	let reason: WaitReason | null = null;
	if (pr.isDraft || pr.mergeStateStatus === "DRAFT") reason = "draft";
	else if (pr.mergeStateStatus === "DIRTY") reason = "conflicts";
	else if (["REVIEW_REQUIRED", "CHANGES_REQUESTED"].includes(pr.reviewDecision))
		reason = "review";
	else if (pr.mergeStateStatus === "BEHIND") reason = "behind";
	else if (
		pr.mergeStateStatus === "UNSTABLE" ||
		pr.statusCheckRollup?.some(
			(check) =>
				(check.status && check.status !== "COMPLETED") ||
				["ERROR", "EXPECTED", "FAILURE", "PENDING"].includes(
					check.state ?? "",
				) ||
				[
					"ACTION_REQUIRED",
					"CANCELLED",
					"FAILURE",
					"STARTUP_FAILURE",
					"TIMED_OUT",
				].includes(check.conclusion ?? ""),
		)
	)
		reason = "ci";
	else if (pr.mergeStateStatus === "BLOCKED") reason = "blocked";
	return { state: "open", reason };
}

function pullRequestTitle(
	root: string,
	result: Review,
	{ intent, planTitle }: TitleSources,
) {
	const normalize = (value: string) =>
		value
			.replace(/\p{Default_Ignorable_Code_Point}/gu, "")
			.trim()
			.replace(/\s+/gu, " ");
	const prompt = normalize(intent);
	const firstLine = normalize(intent.split(/[\r\n\u2028\u2029]/u, 1)[0]);
	function usable(value: string | undefined) {
		if (!value || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return false;
		const normalized = normalize(value);
		return (
			!!normalized &&
			[...value.trim()].length <= 72 &&
			normalized !== prompt &&
			normalized !== firstLine
		);
	}
	const titles = result.deliverables
		.filter((item) => item.kind === "pr")
		.map((item) => item.title);
	const title = [...titles, planTitle].find(usable);
	if (title !== undefined) return title.trim();
	const subject = git(
		root,
		"show",
		"-s",
		"--no-notes",
		"--format=format:%s",
		result.head,
	);
	if (usable(subject)) return subject.trim();
	throw Error(
		"Set a descriptive PR title on one line (72 characters or fewer) in the PR deliverable, then publish again.",
	);
}

export function publish(
	root: string,
	id: string,
	titles: TitleSources,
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
	const repo = githubRepository(root);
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
	const command = existing
		? ["pr", "edit", existing.url]
		: [
				"pr",
				"create",
				"--draft",
				"--base",
				base,
				"--head",
				branch,
				"--title",
				pullRequestTitle(root, result, titles),
			];
	const ref = `refs/heads/${branch}`;
	git(
		root,
		"push",
		"origin",
		`--force-with-lease=${ref}:${previous ?? ""}`,
		`${result.head}:${ref}`,
	);
	recordPush();
	const output = gh(
		[...command, "--body-file", "-"],
		markdown({ ...result, url: undefined }),
	);
	return existing?.url ?? output;
}
