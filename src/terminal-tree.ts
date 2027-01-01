export type TerminalNode = { address: string; state: string; parent?: string };

export function descendsFrom(
	terminal: TerminalNode,
	roots: Set<string>,
	byAddress: Map<string, TerminalNode>,
) {
	const seen = new Set([terminal.address]);
	let parent = terminal.parent;
	while (parent && !seen.has(parent)) {
		if (roots.has(parent)) return true;
		seen.add(parent);
		parent = byAddress.get(parent)?.parent;
	}
	return false;
}
