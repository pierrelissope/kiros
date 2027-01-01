import {
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import {
	EmptyState,
	type Invocation,
	type MenuHandlers,
	type Objective,
	ObjectiveMenu,
} from "./interactions";

type Row = {
	objective?: Objective;
	path?: string;
	title: string;
	state: string;
	symbol: string;
	signal: string;
	agent?: string;
	active: boolean;
	progress?: { done: number; total: number };
	steps?: { title: string; state: string; position: number }[];
	branch?: { id: string; expanded: boolean; count: number; rows: Row[] };
};

type Section = {
	key: string;
	label: string;
	symbol: string;
	mode: "group" | "heading" | "rows";
	open: boolean;
	rows: Row[];
};

function Icon({ name, className }: { name: string; className?: string }) {
	return (
		<svg aria-hidden="true" className={className}>
			<use href={`/icons.svg#i-${name}`} />
		</svg>
	);
}

function Progress({ row }: { row: Row }) {
	if (row.branch)
		return (
			<>
				<Icon name="git-branch" />
				{row.branch.count}
			</>
		);
	if (!row.steps?.length || !row.progress) return null;
	return (
		<>
			<span className="bars" aria-hidden="true">
				{row.steps.map((step) => (
					<i
						key={step.position}
						title={`${step.title} · ${step.state}`}
						className={step.state}
					/>
				))}
			</span>
			<span>
				{row.progress.done}/{row.progress.total}
			</span>
		</>
	);
}

type MenuEvent = KeyboardEvent<HTMLElement> | MouseEvent<HTMLElement>;

function ObjectiveRow({
	openMenu,
	row,
	child,
	previous,
}: {
	openMenu: (event: MenuEvent) => void;
	row: Row;
	child?: boolean;
	previous?: Row;
}) {
	const activity = useRef<HTMLSpanElement>(null);
	const progress = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		if (
			!previous ||
			!matchMedia("(prefers-reduced-motion: no-preference)").matches
		)
			return;
		const flash = (element: HTMLElement | null) =>
			element?.animate(
				[{ backgroundColor: "#e1edff" }, { backgroundColor: "transparent" }],
				{ duration: 650, easing: "ease-out" },
			);
		if (row.signal !== previous.signal || row.state !== previous.state)
			flash(activity.current);
		if (
			row.progress?.done !== previous.progress?.done ||
			row.progress?.total !== previous.progress?.total ||
			row.steps?.some(
				(step, index) => step.state !== previous.steps?.[index]?.state,
			)
		)
			flash(progress.current);
	}, [previous, row]);

	const className = child ? "queueRow child-row" : "queueRow";
	const content = (
		<>
			<span className="queueTitle">
				<Icon name={row.symbol} className={`tone-${row.state} activity-icon`} />
				<b title={row.title}>{row.title}</b>
			</span>
			<span ref={activity} className="signal" title={row.signal}>
				{row.signal}
			</span>
			<span
				className="agent"
				data-active={row.active || undefined}
				title={row.active ? `${row.agent} is working` : row.agent}
			>
				{row.agent && (
					<>
						<Icon name="terminal" />
						{row.agent}
					</>
				)}
			</span>
			<span ref={progress} className="mini">
				<Progress row={row} />
			</span>
		</>
	);
	if (!row.path) return <div className={className}>{content}</div>;
	return (
		<a
			className={className}
			href={row.path}
			onContextMenu={openMenu}
			onKeyDown={openMenu}
			aria-current={
				location.hash.split("?")[0] === row.path ? "page" : undefined
			}
		>
			{content}
		</a>
	);
}

