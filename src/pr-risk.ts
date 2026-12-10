import { execFileSync } from "node:child_process";

type Level = 1 | 2 | 3 | 4 | 5;

export type RiskPolicy = {
	mergeBelow: 2 | 3 | 4 | 5 | null;
	lowRiskPaths: string[];
};

export type RiskAssessment = {
	level: Level | null;
	reasons: string[];
	disposition: "human-review" | "auto-merge-eligible";
	policy: RiskPolicy;
};

export const defaultRiskPolicy: RiskPolicy = {
	mergeBelow: null,
	lowRiskPaths: [],
};

const unsafePathCharacters = /[\p{Cc}\p{Cf}]/u;
const staticExtension = /\.(md|txt)$/i;

export function validateRiskPolicy(value: unknown): RiskPolicy {
	if (!value || typeof value !== "object")
		throw Error("Expected a PR risk policy.");
	const { mergeBelow, lowRiskPaths } = value as Partial<RiskPolicy>;
	if (
		mergeBelow !== null &&
		mergeBelow !== 2 &&
		mergeBelow !== 3 &&
		mergeBelow !== 4 &&
		mergeBelow !== 5
	)
		throw Error("mergeBelow must be null or a risk threshold from 2 to 5.");
	if (
		!Array.isArray(lowRiskPaths) ||
		!lowRiskPaths.every(
			(path) =>
				typeof path === "string" &&
				staticExtension.test(path) &&
				!unsafePathCharacters.test(path) &&
				!/[*?[\]\\]/u.test(path) &&
				path.split("/").every((part) => part && part !== "." && part !== ".."),
		)
	)
		throw Error(
			"lowRiskPaths must list exact repository-relative .md or .txt paths.",
		);
	return { mergeBelow, lowRiskPaths: [...new Set(lowRiskPaths)].sort() };
}

type ChangedFile = {
	path: string;
	beforeMode: string;
	afterMode: string;
	beforeOid: string;
	afterOid: string;
	lineChanges: number | null;
};

const fullOid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const rawHeader = /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]+) ([a-f0-9]+) [AMDT]$/;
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

