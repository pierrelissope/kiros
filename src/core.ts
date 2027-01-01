import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Attachment, Attachments } from "./attachments";
import { codexModel, setCodexModel } from "./codex-model";
import {
	inputDeliverables,
	type Kind,
	requestedKinds,
	requireKinds,
	resultItems,
} from "./deliverables";
import {
	blockers,
	dependencies,
	setDependencies,
	waitsFor,
} from "./dependencies";
import { Dispatch } from "./dispatch";
import {
	currentFollowUp,
	requestFollowUp,
	requireRoute,
	reviewNumber,
} from "./follow-up";
import { publish } from "./github";
import {
	objectiveEntries,
	openEntries,
	renewDecision,
	resolveEntry,
	sharedInbox,
	submitEntry,
} from "./inbox";
import { IndependentReviews } from "./independent-review";
import { Initiatives } from "./initiative";
import { InitiativeQa } from "./initiative-qa";
import { Intake } from "./intake";
import { metrics, observeCause, suggestPractices } from "./learning";
import { captureConfig, localConfig } from "./local-config";
import {
	dispatchFollowUp,
	launch,
	notifyDecision,
	owner,
	ownerFinished,
	retireOwners,
} from "./owner";
import { decisions, planView, readPlan, revisePlan, updateStep } from "./plan";
import { assessRisk, defaultRiskPolicy, validateRiskPolicy } from "./pr-risk";
import { mergeVerifiedPullRequest } from "./pr-risk-merge";
import { validateMergeProof } from "./pr-risk-proof";
import {
	addPrivatePractice,
	deletePrivatePractice,
	listPrivatePractices,
	migratePrivatePractices,
	privateInstructions,
	updatePrivatePractice,
} from "./private-practices";
import {
	git,
	memoryIndex,
	type Practices,
	project,
	required,
	settings,
	setupProject,
} from "./project";
import { type PullRequest, PullRequests } from "./pull-requests";
import { checkReviewTemplate, type Review } from "./review";
import { ReviewFeedback } from "./review-feedback";
import { WorkflowSessions } from "./workflow-sessions";
import { checkout, snapshot } from "./workspace";

type Objective = {
	id: string;
	intent: string;
	delivery: string;
	requested: string | null;
	status: string;
	base: string | null;
	branch: string | null;
	workspace: string | null;
	practices: string | null;
	source: string | null;
};
type Result = Omit<Review, "number" | "stale">;
type ResultSummary = {
	number: number;
	head: string;
	url: string | null;
	hasPr: number;
};
export type Request = { method: string; params?: Record<string, unknown> };

export class Kiros {
	readonly root: string;
	readonly state: string;
	readonly attachments: Attachments;
	private db: Database;
	private pullRequests: PullRequests;
	private intake: Intake;
	private initiatives: Initiatives;
	private dispatch: Dispatch;
	private reviews: IndependentReviews;
	private feedback: ReviewFeedback;
	private workflowSessions: WorkflowSessions;
	private initiativeQa: InitiativeQa;

