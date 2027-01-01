import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

type Command = { label: string; icon: string } & (
	| { action: "new" }
	| { href: string; switchProject?: (url: string) => void }
);
const commands: Command[] = [
	{ label: "New objective", icon: "plus", action: "new" },
	{ label: "Go to Inbox", icon: "tray", href: "#inbox" },
	{ label: "Go to Objectives", icon: "list", href: "#all" },
	{ label: "Go to Settings", icon: "sliders", href: "#settings" },
];

function CommandActions({ projects }: { projects: Command[] }) {
	return [...commands, ...projects].map((command) => {
		const props = {
			className: "hit",
			role: "option",
			"aria-selected": false,
			"data-filter": command.label,
		};
		const content = (
			<>
				<svg aria-hidden="true">
					<use href={`./icons.svg#i-${command.icon}`} />
				</svg>
				<span>{command.label}</span>
				<span className="return-key" aria-hidden="true">
					↵
				</span>
			</>
		);
		return "href" in command ? (
			<a
				{...props}
				key={command.href}
				href={command.href}
				onClick={(event) => {
					if (
						!command.switchProject ||
						event.metaKey ||
						event.ctrlKey ||
						event.shiftKey
					)
						return;
					event.preventDefault();
					command.switchProject(command.href);
				}}
			>
				{content}
			</a>
		) : (
			<button
				{...props}
				key={command.action}
				type="button"
				data-action={command.action}
				data-keep-command-open=""
			>
				{content}
			</button>
		);
	});
}

function Tooltip({ target, children }: { target: string; children: string }) {
	const [point, setPoint] = useState<{ right: number; top: number }>();
	const id = `${target}-tip`;
	useLayoutEffect(() => {
		const control = document.getElementById(target);
		const tip = document.getElementById(id);
		if (!control || !tip) return;
		control.removeAttribute("title");
		control.setAttribute("aria-describedby", id);
		const show = () => {
			const rect = control.getBoundingClientRect();
			setPoint({
				top: rect.bottom + 6,
				right: Math.max(8, innerWidth - rect.right),
			});
		};
		function hide() {
			setPoint(undefined);
		}
		function onEscape(event: KeyboardEvent) {
			if (event.key === "Escape") hide();
		}
		const events = new AbortController();
		const { signal } = events;
		control.addEventListener("pointerenter", show, { signal });
		const leave = (event: PointerEvent) => {
			if (
				document.activeElement !== control &&
				event.relatedTarget !== tip &&
				event.relatedTarget !== control
			)
				hide();
		};
		control.addEventListener("pointerleave", leave, { signal });
		tip.addEventListener("pointerleave", leave, { signal });
		control.addEventListener("focus", show, { signal });
		control.addEventListener("blur", hide, { signal });
		control.addEventListener("click", hide, { signal });
		document.addEventListener("keydown", onEscape, { signal });
		return () => {
			control.removeAttribute("aria-describedby");
			events.abort();
		};
	}, [target, id]);
	return (
		<div id={id} role="tooltip" hidden={!point} style={point}>
			{children}
		</div>
	);
}

