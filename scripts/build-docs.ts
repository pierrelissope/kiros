import { dirname, relative, resolve } from "node:path";

const repo = "https://github.com/pierrelissope/kiros";
const sections = [
	["", "README.md", "Overview", "docs/fr.md", "Présentation"],
	[
		"get-started",
		"docs/get-started.md",
		"Get started",
		"docs/fr/demarrer.md",
		"Démarrer",
	],
	[
		"how-it-works",
		"docs/how-it-works.md",
		"How it works",
		"docs/fr/fonctionnement.md",
		"Fonctionnement",
	],
	[
		"examples",
		"docs/examples.md",
		"Examples",
		"docs/fr/exemples.md",
		"Exemples",
	],
	[
		"build",
		"docs/build-on-the-api.md",
		"Build on the API",
		"docs/fr/construire.md",
		"Construire sur l’API",
	],
	["api", "docs/api.md", "API reference", "docs/fr/api.md", "Référence API"],
	[
		"contribute",
		"CONTRIBUTING.md",
		"Contribute",
		"docs/fr/contribuer.md",
		"Contribuer",
	],
	["v2", "docs/v2.md", "Migrate from v2", "docs/fr/v2.md", "Migration v2"],
];
const pages = sections.flatMap(([slug, en, name, fr, nom]) =>
	[
		{ lang: "en", source: en, label: name },
		{ lang: "fr", source: fr, label: nom },
	].map((page) => ({
		...page,
		slug,
		output: [page.lang === "fr" ? "fr" : "", slug, "index.html"]
			.filter(Boolean)
			.join("/"),
	})),
);
const css = await Bun.file("scripts/docs.css").text();
await Bun.write("dist/docs/docs.css", css);
for (const page of pages) {
	const french = page.lang === "fr";
	const local = pages.filter((p) => p.lang === page.lang);
	const other = pages.find((p) => p.slug === page.slug && p.lang !== page.lang);
	if (!other) throw Error(`Missing translation for ${page.source}`);
	const link = (file: string) => relative(dirname(page.output), file);
	async function render(markdown: string) {
		const html = Bun.markdown.html(markdown);
		const processor = new HTMLRewriter().on("a[href]", {
			async element(el) {
				const href = el.getAttribute("href");
				if (!href || href.startsWith("#") || href.startsWith("https://"))
					return;
				const file = relative(
					process.cwd(),
					resolve(dirname(page.source), href),
				);
				const target = pages.find((p) => p.source === file);
				if (target) el.setAttribute("href", link(target.output));
				else if (await Bun.file(file).exists())
					el.setAttribute("href", `${repo}/blob/main/${file}`);
				else throw Error(`Broken link in ${page.source}: ${href}`);
			},
		});
		return processor.transform(new Response(html)).text();
	}
	const markdown = await Bun.file(page.source).text();
	const heading = markdown.split("\n", 1)[0].slice(2);
	const title = page.slug
		? `${heading} · Kiros`
		: french
			? "Kiros · Ta software factory"
			: "Kiros · Your software factory";
	const sidebar = local
		.map(
			(p) =>
				`<a href="${link(p.output)}"${p === page ? ' aria-current="page"' : ""}>${p.label}</a>`,
		)
		.join("");
	let content: string;
	if (page.slug)
		content = `<div class="guide"><aside><nav aria-label="Documentation">${sidebar}</nav></aside><article>${await render(markdown)}</article></div>`;
	else {
		const [, pitch, lead, actions, ...rest] = markdown.split("\n\n");
		const steps = french
			? [
					["Objectif", "Corriger l’export vide"],
					["Pratique du projet", "Vérifier le cas de la liste vide"],
					["Livraison", "Draft PR et revue du correctif"],
				]
			: [
					["Objective", "Fix the empty export"],
					["Project practice", "Check the empty-list case"],
					["Delivery", "Draft PR with a review"],
				];
		content = `<section class="hero"><div><h1>${Bun.escapeHTML(pitch.replaceAll("**", ""))}</h1>${await render(lead)}<div class="actions">${await render(actions)}</div></div><figure><figcaption>${french ? "Parcours d’un objectif" : "An objective through Kiros"}</figcaption><ol>${steps.map(([k, v]) => `<li><small>${k}</small><strong>${v}</strong></li>`).join("")}</ol></figure></section><div class="guide"><aside><nav aria-label="Documentation">${sidebar}</nav></aside><article>${await render(rest.join("\n\n"))}</article></div>`;
	}
	await Bun.write(
		`dist/docs/${page.output}`,
		`<!doctype html>
<html lang="${page.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${Bun.escapeHTML(title)}</title><link rel="stylesheet" href="${link("docs.css")}"></head><body>
<a class="skip" href="#content">${french ? "Aller au contenu" : "Skip to content"}</a>
<header><div class="bar"><a class="brand" href="${link(local[0].output)}"><span aria-hidden="true">K</span>Kiros</a>
<nav><a href="${link(local[1].output)}">Docs</a><a href="${link(other.output)}" lang="${other.lang}">${french ? "English" : "Français"}</a><a href="${repo}">GitHub ↗</a></nav></div></header>
<main id="content">${content}</main><footer><span>Kiros</span><a href="${repo}/blob/main/LICENSE">${french ? "Licence MIT" : "MIT license"}</a></footer>
</body></html>`,
	);
}
