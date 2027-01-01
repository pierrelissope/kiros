import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { checkMergeProof, type MergeProof } from "./pr-risk-proof";

export type RiskPolicy = {
	mode: "observe" | "automatic";
	allowTestsAndRenames: boolean;
	humanReviewPaths: string[];
};

export type RiskAssessment = {
	reasons: string[];
	disposition: "human-review" | "auto-merge-eligible";
	policy: RiskPolicy;
};

export const defaultRiskPolicy: RiskPolicy = {
	mode: "observe",
	allowTestsAndRenames: false,
	humanReviewPaths: [],
};

const unsafePathCharacters = /[\p{Cc}\p{Cf}]/u;
const staticExtension = /\.(md|txt)$/i;

function exactPath(path: unknown): path is string {
	return (
		typeof path === "string" &&
		!unsafePathCharacters.test(path) &&
		!/[*?[\]\\]/u.test(path) &&
		path.split("/").every((part) => part && part !== "." && part !== "..")
	);
}

export function validateRiskPolicy(value: unknown): RiskPolicy {
	if (
		!value ||
		typeof value !== "object" ||
		Object.keys(value).some((key) => !Object.hasOwn(defaultRiskPolicy, key))
	)
		throw Error("Expected mode, allowTestsAndRenames and humanReviewPaths.");
	const { mode, allowTestsAndRenames, humanReviewPaths } =
		value as Partial<RiskPolicy>;
	if (mode !== "observe" && mode !== "automatic")
		throw Error("mode must be observe or automatic.");
	if (typeof allowTestsAndRenames !== "boolean")
		throw Error("allowTestsAndRenames must be true or false.");
	if (
		!Array.isArray(humanReviewPaths) ||
		!humanReviewPaths.every(
			(path) => typeof path === "string" && exactPath(path.replace(/\/$/, "")),
		)
	)
		throw Error(
			"humanReviewPaths must list exact paths or directories ending in /.",
		);
	return {
		mode,
		allowTestsAndRenames,
		humanReviewPaths: [...new Set(humanReviewPaths)].sort(),
	};
}

export function readRiskPolicy(value: unknown): RiskPolicy {
	if (!value || typeof value !== "object" || !("mergeBelow" in value))
		return validateRiskPolicy(value);
	const {
		mergeBelow,
		lowRiskPaths,
		disabledLevels = [],
		...policy
	} = value as Record<string, unknown>;
	if (
		"allowTestsAndRenames" in policy ||
		(mergeBelow !== null && ![2, 3, 4, 5].includes(mergeBelow as number)) ||
		!Array.isArray(lowRiskPaths) ||
		!lowRiskPaths.every(
			(path) => exactPath(path) && staticExtension.test(path),
		) ||
		!Array.isArray(disabledLevels) ||
		!disabledLevels.every((level) => [1, 2, 3, 4, 5].includes(level))
	)
		throw Error("Invalid saved merge policy.");
	return validateRiskPolicy({
		mode: "observe",
		humanReviewPaths: [],
		...policy,
		allowTestsAndRenames:
			(mergeBelow === 3 || mergeBelow === 4 || mergeBelow === 5) &&
			!disabledLevels.includes(2),
	});
}

export type ChangedFile = {
	path: string;
	previousPath?: string;
	kind: "A" | "M" | "D" | "T" | "R" | "C";
	beforeMode: string;
	afterMode: string;
	beforeOid: string;
	afterOid: string;
	addedLines: number | null;
	removedLines: number | null;
};

const fullOid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const rawHeader =
	/^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]+) ([a-f0-9]+) ([AMDT]|[RC]100)$/;
