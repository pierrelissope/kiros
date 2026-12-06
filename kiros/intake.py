"""Receive source events and turn scoped friction into separately reviewed work."""

import fcntl
import json
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from jsonschema import ValidationError

from . import campaigns, operations
from .core import WIRE_ID, RPCError, validator
from .paths import atomic_write, digest, encode, read_json
from .transport import Client

ACTIONS = ("classify", "answer", "clarify", "propose", "submit", "dispatch", "status")


def configure(commands):
    intake = commands.add_parser("intake", help="receive an enrolled source event")
    verbs = intake.add_subparsers(dest="verb", required=True)
    recv = verbs.add_parser("receive")
    recv.add_argument("event", help="event JSON file, or - for stdin")
    recv.add_argument(
        "--source", required=True, help="authenticated integration binding"
    )
    recv.add_argument(
        "--action",
        choices=ACTIONS,
        default="classify",
        help="trusted action selected by the adapter",
    )
    improve = commands.add_parser(
        "improve", help="propose and review a measured improvement"
    )
    verbs = improve.add_subparsers(dest="verb", required=True)
    propose = verbs.add_parser("promote")
    propose.add_argument("proposal", type=Path)
    propose.add_argument(
        "--evaluation", required=True, type=Path, help="paired measurement input"
    )
    for action in ("inspect", "adopt"):
        parser = verbs.add_parser(action)
        parser.add_argument("id")
        if action == "adopt":
            parser.add_argument(
                "--decision", required=True, help="approved adoption decision"
            )
            parser.add_argument(
                "--delivery", required=True, help="observed delivery of the improvement"
            )


def require(ok, message):
    if not ok:
        raise ValueError(message)


def identifier(value, label):
    require(isinstance(value, str) and WIRE_ID.fullmatch(value), f"Invalid {label}.")
    return value


@contextmanager
def journal(root, parts):
    folder = root / "interactions"
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    name = digest(encode(parts))[7:]
    with (folder / (name + ".lock")).open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        path = folder / (name + ".json")
        yield path, read_json(path) if path.is_file() else {}


def persist(path, state, **values):
    state.update(values)
    atomic_write(path, encode(state))


def permissions(client, source, additional=()):
    desc = client("contract.describe", {"source": source})
    allowed = set(desc["capabilities"])
    if client.registry is not None and "*" in client.registry.capabilities:
        return
    for permission in ("source:" + source, *additional):
        if permission not in allowed:
            raise RPCError(
                "forbidden", f"The authenticated identity requires {permission}."
            )