type Invocation = { hash: string; x: number; y: number };
function ObjectiveMenu({ tell }: { tell: (message: string) => void }) {
	const [target, setTarget] = useState<Invocation>();
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		function open(event: MouseEvent | KeyboardEvent) {
			if (!(event.target instanceof Element)) return;
			const row = event.target.closest<HTMLAnchorElement>("a.queueRow");
			if (!row) return;
			event.preventDefault();
			const bounds = row.getBoundingClientRect();
			const pointer =
				event instanceof MouseEvent && (event.clientX || event.clientY);
			setTarget({
				hash: row.hash,
				x: pointer ? event.clientX : bounds.left + 12,
				y: pointer ? event.clientY : bounds.bottom,
			});
		}
		function key(event: KeyboardEvent) {
			if (
				event.key === "ContextMenu" ||
				(event.shiftKey && event.key === "F10")
			)
				open(event);
		}
		document.addEventListener("contextmenu", open);
		document.addEventListener("keydown", key);
		return () => {
			document.removeEventListener("contextmenu", open);
			document.removeEventListener("keydown", key);
		};
	}, []);
	useLayoutEffect(() => {
		const menu = ref.current;
		if (!menu || !target) return;
		menu.showPopover();
		menu.style.left = `${Math.max(8, Math.min(target.x, innerWidth - menu.offsetWidth - 8))}px`;
		menu.style.top = `${Math.max(8, Math.min(target.y, innerHeight - menu.offsetHeight - 8))}px`;
		menu.querySelector("button")?.focus({ preventScroll: true });
	}, [target]);
	function dismiss() {
		ref.current?.hidePopover();
		if (!target) return;
		const row = document.querySelector<HTMLAnchorElement>(
			`a.queueRow[href="${CSS.escape(target.hash)}"]`,
		);
		(row ?? document.getElementById("view"))?.focus({ preventScroll: true });
	}
	return (
		<div
			role="menu"
			aria-label="Objective actions"
			popover="auto"
			ref={ref}
			className="objective-menu"
			onKeyDown={(event) => {
				event.stopPropagation();
				if (["Tab", "Escape"].includes(event.key)) {
					if (event.key === "Escape") event.preventDefault();
					dismiss();
					return;
				}
				const items = Array.from(
					event.currentTarget.querySelectorAll("button"),
				);
				const current = items.indexOf(
					document.activeElement as HTMLButtonElement,
				);
				const last = items.length - 1;
				const index = {
					ArrowUp: current === 0 ? last : current - 1,
					ArrowDown: current === last ? 0 : current + 1,
					Home: 0,
					End: last,
				}[event.key];
				if (index !== undefined) {
					event.preventDefault();
					items[index].focus();
				}
			}}
		>
			<button
				type="button"
				tabIndex={-1}
				role="menuitem"
				onClick={() => {
					dismiss();
					if (target) location.hash = target.hash;
				}}
			>
				Open objective
			</button>
			<button
				type="button"
				tabIndex={-1}
				role="menuitem"
				onClick={async () => {
					dismiss();
					if (!target) return;
					try {
						await navigator.clipboard.writeText(
							new URL(target.hash, location.href).href,
						);
						tell("Link copied.");
					} catch {
						tell("Couldn’t copy the link.");
					}
				}}
			>
				Copy link
			</button>
		</div>
	);
}

export function Overlays({ tell }: { tell: (message: string) => void }) {
	return createPortal(
		<>
			<ObjectiveMenu tell={tell} />
			<Tooltip target="search">
				Search objectives and commands (⌘ K or Ctrl K)
			</Tooltip>
			<Tooltip target="shortcuts">Keyboard shortcuts (?)</Tooltip>
		</>,
		document.body,
	);
}

function PanelControls({
	host,
	storageKey,
	close,
}: {
	host: HTMLElement;
	storageKey: string;
	close: () => void;
}) {
	const view = host.parentElement;
	if (!view) throw Error("Missing panel container.");
	const [available, setAvailable] = useState(view.clientWidth);
	const [preferred, setPreferred] = useState(() => {
		try {
			return Number(localStorage.getItem(storageKey)) || undefined;
		} catch {
			return undefined;
		}
	});
	const min = 350;
	const max = Math.max(min, available - 320);
	const clamp = (px: number) => Math.round(Math.max(min, Math.min(max, px)));
	const width = clamp(preferred ?? available * 0.52);
	useLayoutEffect(() => {
		const observer = new ResizeObserver(() => setAvailable(view.clientWidth));
		observer.observe(view);
		return () => observer.disconnect();
	}, [view]);
	useLayoutEffect(() => {
		host.style.width = `${width}px`;
	}, [host, width]);

	function resize(px: number) {
		const next = clamp(px);
		setPreferred(next);
		try {
			localStorage.setItem(storageKey, String(next));
		} catch {}
	}
	return (
		<>
			<hr
				tabIndex={0}
				aria-controls="panel-content"
				aria-orientation="vertical"
				aria-label="Resize objective details"
				aria-valuemin={min}
				aria-valuemax={max}
				aria-valuenow={width}
				aria-valuetext={`${width} pixels`}
				title="Drag or use the left and right arrow keys to resize"
				onKeyDown={(event) => {
					const next = {
						ArrowLeft: width + 24,
						ArrowRight: width - 24,
						Home: min,
						End: max,
					}[event.key];
					if (next === undefined) return;
					event.preventDefault();
					event.stopPropagation();
					resize(next);
				}}
				onPointerDown={(event) => {
					if (event.button === 0)
						event.currentTarget.setPointerCapture(event.pointerId);
				}}
				onPointerMove={(event) => {
					if (event.currentTarget.hasPointerCapture(event.pointerId))
						resize(host.getBoundingClientRect().right - event.clientX);
				}}
			/>
			<button
				id="panel-close"
				className="btn"
				type="button"
				aria-label="Close details"
				onClick={close}
			>
				<svg aria-hidden="true">
					<use href="./icons.svg#i-x" />
				</svg>
			</button>
			{createPortal(
				<Tooltip target="panel-close">Close details</Tooltip>,
				document.body,
			)}
		</>
	);
}

