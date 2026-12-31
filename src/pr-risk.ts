import { execFileSync } from "node:child_process";
import { posix } from "node:path";

const levels = [1, 2, 3, 4, 5] as const;
type Level = (typeof levels)[number];

export type RiskPolicy = {
	mergeBelow: 2 | 3 | 4 | 5 | null;
	lowRiskPaths: string[];
	mode: "observe" | "automatic";
	humanReviewPaths: string[];
	disabledLevels: Level[];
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
	mode: "observe",
	humanReviewPaths: [],
	disabledLevels: [],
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
	if (!value || typeof value !== "object")
		throw Error("Expected a PR risk policy.");
	const {
		mergeBelow,
		lowRiskPaths,
		mode = "observe",
		humanReviewPaths = [],
		disabledLevels = [],
	} = value as Partial<RiskPolicy>;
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
		!lowRiskPaths.every((path) => exactPath(path) && staticExtension.test(path))
	)
		throw Error(
			"lowRiskPaths must list exact repository-relative .md or .txt paths.",
		);
	if (mode !== "observe" && mode !== "automatic")
		throw Error("mode must be observe or automatic.");
	if (
		!Array.isArray(humanReviewPaths) ||
		!humanReviewPaths.every(
			(path) => typeof path === "string" && exactPath(path.replace(/\/$/, "")),
		)
	)
		throw Error(
			"humanReviewPaths must list exact paths or directories ending in /.",
		);
	if (
		!Array.isArray(disabledLevels) ||
		!disabledLevels.every((level) => levels.includes(level))
	)
		throw Error("disabledLevels must list risk levels from 1 to 5.");
	return {
		mergeBelow,
		lowRiskPaths: [...new Set(lowRiskPaths)].sort(),
		mode,
		humanReviewPaths: [...new Set(humanReviewPaths)].sort(),
		disabledLevels: [...new Set(disabledLevels)].sort(),
	};
}

