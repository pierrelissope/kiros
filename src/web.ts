import { basename } from "node:path";
import fit from "../vendor/addon-fit-0.11.0/addon-fit.mjs" with {
	type: "text",
};
import basecoat from "../vendor/basecoat-1.4.5.min.js" with { type: "text" };
import terminalCss from "../vendor/xterm-6.0.0/xterm.css" with { type: "text" };
import xterm from "../vendor/xterm-6.0.0/xterm.mjs" with { type: "text" };
import app from "../web/app.js" with { type: "text" };
import attachments from "../web/attachments.js" with { type: "text" };
import controlsCss from "../web/controls.css" with { type: "text" };
import factoryCss from "../web/factory.css" with { type: "text" };
import interLicense from "../web/Inter-LICENSE.txt" with { type: "text" };
import icons from "../web/icons.svg" with { type: "text" };
import inboxCss from "../web/inbox.css" with { type: "text" };
import inbox from "../web/inbox.js" with { type: "text" };
import html from "../web/index.html" with { type: "text" };
import interFont from "../web/inter.woff2" with { type: "file" };
import keyboard from "../web/keyboard.js" with { type: "text" };
import messageEditor from "../web/message-editor.js" with { type: "text" };
import objectiveCss from "../web/objective.css" with { type: "text" };
import objective from "../web/objective.js" with { type: "text" };
import objectiveTree from "../web/objective-tree.js" with { type: "text" };
import projectRules from "../web/project-rules.js" with { type: "text" };
import proposalEditor from "../web/proposal.js" with { type: "text" };
import readerCss from "../web/reader.css" with { type: "text" };
import readerHtml from "../web/reader.html" with { type: "text" };
import reader from "../web/reader.js" with { type: "text" };
import report from "../web/report.js" with { type: "text" };
import sounds from "../web/sounds.js" with { type: "text" };
import ui from "../web/ui.js" with { type: "text" };
import workers from "../web/workers.js" with { type: "text" };
import { attachmentLimit } from "./attachments";
import type { Request as ApiRequest, Kiros } from "./core";
import type { PrivatePractice } from "./private-practices";
import { settings } from "./project";
import { listGuides, readGuide, saveGuide } from "./project-memory";
import type { Review } from "./review";
import { runApi } from "./server";
import { boundedBody, serveAttachment } from "./web-attachments";
import { clarify } from "./web-question";
import { renderWebReview, serveReview } from "./web-review";
import { terminalSocket } from "./web-terminal";
import {
	checkedTerminal,
	type WorkerObjective,
	workerAction,
	workerSessions,
} from "./web-workers";

declare const KIROS_REACT_JS: string;

const instance = crypto.randomUUID();
const index = String(html).replace("KIROS_WEB_INSTANCE", instance);
const assets = new Map<string, [string, string | Blob]>([
	["/", ["text/html; charset=utf-8", index]],
	["/basecoat.js", ["text/javascript", basecoat]],
	["/read", ["text/html; charset=utf-8", String(readerHtml)]],
	["/reader.css", ["text/css", readerCss]],
	["/reader.js", ["text/javascript", reader]],
	["/report.js", ["text/javascript", report]],
	["/proposal.js", ["text/javascript", proposalEditor]],
	["/app.js", ["text/javascript", app]],
	["/attachments.js", ["text/javascript", attachments]],
	["/message-editor.js", ["text/javascript", messageEditor]],
	["/keyboard.js", ["text/javascript", keyboard]],
	["/sounds.js", ["text/javascript", sounds]],
	["/objective-tree.js", ["text/javascript", objectiveTree]],
	["/ui.js", ["text/javascript", ui]],
	["/xterm.js", ["text/javascript", xterm]],
	["/fit.js", ["text/javascript", fit]],
	["/xterm.css", ["text/css", terminalCss]],
	["/workers.js", ["text/javascript", workers]],
	["/objective.js", ["text/javascript", objective]],
	["/project-rules.js", ["text/javascript", projectRules]],
	["/inbox.js", ["text/javascript", inbox]],
	["/factory.css", ["text/css", `${factoryCss}\n${controlsCss}`]],
	["/objective.css", ["text/css", objectiveCss]],
	["/inbox.css", ["text/css", inboxCss]],
	["/icons.svg", ["image/svg+xml", icons]],
	["/inter.woff2", ["font/woff2", Bun.file(interFont)]],
	["/Inter-LICENSE.txt", ["text/plain", interLicense]],
]);

if (typeof KIROS_REACT_JS !== "undefined") {
	assets.set("/react", [
		"text/html; charset=utf-8",
		index.replace("app.js", "react.js"),
	]);
	assets.set("/react.js", ["text/javascript", KIROS_REACT_JS]);
}

