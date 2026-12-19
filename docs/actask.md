# From ActAsk to DudeBot

**Research** · Shreya Garg and Kshitij Kumar Singh Chauhan, [*When to Act, When to Ask*](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=6739860), SSRN preprint, 2026. [DOI](https://doi.org/10.2139/ssrn.6739860)

ActAsk studies how much autonomy to give an enterprise assistant. The research covers executable decision policies, constrained contextual bandit control, simulated IT and HR replay, policy ablations and transcript-based assessments of trust and satisfaction.

DudeBot is a companion implementation of selected ideas. Its own synthetic prompts, thresholds and results are specific to this repository. The paper's datasets, bandit controller, survey responses and experimental results are outside this implementation. No human trust scores are inferred from test passes.

The [Traccia refund example](https://github.com/kkschauhan/traccia-act-or-ask) illustrates how to trace a single fixed gate over six orders. It serves a separate purpose from both the research and this harness.

## Inspect a decision

Try “How do I reset my password?” and then “Reset my password now”. Both retrieve the same IT section. One asks for instructions and gets cited steps. The other requests an operation the assistant cannot perform. The scope check takes precedence over a high match.

| Research question | Implementation in DudeBot | Boundary |
| --- | --- | --- |
| Is there enough evidence to answer? | [Section ranking](../server/evidence.js) and a [fixed gate](../server/policy.js) | Lexical match scores, no calibrated probability model |
| When should a person intervene? | Ask on weak or competing matches, defer unavailable operations, require approval for local writes | No human review queue or external execution |
| How can a decision be audited? | Each response includes route and reason. The replay exports per-case outcomes and latency percentiles. | No persistent logging of live conversations |
| What does each check contribute? | Replay identical queries after disabling individual gates | A small, hand-authored regression suite |
| How is the threshold chosen? | An offline development sweep, evaluated separately from the fixed default | No online learning or bandit feedback |

## Reproduce the comparison

From the repository root run `node scripts/eval.js --json > report.json`. The harness uses no network or provider credentials. IDs, labels and decisions are deterministic. Timing varies by machine.

The retriever counts each normalized term once. An inverse document frequency weight favors specific terms. A heading match earns full credit, a field name 0.82, a body match 0.62 and a document tag 0.42. Unmatched terms remain in the denominator. Directory entries have an additional contact-intent adjustment. A body-only hit cannot nominate a section.

The default minimum score is **0.60** and the minimum gap to the runner-up is **0.08**. A tie prompts clarification. The development sweep maximizes answers with zero observed incorrect answers, breaking ties by total passes and then higher threshold. The sweep selected **0.80**. That stricter variant missed the notice-period question on the regression split. The sweep never changes runtime settings.

| Variant | Passed / 37 | Answers | Incorrect answers |
| --- | ---: | ---: | ---: |
| Default | 37 | 18 | 0 |
| Without margin | 34 | 21 | 3 |
| Without minimum score | 36 | 19 | 1 |
| Without scope and missing-detail checks | 31 | 20 | 2 |
| Top hit whenever available | 24 | 31 | 13 |
| Development-selected cutoff | 36 | 17 | 0 |

The [five original workflow prompts](../artifacts/tasks.json) are negative controls. A pass means the assistant correctly declined an unavailable operation. It earns no credit for claiming to have sent an email or booked a meeting.

## Reading the report

- **Pass** requires the expected route. Answers must cite the expected section, contain the reference fact and consist of lines drawn from that section. Abstentions must carry no sources or actions.
- **Coverage** is the fraction of all prompts answered. **Selective risk** is the fraction of answers that failed grading. A policy that declines everything has undefined risk, represented by JSON `null`.
- **Citation support** checks exact line membership and reply reconstruction. It cannot establish whether the document is true, current or sufficient.
- **Deferral precision and recall** use only the defer route. Clarifications are counted separately from deferrals.
- **Latency** covers in-process retrieval and decision time. HTTP, browser rendering and provider latency are excluded.

## Where it still fails

The first pass over the [20 challenge prompts](../artifacts/challenge.json) got 8 right and answered none. Adding evidence-body matching and vocabulary normalization improved that to 15. Five of ten answerable queries still prompt clarification, including a request about replacing a laptop and a question about time off for a wedding. That is an important cost of conservative routing.

We inspected failures while developing both suites. Neither is an independent estimate of deployment performance. To test generalization, freeze the policy and collect independently labeled paraphrases, including multi-intent questions, policy conflicts and missing facts. Score the optional provider separately. A model can select an incomplete subset of true statements even if each line has a valid citation.
