export function esc(value) {
	return String(value ?? "").replace(
		/[&<>"']/g,
		(char) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[char],
	);
}
export function icon(name, cssClass = "") {
	return (
		'<svg aria-hidden="true" class="' +
		esc(cssClass) +
		'"><use href="/icons.svg#i-' +
		esc(name) +
		'"></use></svg>'
	);
}
