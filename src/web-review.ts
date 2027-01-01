import reportCss from "../web/report-frame.css" with { type: "text" };
import reportScript from "../web/report-frame.js" with { type: "text" };
import type { Kiros } from "./core";
import { type Review, reviewPath } from "./review";

// Only the embedded reader gets this exact script. The artifact stays on
// an opaque origin, with no network, API, or parent DOM access.
function reviewPolicy(nonce: string | null) {
	const scripts = nonce ? `'nonce-${nonce}'` : "'none'";
	return `default-src 'none'; script-src ${scripts}; connect-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-popups allow-popups-to-escape-sandbox${nonce ? " allow-scripts" : ""}`;
}

export function serveReview(core: Kiros, url: URL, headers: HeadersInit) {
	const id = url.searchParams.get("objective");
	const number = Number(url.searchParams.get("number"));
	if (!id || !Number.isSafeInteger(number) || number < 1) return null;

	let review: Review;
	try {
		review = core.call({
			method: "result.get",
			params: { id, number },
		}) as Review;
	} catch {
		return null;
	}
	if (!review.html) return null;

	const download = url.searchParams.get("download") === "1";
	const nonce =
		!download && url.searchParams.get("mode") === "reader"
			? crypto.randomUUID()
			: null;
	const responseHeaders = new Headers(headers);
	responseHeaders.set("Content-Type", "text/html; charset=utf-8");
	responseHeaders.set("Content-Security-Policy", reviewPolicy(nonce));
	responseHeaders.set("X-DNS-Prefetch-Control", "off");
	if (download)
		responseHeaders.set(
			"Content-Disposition",
			`attachment; filename="kiros-review-${number}.html"`,
		);
	const response = new Response(review.html, { headers: responseHeaders });
	const pr = review.url && URL.parse(review.url);
	const risk = review.risk;
	const linkedPr = pr && ["http:", "https:"].includes(pr.protocol) ? pr : null;
	if (!nonce && !risk && !linkedPr) return response;
	const rewriter = new HTMLRewriter();
	if (nonce)
		rewriter.onDocument({
			end(document) {
				document.append(
					`<style>${reportCss}</style><script nonce="${nonce}">${reportScript}</script>`,
					{ html: true },
				);
			},
		});
	if (linkedPr)
		rewriter
			.on("[data-kiros-review-pr]", {
				element(slot) {
					slot.removeAttribute("hidden");
				},
			})
			.on("[data-kiros-review-pr] a", {
				element(link) {
					link.setAttribute("href", linkedPr.href);
					link.setAttribute("target", "_blank");
					link.setAttribute("rel", "noopener noreferrer");
				},
			});
	if (risk) {
		let french = false;
		rewriter
			.on("html", {
				element(page) {
					french = /^fr(?:-|$)/i.test(page.getAttribute("lang") ?? "");
				},
			})
			.on("dd[data-kiros-review-risk]", {
				element(slot) {
					const eligible = risk.disposition === "auto-merge-eligible";
					const decision = french
						? eligible
							? "Éligible à la fusion automatique"
							: "Revue humaine requise"
						: eligible
							? "Eligible for automatic merge"
							: "Human review required";
					const observe =
						eligible && risk.policy.mode === "observe"
							? french
								? " (mode observation)"
								: " (observation mode)"
							: "";
					const reasons = risk.reasons
						.map((reason) => `<li>${Bun.escapeHTML(reason)}</li>`)
						.join("");
					slot.prepend(
						`<p><strong>${decision}</strong>${observe}</p><ul>${reasons}</ul>`,
						{
							html: true,
						},
					);
				},
			});
	}
	return rewriter.transform(response);
}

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

export function renderWebReview(id: string, { html, ...review }: Review) {
	return {
		...review,
		...(html && { htmlPath: reviewPath(id, review.number) }),
		reviewHtml: reviewMarkdown(review.review),
		deliverables: review.deliverables.map((item) => ({
			...item,
			bodyHtml: item.body ? reviewMarkdown(item.body) : "",
		})),
	};
}
