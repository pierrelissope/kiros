<span id="kiros-documentation"></span>

# Discover Kiros

Kiros is an open-source building block for creating your own **software factory** around your coding agents.

It helps you standardize implementation workflows, coordinate multiple agents in parallel, automate reviews and improve your engineering practices over time.

Kiros runs locally on your Git repositories with Claude Code and Codex.

## Standardize implementation

Kiros gives your agents a shared way of working, based on [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) playbooks adapted to how Kiros coordinates work.

- Automatic routing by task type.
- Dedicated playbooks for features, bug fixes, investigations, prototypes and refactoring.
- Project-specific conventions, instructions and checks.
- Shared memory across agents and runtimes.

You can start implementing a feature with Claude and pick it up with Codex, keeping the plan, decisions and project practices.

[Explore the playbooks →](playbooks.md)

<span id="work-with-kiros"></span>

## Coordinate work

Submit a request, a complete spec or a simple bug report. A triage agent assesses the work and decides how to organize it.

<div style="max-width:567px;margin:1.6em auto"><svg viewBox="0 0 452 352" width="100%" role="img" aria-label="Triage can identify an existing solution, lead to investigation or start an objective. An initiative has a coordinator for several objectives." font-size="14" font-weight="500" text-anchor="middle"><defs><marker id="triage-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#75849a"/></marker></defs><path d="M226 46V66" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H55V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H174V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H289V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H400V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M400 191V209H290V226" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H134V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H282V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H400V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><rect x="166.0" y="4" width="120" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="226" y="30" fill="#1e293b">Request</text><rect x="166.0" y="68" width="120" height="42" rx="6" fill="#dbeafe" stroke="#1e40af" stroke-opacity=".28"/><text x="226" y="94" fill="#1e40af">Triage</text><rect x="4.0" y="149" width="102" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="55" y="167" fill="#1e293b">Existing</text><text x="55" y="183" fill="#1e293b">solution</text><rect x="114.5" y="149" width="119" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="174" y="175" fill="#1e293b">Investigation</text><rect x="242.5" y="149" width="93" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="289" y="175" fill="#1e293b">Objective</text><rect x="351.0" y="149" width="98" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="400" y="175" fill="#1e293b">Initiative</text><rect x="215.0" y="228" width="150" height="42" rx="6" fill="#ede9fe" stroke="#5b21b6" stroke-opacity=".28"/><text x="290" y="254" fill="#5b21b6">Coordinator</text><rect x="84.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="134" y="332" fill="#1e293b">Objective A</text><rect x="232.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="282" y="332" fill="#1e293b">Objective B</text><rect x="350.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="400" y="332" fill="#1e293b">Objective C</text></svg></div>

Each objective has its own owner, Git worktree and execution plan.

For larger projects, a coordinator manages the objectives and their dependencies, then verifies the combined result.

## Manage dependencies

An objective can wait for several conditions before starting.

- Another objective delivers its result.
- A review is approved.
- A PR is merged.
- A commit is integrated.
- A human makes a decision.
- A custom signal arrives.

Independent objectives can run in parallel while the others wait.

## Automate reviews

Kiros lets you configure independent reviews based on your project’s practices and risk policy.

<div style="max-width:613px;margin:1.6em auto"><svg viewBox="0 0 498 144" width="100%" role="img" aria-label="Implementation, checks and independent review. Changes return to implementation. Approval leads to delivery." font-size="14" font-weight="500" text-anchor="middle"><defs><marker id="review-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#75849a"/></marker></defs><path d="M141 54H162" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M237 54H258" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M377 54H403" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M318 75V105H71V77" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><rect x="1.0" y="33" width="140" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="71" y="59" fill="#1e293b">Implementation</text><rect x="165.0" y="33" width="72" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="201" y="59" fill="#1e293b">Checks</text><rect x="259.0" y="33" width="118" height="42" rx="6" fill="#ede9fe" stroke="#5b21b6" stroke-opacity=".28"/><text x="318" y="51" fill="#5b21b6">Independent</text><text x="318" y="67" fill="#5b21b6">review</text><rect x="405.0" y="33" width="90" height="42" rx="6" fill="#dcfce7" stroke="#166534" stroke-opacity=".28"/><text x="450" y="59" fill="#166534">Delivery</text><text x="390" y="18" fill="currentColor">Approved</text><text x="194" y="130" fill="currentColor">Changes requested</text></svg></div>

Each review covers a specific version of the result. Corrections can trigger another round of checks. Earlier versions stay available, and you can step in to resolve disagreements.

<span id="practice-title"></span>

## Improve your factory

Agents can report friction as they work.

When a problem keeps coming up, Kiros can suggest a change to your practices. You decide whether to adopt it in your clone or propose it to your team.

Future objectives benefit from those improvements. You can then measure how often the problem comes up again.

## Manage your agents

Kiros gives you several ways to interact with your factory.

| Interface | Use it to |
| --- | --- |
| [Web](web.md) | Manage objectives, open terminals, answer questions and review deliveries |
| [CLI](cli.md) | Create, launch and track work from your terminal |
| [API](api.md) | Build your own integrations and automations |
| [Skills](playbooks.md) | Let your agents use Kiros directly |

## Get started

<span id="start-with-a-project"></span>

[Install Kiros and set up your first project →](get-started.md)