type ChangedFile = {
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

function gitBytes(root: string, args: string[], input?: string) {
	return execFileSync("git", ["--no-replace-objects", ...args], {
		cwd: root,
		env: { ...process.env, GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1" },
		input,
		stdio: [input ? "pipe" : "ignore", "pipe", "pipe"],
		maxBuffer: 8 * 1024 * 1024,
	});
}

function readGit(root: string, ...args: string[]) {
	return textDecoder.decode(gitBytes(root, args));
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
		level: 5,
		path: /(?:^|\/)\.kiros\/|(?:^|\/)(?:CODEOWNERS|pr-risk(?:[.-][^/]*)?)$/i,
		reason: "review or merge policy",
	},
	{
		level: 5,
		path: /(?:^|\/)(?:\.github|\.circleci|\.buildkite|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.ya?ml|\.gitattributes|\.gitmodules|infra(?:structure)?|deploy(?:ments?)?|k8s|kubernetes|terraform|Dockerfile|compose\.ya?ml)(?:[/_.-]|$)/i,
		reason: "CI, deployment or repository configuration",
	},
	{
		level: 5,
		path: /(?:^|\/)(?:package(?:-lock)?\.json|(?:bun|yarn|pnpm|Cargo|Pipfile|poetry|uv)\.lockb?|pnpm-lock\.yaml|Cargo\.toml|go\.(?:mod|sum)|pyproject\.toml|requirements[^/]*\.txt|Gemfile(?:\.lock)?|composer\.(?:json|lock)|pom\.xml|(?:build|settings)\.gradle(?:\.kts)?|[^/]+\.csproj|mix\.exs)(?:$|\/)/i,
		reason: "dependency declaration or lockfile",
	},
	{
		level: 5,
		path: /(?:^|\/)(?:auth(?:entication|orization)?|oauth|sso|sessions?|permissions?|access[-_]?control|rbac|privacy|pii|personal[-_]?data|billing|payments?|checkout|refunds?|money|migrations?|secrets?|credentials?|security|\.env(?:rc)?)(?:[/_.-]|$)|\.(?:sql|pem|key)$/i,
		reason:
			"authentication, permissions, privacy, payments, migration or security",
	},
	{
		level: 5,
		path: /(?:^|\/)(?:\.agents|\.claude|\.cursor|skills)(?:\/|$)|(?:^|\/)(?:AGENTS|CLAUDE|SKILL)\.md$/i,
		reason: "agent instructions or skills",
	},
	{
		level: 4,
		path: /(?:^|\/)(?:schemas?|data|api|contracts?|interfaces?|routes?|public)(?:[/_.-]|$)|(?:^|\/)(?:index|mod)\.[cm]?[jt]sx?$/i,
		reason: "data, schema or public contract path",
	},
] as const;

const testPath = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const sourcePath = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift)$/i;
const inspectModule = /\.[cm]?[jt]sx?$/i;
const importTarget =
	/\b(?:from\s*|(?:require|import)\s*\(\s*|import\s*)["']([^"'\r\n]+)["']/g;
const publicDeclaration =
	/(?:^|\n)[ \t]*(?:export\b|(?:module\.exports\b|exports\.))[^\r\n]*/g;
const staticFilesLimit = 5;
const staticLinesLimit = 100;
const staticBlobLimit = 64 * 1024;
const moduleBlobLimit = 256 * 1024;
const binaryTextCharacters = /[\p{Cc}--[\t\n\r]]/v;

function readSmallText(root: string, oid: string, limit: number) {
	if (Number(readGit(root, "cat-file", "-s", oid).trim()) > limit) return null;
	const content = readGit(root, "cat-file", "blob", oid);
	return binaryTextCharacters.test(content) ? null : content;
}

function staticEdits(root: string, file: ChangedFile) {
	const before =
		file.kind === "A"
			? ""
			: readSmallText(root, file.beforeOid, staticBlobLimit);
	const after = readSmallText(root, file.afterOid, staticBlobLimit);
	if (before === null || after === null) return null;
	const lines = new Map<string, number>();
	for (const line of before.match(/[^\n]*\n|[^\n]+$/g) ?? [])
		lines.set(line, (lines.get(line) ?? 0) - 1);
	for (const line of after.match(/[^\n]*\n|[^\n]+$/g) ?? [])
		lines.set(line, (lines.get(line) ?? 0) + 1);
	return [...lines.values()].reduce(
		(total, count) => total + Math.abs(count),
		0,
	);
}

const moduleBatchLimit = 512;
const batchContentLimit = 7 * 1024 * 1024;

function moduleSizes(root: string, files: ChangedFile[]) {
	const ids = [
		...new Set(files.flatMap((file) => [file.beforeOid, file.afterOid])),
	];
	if (!ids.every((id) => fullOid.test(id)))
		throw Error("Invalid module object ID.");
	const output = gitBytes(
		root,
		["cat-file", "--batch-check"],
		`${ids.join("\n")}\n`,
	);
	const lines = textDecoder.decode(output).split("\n");
	if (lines.pop() !== "" || lines.length !== ids.length)
		throw Error("Incomplete Git size response.");
	const sizes = new Map<string, number>();
	for (const [i, id] of ids.entries()) {
		const match = /^([a-f0-9]+) blob (0|[1-9][0-9]*)$/.exec(lines[i]);
		if (!match || match[1] !== id || !Number.isSafeInteger(Number(match[2])))
			throw Error("Invalid Git blob size.");
		sizes.set(id, Number(match[2]));
	}
	return sizes;
}

function moduleTexts(root: string, sizes: Map<string, number>) {
	const texts = new Map<string, string | null>();
	if (!sizes.size) return texts;
	const raw = gitBytes(
		root,
		["cat-file", "--batch"],
		`${[...sizes.keys()].join("\n")}\n`,
	);
	let offset = 0;
	for (const [id, size] of sizes) {
		const header = Buffer.from(`${id} blob ${size}\n`);
		const start = offset + header.length;
		const end = start + size;
		if (!raw.subarray(offset, start).equals(header) || raw[end] !== 10)
			throw Error("Invalid Git blob response.");
		const text = textDecoder.decode(raw.subarray(start, end));
		texts.set(id, binaryTextCharacters.test(text) ? null : text);
		offset = end + 1;
	}
	if (offset !== raw.length) throw Error("Unexpected data after Git blobs.");
	return texts;
}

function moduleSignals(root: string, files: ChangedFile[]) {
	try {
		const sizes = moduleSizes(root, files);
		const signals = [];
		let first = 0;
		while (first < files.length) {
			const batch = new Map<string, number>();
			let bytes = 0;
			let last = first;
			while (
				last < files.length &&
				bytes <= batchContentLimit - 2 * moduleBlobLimit
			) {
				const file = files[last++];
				for (const id of [file.beforeOid, file.afterOid]) {
					const size = sizes.get(id);
					if (size === undefined || size > moduleBlobLimit || batch.has(id))
						continue;
					batch.set(id, size);
					bytes += size;
				}
			}
			const texts = moduleTexts(root, batch);
			for (const file of files.slice(first, last))
				signals.push(
					architectureSignal(
						texts.get(file.beforeOid) ?? null,
						texts.get(file.afterOid) ?? null,
					),
				);
			first = last;
		}
		return signals;
	} catch {
		return files.map((file) =>
			architectureSignal(
				readSmallText(root, file.beforeOid, moduleBlobLimit),
				readSmallText(root, file.afterOid, moduleBlobLimit),
			),
		);
	}
}

function architectureSignal(before: string | null, after: string | null) {
	if (before === null || after === null)
		return "module declarations could not be compared";
	const oldExports = [...before.matchAll(publicDeclaration)]
		.map(([line]) => line.trim())
		.sort();
	const newExports = [...after.matchAll(publicDeclaration)]
		.map(([line]) => line.trim())
		.sort();
	if (JSON.stringify(oldExports) !== JSON.stringify(newExports))
		return "export declaration changed";
	if (
		oldExports.some((line) =>
			/\b(?:interface|type|class|function)\b/.test(line),
		)
	)
		return "exported source changed and its contract needs review";
	const oldImports = new Set(
		[...before.matchAll(importTarget)].map(([, target]) => target),
	);
	return [...after.matchAll(importTarget)].some(
		([, target]) => !oldImports.has(target),
	)
		? "new import target"
		: null;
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
			level !== null &&
			policy.mergeBelow !== null &&
			level < policy.mergeBelow &&
			!policy.disabledLevels.includes(level)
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
		const files = readRiskDiff(root, base, head);
		if (!files.length)
			return assessment(policy, null, ["The PR diff is empty."]);

		const lowRiskPaths = new Set(policy.lowRiskPaths);
		const staticCandidateCount = files.filter(
			(file) =>
				lowRiskPaths.has(file.path) && (file.kind === "A" || file.kind === "M"),
		).length;
		const reasons: string[] = [];
		const modules: (ChangedFile & { reasonIndex: number })[] = [];
		const staticChanges: { path: string; edits: number }[] = [];
		let level: Level = 1;
		const record = (
			floor: Level,
			path: string,
			reason: string,
			index = reasons.length,
		) => {
			if (floor > level) level = floor;
			reasons[index] = `Level ${floor}: ${path} (${reason}).`;
		};
		for (const file of files) {
			const { path, previousPath, kind, beforeMode, afterMode, addedLines } =
				file;
			const paths = previousPath ? [previousPath, path] : [path];
			const label = paths.join(" → ");
			const isPlainFile =
				afterMode === "100644" &&
				(beforeMode === "000000" || beforeMode === afterMode);
			if (!isPlainFile) {
				record(
					5,
					label,
					"deletion, executable, mode change or other special file",
				);
			} else if (addedLines === null) {
				record(5, label, "binary diff");
			}
			const matched = pathRules.filter((rule) =>
				paths.some((name) => rule.path.test(name)),
			);
			for (const rule of matched) record(rule.level, label, rule.reason);
			const needsHuman = policy.humanReviewPaths.some((rule) =>
				paths.some((name) =>
					rule.endsWith("/") ? name.startsWith(rule) : name === rule,
				),
			);
			if (needsHuman) record(5, label, "project policy requires human review");
			if (!isPlainFile || addedLines === null || matched.length || needsHuman)
				continue;
			if (kind === "R") {
				const sourceMoved =
					!!previousPath &&
					(sourcePath.test(path) || sourcePath.test(previousPath)) &&
					(posix.dirname(path) !== posix.dirname(previousPath) ||
						posix.extname(path) !== posix.extname(previousPath));
				record(
					sourceMoved ? 4 : 2,
					label,
					sourceMoved
						? "exact source rename in a different module context"
						: "exact rename with unchanged contents",
				);
				continue;
			}
			if (kind === "C") {
				record(
					paths.some((name) => sourcePath.test(name)) ? 4 : 3,
					label,
					"exact copy with unchanged contents and a new path",
				);
				continue;
			}
			if (testPath.test(path)) {
				record(2, path, "test change");
				continue;
			}
			const edits =
				staticCandidateCount <= staticFilesLimit && lowRiskPaths.has(path)
					? staticEdits(root, file)
					: null;
			if (edits !== null) {
				staticChanges.push({ path, edits });
				continue;
			}
			if (kind === "A" && sourcePath.test(path)) {
				record(4, path, "new source module");
				continue;
			}
			if (kind === "M" && inspectModule.test(path))
				modules.push({ ...file, reasonIndex: reasons.length });
			record(3, path, "change outside the low-risk content and test rules");
		}
		for (let i = 0; i < modules.length; i += moduleBatchLimit) {
			const chunk = modules.slice(i, i + moduleBatchLimit);
			const signals = moduleSignals(root, chunk);
			for (const [j, signal] of signals.entries()) {
				if (signal) record(4, chunk[j].path, signal, chunk[j].reasonIndex);
			}
		}
		const withinStaticBudget =
			staticChanges.reduce((sum, { edits }) => sum + edits, 0) <=
			staticLinesLimit;
		for (const { path } of staticChanges) {
			if (withinStaticBudget)
				record(1, path, "allowlisted static text within the size limit");
			else record(3, path, "allowlisted static text exceeds the size limit");
		}
		if (policy.disabledLevels.includes(level))
			reasons.push(
				`Project policy disables automatic merge for level ${level}.`,
			);
		return assessment(policy, level, reasons);
	} catch {
		return assessment(policy, null, [
			"The committed Git diff could not be read completely.",
		]);
	}
}
