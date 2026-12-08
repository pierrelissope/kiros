# Build on the API

Build a local page that shows which objectives are waiting and what each will deliver. The browser reads the page from your backend. Only the backend opens Kiros's Unix socket.

## Connect to a project

In your project, queue an objective and start the API server. Leave that terminal open.

```sh
kiros add "Investigate slow exports" report
kiros serve
```

Copy the socket path printed by `serve`. In another terminal, substitute that path for `/path/to/api.sock` and inspect the queue.

```sh
curl --unix-socket /path/to/api.sock http://localhost/api \
  -d '{"method":"objective.list","params":{"includeSteps":true}}'
```

The response is a JSON array. Display `title` for the short label and `intent` for the full request. Use `phase` and `progress` (`done` and `total`, or null before planning) to show how far the work has advanced. Each row also includes `id`, `deliverables`, `status`, `blockedBy` and `source`.

The example asks for step summaries. A queued objective without a plan has `progress: null`, `steps: []` and `ownerRuntime: null`. Use `objective.get` when you need the step IDs or completion evidence.

## Show the queue in a browser

From a clone of Kiros, run the included client with the same socket path.

```sh
bun examples/queue-viewer.ts /path/to/api.sock
```

Open the local URL it prints. Add another objective with `kiros add` and refresh the page. Both clients read the same queue. [View the complete example](https://github.com/pierrelissope/kiros/blob/main/examples/queue-viewer.ts)

The backend sends one fixed request per page load, escapes objective text and renders a table. For a different view, use `objective.get` to show result versions, then `result.get` to read a saved review. Keep the socket private. A client with socket access can also change settings and publish work.

## Read the built-in web client

In the project, run `kiros web` and open the URL it prints. Run this read-only example in that page's developer console. It shows each objective and how many steps are running.

```js
const response = await fetch("/api", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ method: "web.overview" })
});
const data = await response.json();
if (!response.ok) throw new Error(data.error);
console.table(data.objectives.map(({ title, phase, steps }) => ({
  title, phase, running: steps.filter(step => step.state === "running").length
})));
```

To let the reader inspect any version, call `objective.get` with `{id}`, then `result.get` with `{id, number}` from the selected entry in `results`.

Show **Mark as done** for the latest review when `status === "ready"`, `gate.open` is true, the inbox has no unanswered decision and `review.stale === false`. On confirmation, send `{id, review: number}` to `objective.complete`, using the number the reader saw. If the server refuses it, refresh the objective and show the reason. [Browser methods, parameters and retry rules](api.md)

Run `kiros update` from the installation serving the client to pick up a newer revision from `main`. On installations that support process replacement, the running web server drains requests and reopens the same port. A successful `web.overview` response includes `X-Kiros-Web-Instance`, which changes with the process. The built-in page waits to reload while a dialog is open, an action is busy or the queue search has focus. [Update the installed client](get-started.md#update-kiros)

## Call Kiros from a script

An agent or one-off script can send the same request on stdin and read JSON from stdout. This route opens the project directly.

```sh
echo '{"method":"objective.list"}' | kiros api
```

An invalid request exits with a nonzero status and an error on stderr. On the socket, an invalid API call returns HTTP 400 with an `error` field. [All methods and parameters](api.md)
