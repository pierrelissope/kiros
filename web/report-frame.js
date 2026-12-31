// Runs inside the opaque report frame. No private conversation enters this document.
(() => {
	const report = document.querySelector("main") ?? document.body;
	const french = /^fr\b/i.test(document.documentElement.lang);
	const label = (fr, en) => (french ? fr : en);
	const action = label("Commenter", "Comment");
	const makeButton = (title, text = title) => {
		const button = document.createElement("button");
		button.type = "button";
		button.title = title;
		button.setAttribute("aria-label", title);
		button.textContent = text;
		return button;
	};
	const sections = [...report.querySelectorAll(":scope > h2")];
	if (sections.length > 1) {
		const toc = document.createElement("nav");
		toc.className = "report-index";
		toc.setAttribute("aria-label", label("Sommaire", "Contents"));
		for (const [i, section] of sections.entries()) {
			section.id ||= `kiros-section-${i}`;
			const link = document.createElement("a");
			link.textContent = section.textContent;
			link.href = `#${encodeURIComponent(section.id)}`;
			toc.append(link);
		}
		sections[0].before(toc);
		let current;
		function showSection() {
			const index = sections.findLastIndex(
				(section) => section.getBoundingClientRect().top <= 72,
			);
			const next = toc.children[Math.max(0, index)];
			if (next === current) return;
			current?.removeAttribute("aria-current");
			current = next;
			current.setAttribute("aria-current", "location");
			if (toc.scrollWidth > toc.clientWidth)
				toc.scrollLeft = current.offsetLeft - 16;
		}
		showSection();
		window.addEventListener("scroll", showSection);
	}

	// Block-level diff spans already make line breaks. Some earlier reports
	// also put a newline after every span.
	for (const line of report.querySelectorAll(".diff pre > span")) {
		if (line.nextSibling?.nodeType === Node.TEXT_NODE)
			line.nextSibling.textContent = line.nextSibling.textContent.replace(
				/^\n/,
				"",
			);
	}
	const blockSelector = "h1,h2,h3,p,pre,figure,dd,li";
	const blocks = [...report.querySelectorAll(blockSelector)];
	const nodes = [];
	const walker = document.createTreeWalker(report, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) nodes.push(walker.currentNode);
	const comment = makeButton(action);
	comment.className = "report-comment";
	comment.hidden = true;
	comment.setAttribute("aria-keyshortcuts", "Control+Alt+m Meta+Alt+m");
	document.body.append(comment);
	let passage;
	let active;
	function focus(anchor) {
		active?.removeAttribute("data-quoted");
		CSS.highlights?.delete("passage");
		if (anchor === null) return;
		const [index, from, start, to, end] = anchor.split(":").map(Number);
		const block = blocks[index];
		if (!block) return;
		for (const details of report.querySelectorAll("details"))
			if (details.contains(block)) details.open = true;
		active = block;
		active.setAttribute("data-quoted", "");
		let target = block;
		if (
			nodes[from] &&
			nodes[to] &&
			start <= nodes[from].length &&
			end <= nodes[to].length &&
			CSS.highlights
		) {
			const range = document.createRange();
			range.setStart(nodes[from], start);
			range.setEnd(nodes[to], end);
			CSS.highlights.set("passage", new Highlight(range));
			target = range;
		}
		const box = target.getBoundingClientRect();
		if (box.top < 54 || box.bottom > innerHeight)
			window.scrollBy(
				0,
				box.top - Math.max(58, (innerHeight - box.height) / 2),
			);
	}
	window.addEventListener("message", (event) => {
		if (
			event.source === window.parent &&
			event.data?.type === "report.focus" &&
			(event.data.anchor === null || typeof event.data.anchor === "string")
		)
			focus(event.data.anchor);
	});
	function discuss() {
		if (!passage) return;
		const { quote, anchor } = passage;
		comment.hidden = true;
		window.getSelection()?.removeAllRanges();
		focus(anchor);
		window.parent.postMessage({ type: "report.comment", quote, anchor }, "*");
	}
	comment.addEventListener("pointerdown", (event) => event.preventDefault());
	comment.onclick = discuss;
	function show(quote, anchor, rect, compact) {
		passage = { quote: quote.trim().slice(0, 600), anchor };
		comment.hidden = !passage.quote;
		comment.classList.toggle("margin-note", compact);
		comment.textContent = compact ? "" : action;
		const left = compact ? rect.left - 36 : rect.left;
		const top = compact
			? rect.top
			: rect.top > 48
				? rect.top - 43
				: rect.bottom + 6;
		comment.style.left = `${Math.max(4, Math.min(innerWidth - comment.offsetWidth - 8, left))}px`;
		comment.style.top = `${Math.max(4, Math.min(innerHeight - comment.offsetHeight - 8, top))}px`;
	}
	function selection() {
		const selection = window.getSelection();
		if (
			!selection?.rangeCount ||
			selection.isCollapsed ||
			!selection.toString().trim()
		)
			return null;
		const range = selection.getRangeAt(0);
		const start = range.startContainer;
		const block = (
			start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement
		)?.closest(blockSelector);
		if (!block || !report.contains(range.endContainer)) return null;
		const index = blocks.indexOf(block);
		const from = nodes.indexOf(range.startContainer);
		const to = nodes.indexOf(range.endContainer);
		if (index < 0) return null;
		return {
			quote: selection.toString(),
			anchor:
				from < 0 || to < 0
					? String(index)
					: [index, from, range.startOffset, to, range.endOffset].join(":"),
			rect: range.getClientRects()[0],
		};
	}
	document.addEventListener("selectionchange", () => {
		const selected = selection();
		if (selected?.rect)
			show(selected.quote, selected.anchor, selected.rect, false);
		else if (document.activeElement !== comment) comment.hidden = true;
	});
	document.addEventListener("keydown", (event) => {
		if (event.key === "Escape") comment.hidden = true;
		if (
			(event.metaKey || event.ctrlKey) &&
			event.altKey &&
			event.code === "KeyM" &&
			!comment.hidden
		) {
			event.preventDefault();
			discuss();
		}
	});
	document.addEventListener("pointerover", (event) => {
		if (
			event.pointerType !== "mouse" ||
			event.buttons ||
			!window.getSelection()?.isCollapsed ||
			comment.contains(event.target)
		)
			return;
		const block = event.target.closest(blockSelector);
		const index = blocks.indexOf(block);
		if (index < 0) {
			if (event.clientX > comment.getBoundingClientRect().right + 10)
				comment.hidden = true;
			return;
		}
		const rect = block.getBoundingClientRect();
		if (rect.left < 38 || rect.top < 0) {
			comment.hidden = true;
			return;
		}
		show(block.textContent, String(index), rect, true);
	});
	window.addEventListener(
		"scroll",
		() => {
			comment.hidden = true;
		},
		true,
	);

	const images = [...report.querySelectorAll("figure img")].filter(
		(img) => !img.closest("a,button"),
	);
	if (!images.length) return;
	const viewer = document.createElement("dialog");
	viewer.className = "report-gallery";
	const close = makeButton(label("Fermer", "Close"), "×");
	const previous = makeButton(label("Image précédente", "Previous image"), "←");
	const next = makeButton(label("Image suivante", "Next image"), "→");
	const count = document.createElement("span");
	const caption = document.createElement("p");
	const image = document.createElement("img");
	const surface = document.createElement("div");
	const bar = document.createElement("div");
	const annotate = makeButton(action);
	const zoom = makeButton(label("Taille réelle", "Actual size"), "100%");
	zoom.setAttribute("aria-pressed", "false");
	zoom.className = "report-zoom";
	bar.append(previous, count, next, zoom, annotate, close);
	surface.append(image);
	viewer.append(bar, surface, caption);
	document.body.append(viewer);
	let current = 0;
	function open(index) {
		current = index;
		const source = images[index];
		image.src = source.currentSrc || source.src;
		image.alt = source.alt;
		caption.textContent =
			source.closest("figure").querySelector("figcaption")?.textContent ||
			source.alt;
		count.textContent = `${index + 1} / ${images.length}`;
		previous.disabled = index === 0;
		next.disabled = index === images.length - 1;
		surface.classList.remove("full-size");
		zoom.setAttribute("aria-pressed", "false");
		surface.scrollTo(0, 0);
		comment.hidden = true;
		if (!viewer.open) viewer.showModal();
	}
	for (const [index, img] of images.entries()) {
		const button = makeButton(
			`${label("Agrandir", "Enlarge")} · ${img.alt}`,
			"",
		);
		button.className = "report-preview";
		img.replaceWith(button);
		button.append(img);
		button.onclick = () => open(index);
	}
	zoom.onclick = () => {
		const full = surface.classList.toggle("full-size");
		zoom.setAttribute("aria-pressed", String(full));
	};
	image.onclick = () => zoom.click();
	previous.onclick = () => open(current - 1);
	next.onclick = () => open(current + 1);
	close.onclick = () => viewer.close();
	annotate.onclick = () => {
		const block = images[current].closest("figure");
		passage = {
			anchor: String(blocks.indexOf(block)),
			quote: (
				caption.textContent.trim() ||
				`${label("Capture", "Screenshot")} ${current + 1}`
			).slice(0, 600),
		};
		viewer.close();
		discuss();
	};
	viewer.onkeydown = (event) => {
		if (surface.classList.contains("full-size")) return;
		if (event.key === "ArrowLeft") previous.click();
		if (event.key === "ArrowRight") next.click();
	};
})();
