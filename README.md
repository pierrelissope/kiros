# Kiros v2

**Functional and integration specification · December 2026 · Proposed release contract**

Kiros lets engineers ship more useful changes with less supervision. Give an agent a problem in a repository. Kiros turns it into a small objective, runs the work in a reproducible environment, then takes it as far as the repository's delivery policy allows. A maintainer can inspect the result, decide, or hand the same objective to another client.

This repository contains the English specification, starter skill instructions, machine-readable contracts, acceptance material and pinned upstream sources. Product transcripts describe required v2 behavior. The Kiros executable and hosted service are implementation deliverables.

## Read and build

| Reader | Start here | Output |
| --- | --- | --- |
| Product owner or engineering lead | [Product specification](docs/product-spec.md) and [user journeys](docs/user-journeys.md) | Agree on users, defaults, shipping boundaries and observable outcomes. |
| Core and runner engineers | [Implementation plan and release criteria](docs/implementation.md) | Implement the state machine, evidence policy, delivery and learning loops. |
| CLI, bot, CI or hosted-service builder | [Integration contract](docs/integration-contract.md), [wire schema](contracts/protocol.schema.json) and [wire examples](contracts/protocol-examples.json) | Implement the versioned protocol and verify interoperability using the same inputs as other clients. |
| Runtime or delivery adapter author | [Host conformance](docs/host-conformance.md) and [extension authoring](docs/extension-authoring.md) | Connect a new worker or forge and prove the effects it can enforce. |
| Repository or pack maintainer | [Setup and playbooks](docs/setup-and-playbooks.md), [profile](contracts/profile.example.json), [protected policy](contracts/policy.example.json) and [pack lock](contracts/pack-lock.example.json) | Adapt the factory to one team, test its rules and install versioned procedures. |
| Contributor reusing existing code | [Upstream reuse inventory](docs/upstream-reuse.md) | Find the exact file, upstream revision, dependency boundary and attribution. |
| Release reviewer | [Acceptance catalog](docs/acceptance.md) | Exercise the bad paths as well as an authorized shipment. |

The product specification defines observable business behavior. The integration contract and its schema define wire behavior. The repository profile schema defines installation input. The implementation plan supplies one reference design. If two normative requirements disagree, record and resolve the discrepancy before claiming conformance. The cases in the acceptance catalog are release requirements for an implemented product. The package checks exercise specifications, fixtures and selected upstream components.

## First reading in five minutes

1. Read the filter-bug walkthrough in the product specification. Follow the receipt from intake to delivery.
2. Open the JSON profile to see what the project owns. Inspect the protocol examples to see what an independent client owns.
3. Pick one user journey and its adverse path. A conforming implementation must produce the specified records and user-visible outcomes in both.
4. Review the decisions on code reuse and first-party scope before estimating work. A copied playbook provides the procedure. The Kiros control plane owns durable state, runtime capability checks and delivery effects.

The team can divide work among product and client experience, core and adapter integration, and environment and verification. The v2 completion criteria cover personal, shared and hosted operation.

## Run the specification checks

With Python 3.9 or later and Git available, create a virtual environment and run the checks from the package root. The command validates the protocol, inputs, source digests, examples and cross-references. It also exercises SQLite recovery and restores a Git candidate from a bundle after removing the author's checkout.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r contracts/requirements.txt
.venv/bin/python contracts/check-package.py
```

Once an implementation exists, run the [external intake probe](contracts/probe-client.py) against a disposable configured scope. Follow the [rollout order](docs/implementation.md) and qualify the local and hosted products against the [acceptance catalog](docs/acceptance.md). Upstream regression suites have their own documented prerequisites and invocations. [Source verification and maintenance](docs/upstream-reuse.md)
