# Local API

A call has a method and a params object. Use one JSON request on stdin for a script or agent.

```sh
echo '{"method":"objective.add","params":{"id":"export","intent":"Investigate slow exports","delivery":"report"}}' | kiros api
echo '{"method":"objective.list"}' | kiros api
```

A Bun application can import `Kiros` from `src/core.ts`, open it with a repository path, call `core.call(request)`, then call `core.close()`. A frontend backend in any language can run `kiros serve` in that repository and send the same JSON to its local socket.

```sh
curl --unix-socket "$(git rev-parse --path-format=absolute --git-common-dir)/kiros-core/api.sock" \
  http://localhost/api -d '{"method":"objective.list"}'
```

The API runs with the local user's permissions. Project checks are shell commands. Run checks only on candidate code you trust to execute on your machine, including dependencies and scripts it invokes. Checks receive a temporary home and a minimal environment. They retain the local user’s filesystem and network access. Use an isolated machine or container for untrusted contributions. The socket supports the same operations as the CLI, including publication. Keep deployment and remote authentication in the client or service you build around it.

| Method | Parameters | Result |
| --- | --- | --- |
| project.inspect | none | Current or suggested practices and configuration path |
| project.configure | practices, previous for updates | Validated settings written to Git's working tree |
| objective.add | intent, optional delivery, id and source objective ID | Durable queued objective. Reuse an ID for a retry. |
| objective.list | none | Objectives in insertion order |
| objective.start | id | Isolated checkout, baseline, target branch and captured practices |
| objective.get | id | Objective, feedback and saved result versions |
| objective.finish | id, body (Markdown) | Patch, report or review and captured check output for the committed candidate |
| result.get | id, optional number | Saved immutable result with the current local head and stale indicator |
| result.publish | id | Draft PR URL and reviewed commit for a PR objective |
| objective.note | id, kind, text | Updated objective. Use comment for review or friction for a recurring problem. |
| improvement.list | none | Frictions grouped by description with affected objective IDs |

Practices carry `delivery` (patch, report or pr), `checks` (ordered shell commands), and `instructions` (text or paths to the project's playbooks). Configuration updates compare the previous settings observed by the caller. A job captures its settings when it starts.

For a new objective, commit the intended changes in its returned checkout. Finish with Markdown explaining the context, changes, architecture, verification and anything needing review. A report can finish at the baseline commit. A failed check is saved with its output. Publishing a PR uses the saved head and review and requires the configured checks to pass. Retrying publication updates the open draft on the objective branch. Each saved result records its commit. If the checkout moves, retrieve or generate the current review before publishing.

To improve a practice, record the same friction description on affected objectives, link a new objective with `source`, and compare the old and proposed behavior. Adopt the resulting change through repository review. Subsequent work uses the versioned practice when it starts.

The API result includes `patchEncoding` (`utf8` or `base64`). The CLI always writes original patch bytes. After an amended commit is verified again, publication updates its existing branch with a Git lease on the last published head. An intervening push from another user requires reconciliation.
