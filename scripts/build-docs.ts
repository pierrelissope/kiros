import { dirname, relative, resolve } from "node:path";

const pages = new Map([
	["README.md", "index.html"],
	["docs/fr.md", "fr/index.html"],
	["docs/api.md", "api/index.html"],
	["docs/v2.md", "v2/index.html"],
]);

for (const [source, output] of pages) {
	const markdown = await Bun.file(source).text();
	const title = markdown.split("\n", 1)[0].replace(/^# /, "");
	const linkTo = (file: string) => relative(dirname(output), file);
	const content = Bun.markdown
		.html(markdown)
		.replace(/href="([^":#]+\.md)"/g, (_, href: string) => {
			const target = relative(process.cwd(), resolve(dirname(source), href));
			const page = pages.get(target);
			if (!page) throw Error(`Missing documentation page for ${target}`);
			return `href="${linkTo(page)}"`;
		});
	await Bun.write(
		`dist/docs/${output}`,
		`<!doctype html>
<html lang="${source === "docs/fr.md" ? "fr" : "en"}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${Bun.escapeHTML(title)}</title>
<style>
:root { color-scheme:light dark; font:1rem/1.6 system-ui,sans-serif }
body { max-width:52rem; margin:3rem auto; padding:0 1.25rem }
nav { display:flex; flex-wrap:wrap; gap:1.25rem }
pre,table { display:block; overflow-x:auto } pre,blockquote { padding:1rem; background:rgba(127,127,127,.1) }
blockquote { margin:1rem 0 } blockquote p { margin:0 }
th,td { text-align:left; padding:.35rem .65rem; border-bottom:1px solid #8886 }
</style>
<nav><a href="${linkTo("index.html")}" lang="en">English</a><a href="${linkTo("fr/index.html")}" lang="fr">Français</a><a href="https://github.com/pierrelissope/kiros">GitHub</a></nav>
<main>${content}</main>
</html>`,
	);
}
