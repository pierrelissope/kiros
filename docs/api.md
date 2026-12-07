# Local API

From your Git project, send one request to `kiros api`. It returns JSON.

```sh
echo '{"method":"objective.add","params":{"intent":"Explain how tests run","delivery":"report"}}' | kiros api
echo '{"method":"objective.list"}' | kiros api
```

For a frontend, run `kiros serve`. Have your backend send the same JSON via `POST /api` over the Unix socket it prints. Socket clients have full access. Checks execute project code with your filesystem and network permissions.

| Method | Parameters (optional in brackets) | What it does |
| --- | --- | --- |
| `project.inspect` | — | Read current or suggested practices |
| `project.configure` | practices, [previous] | Save delivery, checks and instructions. Pass the previous practices when updating. |
| `objective.add` | intent, [delivery], [id], [source] | Queue work. Reuse an ID for retries. |
| `objective.list` | — | Read the queue |
| `objective.get` | id | Read status, notes and result versions |
| `objective.start` | id | Get a separate checkout and its practices |
| `objective.finish` | id, body | Check the committed work and save the Markdown review or report |
| `result.get` | id, [number] | Read a saved result, check output and patch |
| `result.publish` | id | Open or update the draft PR for the verified commit |
| `objective.note` | id, text, [kind] | Record feedback. Use `friction` for problems worth tracking. |
| `improvement.list` | — | Group friction by description. Link follow-up work with `source`. |

Delivery is `patch`, `report` or `pr`. Publishing requires passing checks, a GitHub origin, push access and an authenticated `gh`. After changing a commit, finish again before publishing. To export patch bytes directly, run `kiros patch ID > change.patch`.

## Results and retries

`objective.add` accepts a caller-supplied ID. Retrying the same request returns the existing objective. `objective.start` returns the workspace and captured practices. Call `objective.finish` with the review text after committing the changes in that workspace.

`result.get` returns the review, baseline and candidate hashes, check outcomes and output, plus the patch and its `patchEncoding` (`utf8` or `base64`). Its `stale` field is true when the objective checkout moved and null when its current head is unavailable. Pass a result number to read an older version.

[Run a client against the socket](build-on-the-api.md) · [Follow an objective](how-it-works.md)
