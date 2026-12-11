import { readRiskDiff } from "./pr-risk";

export type MergeProof = {
	scopePaths: string[];
	outsideScope: string[];
	unverified: string[];
};

function proofList(value: unknown, name: string): string[] {
	if (
		!Array.isArray(value) ||
		!value.every((item) => typeof item === "string" && item.trim())
	)
		throw Error(`Merge proof ${name} must be a list of nonempty strings.`);
	return value;
}

export function validateMergeProof(value: unknown): MergeProof {
	if (!value || typeof value !== "object")
		throw Error("Expected a merge proof.");
	const { scopePaths, outsideScope, unverified } = value as Partial<MergeProof>;
	const paths = proofList(scopePaths, "scopePaths");
	if (
		!paths.length ||
		paths.some(
			(path) =>
				/[\\\p{Cc}\p{Cf}]/u.test(path) ||
				path.split("/").some((part) => !part || part === "." || part === ".."),
		)
	)
		throw Error(
			"Merge proof scopePaths must list exact repository-relative file paths.",
		);
	return {
		scopePaths: [...new Set(paths)].sort(),
		outsideScope: proofList(outsideScope, "outsideScope"),
		unverified: proofList(unverified, "unverified"),
	};
}

const testDirectory = /(?:^|\/)(?:__tests__|tests?|specs?|e2e)\//i;
const testFileName =
	/(?:^|\/)(?:test_[^/]+\.py|[^/]+(?:\.(?:test|spec)\.[^/]+|_test\.(?:go|py|rb|dart)|_spec\.rb|Test\.(?:java|kt|php|cs)|Tests\.swift))$/i;

function testPath(path: string) {
	return testDirectory.test(path) || testFileName.test(path);
}

export function checkMergeProof(
	root: string,
	base: string,
	head: string,
	proof: MergeProof | undefined,
): string | null {
	if (!proof) return "A structured delivery review is required.";
	if (proof.outsideScope.length)
		return "The delivery review declares changes outside the requested scope.";
	if (proof.unverified.length)
		return "The delivery review declares unverified work.";

	const scope = new Set(proof.scopePaths);
	try {
		const files = readRiskDiff(root, base, head);
		if (!files.length) return "The pull request diff is empty.";
		for (const {
			path,
			previousPath,
			kind,
			beforeOid,
			afterOid,
			beforeMode,
		} of files) {
			if (!scope.has(path)) return `Undeclared change: ${path}.`;
			if (kind === "R" && previousPath && !scope.has(previousPath))
				return `Undeclared rename source: ${previousPath}.`;
			if (kind === "A" || kind === "C") continue;
			const oldPath = previousPath ?? path;
			if (!testPath(oldPath)) continue;
			if (!testPath(path))
				return `A test file moved outside recognized test paths: ${oldPath}.`;
			if (
				kind === "D" ||
				kind === "R" ||
				kind === "T" ||
				beforeOid !== afterOid ||
				!/^100[0-7]{3}$/.test(beforeMode)
			)
				return `An existing test changed and requires human review: ${oldPath}.`;
		}
		return null;
	} catch {
		return "The committed diff could not be verified against the delivery review.";
	}
}
