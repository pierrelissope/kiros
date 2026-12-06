# Install Kiros and ship your first patch

You need Git, Python 3.9 or later and a Git repository with a first commit. To let a model do the work, use an installed and signed-in Codex or Claude Code CLI. You can also try Kiros offline with a deterministic command.

## Install into your project

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
kiros version
cd /path/to/your/project
kiros setup plan
kiros setup apply --plan PLAN_DIGEST
kiros doctor
```

Replace `PLAN_DIGEST` with the `plan` value from the first command. Setup asks Git and project manifests which runtimes and commands are available, then shows the files it proposes to install. It writes the repository profile, pack lock and relevant agent skills when you apply the plan. It stores run state in a private local registry. Check paths and commands before applying. To prove a named check can launch in a disposable checkout, run `kiros doctor --exercise check.CHECK_ID`. [Setup reference](setup-and-playbooks.md)

## Ask your agent for a change

Open a coding session in that project with `kiros` on PATH. Use the installed `kiros-work` skill and give it an outcome, behavior to preserve and a place to stop.

> Use Kiros to fix clearing the reports filter. Show all the allowed reports after clearing it and keep saved-filter URLs working. Deliver a patch with evidence.

The skill structures the objective and picks a playbook. It can submit the work, start a run and use a local worker. Keep the run ID it reports. Local dispatch writes a Kiros Git ref to retain the run’s base. If the agent sandbox blocks the write, approve the specific Kiros start command through your client, or run the command it shows in your authorized terminal. If a run is queued and no worker is active, run `kiros worker once --runtime codex` or `kiros worker once --runtime claude` from the project. A standing worker can pick up future runs. [Worker commands](operation.md#dispatch-and-inspect)

Use `kiros review RUN_ID` to see the candidate, expected and observed behavior, and any proof still missing. Use `kiros patch RUN_ID --preview` to see whether it can be exported, then `kiros patch RUN_ID --output fix.patch` to save it. A patch can include unfinished work if project policy allows it. Check the review and patch before applying it.

## Try it without a model account

Run this from a Kiros source checkout with its CLI installed on PATH.

```sh
python scripts/smoke-release.py "$(command -v kiros)"
```

The smoke test creates a disposable repository, dispatches an objective to a Python command, exports the patch and runs it against a fresh clone. It uses no model or GitHub credentials. For a real draft PR or a shared worker service, continue with the [operating guide](operation.md).
