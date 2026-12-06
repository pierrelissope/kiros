# Kiros

Kiros is a software factory for Git repositories. Give your coding agent an objective and the behavior you expect. Kiros keeps track of the work, runs it in an isolated checkout, and gives you a patch or draft pull request with the evidence you need to decide what ships.

The goal is to ship more changes while improving code quality. Start in your Codex or Claude Code terminal. A team can share the same registry and delivery rules, and build its own bot or interface on the Kiros API.

## Try it in a repository

Install the CLI with Git and Python, then run setup in a project you want to use.

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
cd /path/to/your/project
kiros setup plan
kiros setup apply --plan PLAN_DIGEST
```

Open Codex or Claude Code in that repository and use the installed `kiros-work` skill. For a first run, tell it something you can check yourself.

> Use Kiros to fix the reports filter. Clearing it should show all the reports again. Keep existing saved-filter links working. Give me a patch and show me how you checked it.

The agent turns that request into a tracked objective, chooses an installed playbook, and hands the work to a worker. Open the review when it finishes to see the candidate, the checks that ran and any open criteria. The local setup starts with patch delivery. GitHub delivery requires an enrolled destination and its review rules. [Installation and first run](docs/getting-started.md)

## Documentation

- [How Kiros works](docs/how-it-works.md) follows one request from the terminal to a delivery receipt.
- [Documentation index](docs/README.md) covers everyday use, team setup, extensions and the layout of the source repository.
