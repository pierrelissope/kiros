import type { Kiros } from "./core";
import type { inboxItem } from "./inbox";

type Context = {
	workspace: string | null;
	owner: {
		token: string;
		runtime: "codex" | "claude";
		session: string | null;
	} | null;
	inbox: ReturnType<typeof inboxItem>[];
	plan: { steps: { title: string; state: string }[] } | null;
};

export async function clarify(core: Kiros, params: Record<string, unknown>) {
	const { id, ref, revision, question, history, owner } = params;
	if (
		typeof question !== "string" ||
		!question.trim() ||
		question.length > 4000 ||
		!Array.isArray(history) ||
		history.length > 10 ||
		history.some((line) => typeof line !== "string" || line.length > 12000)
	)
		throw Error("Invalid question or conversation.");
	const objective = core.call({
		method: "objective.get",
		params: { id },
	}) as Context;
	if (owner !== objective.owner?.token)
		throw Error("Worker changed. Reopen this chat.");
	if (objective.owner?.runtime === "claude" && !objective.owner.session)
		throw Error(
			"This Claude session predates worker chat. Start a new owner through Kiros to enable it.",
		);
	if (!objective.owner?.session || !objective.workspace)
		throw Error(
			"Waiting for the worker session. A Codex worker registers on its first Kiros call.",
		);

	const { runtime, session } = objective.owner;
	const decision = objective.inbox.find(
		(item) =>
			item.ref === ref &&
			item.kind === "decision" &&
			item.status === "pending" &&
			item.revision === revision,
	);
	if (ref !== undefined && !decision)
		throw Error("This decision has changed. Reopen the inbox.");

	const context = {
		decision,
		steps: objective.plan?.steps.map(({ title, state }) => ({ title, state })),
		history,
		question,
	};
	const input = JSON.stringify(context);
	if (input.length > 80000)
		throw Error("Too much context for this conversation.");
	if (runtime !== "codex" && runtime !== "claude")
		throw Error("Choose Codex or Claude.");
	const executable = Bun.which(runtime, { PATH: process.env.PATH });
	if (!executable) throw Error(`Install ${runtime} to use this assistant.`);
	const instructions =
		"This is a private side question in a fork of a Kiros worker. Do not continue the parent task. Answer in the language of the question using the inherited conversation and supplied JSON. Do not use tools. Explain tradeoffs and uncertainties briefly. Never act or claim to have resolved anything. History alternates operator and assistant.";
	const args =
		runtime === "claude"
			? [
					"-p",
					"--safe-mode",
					"--resume",
					session,
					"--fork-session",
					"--tools",
					"",
					"--strict-mcp-config",
					"--disable-slash-commands",
					"--no-session-persistence",
					"--system-prompt",
					instructions,
				]
			: [
					"exec",
					"--ephemeral",
					"--ignore-user-config",
					"--skip-git-repo-check",
					"--sandbox",
					"read-only",
					"--disable",
					"apps",
					"--disable",
					"shell_tool",
					"--disable",
					"unified_exec",
					"--color",
					"never",
					"fork",
					session,
					"-",
				];

	const child = Bun.spawn([executable, ...args], {
		cwd: objective.workspace,
		stdin: Buffer.from(
			runtime === "codex" ? `${instructions}\n${input}` : input,
		),
		stdout: "pipe",
		stderr: "ignore",
		timeout: 90000,
	});
	const answer = (await new Response(child.stdout).text()).trim();
	if ((await child.exited) !== 0 || !answer)
		throw Error(
			`Check your local ${runtime} session or select another assistant.`,
		);
	return { answer };
}
