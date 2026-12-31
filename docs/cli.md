# Factory CLI

Run Kiros in the project repository or point it there with `kiros -C PATH COMMAND`. Find the objective ID with `kiros list` and the saved review number under **Verification** in `kiros review ID`. Use `kiros --help` for all commands and flags.

## Take an objective from review to Done

| When | Command | What to look for |
| --- | --- | --- |
| An agent finishes one step | `kiros done ID STEP "evidence"` | The step is done and the plan shows its evidence. Other steps can still be running or blocked. |
| The work is ready to verify | `kiros finish ID review.md` | Kiros checks the committed work in a clean checkout and prints a saved result number. Passing checks put the objective in `ready`; a failed check leaves it in `needs_attention` and the command exits unsuccessfully. |
| You want to inspect a delivery | `kiros review ID` or `kiros review ID REVIEW` | Read the report, deliverables, candidate commit and check results. Omitting the number opens the latest review. |
| You accept the version you inspected | `kiros complete ID REVIEW` | The objective moves to `done`. `kiros show ID` lists the accepted review in its notes. The report and patch remain available. |
| You want the agent to change something | `kiros follow-up ID REVIEW "Cover the empty file case"` | A request on the latest review reopens the objective, including after acceptance. The agent selects its workflow and the next delivery records which review it answers. |

To save a self-contained HTML page alongside the Markdown review, run `kiros finish ID review.md --html review.html`. If the selected review has HTML, `kiros review ID` prints its path. Open that path on the local address printed by `kiros web`.

The review panel displays the HTML and keeps the Markdown available. Use **Open full page** to read the page in its own tab, **Copy link** to copy the local URL, or **Download HTML** to save one file for offline reading. A copied URL points to one review version and requires the same local server address. Use a fixed port if you want to reuse the link after restarting the server.

