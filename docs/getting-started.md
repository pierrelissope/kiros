# Ship your first patch

[Install Kiros and connect the repository](installation.md) before following this walkthrough.

## <span class="step-number" aria-hidden="true">1</span> Ask your agent for a change { #ask-your-agent-for-a-change .docs-step }

Open your coding terminal in the repo with `kiros` on PATH. Use `kiros-work` and say what you want fixed, what needs to keep working, and where the agent should stop.

> Use Kiros to fix clearing the reports filter. Show all the allowed reports after clearing it and keep saved-filter URLs working. Deliver a patch with evidence.

The skill turns that into an objective and picks a playbook. It can queue the job, start the run, and use a local worker. Hang on to the run ID.

Kiros saves a Git ref so it can get back to the exact commit where the run started. If the agent sandbox blocks that write, approve the specific start command in your client or run it in your authorized terminal.

If the run’s queued and there’s no worker around, run `kiros worker once --runtime codex` or `kiros worker once --runtime claude` from the project. A standing worker can pick up future runs. [Worker commands](operation.md#dispatch-and-inspect)

## <span class="step-number" aria-hidden="true">2</span> Review the run { #review-the-run .docs-step }

<div class="docs-example" markdown="1">
<div markdown="1">

Grab the ID your agent gave you and put it in place of `RUN_ID`. You’ll see the exact changes under review, what you asked for, and what the worker saw.

```sh
kiros review RUN_ID
```

Need a closer look? Open the linked artifacts or replay the check.

</div>
<div class="docs-output" markdown="1">

### Example review

An excerpt from a completed patch run.

```text
Run run-… · completed · pstack/bug-fix

Acceptance
  Clearing restores permitted reports
    PASS · reports-filter · local-owner
    Expected  Full list visible
    Observed  Full list restored
```

</div>
</div>

## <span class="step-number" aria-hidden="true">3</span> Export the patch { #export-the-patch .docs-step }

```sh
kiros patch RUN_ID --preview
kiros patch RUN_ID --output fix.patch
```

Take a look at the review and the patch before applying it. Depending on your project’s rules, a patch can include work that’s still in progress.

## Try it without a model account

Run this from a Kiros source checkout with its CLI installed on PATH.

```sh
python scripts/smoke-release.py "$(command -v kiros)"
```

The smoke test creates a disposable repository, dispatches an objective to a Python command, exports the patch and runs it against a fresh clone. It uses no model or GitHub credentials. For a real draft PR or a shared worker service, continue with the [operating guide](operation.md).