function readDiff(root: string, base: string, head: string): ChangedFile[] {
	const fields = readGit(
		root,
		"diff",
		"--raw",
		"--numstat",
		"-z",
		"--no-abbrev",
		"--no-renames",
		"--no-relative",
		"--no-ext-diff",
		"--no-textconv",
		"--ignore-submodules=none",
		"--diff-algorithm=myers",
		"--no-indent-heuristic",
		base,
		head,
		"--",
	).split("\0");
	if (fields.pop() !== "") throw Error("Incomplete Git diff.");
	const changed = new Map<string, Omit<ChangedFile, "lineChanges">>();
	let index = 0;
	while (index < fields.length) {
		const header = rawHeader.exec(fields[index]);
		if (!header) break;
		const path = fields[index + 1];
		if (!path || unsafePathCharacters.test(path) || changed.has(path))
			throw Error("Unsupported Git diff path.");
		const [, beforeMode, afterMode, beforeOid, afterOid] = header;
		changed.set(path, { path, beforeMode, afterMode, beforeOid, afterOid });
		index += 2;
	}
	const files = fields.slice(index).map((field) => {
		const match = numstat.exec(field);
		if (!match) throw Error("Unsupported Git diff statistics.");
		const [, added, removed, path] = match;
		const file = changed.get(path);
		if (!file) throw Error("Inconsistent Git diff statistics.");
		changed.delete(path);
		return {
			...file,
			lineChanges:
				added === "-" || removed === "-"
					? null
					: Number(added) + Number(removed),
		};
	});
	if (changed.size) throw Error("Incomplete Git diff statistics.");
	return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const pathRules = [
	{
		level: 5,
		path: /(?:^|\/)\.kiros\/|(?:^|\/)(?:CODEOWNERS|pr-risk(?:[.-][^/]*)?)$/i,
		reason: "review or merge policy",
	},
	{
		level: 4,
		path: /(?:^|\/)(?:\.github|\.circleci|\.gitlab-ci\.yml|Jenkinsfile|\.gitattributes|\.gitmodules)(?:\/|$)/i,
		reason: "CI or repository configuration",
	},
	{
		level: 4,
		path: /(?:^|\/)(?:package(?:-lock)?\.json|(?:bun|yarn|pnpm|Cargo|Pipfile|poetry|uv)\.lockb?|pnpm-lock\.yaml|Cargo\.toml|go\.(?:mod|sum)|pyproject\.toml|requirements[^/]*\.txt|Gemfile(?:\.lock)?|composer\.(?:json|lock))(?:$|\/)/i,
		reason: "dependency declaration or lockfile",
	},
	{
		level: 4,
		path: /(?:^|\/)(?:migrations?|schemas?|data|auth|permissions?|polic(?:y|ies))(?:\/|\.|$)|\.sql$/i,
		reason: "data, schema or permission change",
	},
] as const;

const testPath = /(?:^|\/)tests?\/.*\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const staticFilesLimit = 5;
const staticLinesLimit = 100;
const staticBlobLimit = 64 * 1024;
const binaryTextCharacters = /[\p{Cc}--[\t\n\r]]/v;

function isSmallText(root: string, oid: string) {
	return (
		Number(readGit(root, "cat-file", "-s", oid).trim()) <= staticBlobLimit &&
		!binaryTextCharacters.test(readGit(root, "cat-file", "blob", oid))
	);
}

function assessment(
	policy: RiskPolicy,
	level: Level | null,
	reasons: string[],
): RiskAssessment {
	return {
		level,
		reasons,
		policy,
		disposition:
			level !== null && policy.mergeBelow !== null && level < policy.mergeBelow
				? "auto-merge-eligible"
				: "human-review",
	};
}

export function assessRisk(
	root: string,
	base: string,
	head: string,
	policy: RiskPolicy,
): RiskAssessment {
	try {
		if (!fullOid.test(base) || !fullOid.test(head))
			return assessment(policy, null, [
				"Full target and head commits are required.",
			]);
		if (
			readGit(root, "rev-parse", "--is-shallow-repository").trim() !== "false"
		)
			return assessment(policy, null, ["Git history is shallow."]);
		const mergeBase = readGit(root, "merge-base", "--all", base, head).trim();
		if (!fullOid.test(mergeBase))
			return assessment(policy, null, [
				"Target and head lack a unique merge base.",
			]);
		const files = readDiff(root, mergeBase, head);
		if (!files.length)
			return assessment(policy, null, ["The PR diff is empty."]);

		const withinStaticBudget =
			files.length <= staticFilesLimit &&
			files.reduce((lines, file) => lines + (file.lineChanges ?? 0), 0) <=
				staticLinesLimit;
		const lowRiskPaths = new Set(policy.lowRiskPaths);
		const reasons: string[] = [];
		let level: Level = 1;
		for (const file of files) {
			const { path, beforeMode, afterMode, lineChanges, beforeOid, afterOid } =
				file;
			const record = (floor: Level, reason: string) => {
				if (floor > level) level = floor;
				reasons.push(`Level ${floor}: ${path} (${reason}).`);
			};
			const isPlainFile =
				afterMode === "100644" &&
				(beforeMode === "000000" || beforeMode === afterMode);
			if (!isPlainFile) {
				record(5, "deletion, executable, mode change or other special file");
			} else if (lineChanges === null) {
				record(5, "binary diff");
			}
			const matched = pathRules.filter((rule) => rule.path.test(path));
			for (const rule of matched) record(rule.level, rule.reason);
			if (!isPlainFile || lineChanges === null || matched.length) continue;

			if (
				lowRiskPaths.has(path) &&
				staticExtension.test(path) &&
				withinStaticBudget &&
				isSmallText(root, afterOid) &&
				(beforeMode === "000000" || isSmallText(root, beforeOid))
			) {
				record(1, "allowlisted static text within the size limit");
			} else if (testPath.test(path)) {
				record(2, "test change");
			} else {
				record(3, "change outside the low-risk content and test rules");
			}
		}
		return assessment(policy, level, reasons);
	} catch {
		return assessment(policy, null, [
			"The committed Git diff could not be read completely.",
		]);
	}
}
