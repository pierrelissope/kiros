import { markerHtml, messageEditor } from "./message-editor.js";
import { esc } from "./ui.js";

const accept =
	".png,.jpg,.jpeg,.gif,.webp,.txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml";
const supported = new Set(accept.split(","));
const imageNames = /\.(png|jpe?g|gif|webp)$/i;
const mib = 1024 * 1024;

function attachmentUrl(id) {
	return `attachment?id=${encodeURIComponent(id)}`;
}

export function attachedMessage(text, files) {
	return markerHtml(text, files, esc, attachmentUrl);
}

export function attachedFiles(files, label = "Private attachments") {
	if (!files?.length) return "";
	return `<ul class="attachment-links" aria-label="${esc(label)}">${files
		.map(
			(file) =>
				`<li>${
					file.unavailable
						? `${esc(file.name)} (unavailable)`
						: `<a href="${esc(attachmentUrl(file.id))}" download>${esc(file.name)}</a>`
				}</li>`,
		)
		.join("")}</ul>`;
}

export function chatAttachments(history, current, previous) {
	const selected = new Map(current.map((file) => [file.id, file]));
	let size = current.reduce((sum, item) => sum + item.size, 0);
	const referenced = [];
	for (const line of [...history].reverse())
		for (const match of [
			...line.matchAll(/\[attachment:([a-f0-9-]{36})\]/g),
		].reverse())
			referenced.push(match[1]);
	for (const id of referenced) {
		const file = previous.get(id);
		if (
			!file ||
			selected.has(id) ||
			selected.size >= 8 ||
			size + file.size > 15 * mib
		)
			continue;
		selected.set(id, file);
		size += file.size;
	}
	return {
		fileIds: [...selected.keys()],
		history: history.map((line) =>
			line.replace(/\[attachment:([a-f0-9-]{36})\]/g, (marker, id) =>
				selected.has(id) ? marker : "[Earlier attachment omitted]",
			),
		),
	};
}