const numstat = /^(\d+|-)\t(\d+|-)\t(.*)$/u;
const textDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function readGit(root: string, ...args: string[]) {
	return textDecoder.decode(
		execFileSync("git", ["--no-replace-objects", ...args], {
			cwd: root,
			env: { ...process.env, GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1" },
			stdio: ["ignore", "pipe", "pipe"],
			maxBuffer: 8 * 1024 * 1024,
		}),
	);
}

export function readRiskDiff(
	root: string,
	base: string,
	head: string,
): ChangedFile[] {
	if (!fullOid.test(base) || !fullOid.test(head))
		throw Error("Full target and head commits are required.");
	if (readGit(root, "rev-parse", "--is-shallow-repository").trim() !== "false")
		throw Error("Git history is shallow.");
	const mergeBase = readGit(root, "merge-base", "--all", base, head).trim();
	if (!fullOid.test(mergeBase))
		throw Error("Target and head lack a unique merge base.");
	const fields = readGit(
		root,
		"diff",
		"--raw",
		"--numstat",
		"-z",
		"--no-abbrev",
		"--find-renames=100%",
		"--find-copies=100%",
		"--find-copies-harder",
		"--no-relative",
		"--no-ext-diff",
		"--no-textconv",
		"--ignore-submodules=none",
		"--diff-algorithm=myers",
		"--no-indent-heuristic",
		mergeBase,
		head,
		"--",
	).split("\0");
	if (fields.pop() !== "") throw Error("Incomplete Git diff.");
	const changed = new Map<
		string,
		Omit<ChangedFile, "addedLines" | "removedLines">
	>();
	let index = 0;
	while (index < fields.length) {
		const header = rawHeader.exec(fields[index]);
		if (!header) break;
		index++;
		const [, beforeMode, afterMode, beforeOid, afterOid, status] = header;
		const kind = status[0] as ChangedFile["kind"];
		const previousPath = status.length > 1 ? fields[index++] : undefined;
		const path = fields[index++];
		if (
			!path ||
			unsafePathCharacters.test(path) ||
			changed.has(path) ||
			(previousPath !== undefined &&
				(!previousPath || unsafePathCharacters.test(previousPath)))
		)
			throw Error("Unsupported Git diff path.");
		changed.set(path, {
			path,
			previousPath,
			kind,
			beforeMode,
			afterMode,
			beforeOid,
			afterOid,
		});
	}
	const files: ChangedFile[] = [];
	while (index < fields.length) {
		const match = numstat.exec(fields[index++]);
		if (!match) throw Error("Unsupported Git diff statistics.");
		const [, added, removed, directPath] = match;
		const previousPath = directPath ? undefined : fields[index++];
		const path = directPath || fields[index++];
		const file = changed.get(path);
		if (
			!file ||
			file.previousPath !== previousPath ||
			(added === "-") !== (removed === "-")
		)
			throw Error("Inconsistent Git diff statistics.");
		changed.delete(path);
		files.push({
			...file,
			addedLines: added === "-" ? null : Number(added),
			removedLines: removed === "-" ? null : Number(removed),
		});
	}
	if (changed.size) throw Error("Incomplete Git diff statistics.");
	return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const pathRules = [
	{
		path: /(?:^|\/)\.kiros\/|(?:^|\/)(?:CODEOWNERS|pr-risk(?:[.-][^/]*)?)$/i,
		reason: "review or merge policy",
	},
	{
		path: /(?:^|\/)(?:\.github|\.circleci|\.buildkite|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.ya?ml|\.gitattributes|\.gitmodules|infra(?:structure)?|deploy(?:ments?)?|k8s|kubernetes|terraform|Dockerfile|compose\.ya?ml)(?:[/_.-]|$)/i,
		reason: "CI, deployment or repository configuration",
	},
	{
		path: /(?:^|\/)(?:package(?:-lock)?\.json|(?:bun|yarn|pnpm|Cargo|Pipfile|poetry|uv)\.lockb?|pnpm-lock\.yaml|Cargo\.toml|go\.(?:mod|sum)|pyproject\.toml|requirements[^/]*\.txt|Gemfile(?:\.lock)?|composer\.(?:json|lock)|pom\.xml|(?:build|settings)\.gradle(?:\.kts)?|[^/]+\.csproj|mix\.exs)(?:$|\/)/i,
		reason: "dependency declaration or lockfile",
	},
	{
		path: /(?:^|\/)(?:auth(?:entication|orization)?|oauth|sso|sessions?|permissions?|access[-_]?control|rbac|privacy|pii|personal[-_]?data|billing|payments?|checkout|refunds?|money|migrations?|secrets?|credentials?|security|\.env(?:rc)?)(?:[/_.-]|$)|\.(?:sql|pem|key)$/i,
		reason:
			"authentication, permissions, privacy, payments, migration or security",
	},
	{
		path: /(?:^|\/)(?:\.agents|\.claude|\.cursor|skills)(?:\/|$)|(?:^|\/)(?:AGENTS|CLAUDE|SKILL)\.md$/i,
		reason: "agent instructions or skills",
	},
	{
		path: /(?:^|\/)(?:schemas?|data|api|contracts?|interfaces?|routes?|public)(?:[/_.-]|$)|(?:^|\/)(?:index|mod)\.[cm]?[jt]sx?$/i,
		reason: "data, schema or public contract path",
	},
] as const;

const testDirectory = /(?:^|\/)(?:__tests__|tests?|specs?|e2e)\//i;
const testFileName =
	/(?:^|\/)(?:test_[^/]+\.py|[^/]+(?:\.(?:test|spec)\.[^/]+|_test\.(?:go|py|rb|dart)|_spec\.rb|Test\.(?:java|kt|php|cs)|Tests\.swift))$/i;

function isTestPath(path: string) {
	return testDirectory.test(path) || testFileName.test(path);
}

const newTestPath = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const sourcePath = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift)$/i;

function checkFile(file: ChangedFile, policy: RiskPolicy) {
	const { path, previousPath, kind, beforeMode, afterMode, addedLines } = file;
	const paths = previousPath ? [previousPath, path] : [path];
	if (
		afterMode !== "100644" ||
		(beforeMode !== "000000" && beforeMode !== afterMode)
	)
		return {
			blocked: "deletion, executable, mode change or other special file",
		};
	if (addedLines === null) return { blocked: "binary diff" };
	const matched = pathRules.find((rule) =>
		paths.some((name) => rule.path.test(name)),
	);
	if (matched) return { blocked: matched.reason };
	if (
		policy.humanReviewPaths.some((rule) =>
			paths.some((name) =>
				rule.endsWith("/") ? name.startsWith(rule) : name === rule,
			),
		)
	)
		return { blocked: "project policy requires human review" };
	if (kind !== "A" && kind !== "C" && isTestPath(previousPath ?? path))
		return { blocked: "existing test changed" };
	if (kind === "R" && previousPath && file.beforeOid === file.afterOid) {
		if (
			(sourcePath.test(path) || sourcePath.test(previousPath)) &&
			(posix.dirname(path) !== posix.dirname(previousPath) ||
				posix.extname(path) !== posix.extname(previousPath))
		)
			return { blocked: "source rename changes directory or extension" };
		return { eligible: "exact rename with unchanged contents" };
	}
	if (kind === "A" && newTestPath.test(path)) return { eligible: "new test" };
	return {
		blocked:
			kind === "C" ? "file copy" : "neither a new test nor an exact rename",
	};
}

export function assessRisk(
	root: string,
	base: string,
	head: string,
	policy: RiskPolicy,
	proof?: MergeProof,
): RiskAssessment {
	const blocked: string[] = [];
	const eligible: string[] = [];
	try {
		const files = readRiskDiff(root, base, head);
		if (proof) {
			const issue = checkMergeProof(files, proof);
			if (issue) blocked.push(issue);
		}
		if (!files.length) blocked.push("The PR diff is empty.");
		for (const file of files) {
			const label = file.previousPath
				? `${file.previousPath} → ${file.path}`
				: file.path;
			const result = checkFile(file, policy);
			if (result.blocked) blocked.push(`${label}: ${result.blocked}.`);
			else eligible.push(`${label}: ${result.eligible}.`);
		}
	} catch {
		blocked.push("The committed Git diff could not be read completely.");
	}
	if (!policy.allowTestsAndRenames)
		blocked.push("This project requires human review for every PR.");
	return blocked.length
		? { policy, disposition: "human-review", reasons: blocked }
		: { policy, disposition: "auto-merge-eligible", reasons: eligible };
}
