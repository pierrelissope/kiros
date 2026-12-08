import type { Review } from "./review";

const tag = (name: string) => (children: string) =>
	`<${name}>${children}</${name}>`;

function webLink(children: string, href: string) {
	const url = URL.parse(href);
	if (!url || (url.protocol !== "https:" && url.protocol !== "http:"))
		return children;
	return `<a href="${Bun.escapeHTML(url.href)}" target="_blank" rel="noopener noreferrer">${children || Bun.escapeHTML(url.href)}</a>`;
}

// Text and destinations are the only user-authored strings used by these HTML renderers.
const elements: Bun.markdown.RenderCallbacks = {
	text: (text) => Bun.escapeHTML(text),
	html: (text) => Bun.escapeHTML(text),
	heading: (children, { level }) => tag(`h${Math.min(level + 2, 6)}`)(children),
	paragraph: tag("p"),
	strong: tag("strong"),
	emphasis: tag("em"),
	strikethrough: tag("del"),
	blockquote: tag("blockquote"),
	hr: () => "<hr>",
	code: (children) => `<pre><code>${children}</code></pre>`,
	codespan: tag("code"),
	list: (children, { ordered, start }) =>
		ordered
			? `<ol start="${start ?? 1}">${children}</ol>`
			: `<ul>${children}</ul>`,
	listItem: (children, { checked }) =>
		`<li>${checked === undefined ? "" : checked ? "☑ " : "☐ "}${children}</li>`,
	table: tag("table"),
	thead: tag("thead"),
	tbody: tag("tbody"),
	tr: tag("tr"),
	th: tag("th"),
	td: tag("td"),
	link: (children, { href }) => webLink(children, href),
	image: (description, { src }) => webLink(description || "Image", src),
};

function reviewMarkdown(source: string) {
	return Bun.markdown.render(source, elements, {
		noHtmlBlocks: true,
		noHtmlSpans: true,
	});
}

export function renderWebReview(review: Review) {
	return {
		...review,
		reviewHtml: reviewMarkdown(review.review),
		deliverables: review.deliverables.map((item) => ({
			...item,
			bodyHtml: item.body ? reviewMarkdown(item.body) : "",
		})),
	};
}