def receive(client, root, source, event, action):
    identifier(source, "source binding")
    event_id = identifier(event["event_id"], "event ID")
    permissions(client, source)
    allowed_fields = {
        "event_id",
        "text",
        "reply",
        "objective",
        "execution",
        "run_id",
        "display_url",
    }
    require(
        not set(event) - allowed_fields,
        "Unexpected event field. Authentication and actionable commands belong to the adapter.",
    )
    text = event["text"]
    require(
        isinstance(text, str) and 0 < len(text.strip()) <= 4096,
        "Provide the source message.",
    )
    if action == "classify":
        action = (
            "answer"
            if text.rstrip().endswith("?") and event.get("reply")
            else "clarify"
        )
    require(action in ACTIONS, "Unknown intake action.")
    fingerprint = digest(encode([action, event]))
    parts = ["intake", client.scope, source, event_id]
    operation = "intake/" + digest(encode(parts))[7:]
    with journal(root, parts) as (path, state):
        if state and state["input_digest"] != fingerprint:
            raise RPCError(
                "source_conflict",
                "This source event already has a different interpretation or content.",
            )
        result = {
            "source": source,
            "event_id": event_id,
            "response_id": operation,
            "action": action,
        }
        if action in {"answer", "clarify"}:
            if action == "answer":
                require(
                    bool(event.get("reply")),
                    "An answer requires a response grounded in the source conversation.",
                )
            reply = event.get(
                "reply",
                "Which observable outcome, repository scope and delivery destination should I use?",
            )
            require(
                isinstance(reply, str) and reply.strip(),
                "Supply the answer or requested clarification.",
            )
            if not state:
                persist(path, state, input_digest=fingerprint)
            return dict(result, message=reply)
        if action == "status":
            run = client("run.get", {"run_id": identifier(event["run_id"], "run ID")})
            if not state:
                persist(path, state, input_digest=fingerprint)
            return dict(result, run=run)
        spec = dict(event["objective"])
        require("source" not in spec, "The adapter supplies source identity.")
        spec["source"] = {"system": source, "event_id": event_id}
        if "display_url" in event:
            spec["source"]["display_url"] = event["display_url"]
        validator("ObjectiveSpec").validate(spec)
        if action == "propose":
            if not state:
                persist(path, state, input_digest=fingerprint)
            return dict(result, proposed_objective=spec)
        permissions(
            client,
            source,
            ("objective.write", "objective.read")
            + (("run.start", "run.read") if action == "dispatch" else ()),
        )
        if action == "dispatch":
            dispatch = event.get("execution")
            require(
                isinstance(dispatch, dict)
                and set(dispatch)
                <= {
                    "mode",
                    "target",
                    "runtime",
                    "limits",
                    "playbook",
                    "playbook_reason",
                }
                and dispatch.get("mode") in {"investigate", "implement"},
                "Dispatch needs a bounded target and run mode.",
            )
            validator("run_start_params").validate(
                {
                    **dispatch,
                    "objective_id": "pending",
                    "objective_revision": 1,
                    "delivery_ceiling": spec["delivery_ceiling"],
                }
            )
        if not state:
            persist(path, state, input_digest=fingerprint)
        if "objective_id" not in state:
            objective = client(
                "objective.submit", {"spec": spec}, operation + "/objective"
            )
            persist(
                path,
                state,
                objective_id=objective["objective_id"],
                revision=objective["objective_revision"],
                version=objective["version"],
            )
        # A redisplayed receipt is subject to current source and repository visibility.
        objective = client(
            "objective.get",
            {
                "objective_id": state["objective_id"],
                "objective_revision": state["revision"],
            },
        )
        result.update(
            objective_id=objective["objective_id"],
            objective_revision=objective["objective_revision"],
        )
        if action == "submit":
            return result
        if "dispatch" not in state:
            params = {
                **event["execution"],
                "objective_id": state["objective_id"],
                "objective_revision": state["revision"],
                "delivery_ceiling": spec["delivery_ceiling"],
            }
            validator("run_start_params").validate(params)
            persist(path, state, dispatch=params)
        if "run_id" not in state:
            run = client(
                "run.start",
                state["dispatch"],
                operation + "/dispatch",
                state["version"],
            )
            persist(path, state, run_id=run["run_id"])
        run = client("run.get", {"run_id": state["run_id"]})
        return dict(result, run_id=run["run_id"], state=run["state"])


def impact(client, reports):
    result: list[dict] = []
    for cause, cohort, audience in sorted(
        {(d["cause"], d["cohort"], d["audience"]) for d in reports}
    ):
        params = {"cause": cause, "cohort": cohort, "audience": audience}
        page = client("friction.groups", params)
        result.extend(dict(entry, audience=audience) for entry in page["items"])
    return result


