# Kiros

Give your coding agent an objective. Kiros keeps it in a local queue and gives you a patch, a report or a draft pull request (PR).

## Get started

On macOS or Linux, you need Git and either Bun or npm.

```sh
git clone --depth 1 --branch codex/local-factory-core https://github.com/pierrelissope/kiros.git
./kiros/install.sh
```

Already in this Kiros checkout? Run `./install.sh`. If your shell can't find `kiros`, add `~/.local/bin` to your PATH.

Open Codex or Claude Code **in your own Git project**.

> Set up Kiros here.

Your agent asks how you work, which checks to run and what you usually want delivered. Commit `.kiros/factory.json` to share those choices.

> Use Kiros to explain how this project runs its tests. Give me a report.

Try `kiros list` to see the objective. For a PR, start your review in its description. It explains what changed, why, and which checks passed.

[Build on the API](docs/api.md) · [Coming from Python v2](docs/v2.md)
