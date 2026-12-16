const marker = /\[attachment:([a-f0-9-]{36})\]/g;

export function messageEditor(
	field,
	{ zone, entries, preview, onChange, signal },
) {
	const editor = document.createElement("div");
	editor.className = "message-editor";
	editor.setAttribute("role", "textbox");
	editor.setAttribute("aria-multiline", "true");
	const label = field.labels?.[0];
	if (label) {
		const labelText = label.cloneNode(true);
		labelText.querySelector("textarea")?.remove();
		editor.setAttribute("aria-label", labelText.textContent.trim());
		label.addEventListener(
			"click",
			(event) => {
				if (!event.target.closest("button")) editor.focus();
			},
			{ signal },
		);
	}
	if (field.required) {
		editor.setAttribute("aria-required", "true");
		field.required = false;
	}
	if (field.id) {
		editor.id = field.id;
		field.id = "";
	}
	editor.dataset.placeholder = field.placeholder;
	field.hidden = true;
	field.after(editor);
	let caret;

	function token(item) {
		const node = document.createElement("span");
		node.className = "inline-attachment";
		node.dataset.attachment = item.key;
		node.contentEditable = "false";
		if (!item.unavailable && item.image) {
			const image = document.createElement("img");
			image.src = preview(item);
			image.alt = item.name;
			node.append(image);
		} else node.append(item.name);
		const remove = document.createElement("button");
		remove.type = "button";
		remove.className = "btn";
		remove.textContent = "Remove";
		remove.setAttribute("aria-label", `Remove inline ${item.name}`);
		remove.addEventListener("click", () => {
			const range = document.createRange();
			range.setStartBefore(node);
			range.collapse(true);
			editor.focus();
			window.getSelection().removeAllRanges();
			window.getSelection().addRange(range);
			node.remove();
			sync();
			onChange(editor);
		});
		node.append(remove);
		return node;
	}

	function load() {
		const nodes = [];
		let offset = 0;
		for (const match of field.value.matchAll(marker)) {
			const item = entries.find(
				({ key, id }) => match[1] === key || match[1] === id,
			);
			if (!item) continue;
			nodes.push(field.value.slice(offset, match.index), token(item));
			offset = match.index + match[0].length;
		}
		nodes.push(field.value.slice(offset));
		editor.replaceChildren(...nodes);
		caret = undefined;
	}

	function serialize(node) {
		if (node.nodeType === Node.TEXT_NODE) return node.data;
		if (node instanceof HTMLElement && node.dataset.attachment) {
			const item = entries.find(({ key }) => key === node.dataset.attachment);
			return item ? `[attachment:${item.id ?? item.key}]` : "";
		}
		if (node.nodeName === "BR") return node.dataset.filler ? "" : "\n";
		let text = "";
		for (const child of node.childNodes) {
			if (["DIV", "P"].includes(child.nodeName) && text && !text.endsWith("\n"))
				text += "\n";
			text += serialize(child);
		}
		return text;
	}

	function sync() {
		field.value = serialize(editor);
	}

	function remember() {
		const selection = window.getSelection();
		if (!selection?.rangeCount) return;
		const range = selection.getRangeAt(0);
		if (editor.contains(range.commonAncestorContainer))
			caret = range.cloneRange();
	}

	function insert(nodes, newline = false) {
		if (!caret || !editor.contains(caret.commonAncestorContainer)) {
			caret = document.createRange();
			caret.selectNodeContents(editor);
			caret.collapse(false);
		}
		const fragment = document.createDocumentFragment();
		for (const node of nodes) fragment.append(node);
		const last = fragment.lastChild;
		caret.deleteContents();
		if (newline) {
			const tail = caret.cloneRange();
			tail.setEnd(editor, editor.childNodes.length);
			const remaining = tail.cloneContents();
			if (
				!remaining.textContent &&
				!remaining.querySelector("[data-attachment], br:not([data-filler])")
			) {
				editor.querySelector("br[data-filler]")?.remove();
				const filler = document.createElement("br");
				filler.dataset.filler = "true";
				fragment.append(filler);
			}
		}
		caret.insertNode(fragment);
		caret.setStartAfter(last);
		caret.collapse(true);
		editor.focus();
		const selection = window.getSelection();
		selection.removeAllRanges();
		selection.addRange(caret);
		sync();
	}
	document.addEventListener("selectionchange", remember, { signal });
	editor.addEventListener(
		"input",
		() => {
			sync();
			onChange(editor);
			remember();
		},
		{ signal },
	);
	editor.addEventListener(
		"beforeinput",
		(event) => {
			if (["insertParagraph", "insertLineBreak"].includes(event.inputType)) {
				event.preventDefault();
				remember();
				insert([document.createElement("br")], true);
				onChange(editor);
			}
		},
		{ signal },
	);
	editor.addEventListener(
		"paste",
		(event) => {
			if (event.clipboardData?.files.length) return;
			// Plaintext-only prevents markup in Chromium and other current browsers.
			event.preventDefault();
			const text = event.clipboardData?.getData("text/plain");
			if (text) {
				remember();
				insert([document.createTextNode(text)]);
				onChange(editor);
			}
		},
		{ signal },
	);
	editor.addEventListener(
		"drop",
		(event) => {
			if (event.dataTransfer?.files.length) return;
			event.preventDefault();
			const text = event.dataTransfer?.getData("text/plain");
			if (text) {
				setDropCaret(event);
				insert([document.createTextNode(text)]);
				onChange(editor);
			}
		},
		{ signal },
	);

	function setDropCaret(event) {
		const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
		if (range && editor.contains(range.commonAncestorContainer)) caret = range;
	}

	function lock(value) {
		editor.contentEditable = value ? "false" : "plaintext-only";
		editor.setAttribute("aria-readonly", String(value));
	}

	zone.addEventListener("reset", () => queueMicrotask(load), { signal });
	lock(false);
	load();
	return {
		editor,
		field,
		lock,
		load,
		sync,
		captureCaret: remember,
		setDropCaret,
		insert(item) {
			insert([token(item), document.createTextNode("")]);
		},
		remove(item) {
			for (const node of editor.querySelectorAll("[data-attachment]"))
				if (node.dataset.attachment === item.key) node.remove();
			sync();
		},
		has(item) {
			return [...editor.querySelectorAll("[data-attachment]")].some(
				(node) => node.dataset.attachment === item.key,
			);
		},
		dispose() {
			field.hidden = false;
			if (editor.id) field.id = editor.id;
			editor.remove();
		},
	};
}

export function messageTitle(text) {
	return text.replace(marker, "").trim().split("\n")[0] || "Attached request";
}

export function markerHtml(text, files, encode, fileUrl) {
	let html = "";
	let offset = 0;
	for (const match of text.matchAll(marker)) {
		const file = files?.find(({ id }) => id === match[1]);
		html += encode(text.slice(offset, match.index));
		html += !file
			? "[Attachment]"
			: file.unavailable
				? `<span>${encode(file.name)} (unavailable)</span>`
				: file.mime.startsWith("image/")
					? `<img class="message-image" src="${encode(fileUrl(file.id))}" alt="${encode(file.name)}">`
					: `<a href="${encode(fileUrl(file.id))}" download>${encode(file.name)}</a>`;
		offset = match.index + match[0].length;
	}
	return html + encode(text.slice(offset));
}
