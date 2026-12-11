import { execFileSync } from "node:child_process";
import { githubRepository } from "./github";
import { assessRisk, type RiskPolicy } from "./pr-risk";
import { checkMergeProof } from "./pr-risk-proof";
import { git } from "./project";
import type { Review } from "./review";

type PullRequest = {
	number: number;
	baseRefName: string;
	baseRefOid: string;
	headRefOid: string;
	isCrossRepository: boolean;
	isDraft: boolean;
	state: string;
	mergeStateStatus: string;
	reviewDecision: string;
	autoMergeRequest: unknown;
	statusCheckRollup: Array<
		| { __typename: "CheckRun"; status: string; conclusion: string }
		| { __typename: "StatusContext"; state: string }
	>;
	url: string;
};

function mergeConditionsMet(pr: PullRequest) {
	return (
		pr.state === "OPEN" &&
		pr.isDraft === false &&
		pr.autoMergeRequest === null &&
		pr.mergeStateStatus === "CLEAN" &&
		(pr.reviewDecision === "APPROVED" || pr.reviewDecision === "") &&
		Array.isArray(pr.statusCheckRollup) &&
		pr.statusCheckRollup.length > 0 &&
		pr.statusCheckRollup.every((check) =>
			check?.__typename === "StatusContext"
				? check.state === "SUCCESS"
				: check?.__typename === "CheckRun" &&
					check.status === "COMPLETED" &&
					["SUCCESS", "NEUTRAL", "SKIPPED"].includes(check.conclusion),
		)
	);
}

export function mergeVerifiedPullRequest(
	root: string,
	result: Review,
	base: string,
	policy: RiskPolicy,
	number: number,
	method: "merge" | "squash" | "rebase",
) {
	const blocked = (reason: string) => ({ status: "blocked" as const, reason });
	if (policy.mergeBelow === null)
		return {
			status: "human-review" as const,
			reason: "Automatic merge is disabled.",
			risk: result.risk,
		};
	if (
		!base ||
		result.stale !== false ||
		!result.patch ||
		!result.checks.length ||
		result.checks.some((check) => !check.passed)
	)
		return blocked(
			"A current review with a patch and passing Kiros checks is required.",
		);
	const evidence = result.html?.match(
		/<p\s+data-kiros-review-evidence(?:\s[^>]*)?>([\s\S]*?)<\/p>/i,
	)?.[1];
	if (
		!result.html ||
		!/<dd\s+data-kiros-review-risk(?:\s|>)/i.test(result.html) ||
		!evidence?.replace(/<[^>]*>/g, "").trim()
	)
		return blocked(
			"An HTML delivery review with risk and verification evidence is required.",
		);
	let repo: string;
	try {
		repo = githubRepository(root);
	} catch {
		return blocked("The project does not have a supported GitHub origin.");
	}
	const gh = (...args: string[]) =>
		JSON.parse(
			execFileSync("gh", args, {
				cwd: root,
				encoding: "utf8",
				stdio: ["ignore", "pipe", "pipe"],
				timeout: 10000,
			}),
		);
	const readPull = (): PullRequest =>
		gh(
			"pr",
			"view",
			String(number),
			"--repo",
			`github.com/${repo}`,
			"--json",
			"number,baseRefName,baseRefOid,headRefOid,isCrossRepository,isDraft,state,mergeStateStatus,reviewDecision,autoMergeRequest,statusCheckRollup,url",
		);
	let pr: PullRequest;
	try {
		pr = readPull();
	} catch {
		return blocked("GitHub pull request details are unavailable.");
	}
	if (
		!pr ||
		pr.number !== number ||
		pr.isCrossRepository !== false ||
		pr.baseRefName !== base ||
		pr.headRefOid !== result.head
	)
		return blocked(
			"The pull request must match the verified repository, target and commit.",
		);
	if (pr.state === "MERGED")
		return { status: "already-merged" as const, url: pr.url };
	const risk = assessRisk(root, pr.baseRefOid, pr.headRefOid, policy);
	if (risk.disposition === "human-review")
		return { status: "human-review" as const, risk, url: pr.url };
	const proofIssue = checkMergeProof(
		root,
		pr.baseRefOid,
		pr.headRefOid,
		result.mergeProof,
	);
	if (proofIssue) return { ...blocked(proofIssue), risk };
	if (pr.reviewDecision !== "APPROVED" && pr.reviewDecision !== "")
		return {
			status: "human-review" as const,
			risk,
			reason: "GitHub requires review.",
			url: pr.url,
		};
	if (!mergeConditionsMet(pr))
		return {
			...blocked(
				"GitHub has not reported a ready pull request with passing checks.",
			),
			risk,
		};
	try {
		git(
			root,
			"--no-replace-objects",
			"merge-base",
			"--is-ancestor",
			pr.baseRefOid,
			pr.headRefOid,
		);
	} catch {
		return {
			...blocked("The verified commit must include the current target commit."),
			risk,
		};
	}
	try {
		const pages = gh(
			"api",
			"--hostname",
			"github.com",
			"--paginate",
			"--slurp",
			`repos/${repo}/rules/branches/${encodeURIComponent(base)}`,
		);
		if (!Array.isArray(pages) || !pages.length || !pages.every(Array.isArray))
			return { ...blocked("GitHub branch rules are unavailable."), risk };
		const rules = pages.flat();
		if (
			rules.some(
				(rule) => typeof rule?.type !== "string" || rule.type === "merge_queue",
			)
		)
			return {
				...blocked(
					"GitHub branch rules require a merge queue or are unavailable.",
				),
				risk,
			};
		if (
			pr.reviewDecision !== "APPROVED" &&
			rules.some(
				(rule) =>
					rule.type === "pull_request" &&
					(!rule.parameters ||
						rule.parameters.required_approving_review_count > 0 ||
						rule.parameters.require_code_owner_review ||
						rule.parameters.require_last_push_approval),
			)
		)
			return {
				status: "human-review" as const,
				risk,
				reason: "GitHub requires review.",
				url: pr.url,
			};
	} catch {
		return { ...blocked("GitHub branch rules are unavailable."), risk };
	}
	try {
		const current = readPull();
		if (
			!current ||
			current.number !== number ||
			current.isCrossRepository !== false ||
			current.headRefOid !== pr.headRefOid ||
			current.baseRefOid !== pr.baseRefOid ||
			current.baseRefName !== base ||
			current.reviewDecision !== pr.reviewDecision ||
			!mergeConditionsMet(current)
		)
			return {
				...blocked(
					"The pull request changed during risk assessment. Retry with a current review.",
				),
				risk,
			};
	} catch {
		return {
			...blocked(
				"GitHub could not confirm the pull request state before merge.",
			),
			risk,
		};
	}
	if (policy.mode === "observe")
		return { status: "would-merge" as const, risk, url: pr.url };
	try {
		const merged = gh(
			"api",
			"--hostname",
			"github.com",
			"--method",
			"PUT",
			`repos/${repo}/pulls/${number}/merge`,
			"-f",
			`sha=${result.head}`,
			"-f",
			`merge_method=${method}`,
		);
		if (merged?.merged === true)
			return { status: "merged" as const, risk, url: pr.url, sha: merged.sha };
	} catch {
		return {
			status: "merge-unconfirmed" as const,
			reason:
				"GitHub did not confirm the merge. Check the pull request before retrying.",
			risk,
		};
	}
	return { ...blocked("GitHub did not merge the pull request."), risk };
}