const parameters = new Map<string, string[]>([
	["web.overview", []],
	[
		"web.clarify",
		["id", "ref", "revision", "question", "history", "owner", "fileIds"],
	],
	["web.projectRules", []],
	["dispatch.configure", ["previous", "total", "review"]],
	["review.configure", ["previous", "initiatives", "riskAtOrAbove"]],
	["project.setRiskPolicy", ["previous", "policy"]],
	["web.saveProjectInstructions", ["instructions", "previous"]],
	["web.readProjectGuide", ["path"]],
	["web.saveProjectGuide", ["path", "body", "revision"]],
	["project.privatePractice.add", ["text"]],
	["project.privatePractice.update", ["id", "revision", "text"]],
	["project.privatePractice.delete", ["id", "revision"]],
	["web.workers", ["id"]],
	["web.workerScreen", ["id", "session"]],
	["web.openWorker", ["id", "session"]],
	["objective.get", ["id"]],
	["objective.add", ["id", "intent", "deliverables", "waitsFor", "fileIds"]],
	["objective.dependencies", ["id", "waitsFor", "previous"]],
	["web.waitForInput", ["id", "text", "key"]],
	["objective.run", ["id", "runtime"]],
	["objective.context", ["id", "text", "fileIds"]],
	["objective.complete", ["id", "review"]],
	["objective.stop", ["id"]],
	["objective.delete", ["id"]],
	["objective.followUp", ["id", "review", "text", "fileIds"]],
	["initiative.list", []],
	["initiative.get", ["id"]],
	["initiative.events", ["id", "after"]],
	[
		"initiative.begin",
		[
			"id",
			"revision",
			"evidence",
			"runtime",
			"authorizeMembers",
			"authorizeReviews",
			"authorizeQa",
			"qaCommands",
		],
	],
	[
		"initiative.propose",
		["id", "request", "revision", "requestRevision", "graph"],
	],
	["initiative.qa", ["id", "revision"]],
	[
		"initiative.correct",
		["id", "attempt", "member", "correction", "launch", "fileIds"],
	],
	["request.list", []],
	["request.get", ["id"]],
	[
		"request.submit",
		["id", "text", "attachments", "requirements", "decisions", "fileIds"],
	],
	["request.launch", ["id", "runtime", "authorizeWork"]],
	["dispatch.status", []],
	["review.list", ["id"]],
	["review.status", ["id", "result"]],
	["review.launch", ["id", "result", "runtime", "authorizeCorrection"]],
	["review.correct", ["id", "result", "correction", "fileIds"]],
	["review.respond", ["id", "result", "response"]],
	["review.arbitrate", ["id", "result", "arbitration", "fileIds"]],
	["review.resume", ["id"]],
	["feedback.list", ["id"]],
	[
		"feedback.save",
		["id", "result", "revision", "answered", "changes", "later", "fileIds"],
	],
	["feedback.submit", ["id", "result", "revision"]],
	["result.get", ["id", "number"]],
	[
		"inbox.resolve",
		["ref", "revision", "answer", "custom", "outcome", "commit", "fileIds"],
	],
	["decision.renew", ["ref", "revision", "expiresAt"]],
]);

const headers = {
	"Cache-Control": "no-store",
	"Content-Security-Policy":
		"default-src 'self'; img-src 'self' blob:; script-src 'self'; style-src 'self'; style-src-elem 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff",
	"Cross-Origin-Resource-Policy": "same-origin",
};

function errorResponse(message: string, status: number) {
	return Response.json({ error: message }, { status, headers });
}

export function webPort(args: string[]) {
	if (!args.length) return 0;
	if (
		args.length !== 2 ||
		args[0] !== "--port" ||
		!/^\d+$/.test(args[1]) ||
		Number(args[1]) > 65535
	)
		throw Error("Usage: kiros web [--port PORT] (0–65535)");
	return Number(args[1]);
}

