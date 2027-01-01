import type { ChangedFile } from "./pr-risk";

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

export function checkMergeProof(
	files: ChangedFile[],
	proof: MergeProof,
): string | null {
	if (proof.outsideScope.length)
		return "The delivery review declares changes outside the requested scope.";
	if (proof.unverified.length)
		return "The delivery review declares unverified work.";
	const scope = new Set(proof.scopePaths);
	for (const { path, kind, previousPath } of files) {
		if (!scope.has(path)) return `Undeclared change: ${path}.`;
		if (kind === "R" && previousPath && !scope.has(previousPath))
			return `Undeclared rename source: ${previousPath}.`;
	}
	return null;
}