function panel(
	host: HTMLElement,
	projectKey: string,
	close: () => void,
	removed: () => void,
) {
	const controls = host.querySelector("#panel-controls");
	if (!controls) throw Error("Missing panel controls.");
	const root = createRoot(controls);
	flushSync(() =>
		root.render(
			<PanelControls
				host={host}
				storageKey={`kiros:panel:${projectKey}`}
				close={close}
			/>,
		),
	);
	const motion = matchMedia("(prefers-reduced-motion: no-preference)");
	const frames = [
		{ opacity: 0, transform: "translateY(6px)" },
		{ opacity: 1, transform: "none" },
	];
	const entry =
		motion.matches &&
		host.animate(frames, { duration: 150, easing: "ease-out" });
	let exit: Animation | undefined;
	function remove() {
		root.unmount();
		host.remove();
		removed();
	}
	return (animate = true) => {
		if (entry) entry.cancel();
		exit?.cancel();
		if (!animate || !motion.matches) return remove();
		host.inert = true;
		exit = host.animate(frames, {
			duration: 110,
			direction: "reverse",
			easing: "ease-in",
		});
		exit.onfinish = remove;
	};
}

export function EmptyState({
	filtered,
	clear,
}: {
	filtered: boolean;
	clear: () => void;
}) {
	return (
		<div className="empty queue-empty">
			<p role="status">
				{filtered
					? "No objectives match this view."
					: "Create your first objective."}
			</p>
			{filtered ? (
				<button className="btn" type="button" onClick={clear}>
					Clear filters
				</button>
			) : (
				<button className="btn" type="button" data-action="new">
					New objective
				</button>
			)}
		</div>
	);
}

function Loading() {
	return (
		<div className="queue-loading" role="status">
			<span className="sr">Loading objectives…</span>
			{[1, 2, 3, 4].map((key) => (
				<div key={key} className="queueRow" aria-hidden="true">
					<i />
					<i />
					<i />
					<i />
				</div>
			))}
		</div>
	);
}

function Retry({ message, retry }: { message: string; retry: () => void }) {
	return (
		<>
			{message}{" "}
			<button type="button" className="btn" onClick={retry}>
				Retry
			</button>
		</>
	);
}

function Toast({ message }: { message: string }) {
	return message ? <span>{message}</span> : null;
}

function Confirmation({ description }: { description: string }) {
	return <strong className="destructive">{description}</strong>;
}

function slot(host: Element | null) {
	if (!host) throw Error("Missing interaction host.");
	const root = createRoot(host);
	return (content: ReactNode) => flushSync(() => root.render(content));
}

export function interactions(projects: () => Command[]) {
	const toast = slot(document.getElementById("message"));
	const network = slot(document.getElementById("network"));
	return {
		panel,
		commands(host: Element) {
			const render = slot(host);
			const update = () => render(<CommandActions projects={projects()} />);
			update();
			return update;
		},
		loading(host: Element) {
			slot(host)(<Loading />);
		},
		switchError(host: Element, retry: () => void) {
			slot(host)(
				<Retry
					message="Couldn’t switch projects. Your current project is still open."
					retry={retry}
				/>,
			);
		},
		error(message: string, retry: () => void) {
			network(<Retry message={message} retry={retry} />);
		},
		toast(message: string) {
			toast(<Toast message={message} />);
		},
		confirm(host: Element, description: string) {
			const content = document.createElement("span");
			host.replaceChildren(content);
			slot(content)(<Confirmation description={description} />);
		},
	};
}
