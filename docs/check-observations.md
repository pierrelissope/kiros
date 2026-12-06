# Verify a regression against its original cause

A maintainer fixing a CLI can ask the factory to establish two facts. The old release returned a string where callers expect a number. The new release returns an integer, and the original text interface still works. The worker can demonstrate both facts by running the same protected check against the two pinned Git commits.

In the admission profile, attach an optional `oracle` object to the check. The profile includes the SHA-256 of every source the maintainer controls to identify the assertions and fixtures. List repository-relative paths and include all inputs that define those assertions. Use the actual digests of the approved files. This example omits the surrounding check fields for readability.

```json
{
  "format": "kiros.cases.v1",
  "cases": ["count-type", "text-mode"],
  "sentinels": ["text-mode"],
  "regression": {"case_id": "count-type", "failure_id": "row-type"},
  "sources": {"checks/report_contract.py": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}
}
```

For the shipped report example the supervisor owns both assertions. The optional `black_box` field names a JSON file in `sources`. Each enrolled case declares arguments and either exact `stdout` or selected typed `json_fields`. Only the regression case declares `original_failure` to identify its original output. Kiros reads and hashes this file, executes the enrolled CLI separately for each argument list, and compares its stdout in the supervisor. A supervised verifier gives the subprocess a read-only checkout. A nonzero process exit, the wrong JSON type, a different text response, oversized output or a changed assertion pin cannot produce a passing observation. The candidate's own test runner plays no part in this verdict. [Profile](../examples/pack/profile.json) · [Pinned case file](../examples/pack/fixture/report-cases.json)

For an enrolled driver that supplies its own protected case inventory, the output contract follows.

The driver emits a single UTF-8 JSON object on the captured output stream. It sets `ready` after successfully starting the relevant fixture. Each named case appears exactly once. It exits zero when all cases pass and nonzero when an assertion fails. A failed regression case supplies the stable failure ID distinguishing the expected failure from infrastructure or an unrelated product defect. The worker retains up to the last 24,000 output bytes per invocation. Keep the report inside that limit.

```json
{"format":"kiros.cases.v1","ready":true,"cases":[{"id":"count-type","status":"fail","failure_id":"row-type"},{"id":"text-mode","status":"pass"}]}
```

The controller checks the enrolled source hashes before and after each invocation and reads the two case inventories. For a regression, the baseline must fail only the enrolled case for the enrolled reason. Every positive sentinel must pass. For preservation, omit `regression` and start with a fully passing baseline. A passing candidate must retain the complete inventory, pass every case and exit successfully. A missing case marks coverage removed. A newly failing sentinel marks coverage regressed. Setup failure, wrong initial cause or changed assertion sources cannot establish a fix. The evidence includes baseline and candidate output artifacts, coverage, verdict and a replay command.

A generic command still records its exit outcome and observed output. Without a protected inventory a failing baseline has unknown cause and coverage stays unassessed. Independent evidence requires an authorized verifier and the admitted check definition and environment. The local mediated supervisor uses OS isolation for its children. The check author remains responsible for ensuring the driver exercises the affected product surface. [User journeys](user-journeys.md) · [Profile schema](../contracts/profile.schema.json)


An oracle can enroll unrelated baseline debt with `known_failures`, a map from case ID to its exact failure ID. A candidate may repair or retain that debt. A changed failure identity, broken positive sentinel, missing enrolled case or new failing case produces a distinct failed observation. For a black-box oracle, supply the matching old output as `original_failure` for every enrolled red case.

## Replay a newly written regression test

For an assigned check, configure `regression_overlay` with `test_paths` and `failure_marker`. Give the objective a criterion bound to that check. The worker takes only the enrolled test files from the exact candidate and runs the check against the old product in its disposable checkout. It restores the candidate and runs the same command again. Both logs attach to the observation. A missing test or a baseline failure without the enrolled marker does not establish a regression.

```json
{
  "test_paths": ["tests/test_report_filter.py"],
  "failure_marker": "clearing the filter must restore permitted rows"
}
```

This checks whether the new test catches the reported behavior. For a separate, controlled assertion source, use an enrolled oracle or protected CI.
