import { createHash } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { Kiros } from "./core";
import { project } from "./project";
import { serveWeb } from "./web";

function projectId({ root, state }: Pick<Kiros, "root" | "state">) {
	const { dev, ino } = statSync(state, { bigint: true });
	const checkout = statSync(root, { bigint: true });
	return createHash("sha256")
		.update(`${dev}:${ino}:${state}\0${checkout.dev}:${checkout.ino}:${root}`)
		.digest("hex");
}

function directory(port: number) {
	return join(
		process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
		"kiros",
		"web",
		"checkouts",
		String(port),
	);
}

function publish(file: string, value: string) {
	const temp = `${file}.${crypto.randomUUID()}`;
	writeFileSync(temp, value, { mode: 0o600, flag: "wx" });
	renameSync(temp, file);
}

const validId = /^[a-f0-9]{64}$/;

export class WebProjects {
	readonly instance = crypto.randomUUID();
	private active = new Map<string, Kiros>();
	private dir = "";

	constructor(private initial: Kiros) {}

	register(port: number, owner: boolean) {
		this.dir = directory(port);
		mkdirSync(this.dir, { recursive: true, mode: 0o700 });
		const id = projectId(this.initial);
		publish(join(this.dir, id), this.initial.root);
		if (owner) {
			this.active.set(id, this.initial);
			publish(join(this.dir, "instance"), this.instance);
		}
		return `http://kiros.localhost:${port}/p/${id}/`;
	}

	list() {
		return readdirSync(this.dir)
			.filter((id) => validId.test(id))
			.sort()
			.map((id) => ({
				id,
				name: basename(readFileSync(join(this.dir, id), "utf8")),
			}));
	}

	get(id: string) {
		if (!validId.test(id)) return;
		try {
			const cached = this.active.get(id);
			if (cached && projectId(cached) === id) return cached;
			const root = readFileSync(join(this.dir, id), "utf8");
			const ref = project(root);
			if (ref.root !== root || projectId(ref) !== id) return;
			const core = new Kiros(root);
			this.active.set(id, core);
			return core;
		} catch {
			return;
		}
	}

	close() {
		for (const core of this.active.values()) {
			if (core !== this.initial) core.close();
		}
		this.active.clear();
	}
}

async function sameListener(port: number) {
	try {
		const response = await fetch(`http://127.0.0.1:${port}/_kiros`, {
			proxy: false,
			decompress: false,
			redirect: "error",
			signal: AbortSignal.timeout(1000),
		});
		const size = Number(response.headers.get("content-length"));
		if (!response.ok || !size || size > 256) {
			await response.body?.cancel();
			return false;
		}
		const { instance } = (await response.json()) as { instance: string };
		return instance === readFileSync(join(directory(port), "instance"), "utf8");
	} catch {
		return false;
	}
}

export async function launchWeb(core: Kiros, port: number) {
	const projects = new WebProjects(core);
	let listener: ReturnType<typeof serveWeb>;
	try {
		listener = serveWeb(core, port, projects);
	} catch (error) {
		if (!port || (error as NodeJS.ErrnoException).code !== "EADDRINUSE")
			throw error;
		if (!(await sameListener(port)))
			throw Error(
				`Port ${port} is in use. Choose another port with kiros web --port PORT.`,
			);
		return { address: projects.register(port, false) };
	}
	try {
		const address = projects.register(Number(listener.server.port), true);
		return { address, server: listener.server, projects };
	} catch (error) {
		listener.server.stop(true);
		throw error;
	}
}
