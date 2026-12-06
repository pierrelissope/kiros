# Build your own software factory { #kiros-documentation }

Kiros is the building block that turns an agent’s work into something you can ship. The bet is that engineers can get a lot more done and make the code better along the way.

Start with one change. Tell your agent what you want fixed. Kiros tracks the run and gives you a patch or draft PR with the evidence to see if it works. You set the scope, the checks, and how far the agent can ship.

From there, build the factory you need. Use your own playbooks, share workers and shipping rules with your team, or build on the API. If the same thing breaks twice, use the run to figure out what to improve. [Read the product vision](product-spec.md)

## Follow your first change { #use-kiros }

<div class="docs-paths" markdown="1">
<div class="docs-path" markdown="1">

### [1. Understand the flow](how-it-works.md)

See what happens between asking for a fix and getting a patch back.

</div>
<div class="docs-path" markdown="1">

### [2. Install Kiros](installation.md)

Point Kiros at a repo and see what it can run there.

</div>
<div class="docs-path" markdown="1">

### [3. Ship your first patch](getting-started.md)

Pick a small bug, see how the fix was checked, and grab the patch.

</div>
</div>

## After your first run

- [Use Kiros day to day](operation.md) to start workers, inspect runs and ship changes.
- [Run a shared service](shared-service.md) when a team needs a common registry and workers.
- [Extend Kiros](extension-authoring.md) with a new playbook, verifier, runtime or forge.
- [Contribute to Kiros](contributing.md) to find your way around the source and build the docs.
