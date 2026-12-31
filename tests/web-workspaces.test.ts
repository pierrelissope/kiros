import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";

function repository(temp: string, marker: string) {
	const root = join(temp, marker, "same-name");
	mkdirSync(root, { recursive: true });
	git(root, "init", "-q");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "--allow-empty", "-qm", "Initial commit");
	const core = new Kiros(root);
	try {
		const call = (method: string, params: Record<string, unknown>) =>
			core.call({ method, params });
		call("project.configure", {
			storage: "local",
			practices: { instructions: "", checks: [] },
		});
		const id = "shared";
		call("objective.add", { id, intent: marker });
		call("objective.start", { id });
		call("worker.attach", {
			id,
			name: "demo",
			provider: "herdr",
			address: marker,
		});
		call("objective.finish", {
			id,
			body: marker,
			html: `<!doctype html><h1>${marker}</h1>`,
		});
		return root;
	} finally {
		core.close();
	}
}

function launch(temp: string, cwd: string, port: number) {
	return Bun.spawn(
		[
			process.execPath,
			join(import.meta.dir, "../src/cli.ts"),
			"web",
			"--port",
			String(port),
		],
		{
			cwd,
			env: {
				...process.env,
				KIROS_HOME: temp,
				XDG_STATE_HOME: temp,
				PATH: `${temp}:${process.env.PATH}`,
			},
			stdout: "pipe",
			stderr: "pipe",
			timeout: 15000,
		},
	);
}

async function projectUrl(child: ReturnType<typeof launch>, port?: number) {
	const reader = child.stdout.getReader();
	const { value, done } = await reader.read();
	reader.releaseLock();
	if (done) throw Error(await new Response(child.stderr).text());
	const url = new URL(new TextDecoder().decode(value).trim());
	expect(url.origin).toBe(`http://kiros.localhost:${port ?? url.port}`);
	expect(url.pathname).toMatch(/^\/p\/[^/]+\/$/);
	url.hostname = "127.0.0.1";
	return url;
}

function post(
	url: URL,
	method: string,
	params: Record<string, unknown>,
	origin = url.origin,
) {
	return fetch(new URL("api", url), {
		method: "POST",
		headers: { origin, "content-type": "application/json" },
		body: JSON.stringify({ method, params }),
	});
}

function terminal(url: URL, address: string, origin = url.origin) {
	const target = new URL(
		`terminal?id=shared&session=worker:demo&address=${address}`,
		url,
	);
	target.protocol = "ws:";
	const Socket = WebSocket as unknown as new (
		url: string,
		options: Bun.WebSocketOptions,
	) => WebSocket;
	const socket = new Socket(target.href, { headers: { origin } });
	socket.binaryType = "arraybuffer";
	return new Promise<string>((resolve, reject) => {
		socket.onmessage = ({ data }) => {
			resolve(new TextDecoder().decode(data));
			socket.close();
		};
		socket.onerror = () => reject(Error("Connection refused"));
		socket.onclose = () => reject(Error("No terminal output"));
	});
}