def promote(client, root, proposal, measurement):
    expected = {
        "id",
        "title",
        "scope",
        "owner",
        "audience",
        "criteria",
        "friction_ids",
        "delivery_ceiling",
    }
    require(
        set(proposal) == expected,
        "The proposal needs ID, title, scope, owner, audience, criteria, friction IDs and ceiling.",
    )
    ident = identifier(proposal["id"], "proposal ID")
    owner = identifier(proposal["owner"], "owner")
    audience = proposal["audience"]
    require(
        audience in {"personal", "repository", "workspace"},
        "Invalid promotion audience.",
    )
    source = "kiros-improve-" + audience
    additional = ["objective.write", "objective.read", "friction.read"]
    if audience == "workspace":
        additional.append("friction.share.workspace")
    permissions(client, source, additional)
    require(
        isinstance(proposal["friction_ids"], list)
        and proposal["friction_ids"]
        and len(set(proposal["friction_ids"])) == len(proposal["friction_ids"]),
        "Choose distinct friction reports.",
    )
    reports = [
        client("friction.get", {"friction_id": identifier(i, "friction ID")})
        for i in proposal["friction_ids"]
    ]
    require(
        all(
            report["audience"] == audience or audience == "personal"
            for report in reports
        ),
        "Shared proposals require separately reviewed, explicitly shared source reports of that audience.",
    )
    compared = campaigns.compare(measurement)
    reference = digest(encode(measurement))
    source_ref = {"system": source, "event_id": ident}
    scope = proposal["scope"]
    spec = {
        "intent": proposal["title"],
        "scope": scope,
        "criteria": proposal["criteria"],
        "delivery_ceiling": proposal["delivery_ceiling"],
        "source": source_ref,
        "preserve": [
            f"Proposal owner: {owner}.",
            f"Preserve the accepted behavior of baseline {compared['baseline_digest']}.",
            f"Evaluate {compared['candidate_digest']} using input {reference}.",
            f"Review result: {compared['decision']}.",
        ],
    }
    validator("ObjectiveSpec").validate(spec)
    parts = ["improvement", client.scope, ident]
    fingerprint = digest(encode([proposal, reference]))
    with journal(root, parts) as (path, state):
        if state and state["input_digest"] != fingerprint:
            raise RPCError(
                "source_conflict", "This proposal ID already identifies different work."
            )
        event_key = "improve/" + digest(encode(parts))[7:]
        if not state:
            persist(
                path,
                state,
                input_digest=fingerprint,
                source=source,
                stage="proposed",
                proposal=proposal,
                measurement=measurement,
                evaluation=compared,
                evaluation_digest=reference,
            )
        if "objective_id" not in state:
            objective = client(
                "objective.submit", {"spec": spec}, event_key + "/propose"
            )
            persist(
                path,
                state,
                objective_id=objective["objective_id"],
                revision=objective["objective_revision"],
            )
        return inspect(client, state)


def inspect(client, state):
    obj = client(
        "objective.get",
        {
            "objective_id": state["objective_id"],
            "objective_revision": state["revision"],
        },
    )
    proposal = state["proposal"]
    reports = [
        client("friction.get", {"friction_id": f}) for f in proposal["friction_ids"]
    ]
    return {
        "id": proposal["id"],
        "stage": state["stage"],
        "owner": proposal["owner"],
        "audience": proposal["audience"],
        "objective": obj,
        "occurrences": [
            {
                "friction_id": d["friction_id"],
                "run_id": d["run_id"],
                "state": d["state"],
            }
            for d in reports
        ],
        "recurrence": impact(client, reports),
        "evaluation": state["evaluation"],
        "evaluation_digest": state["evaluation_digest"],
        "evaluation_input": state["measurement"],
        "adoption": state.get("adoption"),
    }


def publish_evaluation(client, path, state, rid):
    import base64

    payload = encode(state["measurement"])
    meta = {
        "run_id": rid,
        "sha256": state["evaluation_digest"],
        "bytes": len(payload),
        "media_type": "application/json",
        "label": "Paired improvement evaluation input",
    }
    key = (
        "evaluation/"
        + digest(encode([client.scope, rid, state["evaluation_digest"]]))[7:]
    )
    if len(payload) <= 256 * 1024:
        return client(
            "artifact.put",
            {**meta, "data_base64": base64.b64encode(payload).decode()},
            key,
        )
    generation = state.get("upload_generation", 1)
    upload = client("artifact.begin", meta, key + "/begin/" + str(generation))
    try:
        # A previous completion can have committed before the client stored its reply.
        for item in operations.listing(client, {"resource": "artifact", "run_id": rid}):
            artifact = client("artifact.get", {"artifact_id": item["resource_id"]})
            if artifact["state"] == "ready" and all(
                artifact[k] == v for k, v in meta.items()
            ):
                return artifact
        client.transfer(upload["put_url"], "PUT", payload, upload["headers"])
        return client(
            "artifact.complete",
            {"upload_id": upload["upload_id"]},
            key + "/complete/" + str(generation),
        )
    except (RPCError, ValueError):
        if datetime.fromisoformat(
            upload["expires_at"].replace("Z", "+00:00")
        ) <= datetime.now(timezone.utc):
            persist(path, state, upload_generation=generation + 1)
        raise