export function serveWeb(core: Kiros, port = 0) {
	core.enablePullRequestRefresh();
	const pending = core.call({ method: "dispatch.status" }) as {
		tickets: { mode: string; state: string; blocked: string | null }[];
	};
	if (
		pending.tickets.some(
			(ticket) =>
				ticket.mode === "manual" &&
				["queued", "claimed"].includes(ticket.state) &&
				!ticket.blocked,
		)
	)
		void runApi(core.root, { method: "dispatch.reconcile" }).catch(
			() => undefined,
		);
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port,
		development: false,
		websocket: terminalSocket,
		maxRequestBodySize: attachmentLimit,
		async fetch(request, server) {
			if (request.headers.get("host") !== server.url.host)
				return errorResponse("Unknown host.", 403);
			const url = new URL(request.url);
			const path = url.pathname;
			if (path === "/attachment") {
				try {
					return await serveAttachment(
						request,
						url,
						server.url.origin,
						core.attachments,
						headers,
					);
				} catch (error) {
					return errorResponse(
						error instanceof Error ? error.message : String(error),
						400,
					);
				}
			}
			if (path === "/terminal") {
				if (
					request.headers.get("origin") !== server.url.origin ||
					request.headers.get("upgrade")?.toLowerCase() !== "websocket"
				)
					return errorResponse(
						"Only same-origin terminal connections are accepted.",
						403,
					);
				try {
					const objective = core.call({
						method: "objective.get",
						params: { id: url.searchParams.get("id") },
					}) as WorkerObjective;
					const { session, address } = await checkedTerminal(
						objective,
						url.searchParams.get("session"),
					);
					if (
						address !== url.searchParams.get("address") ||
						session.status === "finished"
					)
						return errorResponse("Session changed.", 409);
					if (server.upgrade(request, { data: { address } })) return;
				} catch {}
				return errorResponse("Terminal unavailable.", 400);
			}
			if (path === "/review") {
				if (request.method !== "GET") return errorResponse("Use GET.", 405);
				return (
					serveReview(core, url, headers) ?? errorResponse("Not found.", 404)
				);
			}
			if (path !== "/api") {
				const asset = assets.get(path);
				if (!asset || request.method !== "GET")
					return errorResponse("Not found.", 404);
				return new Response(asset[1], {
					headers: { ...headers, "Content-Type": asset[0] },
				});
			}
			if (request.method !== "POST") return errorResponse("Use POST.", 405);
			const site = request.headers.get("sec-fetch-site");
			if (
				request.headers.get("origin") !== server.url.origin ||
				(site && site !== "same-origin")
			)
				return errorResponse("Only same-origin requests are accepted.", 403);
			if (
				request.headers
					.get("content-type")
					?.split(";")[0]
					.trim()
					.toLowerCase() !== "application/json"
			)
				return errorResponse("Send application/json.", 415);

			try {
				const { method, params = {} } = JSON.parse(
					(await boundedBody(request, 1024 * 1024)).toString("utf8"),
				) as ApiRequest;
				const allowed = parameters.get(method);
				if (
					!allowed ||
					!params ||
					typeof params !== "object" ||
					Array.isArray(params) ||
					Object.keys(params).some((key) => !allowed.includes(key))
				)
					return errorResponse("Unsupported factory request.", 400);

				if (
					["web.workers", "web.workerScreen", "web.openWorker"].includes(method)
				) {
					const objective = core.call({
						method: "objective.get",
						params: { id: params.id },
					}) as WorkerObjective;
					const data =
						method === "web.workers"
							? await workerSessions(objective)
							: await workerAction(
									objective,
									params.session,
									method === "web.openWorker",
								);
					return Response.json(data, { headers });
				}
				switch (method) {
					case "web.clarify":
						server.timeout(request, 100);
						return Response.json(await clarify(core, params), { headers });
					case "web.waitForInput":
						return Response.json(
							core.call({
								method: "decision.ask",
								params: {
									...params,
									category: "approval",
									owner: "operator",
									evidence: "Requested by the operator in Kiros Web.",
								},
							}),
							{ headers },
						);
					case "web.projectRules": {
						const { total, review } = core.call({
							method: "dispatch.status",
						}) as { total: number; review: number };
						const { practices, storage } = settings(core.root);
						const privatePractices = core.call({
							method: "project.privatePractice.list",
						}) as PrivatePractice[];
						return Response.json(
							{
								instructions: practices.instructions,
								storage,
								guides: listGuides(core.root),
								privateGuidance: privatePractices.map(({ text }) => text),
								privatePractices,
								capacity: { total, review },
								independentReview: core.call({ method: "review.policy" }),
								riskPolicy: core.call({ method: "project.riskPolicy" }),
							},
							{ headers },
						);
					}
					case "web.saveProjectInstructions": {
						const { practices } = settings(core.root);
						if (params.previous !== practices.instructions)
							throw Error(
								"Project instructions changed. Reopen them before saving.",
							);
						core.call({
							method: "project.configure",
							params: {
								previous: practices,
								practices: { ...practices, instructions: params.instructions },
							},
						});
						return Response.json({ saved: true }, { headers });
					}
					case "web.readProjectGuide":
						return Response.json(readGuide(core.root, params.path), {
							headers,
						});
					case "web.saveProjectGuide":
						saveGuide(core.root, params.path, params.body, params.revision);
						return Response.json({ saved: true }, { headers });
				}
				if (method === "web.overview") {
					return Response.json(
						{ project: basename(core.root), ...core.overview() },
						{ headers: { ...headers, "X-Kiros-Web-Instance": instance } },
					);
				}
				if (
					method === "objective.run" ||
					method === "objective.stop" ||
					method === "objective.delete" ||
					method === "objective.followUp" ||
					method === "feedback.submit" ||
					method === "request.launch" ||
					method === "initiative.begin" ||
					method === "initiative.qa" ||
					method === "initiative.correct" ||
					method === "review.launch" ||
					method === "review.resume" ||
					method === "inbox.resolve"
				) {
					server.timeout(request, 0);
					const json = await runApi(core.root, { method, params });
					return new Response(json, {
						headers: { ...headers, "Content-Type": "application/json" },
					});
				}
				const data = core.call({ method, params });
				return Response.json(
					method === "result.get"
						? renderWebReview(String(params.id).trim(), data as Review)
						: data,
					{ headers },
				);
			} catch (error) {
				return errorResponse(
					error instanceof Error ? error.message : String(error),
					400,
				);
			}
		},
	});
	return { server, address: server.url.href };
}
