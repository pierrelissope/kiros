import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { interactions, Overlays } from "./interactions";

import { objectives } from "./objectives";

type Project = { id: string; name: string };
let projects: Project[] = [];
let selectedPath = location.pathname;
const path = (id: string) => `/p/${encodeURIComponent(id)}/react`;

function Sidebar() {
	return (
		<>
			<a
				className="brand"
				href="#all"
				aria-label="Kiros objectives"
				data-react=""
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M2 5h5v14H2zm7 7 8-8h6l-8 8 8 8h-6z" />
				</svg>
				Kiros
			</a>
			<button type="button" className="btn primary" data-action="new">
				<svg aria-hidden="true">
					<use href="./icons.svg#i-plus" />
				</svg>
				New objective
			</button>
			<nav id="nav" aria-label="Main navigation" />
			<div className="local">
				<i />
				<span id="projectName" hidden={projects.length > 1}>
					Local factory
				</span>
				{projects.length > 1 && (
					<select
						key={selectedPath}
						id="project-select"
						aria-label="Switch project"
						value={selectedPath}
						onChange={(event) => switchProject(projectLink(event.target.value))}
					>
						{projects.map(({ id, name }) => (
							<option key={id} value={path(id)}>
								{name}
							</option>
						))}
					</select>
				)}
			</div>
		</>
	);
}

const rail = document.getElementById("rail");
if (!rail) throw Error("Missing Kiros sidebar.");
const root = createRoot(rail);
flushSync(() => root.render(<Sidebar />));
const controller = new URL("./app.js", document.baseURI).href;
const { start, tell, projectLink, switchProject } = await import(controller);
function render() {
	root.render(
		<>
			<Sidebar />
			<Overlays tell={tell} />
		</>,
	);
}
flushSync(render);
let registryVersion = 0;
async function loadProjects(refreshCommands: () => void) {
	if (!location.pathname.startsWith("/p/")) return;
	const version = ++registryVersion;
	let next: Project[];
	try {
		const response = await fetch("/projects");
		if (!response.ok) return;
		next = (await response.json()).projects;
	} catch {
		return;
	}
	if (
		version !== registryVersion ||
		!next.some(({ id }) => path(id) === location.pathname)
	)
		return;

	projects = next.map(({ id, name }) => ({
		id,
		name: next.some((other) => other.id !== id && other.name === name)
			? `${name} (${id.slice(0, 8)})`
			: name,
	}));
	flushSync(render);
	refreshCommands();
}
start({
	...objectives,
	...interactions(() => [
		{
			label: "Open legacy interface",
			icon: "list",
			href: `./${location.hash}`,
		},
		...projects
			.filter(({ id }) => path(id) !== location.pathname)
			.map(({ id, name }) => ({
				label: `Switch to ${name}`,
				icon: "list",
				href: projectLink(path(id)),
				switchProject,
			})),
	]),
	projects: loadProjects,
	projectChanged(target = location.pathname) {
		selectedPath = target;
		flushSync(render);
		const selector = document.getElementById("project-select");
		(selector?.checkVisibility()
			? selector
			: document.getElementById("menu")
		)?.focus({ preventScroll: true });
	},
});