	constructor(cwd: string) {
		const { root, state } = project(cwd);
		this.root = root;
		this.state = state;
		mkdirSync(state, { recursive: true, mode: 0o700 });
		this.db = new Database(join(state, "core.sqlite3"), { strict: true });
		this.db.exec(`PRAGMA busy_timeout=10000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS objectives(id TEXT PRIMARY KEY, intent TEXT NOT NULL, delivery TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', base TEXT, branch TEXT, workspace TEXT, practices TEXT, source TEXT REFERENCES objectives(id));
      CREATE TABLE IF NOT EXISTS results(number INTEGER PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS objective_results ON results(objective,number);
      CREATE TABLE IF NOT EXISTS follow_ups(review INTEGER PRIMARY KEY REFERENCES results(number),objective TEXT NOT NULL REFERENCES objectives(id),text TEXT NOT NULL,previousPlaybook TEXT,playbook TEXT,dispatch TEXT NOT NULL DEFAULT 'pending',answer INTEGER REFERENCES results(number));
      CREATE TABLE IF NOT EXISTS publications(objective TEXT PRIMARY KEY REFERENCES objectives(id), head TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pr_risk_policy(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pr_merge_attempts(number INTEGER PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), review INTEGER NOT NULL REFERENCES results(number), pr INTEGER NOT NULL, head TEXT NOT NULL, data TEXT NOT NULL, attemptedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE INDEX IF NOT EXISTS pr_merge_attempts_objective ON pr_merge_attempts(objective,number);
      CREATE TABLE IF NOT EXISTS pr_merge_outcomes(attempt INTEGER NOT NULL REFERENCES pr_merge_attempts(number), outcome TEXT NOT NULL, evidence TEXT NOT NULL, recordedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(attempt,outcome,evidence));
      CREATE TABLE IF NOT EXISTS codex_models(objective TEXT PRIMARY KEY REFERENCES objectives(id), model TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS owners(objective TEXT NOT NULL REFERENCES objectives(id),token TEXT PRIMARY KEY,runtime TEXT NOT NULL,address TEXT,checkpoint TEXT NOT NULL,previous TEXT REFERENCES owners(token),attempted INTEGER NOT NULL DEFAULT 0,retired INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS owner_sessions(token TEXT PRIMARY KEY REFERENCES owners(token), session TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS objective_owners ON owners(objective);
      CREATE TABLE IF NOT EXISTS plans(objective TEXT PRIMARY KEY REFERENCES objectives(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS flexible_deliveries(objective TEXT PRIMARY KEY REFERENCES objectives(id));
      CREATE TABLE IF NOT EXISTS dependencies(objective TEXT NOT NULL REFERENCES objectives(id), prerequisite TEXT NOT NULL REFERENCES objectives(id), condition TEXT NOT NULL, proof TEXT, PRIMARY KEY(objective,prerequisite,condition));
      CREATE TABLE IF NOT EXISTS signals(objective TEXT NOT NULL REFERENCES objectives(id), name TEXT NOT NULL,evidence TEXT NOT NULL,PRIMARY KEY(objective,name));
      CREATE TABLE IF NOT EXISTS workers(objective TEXT NOT NULL REFERENCES objectives(id), name TEXT NOT NULL, provider TEXT NOT NULL, address TEXT NOT NULL, PRIMARY KEY(objective,name));
      CREATE TABLE IF NOT EXISTS inbox(ref TEXT PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), key TEXT NOT NULL, kind TEXT NOT NULL, category TEXT NOT NULL, priority TEXT NOT NULL, text TEXT NOT NULL, evidence TEXT NOT NULL, recommendation TEXT NOT NULL, answer TEXT, resolution TEXT, blocks TEXT NOT NULL DEFAULT '[]', details TEXT NOT NULL DEFAULT '{}', UNIQUE(objective,key));
      CREATE TABLE IF NOT EXISTS decision_wakes(ref TEXT REFERENCES inbox(ref),revision INTEGER,outcome TEXT,state TEXT NOT NULL,PRIMARY KEY(ref,revision,outcome));
      CREATE TABLE IF NOT EXISTS blocker_observations(objective TEXT NOT NULL REFERENCES objectives(id), cause TEXT NOT NULL, practice TEXT NOT NULL, PRIMARY KEY(objective,cause));
      CREATE TABLE IF NOT EXISTS measured_practices(cause TEXT NOT NULL, playbook TEXT NOT NULL, proposal TEXT UNIQUE NOT NULL REFERENCES inbox(ref), adoptedThrough INTEGER, fixCommit TEXT, PRIMARY KEY(cause,playbook));
      CREATE TABLE IF NOT EXISTS notes(number INTEGER PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), kind TEXT NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS objective_notes ON notes(objective,kind,number);`);
		this.attachments = new Attachments(this.db, state);
		const { HC_TERMINAL_ID, CODEX_THREAD_ID } = process.env;
		if (
			HC_TERMINAL_ID &&
			CODEX_THREAD_ID &&
			/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(CODEX_THREAD_ID)
		) {
			this.db
				.query(`INSERT OR IGNORE INTO owner_sessions(token,session)
                SELECT owners.token,? FROM owners JOIN objectives ON owners.objective=objectives.id
                WHERE owners.runtime='codex' AND owners.retired=0 AND owners.address=? AND objectives.workspace=?`)
				.run(CODEX_THREAD_ID, HC_TERMINAL_ID, this.root);
		}
		this.intake = new Intake(this.db);
		this.initiatives = new Initiatives(this.db);
		this.dispatch = new Dispatch(this.db);
		this.reviews = new IndependentReviews(
			this.db,
			() => this.dispatch.policy().review,
		);
		this.pullRequests = new PullRequests(this.db, this.root);
		this.feedback = new ReviewFeedback(this.db, this.attachments);
		this.workflowSessions = new WorkflowSessions(this.db);
		this.initiativeQa = new InitiativeQa(
			this.db,
			this.root,
			this.initiatives,
			(id, number) => this.reviewBlocked(id, number),
			(id, commit) =>
				blockers(
					this.db,
					waitsFor(this.db, id),
					this.root,
					commit,
					this.pullRequests,
					(prerequisite, number) => this.reviewBlocked(prerequisite, number),
				).blocked,
		);
		migratePrivatePractices(this.db);
		const hasSamples = () =>
			this.db
				.query(
					"SELECT 1 FROM sqlite_schema WHERE name='learning_runs' AND type='table'",
				)
				.get();
		if (!hasSamples())
			this.db
				.transaction(() => {
					if (hasSamples()) return;
					this.db.exec(`CREATE TABLE learning_runs(seq INTEGER PRIMARY KEY, objective TEXT UNIQUE NOT NULL REFERENCES objectives(id), playbook TEXT);
                INSERT INTO learning_runs(objective,playbook)
                SELECT o.id,json_extract(p.data,'$.playbook') FROM objectives o LEFT JOIN plans p ON p.objective=o.id
                WHERE o.base IS NOT NULL AND o.status!='ready' ORDER BY o.rowid;`);
				})
				.immediate();
		const hasRequested = () =>
			this.db
				.query(
					"SELECT 1 FROM pragma_table_info('objectives') WHERE name='requested'",
				)
				.get();
		if (!hasRequested())
			this.db
				.transaction(() => {
					if (!hasRequested())
						this.db.exec("ALTER TABLE objectives ADD COLUMN requested TEXT");
				})
				.immediate();
		for (const [name, initial] of [
			["blocks", "[]"],
			["details", "{}"],
		]) {
			const exists = () =>
				this.db
					.query("SELECT 1 FROM pragma_table_info('inbox') WHERE name=?")
					.get(name);
			if (!exists())
				this.db
					.transaction(() => {
						if (!exists())
							this.db.exec(
								`ALTER TABLE inbox ADD COLUMN ${name} TEXT NOT NULL DEFAULT '${initial}'`,
							);
					})
					.immediate();
		}
	}
	enablePullRequestRefresh(background = true) {
		this.pullRequests.start(background);
	}
	close() {
		this.pullRequests.close();
		this.db.close();
	}
	private objective(
		id: unknown,
		access: "write" | "read" | "delete" = "write",
	) {
		const row = this.db
			.query<Objective, [string]>("SELECT * FROM objectives WHERE id=?")
			.get(required(id, "objective id"));
		if (!row || (row.status === "deleted" && access !== "delete"))
			throw Error("Unknown objective.");
		if (row.status === "stopped" && access === "write")
			throw Error("Objective is stopped.");
		return row;
	}
	private openObjective(id: unknown) {
		const row = this.objective(id);
		if (row.status === "done")
			throw Error(
				"Objective is done. Request a follow-up on its latest review to reopen it.",
			);
		return row;
	}
	private gate(
		row: Objective,
		base?: string,
		open = decisions(this.db, row.id),
		plan = planView(this.db, row.id, open),
	) {
		const edges = waitsFor(this.db, row.id);
		const allHeld =
			plan?.steps.some((s) => s.state === "blocked") &&
			!plan.steps.some((s) => s.state === "ready" || s.state === "running");
		const reasons = open
			.filter((d) => !d.blocks.length || allHeld)
			.map((d) => `Decision pending: ${d.ref}`);
		if (row.status === "stopped") reasons.unshift("Objective is stopped.");
		const check =
			!row.base && edges.length
				? blockers(
						this.db,
						edges,
						this.root,
						base ?? this.startingRef(row.id),
						this.pullRequests,
						(id, number) => this.reviewBlocked(id, number),
					)
				: { blocked: [], proofs: [] };
		reasons.push(...check.blocked);
		const proofs = row.base
			? this.db
					.query<{ id: string; when: string; proof: string }, [string]>(
						"SELECT prerequisite AS id,condition AS 'when',proof FROM dependencies WHERE objective=? ORDER BY prerequisite,condition",
					)
					.all(row.id)
			: check.proofs;
		return { open: reasons.length === 0, reasons, waitsFor: edges, proofs };
	}
	private checkGate(row: Objective, base?: string) {
		const gate = this.gate(row, base);
		if (!gate.open)
			throw Error(`Objective blocked: ${gate.reasons.join("; ")}`);
		return gate;
	}
	private progress(row: Objective) {
		const open = decisions(this.db, row.id);
		const plan = planView(this.db, row.id, open);
		const gate = this.gate(row, undefined, open, plan);
		const followUp = currentFollowUp(this.db, row.id);
		let phase = row.status;
		if (row.status === "stopped") phase = "stopped";
		else if (!gate.open) phase = "waiting";
		else if (followUp && !followUp.playbook) phase = "routing";
		else if (row.status === "active")
			phase = plan?.steps.length ? "executing" : "framing";
		const title =
			plan?.title ??
			(row.intent
				.replace(/\[attachment:[a-f0-9-]{36}\]/g, "")
				.trim()
				.split(/[\r\n\u2028\u2029]/u, 1)[0] ||
				"Attached request");
		return { gate, phase, plan, title, followUp };
	}
	private checkDelivery(row: Objective) {
		const { gate, plan, followUp } = this.progress(row);
		requireRoute(followUp);
		if (!gate.open)
			throw Error(`Objective blocked: ${gate.reasons.join("; ")}`);
		if (plan && (!plan.steps.length || plan.done !== plan.steps.length))
			throw Error("Complete the plan before delivery.");
	}
	private requested(row: Objective): Kind[] {
		if (row.requested !== null) return JSON.parse(row.requested);
		const flexible = this.db
			.query("SELECT 1 FROM flexible_deliveries WHERE objective=?")
			.get(row.id);
		return flexible ? [] : requestedKinds([row.delivery]);
	}
	private deliveries(row: Objective, plan: ReturnType<typeof readPlan>) {
		const requested = plan?.requestedDeliverables ?? this.requested(row);
		let kinds = plan?.deliverables ?? requested;
		if (["ready", "needs_attention", "done", "stopped"].includes(row.status)) {
			const items = this.db
				.query<
					{ kind: Kind },
					[string]
				>(`SELECT DISTINCT json_extract(item.value,'$.kind') AS kind
				FROM json_each((SELECT json_extract(data,'$.deliverables') FROM results WHERE objective=? ORDER BY number DESC LIMIT 1)) item`)
				.all(row.id);
			if (items.length) kinds = items.map((i) => i.kind);
		}
		return {
			requestedDeliverables: requested,
			deliverables: kinds,
			delivery: kinds.length === 1 ? kinds[0] : null,
		};
	}
	private resultSummaries(row: Objective, latestPr = false) {
		return this.db
			.query<ResultSummary, [string, string]>(`SELECT number,
				json_extract(data,'$.head') AS head,
				json_extract(data,'$.url') AS url,
				CASE WHEN json_extract(data,'$.deliverables') IS NULL THEN ? = 'pr'
				ELSE EXISTS(SELECT 1 FROM json_each(data,'$.deliverables')
					WHERE json_extract(value,'$.kind') = 'pr') END AS hasPr
				FROM results WHERE objective=?
				${latestPr ? "AND (url IS NOT NULL OR hasPr) ORDER BY number DESC LIMIT 1" : "ORDER BY number"}`)
			.all(row.delivery, row.id);
	}
	private pullRequest(
		result?: ResultSummary,
		refresh = true,
	): PullRequest | null {
		if (!result) return null;
		if (result.url)
			return this.pullRequests.read(result.number, result.url, refresh);
		return result.hasPr
			? { state: "unpublished", review: result.number }
			: null;
	}
	private objectiveFiles(id: string): Attachment[] {
		return this.db
			.query<Attachment, [string]>(`WITH RECURSIVE lineage(id) AS (
			SELECT ? UNION SELECT source FROM objectives JOIN lineage USING(id) WHERE source IS NOT NULL
		)
		SELECT DISTINCT a.* FROM attachment_links l JOIN attachments a ON a.id=l.id
		WHERE (l.scope='objective' AND subject IN (SELECT id FROM lineage))
		   OR (l.scope='context' AND subject IN (SELECT CAST(number AS TEXT) FROM notes WHERE objective IN (SELECT id FROM lineage)))
		   OR (l.scope='decision' AND subject IN (SELECT ref || ':' || COALESCE(json_extract(details,'$.revision'),0) FROM inbox WHERE objective IN (SELECT id FROM lineage)))
		   OR (l.scope='follow-up' AND subject IN (SELECT CAST(review AS TEXT) FROM follow_ups WHERE objective IN (SELECT id FROM lineage)))
		   OR (l.scope='feedback' AND subject IN (SELECT CAST(f.result AS TEXT) FROM review_feedback f JOIN results r ON r.number=f.result WHERE f.submitted=1 AND r.objective IN (SELECT id FROM lineage)))
		   OR (l.scope='arbitration' AND subject IN (SELECT CAST(number AS TEXT) FROM results WHERE objective IN (SELECT id FROM lineage)))
		ORDER BY a.rowid`)
			.all(id);
	}

	private manifest(files: Attachment[]) {
		return files.map((file) => {
			const path = this.attachments.locate(file);
			return path ? { ...file, path } : { ...file, unavailable: true };
		});
	}

	private carriedRequest(id: string) {
		const request = this.intake.get({ id });
		const triage = this.workflowSessions.find("triage", id);
		return [
			...new Map(
				[
					...(request.fileIds ?? []).map((fileId) =>
						this.attachments.get(fileId),
					),
					...(triage ? this.objectiveFiles(triage.objective) : []),
				].map((file) => [file.id, file]),
			).values(),
		];
	}

	private approveInitiative(p: Record<string, unknown>) {
		const { request } = this.initiatives.get(required(p.id, "initiative id"));
		const original = this.intake.get({ id: request });
		const files = this.carriedRequest(request);
		const constraints = [
			...new Set(
				[...original.requirements, ...(original.route?.requirements ?? [])].map(
					(line) => `Requirement: ${line}`,
				),
			),
			...new Set(
				[...original.decisions, ...(original.route?.decisions ?? [])].map(
					(line) => `Prior decision: ${line}`,
				),
			),
		];
		return this.initiatives.approve(p, (params) => {
			const added = this.call({
				method: "objective.add",
				params: {
					...params,
					intent: [params.intent, ...constraints].join("\n"),
				},
			});
			this.attachments.link("objective", params.id, files);
			return added;
		});
	}

	private admitRequest(p: Record<string, unknown>) {
		const files = this.carriedRequest(required(p.id, "request id"));
		return this.intake.admit(p, (params) => {
			const added = this.call({ method: "objective.add", params });
			this.attachments.link("objective", params.id, files);
			return added;
		});
	}