def adopt(client, path, state, args):
    proposal = state["proposal"]
    permissions(
        client,
        state["source"],
        (
            "friction.write",
            "decision.read",
            "delivery.read",
            "run.read",
            "artifact.write",
        ),
    )
    require(
        state["evaluation"]["decision"] == "adopt_candidate",
        "The measured variant is ineligible for adoption.",
    )
    decision = client("decision.get", {"decision_id": args.decision})
    delivery = client("delivery.get", {"delivery_id": args.delivery})
    subject = delivery["binding"]["subject"]
    if state.get("adoption"):
        if (state["adoption"]["decision_id"], state["adoption"]["delivery_id"]) != (
            args.decision,
            args.delivery,
        ):
            raise RPCError(
                "key_reused", "This proposal already has an adoption record."
            )
        return inspect(client, state)
    require(
        delivery["state"] == "succeeded"
        and delivery.get("receipt")
        and subject["objective_id"] == state["objective_id"]
        and subject["objective_revision"] == state["revision"],
        "The improvement needs its own observed delivery receipt.",
    )
    require(
        proposal["audience"] == "personal"
        or delivery["binding"]["action"] in {"merge", "deploy"},
        "Shared adoption requires an observed merge or deployment.",
    )
    current = client("objective.get", {"objective_id": state["objective_id"]})
    require(
        current["objective_revision"] == state["revision"],
        "The proposal revision has changed.",
    )
    run = client("run.get", {"run_id": decision["run_id"]})
    until = datetime.fromisoformat(decision["expires_at"].replace("Z", "+00:00"))
    require(
        decision["purpose"] == "product"
        and decision["state"] == "approved"
        and decision.get("choice") == "adopt"
        and run["run_id"] == subject["run_id"]
        and until > datetime.now(timezone.utc)
        and state["evaluation_digest"] in decision["question"]
        and subject["candidate"] in decision["question"],
        "Adoption needs a live approved product decision naming the evaluation digest and delivered candidate.",
    )
    if proposal["audience"] != "personal":
        require(
            decision.get("assigned_to") == proposal["owner"]
            and decision.get("actor") == proposal["owner"],
            "Shared adoption requires the named owner to resolve their assigned review.",
        )
    artifact = publish_evaluation(client, path, state, run["run_id"])
    # Each source transition has an independent, frozen operation key and version.
    for fid in proposal["friction_ids"]:
        report = client("friction.get", {"friction_id": fid})
        if (
            report["state"] in {"addressed", "confirmed"}
            and report.get("improvement_objective_id") == state["objective_id"]
        ):
            continue
        require(
            report["state"] in {"open", "reopened"},
            "An occurrence is already bound to another remedy.",
        )
        params = {
            "friction_id": fid,
            "state": "addressed",
            "improvement_objective_id": state["objective_id"],
            "followup_evidence_ids": [],
        }
        key = (
            "adopt/"
            + digest(
                encode([client.scope, proposal["id"], fid, decision["decision_id"]])
            )[7:]
        )
        client("friction.resolve", params, key, report["version"])
    persist(
        path,
        state,
        stage="adopted",
        adoption={
            "decision_id": args.decision,
            "delivery_id": args.delivery,
            "actor": decision["actor"],
            "evaluation_artifact_id": artifact["artifact_id"],
            "accepted_revision": subject["candidate"],
            "receipt": delivery["receipt"],
        },
    )
    return inspect(client, state)


def run(args, repo, root):
    client = Client(repo, root)
    try:
        if args.command == "intake":
            event = (
                json.load(sys.stdin)
                if args.event == "-"
                else read_json(Path(args.event))
            )
            return receive(client, root, args.source, event, args.action)
        if args.verb == "promote":
            return promote(
                client, root, read_json(args.proposal), read_json(args.evaluation)
            )
        with journal(
            root, ["improvement", client.scope, identifier(args.id, "proposal ID")]
        ) as (path, state):
            require(
                bool(state.get("objective_id")),
                "The proposal is unavailable in this coordinator.",
            )
            if args.verb == "inspect":
                return inspect(client, state)
            inspect(client, state)
            return adopt(client, path, state, args)
    except (ValidationError, KeyError, TypeError) as error:
        raise ValueError(
            f"Invalid event or proposal: {str(error).splitlines()[0]}"
        ) from error