test("concurrent CLI launches keep writes, reviews, files and terminals in their own project after restart", async () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-workspaces-"));
	const previous = process.env.KIROS_HOME;
	process.env.KIROS_HOME = temp;
	const children: ReturnType<typeof launch>[] = [];
	async function stop() {
		for (const child of children) if (child.exitCode === null) child.kill();
		await Promise.all(children.splice(0).map((child) => child.exited));
	}
	try {
		writeFileSync(
			join(temp, "hc"),
			`#!/bin/sh
case "$1" in
ls) echo '{"terminals":[{"address":"t1","state":"live"},{"address":"t2","state":"live"}]}' ;;
attach) printf '%s' "$5"; exec cat ;;
esac`,
			{ mode: 0o700 },
		);
		const roots = ["t1", "t2"].map((marker) => repository(temp, marker));
		const probe = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: () => new Response("unrelated"),
		});
		const port = probe.port as number;
		await probe.stop(true);
		for (const root of roots) children.push(launch(temp, root, port));
		const urls = await Promise.all(
			children.map((child) => projectUrl(child, port)),
		);
		expect(await Promise.race(children.map((child) => child.exited))).toBe(0);
		expect(children.filter((child) => child.exitCode === null)).toHaveLength(1);
		expect(urls[0].pathname).not.toBe(urls[1].pathname);
		const repeat = launch(temp, roots[0], port);
		children.push(repeat);
		expect((await projectUrl(repeat, port)).href).toBe(urls[0].href);
		expect(await repeat.exited).toBe(0);
		const host = `kiros.localhost:${port}`;
		expect(
			(await fetch(urls[0], { headers: { host, origin: `http://${host}` } }))
				.status,
		).toBe(200);
		expect((await fetch(new URL("/api", urls[0]))).status).toBe(404);
		expect(
			(
				await post(
					urls[0],
					"web.overview",
					{},
					`http://kiros.localhost:${port}`,
				)
			).status,
		).toBe(403);
		expect(
			(await fetch(urls[0], { headers: { host: "example.org" } })).status,
		).toBe(403);
		await expect(
			terminal(urls[0], "t1", "https://example.org"),
		).rejects.toThrow();
		const tabs = await Promise.all(
			urls.map(async (url, i) => {
				const marker = `t${i + 1}`;
				expect((await fetch(new URL("legacy/", url))).status).toBe(200);
				const upload = await fetch(new URL("attachment?name=note.md", url), {
					method: "POST",
					headers: {
						origin: url.origin,
						"content-type": "application/octet-stream",
					},
					body: marker,
				});
				expect(upload.status).toBe(200);
				const file = (await upload.json()).id;
				expect(
					(await post(url, "objective.add", { id: "write", intent: marker }))
						.status,
				).toBe(200);
				return { url, marker, file };
			}),
		);
		async function verify() {
			const { projects } = await (
				await fetch(new URL("/projects", urls[0]))
			).json();
			expect(projects.map((p: { id: string }) => `/p/${p.id}/`).sort()).toEqual(
				urls.map((u) => u.pathname).sort(),
			);
			await Promise.all(
				tabs.map(async ({ url, marker, file }, i) => {
					const other = tabs[1 - i];
					expect(
						await (await post(url, "objective.get", { id: "write" })).json(),
					).toMatchObject({ intent: marker });
					const { htmlPath } = await (
						await post(url, "result.get", { id: "shared" })
					).json();
					const review = new URL(htmlPath, url);
					expect(review.pathname).toBe(`${url.pathname}review`);
					expect(await (await fetch(review)).text()).toContain(
						`<h1>${marker}</h1>`,
					);
					expect(
						await (await fetch(new URL(`attachment?id=${file}`, url))).text(),
					).toBe(marker);
					expect(
						(await fetch(new URL(`attachment?id=${other.file}`, url))).ok,
					).toBe(false);
					expect(await terminal(url, marker)).toBe(marker);
					await expect(terminal(url, other.marker)).rejects.toThrow();
				}),
			);
		}
		await verify();
		await stop();
		children.push(launch(temp, roots[1], port));
		expect((await projectUrl(children[0], port)).href).toBe(urls[1].href);
		await verify();
		await stop();
		renameSync(roots[0], join(temp, "moved"));
		children.push(launch(temp, roots[1], port));
		await projectUrl(children[0], port);
		const missing = await fetch(urls[0]);
		expect(missing.status).toBe(404);
		expect(await missing.text()).toContain(urls[1].pathname);
		expect((await post(urls[0], "web.overview", {})).status).toBe(404);
		expect((await post(urls[1], "web.overview", {})).status).toBe(200);
	} finally {
		await stop();
		if (previous === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previous;
		rmSync(temp, { recursive: true, force: true });
	}
}, 25000);

test("an unrelated listener on the requested port produces an error and no URL", async () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-port-"));
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch: () => Response.json({ instance: "unrelated" }),
	});
	try {
		git(temp, "init", "-q");
		const child = launch(temp, temp, server.port as number);
		expect(await child.exited).not.toBe(0);
		expect(await new Response(child.stderr).text()).toContain("--port");
		expect(await new Response(child.stdout).text()).toBe("");
	} finally {
		await server.stop(true);
		rmSync(temp, { recursive: true, force: true });
	}
}, 20000);

test("guide writes stay in the selected Git worktree across listener restarts", async () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-guides-"));
	const main = join(temp, "main");
	const linked = join(temp, "linked");
	const other = join(temp, "other");
	let server: ReturnType<typeof launch> | undefined;
	try {
		for (const root of [main, other]) {
			mkdirSync(root);
			git(root, "init", "-q");
		}
		git(
			main,
			"-c",
			"user.name=Tester",
			"-c",
			"user.email=test@example.com",
			"commit",
			"--allow-empty",
			"-qm",
			"Initial",
		);
		git(main, "worktree", "add", "--detach", linked, "HEAD");
		server = launch(temp, main, 0);
		const primary = await projectUrl(server);
		const port = Number(primary.port);
		const registration = launch(temp, linked, port);
		const secondary = await projectUrl(registration, port);
		expect(await registration.exited).toBe(0);
		async function save(
			url: URL,
			root: string,
			otherRoot: string,
			path: string,
		) {
			const body = "Checkout guide\n";
			expect(
				(
					await post(url, "web.saveProjectGuide", {
						path,
						body,
						revision: null,
					})
				).status,
			).toBe(200);
			expect(await Bun.file(join(otherRoot, ".kiros", path)).exists()).toBe(
				false,
			);
			expect(await Bun.file(join(root, ".kiros", path)).text()).toBe(body);
		}
		await save(primary, main, linked, "before.md");
		await save(secondary, linked, main, "linked-before.md");
		server.kill();
		await server.exited;
		server = launch(temp, other, port);
		await projectUrl(server, port);
		await save(primary, main, linked, "after.md");
		await save(secondary, linked, main, "linked.md");
		expect(secondary.pathname).not.toBe(primary.pathname);
	} finally {
		if (server?.exitCode === null) server.kill();
		await server?.exited;
		rmSync(temp, { recursive: true, force: true });
	}
}, 20000);