	private view(row: Objective) {
		const config = localConfig(this.state, row.id);
		const hasMemory =
			row.base &&
			(existsSync(config)
				? existsSync(join(config, "README.md"))
				: /^100(644|755) blob /.test(
						git(this.root, "ls-tree", row.base, "--", memoryIndex),
					));
		const { requested: _stored, delivery: _legacy, ...fields } = row;
		const progress = this.progress(row);
		const role = this.workflowSessions.forObjective(row.id);
		const files = [
			...this.objectiveFiles(row.id),
			...(role?.role === "triage" ? this.carriedRequest(role.subject) : []),
			...(role?.role === "coordinator"
				? this.carriedRequest(this.initiatives.get(role.subject).request)
				: []),
			...(role?.role === "review" ? this.objectiveFiles(role.subject) : []),
		];
		const deliveries = this.deliveries(row, progress.plan);
		const results = this.resultSummaries(row);
		const pullRequest =
			this.pullRequest(
				results.findLast((result) => result.url || result.hasPr),
			) ??
			(deliveries.deliverables.includes("pr")
				? { state: "unpublished", review: null }
				: null);
		return {
			...fields,
			...progress,
			...(files.length && {
				files: this.manifest([
					...new Map(files.map((file) => [file.id, file])).values(),
				]),
			}),
			...(this.workflowSessions.forObjective(row.id) && {
				workflowRole: this.workflowSessions.forObjective(row.id)?.role,
			}),
			...deliveries,
			pullRequest,
			memory: hasMemory ? memoryIndex : null,
			owner: owner(this.db, row.id),
			signals: this.db
				.query(
					"SELECT name,evidence FROM signals WHERE objective=? ORDER BY name",
				)
				.all(row.id),
			workers: this.db
				.query(
					"SELECT name,provider,address FROM workers WHERE objective=? ORDER BY name",
				)
				.all(row.id),
			inbox: objectiveEntries(this.db, row.id).map((item) => {
				const files = this.attachments.list(
					"decision",
					`${item.ref}:${item.revision}`,
				);
				return files.length ? { ...item, files: this.manifest(files) } : item;
			}),
			practices: row.practices
				? (JSON.parse(row.practices) as Practices)
				: null,
			notes: this.db
				.query(
					"SELECT number,kind,text FROM notes WHERE objective=? ORDER BY number",
				)
				.all(row.id)
				.map((value) => {
					const note = value as { number: number; kind: string; text: string };
					const files = this.attachments.list("context", String(note.number));
					return files.length ? { ...note, files: this.manifest(files) } : note;
				}),
			acceptance: results.length
				? this.acceptance(row, progress.followUp)
				: null,
			results: results.map(({ number, head, url, hasPr }) => ({
				number,
				head,
				url,
				pullRequest: this.pullRequest({ number, head, url, hasPr }, false),
			})),
		};
	}
	private observeBlocker(
		id: string,
		p: Record<string, unknown>,
		critical: boolean,
	) {
		if (
			p.cause === undefined ||
			critical ||
			(p.category !== "setup" && p.category !== "workflow")
		)
			return;
		observeCause(this.db, id, p.cause, p.practice);
		this.suggest(id);
	}
	private suggest(id: string) {
		suggestPractices(
			this.db,
			id,
			(text, evidence) =>
				submitEntry(
					this.db,
					this.root,
					join(this.state, "core.sqlite3"),
					id,
					"improvement",
					{ text, evidence },
				).ref,
		);
	}
	private requireOperator() {
		if (this.workflowSessions.fromTerminal(process.env.HC_TERMINAL_ID))
			throw Error(
				"This action requires the operator. A workflow terminal cannot grant approval.",
			);
	}

	private addWorkflowObjective(id: string, intent: string) {
		return this.call({ method: "objective.add", params: { id, intent } });
	}

	private runTicket(id: string) {
		try {
			return this.dispatch.run(
				{ id },
				(objective) => this.dispatchBlock(objective),
				(objective, runtime) => this.runOwner(objective, runtime),
			);
		} catch (error) {
			return {
				objective: null,
				blocked: error instanceof Error ? error.message : String(error),
			};
		}
	}

	private drainAuthorized() {
		const outcomes = [];
		for (let slot = 0; slot < this.dispatch.policy().total; slot++) {
			try {
				const result = this.dispatch.run(
					{},
					(id) => this.dispatchBlock(id),
					(id, runtime) => this.runOwner(id, runtime),
				);
				if (!result.objective) break;
				outcomes.push(result);
			} catch (error) {
				outcomes.push({
					blocked: error instanceof Error ? error.message : String(error),
				});
			}
		}
		return outcomes;
	}

	private initiativeEvents(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		if (this.workflowSessions.find("coordinator", id)) {
			const graph = this.initiatives
				.get(id)
				.revisions.find((revision) => revision.approval)?.graph;
			if (graph) {
				const head = Bun.spawnSync(
					[
						"git",
						"-C",
						this.root,
						"rev-parse",
						"--verify",
						`refs/heads/${graph.target}^{commit}`,
					],
					{
						stdout: "pipe",
						stderr: "ignore",
					},
				);
				if (head.exitCode === 0)
					this.workflowSessions.observeTarget(
						id,
						head.stdout.toString().trim(),
					);
			}
		}
		return this.initiatives.events(p);
	}

	private runWorkflow(
		session: { objective: string; runtime: "codex" | "claude" },
		review = false,
	) {
		const previous = ownerFinished(this.db, session.objective);
		if (previous)
			return {
				objective: session.objective,
				owner: this.runOwner(session.objective, session.runtime, {
					from: previous.token,
					checkpoint: "Resume the durable workflow record.",
				}),
			};
		return review ||
			this.workflowSessions.forObjective(session.objective)?.role ===
				"coordinator"
			? {
					objective: session.objective,
					owner: this.runOwner(session.objective, session.runtime),
				}
			: this.runTicket(session.objective);
	}

	private qaProgress(id: string) {
		const coordinator = this.workflowSessions.find("coordinator", id);
		return this.initiativeQa.progress(
			id,
			coordinator && this.workflowSessions.terminal(coordinator)
				? this.workflowSessions.cursor(coordinator.objective)
				: undefined,
		);
	}

	overview() {
		return this.db
			.transaction(() => {
				return {
					objectives: this.call({
						method: "objective.list",
						params: { includeSteps: true },
					}),
					items: openEntries(this.db),
					requests: this.intake.summaries(),
					plans: this.initiatives.summaries().map((plan) => {
						const qaProgress = plan.pending
							? undefined
							: this.qaProgress(plan.id);
						const state = qaProgress?.state;
						return {
							...plan,
							verification:
								state === "verified" || state === "failed" ? state : null,
							...(qaProgress && { qaProgress }),
						};
					}),
				};
			})
			.deferred();
	}

	private requestView(id: string) {
		const request = this.intake.get({ id });
		const session = this.workflowSessions.find("triage", id);
		return {
			...request,
			...(request.fileIds?.length && {
				files: this.manifest(
					request.fileIds.map((id) => this.attachments.get(id)),
				),
			}),
			triage: session
				? { ...session, terminal: this.workflowSessions.terminal(session) }
				: null,
		};
	}

	private launchTriage(p: Record<string, unknown>) {
		const id = required(p.id, "request id");
		const request = this.intake.get({ id });
		if (
			request.route &&
			request.route.kind !== "decision" &&
			request.route.kind !== "prototype"
		)
			return this.requestView(id);
		const session = this.workflowSessions.create(
			"triage",
			id,
			0,
			p.runtime,
			p.authorizeWork === true,
			(objective, intent) => this.addWorkflowObjective(objective, intent),
		);
		this.dispatch.enqueue({
			id: session.objective,
			runtime: session.runtime,
			mode: "manual",
		});
		const launch = this.runWorkflow(session);
		return { ...this.requestView(id), launch };
	}

	private completeTriage(p: Record<string, unknown>) {
		const id = required(p.id, "request id");
		const session = this.workflowSessions.find("triage", id);
		if (!session)
			throw Error("Launch the intake worker before submitting triage.");
		this.workflowSessions.checkTerminal(session, process.env.HC_TERMINAL_ID);
		this.checkGate(this.objective(session.objective, "read"));
		const admitted = this.db
			.transaction(() => {
				const routed = this.intake.route(p, (objective) =>
					this.objective(objective, "read"),
				);
				switch (routed.route?.kind) {
					case "objective":
					case "reproduced": {
						const request = this.admitRequest({
							id,
							revision: routed.revision,
						});
						if (request.objective && session.authorizeWork)
							this.dispatch.enqueue({
								id: request.objective,
								runtime: session.runtime,
								mode: "manual",
							});
						break;
					}
					case "initiative":
						this.initiatives.propose({
							id,
							request: id,
							requestRevision: routed.revision,
							revision: 0,
							graph: p.graph,
						});
						break;
					case "decision":
						this.call({
							method: "decision.ask",
							params: {
								id: session.objective,
								key: `triage-${routed.revision}`,
								category: "product",
								owner: "operator",
								text: routed.route.question,
								evidence: routed.route.evidence.join("\n"),
								options: routed.route.options,
							},
						});
						return null;
					case "prototype":
						return null;
				}
				this.workflowSessions.finish(session);
				return this.intake.get({ id }).objective;
			})
			.immediate();
		if (admitted && session.authorizeWork) this.runTicket(admitted);
		this.drainAuthorized();
		return this.requestView(id);
	}

	private initiativeGrant(objective: string) {
		const active = this.initiatives.assignment(objective);
		return active
			? this.workflowSessions.grant(active.initiative, active.revision)
			: null;
	}

