# Install Kiros

You need Git, Python 3.9 or later and a project with an initial Git commit. To let a model run your work, install and sign in to Codex or Claude Code. A project can also use its own command worker.

## <span class="step-number" aria-hidden="true">1</span> Install the CLI { #install-the-cli .docs-step }

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
kiros version
```

Activate the virtual environment before opening the coding terminal so the agent can run `kiros`.

## <span class="step-number" aria-hidden="true">2</span> Connect a repository { #connect-a-repository .docs-step }

```sh
cd /path/to/your/project
kiros setup plan
kiros setup apply --plan PLAN_DIGEST
kiros doctor
```

Replace `PLAN_DIGEST` with the `plan` value from the first command. Setup detects runtimes and proposes project checks, a profile, a pinned pack lock and agent skills. Review that plan before applying it. Local work starts with patch delivery and a private registry on your machine. Run `kiros doctor --exercise check.CHECK_ID` to try a named check in a disposable checkout.

Continue with [your first patch](getting-started.md), [customize the repository profile](setup-and-playbooks.md), or [set up a shared service](operation.md#run-a-shared-service).
