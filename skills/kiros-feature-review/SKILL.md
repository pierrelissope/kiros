---
name: kiros-feature-review
description: Prepare a Kiros delivery review, architecture report, or QA artifact as a self-contained HTML page backed by a Markdown summary.
---

## Frame and collect evidence

Follow the writing standard in `kiros skill kiros`. Explain what changed in the reader's language. Keep technical terms when they matter.

Read the objective, requested deliverables and recorded practices during framing. Plan the Kiros Web review and name the audience. If the objective requires another publication, plan its destination before collecting evidence. Capture the actual interface during verification. Tie each observation to the candidate revision, environment and test data. Keep sensitive customer data out of shareable evidence.

## Build the page

Run `kiros skill kiros-feature-review` and copy `review-template.html` from the directory of the printed skill. Keep both style blocks (including the embedded fonts), `<main>` and `<h1>` intact. Kiros checks these on HTML submissions from managed agents. Write in the reader’s language and assume they have never seen the ticket. Aim for two to three minutes. A small change can use the objective, context, result and verification alone.

1. **Objective.** Use the goal as the only heading at the top. Its PR link follows the same rule as the PR link at the bottom.
2. **Context.** Describe what people experienced before, what prompted the work and what they can do now.
3. **Result.** Use real before and after captures at the same scale, or a short recording. Put each screenshot in a separate `figure` with descriptive alt text and a short `figcaption`. The reader uses that caption when someone comments on the image. Keep section headings short so people can jump between them. For a change with no UI, show an observed command or API result. For a new control or command, give the action and what success looks like.
4. **How it works.** Trace the old and new paths in plain language. Draw one small diagram. Label arrows with the data moving between steps and highlight the changed parts.
5. **Code.** Put the full file tree alongside excerpts for the central or riskiest changes. Build the tree from `git diff --name-status -M BASE HEAD` and `git diff --numstat -M BASE HEAD`. Give each file its status and line counts. Link only files with excerpts. Copy excerpts from the actual patch and escape them for HTML. Keep counts in the tree. Give tests one line about the behavior they cover.
6. **Verification.** Start with what you ran, where and what each scenario showed. Show data consistency or rollback observations when relevant. State which data, accounts and mocks you used. List Kiros checks separately from manual checks and other tests. Use short rows for scope, risk, rollback and anything unverified. Keep `data-kiros-review-risk` on the risk row. Kiros adds the merge decision and reasons to that row when it serves the review. Keep the `data-kiros-review-evidence` attribute on the paragraph that reports the observed verification results. Kiros checks both markers before an automatic merge.
7. **Decisions.** Say what the reviewer needs to decide. Include handoff actions when they apply. Name who acts, when, which teams or accounts are affected and how to confirm completion. Mark pending migrations or customer communications as pending. Put supporting detail in collapsible sections.

Use the two PR links in the template. If the PR URL is already known, fill in both links with `target="_blank" rel="noopener noreferrer"` and remove `data-kiros-review-pr hidden` from their paragraphs. For a PR planned through Kiros, keep the two hidden paragraphs as written. Kiros shows the links after publication. Remove both paragraphs if there is no PR.

Keep CSS inline. Embed captures, recordings and any font files as `data:` URLs. Use native HTML for links, video and collapsible details. Keep scripts and external resource loads out of the page. Open the file offline before saving and verify the evidence renders.

## Save and verify

Keep a short Markdown summary for terminal readers. Save both documents outside the checkout with `kiros finish ID review.md --html review.html`, or pass Markdown as `body` and the complete HTML string as `html` to `objective.finish`. After saving, open the exact version in Kiros Web. Check its evidence and full-page link. Use that verified local link in the handoff.

When another published surface is required, open its link and check the report and embedded evidence before marking that publication step done. Record the verified link, candidate revision and evidence limits in its Markdown deliverable. If the destination cannot be verified, keep the step pending with the specific blocker.