	private beginInitiative(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		const revision = reviewNumber(p.revision);
		const session = this.db
			.transaction(() => {
				const state = this.initiatives.get(id);
				const current = state.revisions[0];
				if (!current || current.revision !== revision)
					throw Error(
						"Read the latest initiative revision before approving it.",
					);
				if (!current.approval) this.approveInitiative(p);
				if (p.authorizeQa === true)
					this.initiativeQa.authorize({ id, revision, commands: p.qaCommands });
				this.workflowSessions.authorize(
					id,
					revision,
					p.runtime,
					p.authorizeMembers === true,
					p.authorizeReviews === true,
				);
				return this.workflowSessions.create(
					"coordinator",
					id,
					0,
					p.runtime,
					false,
					(objective, intent) => this.addWorkflowObjective(objective, intent),
				);
			})
			.immediate();
		const launch = this.runWorkflow(session);
		return {
			initiative: this.call({ method: "initiative.get", params: { id } }),
			launch,
		};
	}

	private advanceInitiative(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		const initiative = this.initiatives.get(id);
		const active = initiative.revisions.find((revision) => revision.approval);
		if (!active || active.revision !== p.revision)
			throw Error(
				"Read the current approved initiative revision before advancing.",
			);
		const coordinator = this.workflowSessions.find("coordinator", id);
		if (!coordinator) throw Error("Start the initiative coordinator from Web.");
		this.workflowSessions.checkTerminal(
			coordinator,
			process.env.HC_TERMINAL_ID,
		);
		const cursor = this.workflowSessions.cursor(coordinator.objective);
		const events = this.initiativeEvents({ id, after: cursor }) as {
			number: number;
		}[];
		const grant = this.workflowSessions.grant(id, active.revision);
		const outcomes = [];
		for (const { key, objective } of active.assignments) {
			const row = this.objective(objective, "delete");
			let outcome: unknown = null;
			if (["queued", "active"].includes(row.status)) {
				const blocked = this.dispatchBlock(objective);
				if (blocked) outcome = { blocked };
				else if (!owner(this.db, objective) && grant?.members) {
					this.dispatch.enqueue({
						id: objective,
						runtime: grant.runtime,
						mode: "manual",
					});
					outcome = this.runTicket(objective);
				} else if (!owner(this.db, objective))
					outcome = { blocked: "Approve an owner launch in Web." };
			}
			const latest = this.latest(objective);
			if (
				row.status === "ready" &&
				latest &&
				this.reviewBlocked(objective, latest.number)
			) {
				if (grant?.reviews) {
					try {
						outcome = this.launchReview({
							id: objective,
							result: latest.number,
							runtime: grant.runtime,
						});
					} catch (error) {
						outcome = {
							blocked: error instanceof Error ? error.message : String(error),
						};
					}
				} else
					outcome = {
						blocked: "Approve an independent reviewer launch in Web.",
					};
			}
			if (outcome) outcomes.push({ key, objective, outcome });
		}
		let qa: unknown;
		if (this.initiativeQa.preview(id).authorized) {
			try {
				const result = this.initiativeQa.run({
					id,
					revision: active.revision,
					automatic: true,
				});
				qa = {
					closed: result.closed,
					...(result.reason && { blocked: result.reason }),
				};
			} catch (error) {
				qa = {
					blocked: error instanceof Error ? error.message : String(error),
				};
			}
		}
		const lastSeen = events.at(-1)?.number ?? cursor;
		this.workflowSessions.saveCursor(coordinator.objective, lastSeen);
		this.workflowSessions.saveProgress(coordinator.objective, outcomes);
		return { cursor: lastSeen, outcomes, qa };
	}

	private launchReview(p: Record<string, unknown>) {
		const id = required(p.id, "objective id");
		const result = reviewNumber(p.result);
		const session = this.db
			.transaction(() => {
				const row = this.objective(id);
				if (row.status !== "ready" || this.latest(id)?.number !== result)
					throw Error(
						"Choose the latest passing result before starting review.",
					);
				const existing = this.workflowSessions.find("review", id, result);
				if (existing) return existing;
				this.reviews.checkEscalation(id);
				if (this.reviews.list(id).some((round) => round.result === result))
					throw Error("This result already has an assigned reviewer.");
				if (
					this.workflowSessions.reviewSlotsInUse() >=
					this.dispatch.policy().review
				)
					throw Error(
						"Independent review capacity is full. Retry when a slot is available.",
					);
				return this.workflowSessions.create(
					"review",
					id,
					result,
					p.runtime,
					p.authorizeCorrection === true,
					(objective, intent) => this.addWorkflowObjective(objective, intent),
				);
			})
			.immediate();
		if (this.objective(session.objective, "read").status === "done") {
			const verdict = this.reviews
				.list(id)
				.find((round) => round.result === result);
			if (verdict?.verdict === "changes")
				return {
					blocked:
						"Independent review requested changes. Resolve or start the correction in Web.",
				};
			return { objective: session.objective, verdict: verdict?.verdict };
		}
		return this.runWorkflow(session, true);
	}

	private reviewSession(id: string, result: number) {
		const session = this.workflowSessions.find("review", id, result);
		if (!session) return null;
		const terminal = process.env.HC_TERMINAL_ID;
		this.workflowSessions.checkTerminal(session, terminal);
		const round = this.reviews
			.list(id)
			.find((round) => round.result === result);
		if (terminal && round?.reviewer !== terminal)
			this.reviews.assign(
				id,
				{
					result,
					reviewer: terminal,
					previous: round?.reviewer,
					evidence:
						"Kiros recovered this managed reviewer session after terminal loss.",
				},
				undefined,
			);
		return session;
	}

	private startingRef(id: string) {
		const target = this.initiatives.targetOf(id);
		return target ? `refs/heads/${target}` : "HEAD";
	}

	private start(id: unknown) {
		// Persist the intended base before creating a worktree so a retry can recover it.
		this.db
			.transaction(() => {
				const row = this.openObjective(id);
				if (row.base) {
					this.checkGate(row);
					return;
				}
				const config = settings(this.root);
				if (!config.configured)
					throw Error("Configure the repository with kiros setup first.");
				const target = this.initiatives.targetOf(row.id);
				const base = git(
					this.root,
					"rev-parse",
					"--verify",
					target ? `refs/heads/${target}^{commit}` : "HEAD",
				).trim();
				const admission = this.checkGate(row, base);
				captureConfig(
					this.root,
					localConfig(this.state, row.id),
					base,
					config.storage,
				);
				for (const item of admission.proofs)
					this.db
						.query(
							"UPDATE dependencies SET proof=? WHERE objective=? AND prerequisite=? AND condition=?",
						)
						.run(item.proof, row.id, item.id, item.when);
				const personal = privateInstructions(this.db);
				const practices = personal.length
					? {
							...config.practices,
							guidance: [
								...new Set([...(config.practices.guidance ?? []), ...personal]),
							],
						}
					: config.practices;
				this.db
					.query("INSERT OR IGNORE INTO learning_runs(objective) VALUES(?)")
					.run(row.id);
				const branch =
					target ?? git(this.root, "branch", "--show-current").trim();
				this.db
					.query("UPDATE objectives SET base=?,branch=?,practices=? WHERE id=?")
					.run(base, branch, JSON.stringify(practices), row.id);
			})
			.immediate();
		return this.db
			.transaction(() => {
				const row = this.openObjective(id);
				this.checkGate(row);
				if (row.workspace) {
					if (!existsSync(row.workspace))
						throw Error(`Objective checkout is missing: ${row.workspace}`);
				} else {
					const dir = checkout(
						this.root,
						this.state,
						row.id,
						required(row.base, "baseline"),
					);
					this.db
						.query(
							"UPDATE objectives SET workspace=?,status='active' WHERE id=?",
						)
						.run(dir, row.id);
				}
				return this.view(this.objective(id));
			})
			.immediate();
	}
	private dispatchBlock(id: string) {
		if (this.initiatives.isSuperseded(id))
			return "This initiative assignment was superseded.";
		const row = this.openObjective(id);
		const gate = this.gate(row);
		return gate.open ? null : gate.reasons.join("; ");
	}

	private runOwner(
		id: unknown,
		runtime: unknown,
		transfer?: { from: string; checkpoint: string },
	) {
		const row = this.openObjective(id);
		if (this.initiatives.isSuperseded(row.id))
			throw Error("This initiative assignment was superseded.");
		const workspace = row.workspace ?? this.start(row.id).workspace;
		this.checkGate(this.objective(row.id));
		if (!workspace || !existsSync(workspace))
			throw Error("Objective checkout is missing.");
		return launch(
			this.db,
			row.id,
			workspace,
			runtime,
			transfer,
			() => {
				if (this.initiatives.isSuperseded(row.id))
					throw Error("This initiative assignment was superseded.");
				this.checkGate(this.objective(row.id));
			},
			this.workflowSessions.prompt(row.id),
		);
	}