function Queue({
	filters,
	filtered,
	clear,
	sections,
	previous,
}: {
	filters: Filters;
	filtered: boolean;
	clear: () => void;
	sections: Section[];
	previous: Map<string, Row>;
}) {
	const [selection, setSelection] = useState(new Set<string>());
	const [target, setTarget] = useState<Invocation>();
	const visible = new Map<string, Objective>();
	for (const section of sections) {
		if (section.mode === "group" && !section.open) continue;
		for (const row of section.rows) {
			if (row.objective) visible.set(row.objective.id, row.objective);
			if (row.branch?.expanded) {
				for (const child of row.branch.rows)
					if (child.objective) visible.set(child.objective.id, child.objective);
			}
		}
	}
	const selected = [...visible.values()].filter((job) => selection.has(job.id));
	if (selected.length !== selection.size)
		setSelection(new Set(selected.map((job) => job.id)));
	const all = visible.size > 0 && selected.length === visible.size;
	function open(event: MenuEvent, row?: Row) {
		if (
			"key" in event &&
			event.key !== "ContextMenu" &&
			!(event.shiftKey && event.key === "F10")
		)
			return;
		event.preventDefault();
		const anchor = event.currentTarget;
		const bounds = anchor.getBoundingClientRect();
		const pointer =
			"clientX" in event &&
			event.type === "contextmenu" &&
			(event.clientX || event.clientY);
		const jobs =
			row?.objective && !selection.has(row.objective.id)
				? [row.objective]
				: selected;
		setTarget({
			hash: row?.path,
			jobs: row && !row.objective ? [] : jobs,
			anchor,
			x: pointer ? event.clientX : bounds.left + 12,
			y: pointer ? event.clientY : bounds.bottom,
		});
	}
	function renderRow(row: Row, child = false) {
		const { branch, path, title, objective } = row;
		const openMenu = (event: MenuEvent) => open(event, row);
		const link = (
			<ObjectiveRow
				row={row}
				openMenu={openMenu}
				child={child}
				previous={path ? previous.get(path) : undefined}
			/>
		);
		if (objective)
			return (
				<div className="selectable-objective">
					<input
						type="checkbox"
						aria-label={`Select ${title}`}
						checked={selection.has(objective.id)}
						onContextMenu={openMenu}
						onKeyDown={openMenu}
						onChange={(event) => {
							const next = new Set(selection);
							if (event.target.checked) next.add(objective.id);
							else next.delete(objective.id);
							setSelection(next);
						}}
					/>
					{link}
				</div>
			);
		if (!branch?.rows.length) return link;
		return (
			<>
				<div className="objective-branch">
					<button
						type="button"
						className="branch-toggle"
						data-action="branch"
						data-id={path}
						aria-label={`Sub-objectives of ${title}`}
						aria-expanded={branch.expanded}
						aria-controls={branch.id}
					>
						<Icon name="caret-right" />
					</button>
					{link}
				</div>
				<fieldset
					aria-label={title}
					className="child-rows"
					id={branch.id}
					hidden={!branch.expanded}
				>
					{branch.rows.map((part, index) => (
						<Fragment key={part.path ?? `${index}-${part.title}`}>
							{renderRow(part, true)}
						</Fragment>
					))}
				</fieldset>
			</>
		);
	}
	return (
		<>
			<div className="columns">
				<span className="selection-controls">
					<input
						type="checkbox"
						aria-label="Select all visible objectives"
						disabled={!visible.size}
						checked={all}
						ref={(el) => {
							if (el) el.indeterminate = selected.length > 0 && !all;
						}}
						onChange={() =>
							setSelection(all ? new Set() : new Set(visible.keys()))
						}
					/>
					{selected.length ? (
						<button
							type="button"
							aria-haspopup="menu"
							onClick={(event) => open(event)}
						>
							{selected.length} selected <Icon name="caret-down" />
						</button>
					) : (
						"Objective"
					)}
				</span>
				<span>Current activity</span>
				<span>Agent</span>
				<span>Progress</span>
			</div>
			<div id="rows">
				{sections.length ? (
					sections.map(({ key, label, symbol, mode, open, rows }) => {
						const heading = (
							<>
								<Icon name={symbol} className={`tone-${key}`} />
								{label}
								<small>{rows.length}</small>
							</>
						);
						const content = rows.map((row) => (
							<Fragment key={row.path}>{renderRow(row)}</Fragment>
						));
						if (mode !== "group")
							return (
								<Fragment key={key}>
									{mode === "heading" && (
										<div className={`group ${key}`}>{heading}</div>
									)}
									{content}
								</Fragment>
							);
						return (
							<details key={key} data-objective-group={key} open={open}>
								<summary className={`group ${key}`} id={`group-${key}`}>
									{heading}
									<Icon name="caret-down" className="group-toggle" />
								</summary>
								{content}
							</details>
						);
					})
				) : (
					<EmptyState filtered={filtered} clear={clear} />
				)}
			</div>
			{target && (
				<ObjectiveMenu
					target={target}
					onAction={filters.onAction}
					tell={filters.tell}
				/>
			)}
		</>
	);
}

type Filters = MenuHandlers & {
	scope: string;
	query: string;
	agentFilter: string;
	tabs: { key: string; label: string; current: boolean; count: number }[];
};

function Toolbar({ query, agentFilter, tabs }: Filters) {
	const search = useRef<HTMLInputElement>(null);
	const owner = useRef<HTMLDivElement>(null);
	const lastFilter = useRef("");
	useLayoutEffect(() => {
		if (search.current && search.current.value !== query)
			search.current.value = query;
		const host = owner.current;
		if (
			host &&
			lastFilter.current !== agentFilter &&
			!host.querySelector('[aria-expanded="true"]')
		) {
			host.innerHTML = agentFilter;
			lastFilter.current = agentFilter;
		}
	});
	return (
		<>
			<div className="head">
				<h1>Objectives</h1>
				<button
					type="button"
					className="btn primary mobile-new"
					data-action="new"
				>
					<Icon name="plus" />
					New objective
				</button>
				<div className="toolbar">
					<label className="lookup">
						<Icon name="magnifying-glass" />
						<input
							ref={search}
							type="search"
							id="query"
							aria-label="Filter objectives"
							placeholder="Search objectives"
						/>
					</label>
					<div ref={owner} style={{ display: "contents" }} />
				</div>
			</div>
			<nav id="status-views" aria-label="Objective status">
				{tabs.map(({ key, label, count, current }) => (
					<a
						key={key}
						href={`#${key}`}
						aria-current={current ? "page" : undefined}
						hidden={key === "stopped" && !count && !current}
					>
						{label}
						<span id={`count-${key}`}>{count}</span>
					</a>
				))}
			</nav>
		</>
	);
}

const roots = new WeakMap<
	Element,
	{ root: Root; previous: Map<string, Row> }
>();
export const objectives = {
	rows(
		host: Element,
		sections: Section[],
		filters: Filters,
		filtered: boolean,
		clear: () => void,
	) {
		const { root, previous } = roots.get(host) ?? {
			root: createRoot(host),
			previous: new Map<string, Row>(),
		};
		const next = new Map<string, Row>();
		for (const { rows } of sections) {
			for (const row of rows) {
				if (row.path) next.set(row.path, row);
				for (const child of row.branch?.rows ?? [])
					if (child.path) next.set(child.path, child);
			}
		}
		roots.set(host, { root, previous: next });
		flushSync(() =>
			root.render(
				<>
					<Toolbar {...filters} />
					<Queue
						key={filters.scope}
						sections={sections}
						previous={previous}
						filters={filters}
						filtered={filtered}
						clear={clear}
					/>
				</>,
			),
		);
	},
};
