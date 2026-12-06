# Install Kiros

You’ll need Git, Python 3.9 or later, and a repo with at least one commit. If you’re using Codex or Claude Code, make sure you’re signed in. You can also run jobs with your own command worker.

## <span class="step-number" aria-hidden="true">1</span> Install the CLI { #install-the-cli .docs-step }

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
kiros version
```

Keep that virtual environment active when you open your coding terminal. That’s how your agent finds `kiros`.

## <span class="step-number" aria-hidden="true">2</span> Connect a repository { #connect-a-repository .docs-step }

```sh
cd /path/to/your/project
kiros setup plan
kiros setup apply --plan PLAN_DIGEST
kiros doctor
```

Look over the plan first. It shows the runtimes Kiros found, the checks it’s proposing, and the profile, pack lock, and skills it’ll install. Copy the `plan` value into `PLAN_DIGEST` when you’re ready to apply it.

Local runs start with patch delivery and a private registry on your machine. Want to see whether a check actually runs? Try `kiros doctor --exercise check.CHECK_ID` to run it in a disposable checkout.

Continue with [your first patch](getting-started.md), [customize the repository profile](setup-and-playbooks.md), or [set up a shared service](shared-service.md).