// The entries outlive the mounted control when switching request modes.
export function attachmentPicker(host, zone, entries = []) {
	const section = document.createElement("section");
	section.className = "attachment-picker";
	section.setAttribute("aria-label", "Private attachments");
	section.innerHTML = `
		<div class="attachment-controls">
			<button class="btn" type="button" data-attach>Attach files</button>
			<input type="file" accept="${accept}" multiple hidden>
			<span>Paste a screenshot or drop files</span>
		</div>
		<p class="attachment-error" role="alert" hidden></p>
		<ul class="attachment-items" hidden></ul>`;
	host.append(section);
	const input = section.querySelector("input");
	const button = section.querySelector("[data-attach]");
	const error = section.querySelector("[role=alert]");
	const list = section.querySelector("ul");
	const controller = new AbortController();
	const { signal } = controller;
	const previewUrls = new Map();
	let locked = false;
	let active;
	for (const item of entries) {
		item.key ??= item.id;
		item.image ??= imageNames.test(item.name);
	}
	const previewUrl = (item) => {
		if (!item.file) return attachmentUrl(item.id);
		if (!previewUrls.has(item.key))
			previewUrls.set(item.key, URL.createObjectURL(item.file));
		return previewUrls.get(item.key);
	};
	const editors = [...zone.querySelectorAll("textarea")].map((field) =>
		messageEditor(field, {
			zone,
			entries,
			preview: previewUrl,
			signal,
			onChange(editor) {
				for (const item of [...entries]) {
					if (item.inline && !editors.some((editor) => editor.has(item)))
						removeItem(item);
				}
				render();
				editor.dispatchEvent(new Event("messageinput", { bubbles: true }));
			},
		}),
	);
	for (const item of entries)
		item.inline = editors.some((editor) => editor.has(item));
	for (const composer of editors) {
		composer.editor.addEventListener(
			"focus",
			() => {
				active = composer;
			},
			{ signal },
		);
	}
	const removeItem = (item) => {
		entries.splice(entries.indexOf(item), 1);
		if (previewUrls.has(item.key))
			URL.revokeObjectURL(previewUrls.get(item.key));
		previewUrls.delete(item.key);
	};
	const report = (message) => {
		error.textContent = message;
		error.hidden = !message;
	};

	function render() {
		list.replaceChildren();
		const listed = entries.filter((item) => !item.inline);
		list.hidden = !listed.length;
		section.querySelector(".attachment-controls").hidden = locked;
		for (const [index, item] of listed.entries()) {
			const row = document.createElement("li");
			if (!item.inline && !item.unavailable && item.image) {
				const preview = document.createElement("img");
				preview.src = previewUrl(item);
				preview.alt = `Preview of ${item.name}`;
				row.append(preview);
			}
			const name = document.createElement(
				item.id && !item.unavailable ? "a" : "span",
			);
			name.textContent = item.unavailable
				? `${item.name} (unavailable)`
				: item.name;
			if (name instanceof HTMLAnchorElement) {
				name.href = attachmentUrl(item.id);
				name.download = "";
			}
			row.append(name);
			if (!locked) {
				const remove = document.createElement("button");
				remove.type = "button";
				remove.className = "btn";
				remove.textContent = "Remove";
				remove.setAttribute("aria-label", `Remove ${item.name}`);
				remove.onclick = () => {
					for (const editor of editors) editor.remove(item);
					removeItem(item);
					report("");
					render();
					(list.querySelectorAll("button")[index] || button).focus();
				};
				row.append(remove);
			}
			list.append(row);
		}
	}
	function add(files) {
		const messages = [];
		for (const file of files) {
			const name =
				file.name || `screenshot.${file.type.split("/")[1] || "png"}`;
			const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
			if (!supported.has(extension))
				messages.push(
					`${name}: choose an image or a supported text specification.`,
				);
			else if (
				!file.size ||
				file.size > (imageNames.test(name) ? 5 * mib : 64 * 1024)
			)
				messages.push(
					`${name}: images can be up to 5 MiB and text specifications up to 64 KiB.`,
				);
			else if (
				entries.length >= 8 ||
				entries.reduce((sum, item) => sum + item.size, file.size) > 15 * mib
			)
				messages.push("Choose up to eight files totaling 15 MiB per message.");
			else {
				const editor = active ?? editors[0];
				const item = {
					file,
					name,
					size: file.size,
					key: crypto.randomUUID(),
					image: imageNames.test(name),
					inline: Boolean(editor),
				};
				entries.push(item);
				editor?.insert(item);
			}
		}
		report([...new Set(messages)].join(" "));
		render();
	}
	button.onclick = () => input.click();
	input.onchange = () => {
		add(input.files);
		input.value = "";
	};
	zone.addEventListener(
		"paste",
		(event) => {
			const files = [...(event.clipboardData?.files ?? [])].filter(({ type }) =>
				type.startsWith("image/"),
			);
			if (locked || !files.length) return;
			event.preventDefault();
			active?.captureCaret();
			add(files);
		},
		{ signal },
	);
	zone.addEventListener(
		"dragover",
		(event) => {
			if (!locked && event.dataTransfer?.types.includes("Files")) {
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
			}
		},
		{ signal },
	);
	zone.addEventListener(
		"drop",
		(event) => {
			if (locked || !event.dataTransfer?.files.length) return;
			event.preventDefault();
			add(event.dataTransfer.files);
		},
		{ signal },
	);
	render();
	return {
		async upload() {
			if (!entries.length) return [];
			const snapshot = [...entries];
			for (const item of snapshot) {
				if (item.unavailable)
					throw Error(`Remove the unavailable attachment: ${item.name}`);
				if (item.id) continue;
				const response = await fetch(
					`attachment?name=${encodeURIComponent(item.name)}`,
					{
						signal,
						method: "POST",
						headers: { "Content-Type": "application/octet-stream" },
						body: item.file,
					},
				);
				if (!response.ok) {
					const data = await response.json().catch(() => null);
					throw Error(data?.error || `Could not upload ${item.name}.`);
				}
				Object.assign(item, await response.json());
			}
			for (const editor of editors) editor.sync();
			return snapshot.map(({ id }) => id);
		},
		editors,
		files() {
			return entries.map(({ id, name, mime, size }) => ({
				id,
				name,
				mime,
				size,
			}));
		},
		clear() {
			for (const item of [...entries]) {
				for (const editor of editors) editor.remove(item);
				removeItem(item);
			}
			report("");
			render();
		},
		lock(value) {
			locked = value;
			input.disabled = value;
			for (const editor of editors) editor.lock(value);
			render();
		},
		dispose() {
			controller.abort();
			for (const url of previewUrls.values()) URL.revokeObjectURL(url);
			for (const editor of editors) editor.dispose();
			section.remove();
		},
	};
}
