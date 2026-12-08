import { required } from "./project";

const kinds = ["pr", "patch", "report", "artifact"] as const;
export type Kind = (typeof kinds)[number];
export type Deliverable = { kind: Kind; title?: string; body?: string };

function kind(value: unknown): Kind {
	if (!kinds.includes(value as Kind))
		throw Error("Choose pr, patch, report or artifact.");
	return value as Kind;
}

export function requestedKinds(value: unknown): Kind[] {
	if (!Array.isArray(value)) throw Error("deliverables must be an array.");
	return [...new Set(value.map(kind))].sort();
}

export function resultItems(value: unknown): Deliverable[] {
	if (!Array.isArray(value)) throw Error("deliverables must be an array.");
	return value.map((item) => {
		if (typeof item === "string") return { kind: kind(item) };
		const type = kind(item?.kind);
		const title =
			item.title === undefined
				? undefined
				: required(item.title, "deliverable title");
		const body =
			item.body === undefined
				? undefined
				: required(item.body, "deliverable Markdown");
		return { kind: type, ...(title && { title }), ...(body && { body }) };
	});
}

export function requireKinds(expected: Kind[], actual: Kind[]) {
	const missing = expected.filter((k) => !actual.includes(k));
	if (missing.length)
		throw Error(`Missing requested deliverables: ${missing.join(", ")}.`);
}

// Older clients can still request a single delivery.
export function inputDeliverables(params: Record<string, unknown>) {
	if (params.delivery === undefined) return params.deliverables;
	if (params.deliverables !== undefined)
		throw Error("Use either delivery or deliverables.");
	return [kind(params.delivery)];
}