	private finish(
		id: unknown,
		body: unknown,
		items: unknown,
		extra: unknown = [],
		html?: unknown,
		proof?: unknown,
	) {
		const row = this.openObjective(id);
		if (!row.workspace || !row.base || !row.practices)
			throw Error("Start this objective first.");
		this.checkDelivery(row);
		const followUp = currentFollowUp(this.db, row.id);
		const review = required(body, "review or report Markdown");
		if (html !== undefined && (typeof html !== "string" || !html.trim()))
			throw Error("HTML review must be a non-empty string.");
		if (typeof html === "string" && owner(this.db, row.id))
			checkReviewTemplate(html);
		const mergeProof =
			proof === undefined ? undefined : validateMergeProof(proof);
		const expected = () => {
			const plan = readPlan(this.db, row.id);
			return (
				plan?.deliverables ?? plan?.requestedDeliverables ?? this.requested(row)
			);
		};
		const deliverables = resultItems(items === undefined ? expected() : items);
		const enforce = () =>
			requireKinds(
				expected(),
				deliverables.map((item) => item.kind),
			);
		enforce();
		if (
			!Array.isArray(extra) ||
			!extra.every((x) => typeof x === "string" && x.trim())
		)
			throw Error("checks must be a list of shell commands.");
		const result: Result = {
			...snapshot(
				row.workspace,
				row.base,
				[
					...new Set([
						...(JSON.parse(row.practices) as Practices).checks,
						...extra,
					]),
				],
				localConfig(this.state, row.id),
			),
			review,
			...(html !== undefined && { html }),
			...(mergeProof && { mergeProof }),
			...(followUp && { followUpOf: followUp.review }),
			deliverables,
		};
		this.attachments.assertShareable(
			this.objectiveFiles(row.id),
			row.workspace,
			`${result.base}..${result.head}`,
			[
				review,
				typeof html === "string" ? html : "",
				...deliverables.flatMap((item) => [item.title ?? "", item.body ?? ""]),
				...result.checks.flatMap((check) => [check.command, check.output]),
				result.patchEncoding === "utf8"
					? result.patch
					: Buffer.from(result.patch, "base64").toString("utf8"),
			],
		);
		return this.db
			.transaction(() => {
				this.checkDelivery(this.openObjective(id));
				if (currentFollowUp(this.db, row.id)?.review !== followUp?.review)
					throw Error("Follow-up changed during verification.");
				enforce();
				if (
					git(row.workspace as string, "rev-parse", "HEAD").trim() !==
					result.head
				)
					throw Error("Checkout moved during verification. Run finish again.");
				git(
					this.root,
					"update-ref",
					`refs/kiros/results/${Buffer.from(row.id).toString("hex")}/${result.head}`,
					result.head,
				);
				const previous = this.latest(row.id);
				if (previous) {
					const { url, ...saved } = JSON.parse(previous.data) as Result;
					if (JSON.stringify(saved) === JSON.stringify(result))
						return { number: previous.number, ...result, ...(url && { url }) };
				}
				const saved = this.db
					.query("INSERT INTO results(objective,data) VALUES(?,?)")
					.run(row.id, JSON.stringify(result));
				this.reviews.recordAuthor(
					Number(saved.lastInsertRowid),
					process.env.HC_TERMINAL_ID,
				);
				this.db
					.query("UPDATE objectives SET status=? WHERE id=?")
					.run(
						result.checks.some((c) => !c.passed) ? "needs_attention" : "ready",
						row.id,
					);
				if (followUp && !followUp.answer)
					this.db
						.query("UPDATE follow_ups SET answer=? WHERE review=?")
						.run(saved.lastInsertRowid, followUp.review);
				return { number: Number(saved.lastInsertRowid), ...result };
			})
			.immediate();
	}
	private checkAcceptance(row: Objective, head: string, blocked: boolean) {
		if (row.status !== "ready")
			throw Error(
				"Only an objective in review with passing checks can be completed.",
			);
		this.checkDelivery(row);
		if (blocked)
			throw Error("The latest result requires a passing independent review.");
		if (decisions(this.db, row.id).length)
			throw Error("Resolve pending decisions before accepting this review.");
		if (
			!row.workspace ||
			!existsSync(row.workspace) ||
			git(row.workspace, "rev-parse", "HEAD").trim() !== head
		)
			throw Error(
				"The verified checkout is unavailable or has changed since this review.",
			);
	}
	private complete(id: unknown, review: number) {
		return this.db
			.transaction(() => {
				const row = this.objective(id);
				const latest = this.latest(row.id);
				if (latest?.number !== review)
					throw Error("Accept the latest saved review for this objective.");
				if (row.status === "done") return this.view(row);
				const result = JSON.parse(latest.data) as Result;
				this.checkAcceptance(
					row,
					result.head,
					this.reviewGate(row.id, review, result).blocked,
				);
				this.db
					.query("UPDATE objectives SET status='done' WHERE id=?")
					.run(row.id);
				this.db
					.query(
						"INSERT INTO notes(objective,kind,text) VALUES(?,'completion',?)",
					)
					.run(row.id, `Accepted review ${latest.number}.`);
				return this.view(this.objective(row.id));
			})
			.immediate();
	}
	private retireObjective(id: string, status: "stopped" | "deleted") {
		retireOwners(this.db, id);
		this.db.query("UPDATE objectives SET status=? WHERE id=?").run(status, id);
		this.db
			.query(
				`DELETE FROM measured_practices WHERE proposal IN
				(SELECT ref FROM inbox WHERE objective=? AND answer IS NULL)`,
			)
			.run(id);
	}
	private stop(id: unknown) {
		const row = this.objective(id, "read");
		if (row.status === "done") throw Error("Objective is done.");
		if (row.status !== "stopped") this.retireObjective(row.id, "stopped");
		return this.view({ ...row, status: "stopped" });
	}
	private delete(id: unknown) {
		const row = this.objective(id, "delete");
		const receipt = { id: row.id, status: "deleted" };
		if (row.status === "deleted") return receipt;
		if (!["queued", "stopped", "done"].includes(row.status))
			throw Error("Stop the objective before deleting it.");
		const linked = this.db
			.query<{ id: string }, [string, string]>(
				`SELECT id FROM objectives WHERE status!='deleted' AND (source=? OR id IN
			(SELECT objective FROM dependencies WHERE prerequisite=?)) LIMIT 1`,
			)
			.get(row.id, row.id);
		if (linked)
			throw Error(
				`Objective is referenced by ${linked.id}. Remove that reference before deleting it.`,
			);
		this.retireObjective(row.id, "deleted");
		return receipt;
	}
	private latest(id: string) {
		return this.db
			.query<{ number: number; data: string }, [string]>(
				"SELECT number,data FROM results WHERE objective=? ORDER BY number DESC LIMIT 1",
			)
			.get(id);
	}
	private reviewGate(id: string, number: number, result: Result) {
		const risk = result.deliverables?.some((item) => item.kind === "pr")
			? () =>
					assessRisk(this.root, result.base, result.head, this.riskPolicy())
						.level
			: undefined;
		const required = this.reviews.needsReview(id, risk);
		const round = this.reviews.current(number, result);
		return { required, round, blocked: required && round?.verdict !== "pass" };
	}

	private reviewBlocked(id: string, number: number) {
		const saved = this.latest(id);
		if (!saved || saved.number !== number) return true;
		return this.reviewGate(id, number, JSON.parse(saved.data)).blocked;
	}

	private acceptance(
		row: Objective,
		follow: ReturnType<typeof currentFollowUp>,
	) {
		const saved = this.latest(row.id);
		if (!saved) return null;
		const { number } = saved;
		const result = JSON.parse(saved.data) as Result;
		const { required, round, blocked } = this.reviewGate(
			row.id,
			number,
			result,
		);
		let reason = null;
		try {
			this.requireOperator();
			this.checkAcceptance(row, result.head, blocked);
		} catch (error) {
			reason =
				error instanceof Error ? error.message : "Acceptance unavailable.";
		}
		const session = this.workflowSessions.find("review", row.id, number);
		const reviewer = session ? owner(this.db, session.objective) : null;
		const review = () => {
			if (round?.verdict === "pass") return "passed";
			if (round?.verdict === "changes") {
				return row.status === "active" &&
					follow?.review === number &&
					(follow.dispatch === "sent" || follow.playbook)
					? "correcting"
					: "changes_requested";
			}
			if (session) {
				const { status } = this.objective(session.objective, "delete");
				if (status === "active" && reviewer?.address) return "running";
				if (!["queued", "active"].includes(status)) return "failed";
				if (reviewer?.attempted) return "unconfirmed";
				return "queued";
			}
			if (round) return "queued";
			return required ? "required" : "not_required";
		};
		const ancestry =
			row.branch && result.patch
				? Bun.spawnSync([
						"git",
						"-C",
						this.root,
						"merge-base",
						"--is-ancestor",
						result.head,
						`refs/heads/${row.branch}`,
					]).exitCode
				: null;
		return {
			number,
			eligible: reason === null,
			reason,
			required,
			review: review(),
			reviewer: reviewer?.address ?? round?.reviewer ?? null,
			managed: !!session,
			reviewObjective: session?.objective ?? null,
			findings: round?.findings ?? [],
			checks: !result.checks.length
				? "none"
				: result.checks.every((check) => check.passed)
					? "passed"
					: "failed",
			integrated: ancestry === 0 ? true : ancestry === 1 ? false : null,
		};
	}