**In the browser**, open the objective in **In review**, read the latest passing review and choose **Mark as done** in the objective header. Confirm the review number. The objective moves to **Done** in the sidebar. **Request follow-up** is next to the saved review. [Open the factory](get-started.md#open-the-factory)

If acceptance fails, run `kiros show ID` and `kiros review ID`. Read the newer version if someone delivered another review. Resolve open decisions and finish outstanding steps. If checks failed or the verified checkout moved, fix the issue and save a fresh review with `kiros finish`. Repeating a successful acceptance of the same review leaves one acceptance note.

## Operate the queue

| Task | Command |
| --- | --- |
| Create an objective with the requested deliverables | `kiros add "Fix empty exports" patch report` |
| Read queue progress, then inspect running and blocked steps | `kiros list`, then `kiros show ID` |
| Launch the owner, or prepare the checkout for your current session | `kiros run ID codex` or `kiros start ID` |
| Stop work and keep the objective and reviews readable | `kiros stop ID` |
| Remove a queued, stopped, or done objective from Kiros | `kiros delete ID` |
| Link an existing Herdr worker to the objective | `kiros attach ID NAME herdr TERMINAL` |
| Resume the owner or a registered worker in your terminal | `kiros open ID` or `kiros open ID NAME` |
| Read pending decisions across local projects and reply in the owning project | `kiros inbox`, then `kiros -C PATH answer REF "choice" REVISION` |
| Resolve a decision in your own words | `kiros answer REF "Use JSON for new exports" REVISION --custom` |
| Keep the work blocked and record your reason | `kiros reject REF "Wait for partner approval" REVISION` |
| Append information to an objective | `kiros context ID "The input can be empty"` (optional `--notify`, `--priority`, `--key`) |
| Export the latest verified patch | `kiros patch ID > change.patch` |
| Publish or update the draft PR for a verified review with a PR deliverable | `kiros publish ID` |

For repository changes to integrate, the agent delivers a draft PR by default after the review passes. To choose another mode, specify it in the request, such as “deliver a patch only.” A result with no patch stays local. The agent publishes through `result.publish`. To publish a verified PR deliverable yourself, run `kiros publish ID`. [PR title selection](api.md#results-and-retries)

Acceptance records the human review decision. Publishing a PR and merging its commit are separate actions. An accepted result satisfies a verified-result prerequisite. An integrated prerequisite also needs the verified commit in the dependent objective’s starting Git history. [Coordinate objectives](coordination.md)

## Choose the Codex model

Run these commands from a project. Without an objective ID, the preference applies to all repositories using the same Kiros home (`KIROS_HOME`, by default `~/.local/share/kiros`). Add an existing objective ID to override it in this repository.

```sh
kiros codex-model set gpt-6.3-astra
kiros codex-model set gpt-6.2-sol export
kiros codex-model show export
# {"model":"gpt-6.2-sol","source":"objective"}
kiros run export codex
```

Kiros passes the first available model to Codex with `--model`. It checks the objective, then your preference, then the built-in default `gpt-6.2-sol`. Choose a model available to your Codex account. Changes apply when Kiros launches a new Codex owner. Running sessions and Claude are unaffected.

Use `kiros codex-model reset export` to remove the override or `kiros codex-model reset` to clear your preference across repositories.

## Route PRs by risk

In Kiros Web, open **Settings**, choose **Edit pull request risk policy**, and select which levels are eligible. Use **Observation** to record decisions without merging, or **Automatic merge** to let Kiros attempt a merge after verification.

Run `kiros risk-policy show` to read the current policy. Save its JSON to a file, then run `kiros risk-policy set PREVIOUS.json POLICY.json` with the previous and proposed policy. A policy with `"mergeBelow": 2` makes only level 1 eligible. Read the level and reasons with `kiros review ID` or in the saved HTML review under Verification.

For eligible changes, save the HTML review and the verified scope with `kiros finish ID REVIEW.md --html REVIEW.html --merge-proof PROOF.json`. After following CI, the agent can run `kiros merge ID PR METHOD` with the GitHub PR number and a method of `merge`, `squash`, or `rebase`. In observation mode the command records the outcome without merging. It exits unsuccessfully with a JSON reason for `blocked` or `human-review`.

Read recorded attempts with `kiros merge-history ID`. To link evidence of a revert or rework after an automatic merge, run `kiros merge-outcome ID ATTEMPT reverted|reworked EVIDENCE`. [PR risk and merge API](api.md#results-and-retries)

## Manage private practices

Private practices apply to future objectives in this clone. You can also manage them in **Settings → Private practices** in the web client.

After upgrading, restart any running `kiros serve` process or development web server that uses this clone. Each client that writes to the clone must use the upgraded version.

| Task | Command |
| --- | --- |
| List practices with their IDs and revisions | `kiros private-practice list` |
| Add a practice | `kiros private-practice add "Use the local test fixture"` |
| Update practice 3 at revision 1 | `kiros private-practice update 3 1 "Use a fresh local test fixture"` |
| Delete practice 3 at revision 2 | `kiros private-practice delete 3 2` |

These commands return JSON. Use the ID and revision from the current list or from the last successful change. If an update or deletion reports a stale revision, list the practices again and review the current text before retrying.

## Coordinate from the terminal

Every command below calls the same method as `kiros api`. The [API reference](api.md) lists the parameters, and the browser client uses the subset documented there.

| Task | Command | API method |
| --- | --- | --- |
| Publish a playbook and steps from JSON | `kiros plan ID plan.json` | `objective.plan` |
| Start a step, then record its evidence | `kiros step ID STEP`, `kiros done ID STEP "evidence"` | `step.start`, `step.done` |
| Ask for a human decision | `kiros ask ID category priority "question" "evidence" --option A --key KEY` | `decision.ask` |
| Replace prerequisites before admission | `kiros depend ID --after OTHER` | `objective.dependencies` |
| Look up a previous cause | `kiros friction --causes` | `improvement.causes` |
| Record feedback or friction | `kiros note ID "text" --kind friction`, then `kiros friction` | `objective.note`, `improvement.list` |
| Submit a practice | `kiros propose ID "practice" --key KEY` | `improvement.propose` |
| Remove a worker link | `kiros detach ID NAME` | `worker.detach` |
| Create an objective with a chosen ID or source | `kiros add "request" report --id exports --source OTHER` | `objective.add` |

## Serve and update the client

| Command | Effect |
| --- | --- |
| `kiros web` | Serve this project's factory on the loopback address printed in the terminal. Keep it running while using the client. |
| `kiros web --port 8080` | Serve the same client on a chosen local port. An omitted port or port 0 lets Kiros choose an available port. |
| `kiros update` or `kiros upgrade` | Update the installed CLI, bundled web client and skills from the official main branch. |
| `kiros update --auto` / `kiros update --no-auto` | Enable or disable automatic checks by the web server (about every five minutes) and CLI (daily). Automatic checks start disabled. |
| `kiros api` / `kiros serve` | Read one JSON request from stdin, or serve the project API on a local Unix socket for a separate client. |

Run the update from the same installation that started the web server. A successful upgrade drains active requests, then serves the new build on the same address. An open tab refreshes after its dialog closes, so a draft survives the upgrade. If the server was started with a version predating live updates, restart `kiros web` once after upgrading. For a development checkout, update the source with Git and restart your development build. [API reference](api.md) · [Build a client](build.md)

## Coordinate requests and reviews

Run `kiros workflow` to list supported orchestration methods. Pass the method and an optional file containing its JSON parameters. Use `-` for standard input. See [API parameters](api.md#orchestration) and the [workflow guide](orchestration.md).

```sh
kiros workflow request.list
echo '{"id":"inbox"}' | kiros workflow initiative.get -
kiros initiative-wait inbox 12
```

The last command waits for events after cursor 12 in the existing inbox initiative. Resume from the last processed event number.
