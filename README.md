# Kiros

Kiros is a building block for your own software factory. The bet is that engineers can ship a lot more and improve the quality of the code at the same time.

Start small. Give your agent a bug and get back a patch you can actually check. Tell Codex or Claude Code what to change and what needs to keep working. Kiros keeps track of the run, works in a separate checkout, and gives you a patch or draft PR alongside the checks and their results.

Use it in one repo, or build your team’s workflow around it. Bring your own playbooks and checks, share workers and shipping rules, or build a bot on the Kiros API.

## Try it in your repo

Grab Git and Python, then run this in the repo you want to try.

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
```

From the repo you want to connect, run `kiros setup`. It shows the files it will change and asks before applying.

Open Codex or Claude Code there and use `kiros-work`. Pick something small enough to check yourself.

> Use Kiros to fix the CLI so `--json` returns an integer for `row_count`. Keep the regular text output unchanged. Give me a patch and show me how you checked it.

Your agent picks a playbook and starts a run. Open the review when it’s done. You’ll see the change, what passed, and what still needs a look. Local setup starts with patches. To open a PR through Kiros, connect GitHub and set the rules for that destination. [Installation and first run](docs/getting-started.md)

## Documentation

See how a run works, ship your first patch, or bring your own tools. [Kiros docs](https://pierrelissope.github.io/kiros/) · [Docs source](docs/README.md) · [Documentation en français](https://pierrelissope.github.io/kiros/fr/)
