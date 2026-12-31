import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { interactions, Overlays } from "./interactions";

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
				<span id="projectName">Local factory</span>
			</div>
		</>
	);
}

const rail = document.getElementById("rail");
if (!rail) throw Error("Missing Kiros sidebar.");
const root = createRoot(rail);
flushSync(() => root.render(<Sidebar />));
const controller = new URL("./app.js", document.baseURI).href;
const { start, tell } = await import(controller);
flushSync(() =>
	root.render(
		<>
			<Sidebar />
			<Overlays tell={tell} />
		</>,
	),
);
start(interactions());
