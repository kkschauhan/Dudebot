# DudeBot

[![Evaluation](https://github.com/kkschauhan/Dudebot/actions/workflows/eval.yml/badge.svg)](https://github.com/kkschauhan/Dudebot/actions/workflows/eval.yml)

A workplace assistant for testing when an agent should answer, ask for clarification, defer or request confirmation. Built by [Shreya Garg](https://github.com/shreyaxgarg) and [Kshitij Kumar Singh Chauhan](https://github.com/kkschauhan).

[Try the demo](https://dudebot-mauve.vercel.app) · [ActAsk research and evaluation notes](docs/actask.md) · [Sample policies](server/knowledge_base.js) · [Test cases](artifacts/policies.json)

## Try the difference

| Ask DudeBot | Expected behavior |
| --- | --- |
| How do I reset my password? | Explain the steps and cite the IT policy. |
| Reset my password now | Defer. The assistant has no access to your account. |
| Insurance | Ask which type of insurance you mean. |
| Add a task to read the handbook | Preview the proposed task and wait for your confirmation. |

Expand **Why this response?** to inspect the route, reason, match score and gap between the two best matches. The scores measure word overlap with the sample policies. They are not probabilities.

## Run locally

Use Node.js 22 or newer. The server and evaluation suite use only built-in Node modules. No account, package installation or model key is required.

```sh
git clone https://github.com/kkschauhan/Dudebot.git
cd Dudebot
node server/index.js
```

Open [127.0.0.1:5000](http://127.0.0.1:5000). The browser stores tasks and notes locally. Voice input depends on browser support and may use the browser vendor's speech service. Use fictional data only.

## Evaluate the policy

```sh
node --test tests/assistant.test.js
node scripts/eval.js
node scripts/eval.js --json > report.json
```

The [harness](scripts/eval.js) calls the same [chat function](server/chat.js) as the web app with the provider disabled. It compares the default policy with four ablations and a development-selected threshold. The HTTP tests independently replay the regression split through the server.

| Suite | Cases | What it measures |
| --- | ---: | --- |
| Development | 30 | Compare seven cutoffs and inspect errors before choosing a threshold. |
| Regression | 37 | Check the route, source and expected fact, including five requests for unavailable tools. |
| Challenge | 20 | Find paraphrases and missing details that defeat the retriever. |

On this synthetic regression suite the default policy passed **37/37**. Returning the highest-ranked hit whenever available passed **24/37**. The harder [challenge set](artifacts/challenge.json) passed **15/20**. We inspected examples during development, so these are regression results. [Read the limitations and failure analysis](docs/actask.md) before interpreting the numbers.

## How the assistant works

1. The browser sends a single request to `POST /api/chat`. Ordinary questions carry only the message. Explicit task and note commands use a separate context.
2. [Retrieval](server/evidence.js) ranks sections, FAQs and directory entries. The [policy](server/policy.js) checks scope, evidence strength and ambiguity.
3. Answers quote the selected section's facts. A response includes `reply`, `knowledgeUsed`, `sources` and a structured `decision`. Clarifications and deferrals carry no citations.
4. For a command the server returns a validated proposal. The browser checks the target and asks before applying a change. It cannot send mail, schedule meetings, read attachments or modify company systems.

`GET /api/categories` lists categories. `GET /api/search?q=leave` retains the original document search for browsing. Chat ranks individual sections separately.

## Optional Groq integration

Set `GROQ_API_KEY` in the server environment or an untracked `server/.env` file. The [adapter](server/groq.js) uses `openai/gpt-oss-20b` with a strict JSON schema for evidence selection. Override `GROQ_MODEL` to use another Groq model that supports JSON object mode. Restart the server. On Vercel, configure these values in the project environment and deploy from the repository root using [vercel.json](vercel.json).

When enabled, the provider receives the question and candidate facts to select by index. Invalid selections or timeouts return the full matched section. For task and note commands, Groq can receive the command, task text, completion status, note titles and IDs. The command planner receives no saved note bodies. Plain task creation works locally. Other commands without a planner direct you to the manual panels.

This is a demo with a synthetic knowledge base and no user authentication. Keep real employee data out of it. The [older project draft](paper/paper.md) describes a wider design. The code and evaluation notes here describe the implemented scope.

## Contributing

Add a failing case and its expected source and fact, or explain why the assistant should abstain. Run the tests and replay before submitting a change. Report any coverage trade-off on the challenge set.

MIT License.
