const actionSelector = "a[href], button:enabled, summary";
const readingPane = ".review-text, pre";
const preference = "kiros.singleKeyShortcuts";

function moveFocus(motion) {
	const active = document.activeElement;
	const nav = document.getElementById("nav");
	const root = active.closest("#rail")
		? nav
		: (active.closest("#objective-panel") ?? document.getElementById("view"));
	const rows = root.querySelector("#rows");
	const queue = rows?.checkVisibility()
		? [...rows.querySelectorAll("a.queueRow")]
		: [];
	const visible = queue.filter((item) => item.checkVisibility());
	const targets = queue.length
		? visible.length
			? visible
			: [...rows.querySelectorAll("summary")]
		: [...root.querySelectorAll(`${actionSelector}, ${readingPane}`)].filter(
				(item) =>
					item.checkVisibility() &&
					(!item.matches(readingPane) || item.scrollHeight > item.clientHeight),
			);
	if (!targets.length) return;
	const index = targets.indexOf(active);
	const last = targets.length - 1;
	const next = {
		first: 0,
		last,
		next: Math.min(last, index + 1),
		previous: index < 0 ? last : Math.max(0, index - 1),
	}[motion];
	const target = targets[next];
	if (target.matches(readingPane)) target.tabIndex = -1;
	target.focus();
}

function canScrollVertically(pane) {
	return (
		pane?.checkVisibility() &&
		pane.scrollHeight > pane.clientHeight &&
		["auto", "scroll"].includes(getComputedStyle(pane).overflowY)
	);
}

function scrollHalfPage(direction) {
	const view = document.getElementById("view");
	let pane = document.activeElement;
	while (pane && !canScrollVertically(pane)) pane = pane.parentElement;
	pane ??= [
		view.querySelector("#rows"),
		view.querySelector("#objective-body"),
		view.querySelector("#panel-content"),
		view,
	].find(canScrollVertically);
	if (pane) pane.scrollBy(0, (direction * pane.clientHeight) / 2);
}

export function installKeyboard({
	search,
	newRequest,
	openHelp,
	focusSidebar,
	toggleMenu,
}) {
	const nav = document.getElementById("nav");
	const menu = document.getElementById("menu");
	let enabled = true;
	try {
		enabled = localStorage.getItem(preference) !== "off";
	} catch {
		// Browser storage can be disabled.
	}
	function help() {
		const checkbox = openHelp();
		checkbox.checked = enabled;
		checkbox.onchange = () => {
			enabled = checkbox.checked;
			try {
				localStorage.setItem(preference, enabled ? "on" : "off");
			} catch {}
		};
	}
	document.getElementById("shortcuts").onclick = help;
	function goTo(hash) {
		nav.querySelector(`a[href="${hash}"]`)?.click();
	}
	const commands = {
		j: () => moveFocus("next"),
		k: () => moveFocus("previous"),
		gg: () => moveFocus("first"),
		G: () => moveFocus("last"),
		l: () => {
			if (document.activeElement.matches(actionSelector))
				document.activeElement.click();
		},
		gq: () => goTo("#all"),
		gi: () => goTo("#inbox"),
		"/": search,
		n: newRequest,
		"?": help,
	};
	let prefixUntil = 0;
	function resetPrefix() {
		prefixUntil = 0;
	}
	window.addEventListener("blur", resetPrefix);
	window.addEventListener("hashchange", resetPrefix);
	document.addEventListener("pointerdown", resetPrefix);
	document.addEventListener("focusin", resetPrefix);
	document.addEventListener("keydown", (event) => {
		const prefix = prefixUntil > performance.now();
		resetPrefix();
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.key === "Process" ||
			event.altKey ||
			(event.ctrlKey && event.metaKey)
		)
			return;
		const { key } = event;
		if (event.ctrlKey && !event.shiftKey && key.toLowerCase() === "h") {
			event.preventDefault();
			if (!event.repeat) focusSidebar();
			return;
		}
		if (
			document.querySelector('dialog[open], .select > [aria-expanded="true"]')
		)
			return;
		const modified = event.ctrlKey || event.metaKey;
		if (
			!modified &&
			key === "Escape" &&
			document.body.classList.contains("menu")
		) {
			toggleMenu(false);
			menu.focus();
			return;
		}
		if (
			event.target.isContentEditable ||
			(event.target.closest("input, textarea, select, [role=textbox]") &&
				!(event.target.id === "project-select" && modified))
		)
			return;
		if (
			!modified &&
			key === "Escape" &&
			!document.querySelector(":popover-open")
		) {
			document
				.querySelector("#objective-panel:not([inert]) #panel-close")
				?.click();
			return;
		}
		if (modified && key.toLowerCase() === "k" && !event.shiftKey) {
			event.preventDefault();
			if (!event.repeat) search();
			return;
		}
		if (event.metaKey && (key === "/" || key === "?")) {
			event.preventDefault();
			if (!event.repeat) help();
			return;
		}
		if (event.ctrlKey && !event.shiftKey && (key === "d" || key === "u")) {
			event.preventDefault();
			scrollHalfPage(key === "d" ? 1 : -1);
			return;
		}
		if (!modified && (key === "ArrowRight" || key === "ArrowLeft")) {
			const branch = event.target.closest(".objective-branch");
			const toggle = branch?.querySelector(".branch-toggle");
			if (
				toggle &&
				(key === "ArrowRight") !==
					(toggle.getAttribute("aria-expanded") === "true")
			) {
				event.preventDefault();
				toggle.click();
			} else if (key === "ArrowLeft" && event.target.closest(".child-rows")) {
				event.preventDefault();
				event.target
					.closest(".child-rows")
					.previousElementSibling.querySelector("a")
					.focus();
			}
			return;
		}
		if (modified || !enabled) return;
		const sequence = `g${key}`;
		const chord = prefix && Object.hasOwn(commands, sequence) ? sequence : key;
		if (chord === "g") {
			event.preventDefault();
			if (!event.repeat) prefixUntil = performance.now() + 1000;
			return;
		}
		if (!Object.hasOwn(commands, chord)) return;
		event.preventDefault();
		if (!event.repeat || key === "j" || key === "k") commands[chord]();
	});
}