	private riskPolicy() {
		const saved = this.db
			.query<{ data: string }, []>("SELECT data FROM pr_risk_policy WHERE id=1")
			.get();
		return validateRiskPolicy(
			saved ? JSON.parse(saved.data) : defaultRiskPolicy,
		);
	}
	call({ method, params: p = {} }: Request): unknown {
		switch (method) {
			case "codexModel.get":
				return codexModel(
					this.db,
					p.id === undefined ? undefined : this.objective(p.id, "read").id,
				);
			case "codexModel.set":
				return setCodexModel(
					this.db,
					p.id === undefined ? undefined : this.openObjective(p.id).id,
					p.model,
				);
			case "project.inspect":
				return {
					...settings(this.root),
					privateGuidance: privateInstructions(this.db),
				};
			case "project.riskPolicy":
				return this.riskPolicy();
			case "project.setRiskPolicy":
				return this.db
					.transaction(() => {
						const previous = validateRiskPolicy(p.previous);
						const policy = validateRiskPolicy(p.policy);
						if (JSON.stringify(this.riskPolicy()) !== JSON.stringify(previous))
							throw Error(
								"PR risk policy changed. Read the current policy first.",
							);
						this.db
							.query(
								"INSERT INTO pr_risk_policy VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
							)
							.run(JSON.stringify(policy));
						return policy;
					})
					.immediate();
			case "project.privatePractice.list":
				return listPrivatePractices(this.db);
			case "project.privatePractice.add":
				return this.db
					.transaction(() => addPrivatePractice(this.db, p.text))
					.immediate();
			case "project.privatePractice.update":
				return this.db
					.transaction(() =>
						updatePrivatePractice(this.db, p.id, p.revision, p.text),
					)
					.immediate();
			case "project.privatePractice.delete":
				return this.db
					.transaction(() => deletePrivatePractice(this.db, p.id, p.revision))
					.immediate();
			case "project.configure":
				return this.db
					.transaction(() =>
						setupProject(this.root, p.practices, p.previous, p.storage),
					)
					.immediate();
			case "feedback.list":
				return this.feedback.list(this.objective(p.id, "read").id);
			case "feedback.get":
				return this.feedback.read(this.objective(p.id, "read").id, p.result);
			case "feedback.save":
				return this.feedback.save(this.objective(p.id).id, p);
			case "feedback.submit": {
				const row = this.objective(p.id);
				const feedback = this.feedback.submit(row.id, p);
				const follow = currentFollowUp(this.db, row.id);
				return {
					...feedback,
					followUp:
						follow?.review === feedback.result &&
						row.workspace &&
						this.gate(this.objective(row.id)).open
							? dispatchFollowUp(this.db, follow, row.workspace)
							: null,
				};
			}
			case "review.policy":
				return this.reviews.policy();
			case "review.configure":
				return this.reviews.configure(p);
			case "review.list":
				return this.reviews.list(this.objective(p.id, "read").id);
			case "review.assign":
				return this.reviews.assign(
					this.objective(p.id).id,
					p,
					process.env.HC_TERMINAL_ID,
				);
			case "review.status": {
				const id = this.objective(p.id, "read").id;
				const result = reviewNumber(p.result);
				const session = this.workflowSessions.find("review", id, result);
				return {
					required: this.reviewBlocked(id, result),
					latest: this.latest(id)?.number === result,
					session: session
						? { ...session, terminal: this.workflowSessions.terminal(session) }
						: null,
				};
			}
			case "review.launch":
				this.requireOperator();
				return this.launchReview(p);
			case "review.checkout": {
				const row = this.objective(p.id, "read");
				this.reviewSession(row.id, reviewNumber(p.result));
				const terminal = process.env.HC_TERMINAL_ID;
				const review = this.reviews.checkout(row.id, p.result, terminal);
				const workspace = checkout(
					this.root,
					this.state,
					`result-${review.number}-${terminal}`,
					review.head,
					"reviewers",
				);
				return {
					...review,
					workspace,
					intent: row.intent,
					files: this.manifest(this.objectiveFiles(row.id)),
					practices: row.practices ? JSON.parse(row.practices) : null,
				};
			}
			case "review.submit": {
				const id = this.objective(p.id).id;
				const saved = this.call({
					method: "result.get",
					params: { id },
				}) as Review;
				if (saved.stale !== false)
					throw Error("The reviewed checkout has changed or is unavailable.");
				const session = this.reviewSession(id, reviewNumber(p.result));
				const result = this.db
					.transaction(() => {
						const verdict = this.reviews.submit(
							id,
							p,
							process.env.HC_TERMINAL_ID,
						);
						if (session) this.workflowSessions.finish(session);
						if (
							session &&
							verdict?.verdict === "changes" &&
							(session.authorizeWork || this.initiativeGrant(id)?.members) &&
							this.reviews
								.list(id)
								.filter((round) => round.verdict === "changes").length < 3
						) {
							const findings = (
								JSON.parse(verdict.findings ?? "[]") as {
									severity: string;
									text: string;
									evidence: string;
								}[]
							)
								.filter(({ severity }) => severity === "blocking")
								.map(({ text, evidence }) => `${text} Evidence: ${evidence}`)
								.join("\n");
							this.reviews.correct(id, {
								result: p.result,
								correction: findings,
							});
						}
						return verdict;
					})
					.immediate();
				const row = this.objective(id);
				const follow = currentFollowUp(this.db, id);
				if (
					session &&
					follow?.review === saved.number &&
					row.workspace &&
					this.gate(row).open
				)
					dispatchFollowUp(this.db, follow, row.workspace);
				return result;
			}
			case "review.respond":
				return this.reviews.respond(this.objective(p.id).id, p);
			case "review.arbitrate":
				this.requireOperator();
				return this.db
					.transaction(() => {
						const result = this.reviews.arbitrate(this.objective(p.id).id, p);
						if (p.fileIds !== undefined)
							this.attachments.link(
								"arbitration",
								String(p.result),
								this.attachments.validate(p.fileIds),
							);
						return result;
					})
					.immediate();
			case "review.correct":
				return this.db
					.transaction(() => {
						const review = reviewNumber(p.result);
						const existing = this.db
							.query("SELECT 1 FROM follow_ups WHERE review=?")
							.get(review);
						const result = this.reviews.correct(this.objective(p.id).id, p);
						this.attachments.record(
							"follow-up",
							String(review),
							p.fileIds,
							!existing,
						);
						return result;
					})
					.immediate();
			case "review.resume": {
				const row = this.openObjective(p.id);
				const follow = currentFollowUp(this.db, row.id);
				if (!follow || !row.workspace)
					throw Error("No saved correction to resume.");
				this.checkGate(row);
				return dispatchFollowUp(this.db, follow, row.workspace);
			}
			case "initiative.begin":
				this.requireOperator();
				return this.beginInitiative(p);
			case "initiative.advance":
				return this.advanceInitiative(p);
			case "initiative.qa":
				return this.initiativeQa.run(p);
			case "initiative.qaAuthorize":
				this.requireOperator();
				return this.initiativeQa.authorize(p);
			case "initiative.qaStatus":
				return this.initiativeQa.status(required(p.id, "initiative id"));
			case "initiative.correct": {
				const follow = this.db
					.transaction(() => {
						return this.initiativeQa.correct(p, (review) => {
							const existing = this.db
								.query("SELECT 1 FROM follow_ups WHERE review=?")
								.get(review);
							this.attachments.record(
								"follow-up",
								String(review),
								p.fileIds,
								!existing,
							);
						});
					})
					.immediate();
				const row = this.objective(follow.objective);
				return p.launch === true && row.workspace && this.gate(row).open
					? dispatchFollowUp(this.db, follow, row.workspace)
					: follow;
			}
			case "initiative.events":
				return this.initiativeEvents(p);
			case "initiative.list":
				return this.initiatives.list();
			case "initiative.get": {
				const initiative = this.initiatives.get(
					required(p.id, "initiative id"),
				);
				const active = initiative.revisions.find(
					(revision) => revision.approval,
				);
				return {
					...initiative,
					files: this.manifest(this.carriedRequest(initiative.request)),
					coordinator: (() => {
						const session = this.workflowSessions.find(
							"coordinator",
							initiative.id,
						);
						return session
							? {
									...session,
									terminal: this.workflowSessions.terminal(session),
									cursor: this.workflowSessions.cursor(session.objective),
									outcomes: this.workflowSessions.progress(session.objective),
								}
							: null;
					})(),
					grant: active
						? this.workflowSessions.grant(initiative.id, active.revision)
						: null,
					qa: this.initiativeQa.status(initiative.id),
					qaPlan: this.initiativeQa.preview(initiative.id),
					qaProgress: this.qaProgress(initiative.id),
					members:
						active?.assignments.map(({ key, objective }) => ({
							key,
							...this.view(this.objective(objective, "delete")),
						})) ?? [],
				};
			}
			case "initiative.propose":
				return this.initiatives.propose(p);
			case "initiative.approve":
				this.requireOperator();
				return this.approveInitiative(p);
			case "request.list":
				return this.intake.list().map(({ id }) => this.requestView(id));
			case "request.get":
				return this.requestView(required(p.id, "request id"));
			case "request.launch":
				this.requireOperator();
				return this.launchTriage(p);
			case "request.completeTriage":
				return this.completeTriage(p);
			case "request.submit":
				this.attachments.validate(p.fileIds);
				return this.intake.submit(p);
			case "request.route":
				return this.intake.route(p, (id) => this.objective(id, "read"));
			case "request.admit":
				return this.admitRequest(p);
			case "objective.add":
				return this.db
					.transaction(() => {
						const intent = required(p.intent, "objective");
						const input = inputDeliverables(p);
						const requested = requestedKinds(input === undefined ? [] : input);
						const source = p.source
							? this.objective(p.source, "read").id
							: null;
						const id = p.id === undefined ? randomUUID() : required(p.id, "id");
						if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(id))
							throw Error("Invalid objective id.");
						const inserted = this.db
							.query(
								"INSERT INTO objectives(id,intent,delivery,source,requested) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
							)
							.run(
								id,
								intent,
								requested[0] ?? "",
								source,
								JSON.stringify(requested),
							);
						this.attachments.record(
							"objective",
							id,
							p.fileIds,
							inserted.changes > 0,
						);
						const row = this.objective(id, "read");
						if (
							row.intent !== intent ||
							((row.requested !== null || input !== undefined) &&
								JSON.stringify(this.requested(row)) !==
									JSON.stringify(requested)) ||
							row.source !== source
						)
							throw Error(
								"Objective id already belongs to a different request.",
							);
						if (p.waitsFor !== undefined) {
							const edges = dependencies(p.waitsFor);
							if (
								!inserted.changes &&
								JSON.stringify(edges) !== JSON.stringify(waitsFor(this.db, id))
							)
								throw Error("Objective id has different dependencies.");
							setDependencies(this.db, id, edges);
						}
						return this.view(row);
					})
					.immediate();
			case "objective.dependencies":
				return this.db
					.transaction(() => {
						const row = this.objective(p.id);
						if (
							p.previous !== undefined &&
							JSON.stringify(dependencies(p.previous)) !==
								JSON.stringify(waitsFor(this.db, row.id))
						)
							throw Error("Prerequisites changed. Reopen this objective.");
						setDependencies(this.db, row.id, dependencies(p.waitsFor));
						return this.gate(row);
					})
					.immediate();
			case "objective.signal":
				return this.db
					.transaction(() => {
						const row = this.openObjective(p.id);
						const name = required(p.name, "signal name"),
							evidence = required(p.evidence, "signal evidence");
						if (!/^[A-Za-z0-9_-]{1,80}$/.test(name))
							throw Error("Invalid signal name.");
						const old = this.db
							.query<{ evidence: string }, [string, string]>(
								"SELECT evidence FROM signals WHERE objective=? AND name=?",
							)
							.get(row.id, name);
						if (old && old.evidence !== evidence)
							throw Error("Signal already recorded with different evidence.");
						if (!old) {
							this.checkGate(row);
							this.db
								.query("INSERT INTO signals VALUES(?,?,?)")
								.run(row.id, name, evidence);
						}
						return { id: row.id, name, evidence };
					})
					.immediate();
			case "objective.followUp": {
				const row = this.objective(p.id);
				if (!row.workspace || !existsSync(row.workspace))
					throw Error("Objective checkout is missing.");
				const f = this.db
					.transaction(() => {
						const review = reviewNumber(p.review);
						const existing = this.db
							.query("SELECT 1 FROM follow_ups WHERE review=?")
							.get(review);
						const next = requestFollowUp(this.db, row.id, review, p.text);
						this.attachments.record(
							"follow-up",
							String(review),
							p.fileIds,
							!existing,
						);
						return next;
					})
					.immediate();
				return dispatchFollowUp(this.db, f, row.workspace);
			}
			case "objective.plan":
			case "step.start":
			case "step.done":
				return this.db
					.transaction(() => {
						const row = this.openObjective(p.id);
						if (!row.workspace) throw Error("Start this objective first.");
						if (this.workflowSessions.forObjective(row.id))
							throw Error("Use the role workflow for this internal session.");
						const f = currentFollowUp(this.db, row.id);
						if (method === "objective.plan") {
							if (p.followUpOf !== undefined && p.followUpOf !== f?.review)
								throw Error("This plan refers to a different follow-up.");
							if (f && !f.playbook) {
								if (p.followUpOf !== f.review || !p.playbook) requireRoute(f);
								if (f.dispatch === "pending")
									throw Error(
										"Retry the follow-up to dispatch poteto-mode first.",
									);
								this.db
									.query("UPDATE follow_ups SET playbook=? WHERE review=?")
									.run(required(p.playbook, "routed playbook"), f.review);
							}
							revisePlan(
								this.db,
								row.id,
								p,
								row.status === "ready",
								this.requested(row),
							);
							this.db
								.query(
									"UPDATE learning_runs SET playbook=? WHERE objective=? AND playbook IS NULL",
								)
								.run(readPlan(this.db, row.id)?.playbook ?? null, row.id);
							this.suggest(row.id);
						} else {
							requireRoute(f);
							updateStep(
								this.db,
								row.id,
								required(p.step, "step ID"),
								method === "step.done"
									? required(p.evidence, "completion evidence")
									: null,
							);
						}
						return this.view(row);
					})
					.immediate();
			case "objective.gate": {
				const row = this.objective(p.id);
				const { gate, plan, followUp } = this.progress(row);
				const routing =
					followUp && !followUp.playbook
						? [`Awaiting poteto-mode for review ${followUp.review}`]
						: [];
				if (p.step === undefined)
					return {
						...gate,
						open: gate.open && !routing.length,
						reasons: [...gate.reasons, ...routing],
					};
				const step = plan?.steps.find((s) => s.id === p.step);
				if (!step) throw Error("Unknown step.");
				const reasons = [
					...new Set([
						...routing,
						...step.decisions.map((ref) => `Decision pending: ${ref}`),
						...step.waitingFor.map((key) => `Waiting for step: ${key}`),
					]),
				];
				return { ...gate, open: reasons.length === 0, reasons, step };
			}
			case "objective.list":
				return this.db
					.query<
						Objective & {
							createdOrder: number;
							completedOrder: number | null;
							reviewOrder: number | null;
						},
						[]
					>(
						`SELECT *, rowid AS createdOrder,
                         (SELECT max(number) FROM notes WHERE objective=objectives.id AND kind='completion') AS completedOrder,
                         (SELECT max(number) FROM results WHERE objective=objectives.id) AS reviewOrder
                         FROM objectives WHERE status!='deleted'
                         AND NOT EXISTS(SELECT 1 FROM workflow_sessions w WHERE w.objective=objectives.id)
                         ORDER BY rowid`,
					)
					.all()
					.map((row) => {
						const { phase, plan, gate, title } = this.progress(row);
						const deliveries = this.deliveries(row, plan);
						return {
							id: row.id,
							title,
							intent: row.intent,
							...deliveries,
							pullRequest:
								this.pullRequest(this.resultSummaries(row, true)[0]) ??
								(deliveries.deliverables.includes("pr")
									? { state: "unpublished", review: null }
									: null),
							status: row.status,
							source: row.source,
							blockedBy: gate.reasons,
							phase,
							progress: plan
								? { done: plan.done, total: plan.steps.length }
								: null,
							...(p.includeSteps === true && {
								gate: {
									waitsFor: gate.waitsFor,
									proofs: gate.proofs.map(({ id, when }) => ({ id, when })),
								},
								createdOrder: row.createdOrder,
								completedOrder:
									row.status === "done" ? row.completedOrder : null,
								reviewOrder: row.reviewOrder,
								steps:
									plan?.steps.map(({ title, state }) => ({ title, state })) ??
									[],
								ownerRuntime: owner(this.db, row.id)?.runtime ?? null,
							}),
						};
					});
			case "objective.get":
				return this.view(this.objective(p.id, "read"));
			case "objective.stop":
				return this.db.transaction(() => this.stop(p.id)).immediate();
			case "objective.delete":
				return this.db.transaction(() => this.delete(p.id)).immediate();
			case "objective.start":
				return this.start(p.id);
			case "objective.complete":
				this.requireOperator();
				return this.complete(p.id, reviewNumber(p.review));
			case "objective.finish": {
				const id = this.objective(p.id).id;
				if (this.workflowSessions.forObjective(id))
					throw Error("Use the role workflow for this internal session.");
				const saved = this.finish(
					p.id,
					p.body,
					inputDeliverables(p),
					p.checks,
					p.html,
					p.mergeProof,
				);
				this.drainAuthorized();
				const grant = this.workflowSessions.lastReviewAuthorization(id);
				if (
					grant &&
					grant.revision < saved.number &&
					this.objective(id).status === "ready"
				) {
					try {
						this.launchReview({
							id,
							result: saved.number,
							runtime: grant.runtime,
							authorizeCorrection: true,
						});
					} catch (error) {
						return {
							...saved,
							reviewLaunchBlocked:
								error instanceof Error ? error.message : String(error),
						};
					}
				}
				return saved;
			}
			case "dispatch.reconcile":
				return this.drainAuthorized();
			case "dispatch.status":
				return this.dispatch.status((id) => this.dispatchBlock(id));
			case "dispatch.configure":
				return this.dispatch.configure(p);
			case "dispatch.enqueue":
				this.openObjective(p.id);
				return this.dispatch.enqueue(p);
			case "dispatch.run":
				return this.dispatch.run(
					p,
					(id) => this.dispatchBlock(id),
					(id, runtime) => this.runOwner(id, runtime),
				);
			case "objective.run": {
				const row = this.openObjective(p.id);
				if (!this.initiatives.hasAssignment(row.id) || owner(this.db, row.id))
					return this.runOwner(row.id, p.runtime);
				if (this.initiatives.isSuperseded(row.id))
					throw Error("This initiative assignment was superseded.");
				this.dispatch.enqueue({ ...p, mode: "manual" });
				const result = this.dispatch.run(
					{ id: row.id },
					(id) => this.dispatchBlock(id),
					(id, runtime) => this.runOwner(id, runtime),
				);
				return result.owner ?? result;
			}
			case "objective.handoff": {
				const row = this.openObjective(p.id);
				if (!p.runtime) throw Error("Choose the destination runtime.");
				return this.runOwner(row.id, p.runtime, {
					from: required(p.from, "current owner token"),
					checkpoint: required(p.checkpoint, "handoff summary"),
				});
			}
			case "result.get": {
				const row = this.objective(p.id, "read");
				const saved =
					p.number === undefined
						? this.latest(row.id)
						: this.db
								.query<{ number: number; data: string }, [string, number]>(
									"SELECT number,data FROM results WHERE objective=? AND number=?",
								)
								.get(row.id, Number(p.number));
				if (!saved) throw Error("No saved result.");
				const data = JSON.parse(saved.data) as Result;
				const current =
					row.workspace && existsSync(row.workspace)
						? git(row.workspace, "rev-parse", "HEAD").trim()
						: null;
				const deliverables = data.deliverables ?? resultItems([row.delivery]);
				return {
					number: saved.number,
					...data,
					deliverables,
					...(deliverables.some((item) => item.kind === "pr") && {
						risk: assessRisk(
							this.root,
							data.base,
							data.head,
							this.riskPolicy(),
						),
					}),
					pullRequest: this.pullRequest({
						number: saved.number,
						head: data.head,
						url: data.url ?? null,
						hasPr: Number(deliverables.some((item) => item.kind === "pr")),
					}),
					current,
					stale: current === null ? null : current !== data.head,
				};
			}
			case "result.publish": {
				const row = this.objective(p.id);
				const follow = currentFollowUp(this.db, row.id);
				if (follow && !follow.answer)
					throw Error("Finish the follow-up before publishing.");
				this.checkDelivery(row);
				const result = this.call({
					method: "result.get",
					params: { id: row.id },
				}) as Review;
				if (!result.deliverables.some((item) => item.kind === "pr"))
					throw Error("This review has no PR deliverable.");
				const published = this.db
					.query<{ head: string }, [string]>(
						"SELECT head FROM publications WHERE objective=?",
					)
					.get(row.id);
				const url = publish(
					this.root,
					row.id,
					{ intent: row.intent, planTitle: readPlan(this.db, row.id)?.title },
					row.branch ?? "",
					result,
					published?.head,
					() =>
						this.db
							.query(
								"INSERT INTO publications(objective,head) VALUES(?,?) ON CONFLICT(objective) DO UPDATE SET head=excluded.head",
							)
							.run(row.id, result.head),
				);
				this.db
					.query(
						"UPDATE results SET data=json_set(data,'$.url',?) WHERE number=? AND objective=?",
					)
					.run(url, result.number, row.id);
				this.db
					.query(
						"INSERT INTO notes(objective,kind,text) SELECT ?, 'pr', ? WHERE NOT EXISTS (SELECT 1 FROM notes WHERE objective=? AND kind='pr' AND text=?)",
					)
					.run(row.id, url, row.id, url);
				return { url, head: result.head };
			}
			case "result.merge": {
				const row = this.objective(p.id);
				const { number, method } = p;
				if (
					typeof number !== "number" ||
					!Number.isSafeInteger(number) ||
					number < 1
				)
					throw Error("Expected a positive GitHub pull request number.");
				if (method !== "merge" && method !== "squash" && method !== "rebase")
					throw Error(
						"Choose a GitHub merge method: merge, squash, or rebase.",
					);
				const preview = this.call({
					method: "result.get",
					params: { id: row.id },
				}) as Review;
				if (!preview.risk) throw Error("This review has no PR deliverable.");
				const policy = preview.risk.policy;
				const { lastInsertRowid: attempt } = this.db
					.query(
						"INSERT INTO pr_merge_attempts(objective,review,pr,head,data) VALUES(?,?,?,?,?)",
					)
					.run(
						row.id,
						preview.number,
						number,
						preview.head,
						JSON.stringify({
							policy,
							method,
							status: "interrupted",
						}),
					);
				return this.db
					.transaction(() => {
						const current = this.objective(row.id, "read");
						const { gate, plan, followUp } = this.progress(current);
						const ready =
							gate.open &&
							!decisions(this.db, row.id).length &&
							(!plan ||
								(plan.steps.length > 0 && plan.done === plan.steps.length)) &&
							(!followUp || followUp.answer === preview.number);
						const unchanged =
							this.latest(row.id)?.number === preview.number &&
							JSON.stringify(this.riskPolicy()) === JSON.stringify(policy);
						const outcome =
							ready && unchanged
								? this.reviewBlocked(row.id, preview.number)
									? {
											status: "blocked",
											reason:
												"The latest result requires a passing independent review.",
										}
									: mergeVerifiedPullRequest(
											this.root,
											preview,
											current.branch ?? "",
											policy,
											number,
											method,
										)
								: {
										status: "blocked",
										reason: ready
											? "The review or risk policy changed. Retry with current data."
											: "Finish the delivery and resolve all decisions before merging.",
									};
						this.db
							.query("UPDATE pr_merge_attempts SET data=? WHERE number=?")
							.run(JSON.stringify({ policy, method, ...outcome }), attempt);
						return { ...outcome, attempt };
					})
					.immediate();
			}
			case "result.mergeHistory": {
				const row = this.objective(p.id, "read");
				return this.db
					.query<
						{
							number: number;
							review: number;
							pr: number;
							head: string;
							data: string;
							attemptedAt: string;
						},
						[string]
					>(
						"SELECT number,review,pr,head,data,attemptedAt FROM pr_merge_attempts WHERE objective=? ORDER BY number",
					)
					.all(row.id)
					.map(({ data, ...attempt }) => ({
						...attempt,
						...JSON.parse(data),
						outcomes: this.db
							.query(
								"SELECT outcome,evidence,recordedAt FROM pr_merge_outcomes WHERE attempt=? ORDER BY rowid",
							)
							.all(attempt.number),
					}));
			}
			case "result.recordMergeOutcome": {
				const row = this.objective(p.id, "read");
				if (
					typeof p.attempt !== "number" ||
					!Number.isSafeInteger(p.attempt) ||
					p.attempt < 1
				)
					throw Error("Expected a positive merge attempt number.");
				if (p.outcome !== "reverted" && p.outcome !== "reworked")
					throw Error("Choose reverted or reworked.");
				const evidence = required(p.evidence, "merge outcome evidence");
				const saved = this.db
					.query(
						"SELECT 1 FROM pr_merge_attempts WHERE objective=? AND number=? AND (json_extract(data,'$.status') IN ('merged','merge-unconfirmed') OR (json_extract(data,'$.status')='interrupted' AND json_extract(data,'$.policy.mode')='automatic'))",
					)
					.get(row.id, p.attempt);
				if (!saved)
					throw Error(
						"No automatic merge or unconfirmed automatic attempt for this number.",
					);
				this.db
					.query(
						"INSERT INTO pr_merge_outcomes(attempt,outcome,evidence) VALUES(?,?,?) ON CONFLICT DO NOTHING",
					)
					.run(p.attempt, p.outcome, evidence);
				return { attempt: p.attempt, outcome: p.outcome, evidence };
			}
			case "worker.attach":
			case "worker.detach":
				return this.db
					.transaction(() => {
						const row = this.objective(p.id);
						const name = required(p.name, "worker name");
						if (method === "worker.detach")
							this.db
								.query("DELETE FROM workers WHERE objective=? AND name=?")
								.run(row.id, name);
						else {
							const provider = required(p.provider, "provider"),
								address = required(p.address, "address");
							if (provider === "herdr" && !/^t[a-z0-9]+$/i.test(address))
								throw Error("Expected a Herdr terminal ID.");
							if (
								provider === "web" &&
								!["https:", "http:"].includes(new URL(address).protocol)
							)
								throw Error("Expected an HTTP(S) URL.");
							const old = this.db
								.query<{ provider: string; address: string }, [string, string]>(
									"SELECT provider,address FROM workers WHERE objective=? AND name=?",
								)
								.get(row.id, name);
							if (old && (old.provider !== provider || old.address !== address))
								throw Error(
									"Worker name is already attached. Detach it first.",
								);
							this.db
								.query("INSERT OR IGNORE INTO workers VALUES(?,?,?,?)")
								.run(row.id, name, provider, address);
						}
						return this.view(row);
					})
					.immediate();
			case "inbox.list":
				return p.scope === "all"
					? sharedInbox()
					: { items: openEntries(this.db), unavailable: [] };
			case "decision.ask":
			case "improvement.propose":
				return this.db
					.transaction(() => {
						const row =
							method === "decision.ask"
								? this.openObjective(p.id)
								: this.objective(p.id);
						const item = submitEntry(
							this.db,
							this.root,
							join(this.state, "core.sqlite3"),
							row.id,
							method === "decision.ask" ? "decision" : "improvement",
							p,
						);
						if (method === "decision.ask")
							this.observeBlocker(row.id, p, item.priority === "critical");
						return item;
					})
					.immediate();
			case "improvement.metrics":
				return this.db.transaction(() => metrics(this.db, this.root))();
			case "decision.renew":
				return this.db.transaction(() => renewDecision(this.db, p)).immediate();
			case "inbox.resolve": {
				this.requireOperator();
				const item = this.db
					.transaction(() => {
						const ref = required(p.ref, "reference");
						const previous = this.db
							.query<{ resolution: string | null }, [string]>(
								"SELECT resolution FROM inbox WHERE ref=?",
							)
							.get(ref);
						const resolved = resolveEntry(
							this.db,
							this.root,
							ref,
							required(p.answer, "answer"),
							p,
						);
						if (p.fileIds !== undefined && resolved.kind !== "decision")
							throw Error("Only decision replies can include attachments.");
						this.attachments.record(
							"decision",
							`${ref}:${resolved.revision}`,
							p.fileIds,
							!previous?.resolution,
						);
						return resolved;
					})
					.immediate();
				if (item.kind !== "decision" || item.resolution === "policy")
					return item;
				const notification = notifyDecision(this.db, item);
				return { ...item, notification };
			}
			case "objective.context":
			case "objective.note":
				return this.db
					.transaction(() => {
						const row = this.objective(p.id);
						const kind =
							method === "objective.context"
								? "context"
								: required(p.kind ?? "comment", "kind");
						const text = required(p.text, "note");
						if (kind === "friction")
							this.observeBlocker(row.id, p, p.priority === "critical");
						if (
							(p.notify ?? method === "objective.note") === true ||
							p.priority === "critical"
						) {
							const key = required(p.key ?? randomUUID(), "request key");
							const exists = this.db
								.query("SELECT ref FROM inbox WHERE objective=? AND key=?")
								.get(row.id, key);
							submitEntry(
								this.db,
								this.root,
								join(this.state, "core.sqlite3"),
								row.id,
								"notice",
								{ ...p, key, category: kind },
							);
							if (exists) return this.view(row);
						}
						const note = this.db
							.query("INSERT INTO notes(objective,kind,text) VALUES(?,?,?)")
							.run(row.id, kind, text);
						this.attachments.record(
							"context",
							String(note.lastInsertRowid),
							p.fileIds,
							true,
						);
						return this.view(row);
					})
					.immediate();
			case "improvement.causes":
				return this.db
					.query(
						`SELECT b.cause, b.objective, r.playbook, b.practice
						FROM blocker_observations b
						JOIN objectives o ON o.id = b.objective
						LEFT JOIN learning_runs r ON r.objective = b.objective
						WHERE o.status != 'deleted'
						ORDER BY b.cause, b.objective`,
					)
					.all();
			case "improvement.list":
				return this.db
					.query(
						"SELECT text,count(*) AS occurrences,group_concat(objective) AS objectives FROM notes JOIN objectives ON objectives.id=notes.objective WHERE kind='friction' AND status!='deleted' GROUP BY text ORDER BY occurrences DESC,text",
					)
					.all();
			default:
				throw Error(`Unknown API method: ${method}`);
		}
	}
}
