# Use private attachments

Put the caret between paragraphs and paste a screenshot with Ctrl+V or Cmd+V. The image appears where you pasted it. Keep typing below it, or add another image. **Attach files** opens the picker. You can also drag files into the message. Remove a file from the draft with its **Remove** button.

The same editor is available for requests, direct objectives, questions and replies in private worker chats, context, follow-ups, inbox decisions, review feedback, arbitration and correction scopes.

| File | Supported formats | Limit per file |
| --- | --- | --- |
| Image | PNG, JPEG, GIF, WebP | 5 MiB |
| UTF-8 text | Markdown, plain text, CSV, TSV, JSON, YAML, XML | 64 KiB |

Each message can hold up to eight files totaling 15 MiB. Kiros validates the content on upload. PDFs, office documents and archives are unsupported.

Kiros uploads on send or draft save. Files live under `kiros-core/attachments` in the repository’s shared Git metadata directory, outside the tracked tree. Isolated Kiros worktrees use the same local store. A saved marker maps its position in the message to the exact file; `kiros show` prints that mapping.

A missing file appears as unavailable. Remove or reattach an unavailable file before trying to send it again.

Files and feedback stay outside the generated HTML and PR. Delivery checks reject private attachment references, exact inline image data and exact image copies in the outgoing Git history. The exact-copy check covers images. Review copied text, re-encoded images and content transcribed by an agent before sharing.

Private questions send specs and image content to the selected provider in the read-only fork. Closing the chat clears its on-screen transcript.

Each question includes up to five recent exchanges. Previous files are eligible only if referenced by those exchanges and fit within the same eight-file and 15 MiB limits. New attachments take priority. Files uploaded by a failed send or an earlier saved draft remain in local project storage.

[Local API](api.md#orchestration) · [Acceptance evidence](orchestration-coverage.md)

[Work queue, Inbox and conversations](web.md)
