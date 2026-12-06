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

From the repo you want to connect, run:

```sh
kiros setup
```

Kiros shows the agent CLIs it found, how many project commands it detected, and which files it will change. Type `y` to apply the plan, or press Enter to cancel. Once it’s connected, open your agent in the repo and use `kiros-work`.

New local setups start with patch delivery and a private registry on your machine. Run `kiros doctor` for a readiness summary. Use `kiros doctor --json` for every check ID and its status.

Continue with [your first patch](getting-started.md), [customize the repository profile](setup-and-playbooks.md), or [set up a shared service](shared-service.md).
