# Hosted generate

Status: discussion record, 2026-12-17. Not implemented. Guy has not approved this for implementation. `kilrkrow/flowscript` stays public.

A public repository cannot hide a private folder, so the private side has to be a second repo. That second repo is not this tree moved somewhere else. It is only the part that charges customers and spends the owner's provider key.

Taking this repo private would mean carving almost all of it back out into a new public project: the language, the engine, the editor, the compile worker, and the self-hosted server. The private slice is the smaller one, so this repo remains the public side.

## Where the split is

Public, this repo:

- `src/`: parser, layout, router, renderer, language service, `jsonToFlow`
- CLI, MCP, tests, docs, and the static editor Pages already serves
- `worker/index.ts`: `POST /compile`, graph to SVG, no model and no key
- `server/`: the self-hosted generator, including multi-SOP ingest. One `LLM_API_KEY` in the environment of whoever runs Docker
- `workers/byok`: the bring-your-own-key worker. Its source stays public so a customer can read that it has no database. The deploy has no storage and no copy of the owner's key

Private, a separate repo, and only when billing starts:

- The billing worker, Stripe webhook, and customer balance
- The owner's provider key, as a secret on that worker
- Session cookie for "Flowscript balance"
- No engine code, no editor, no copy of the generator page. It depends on the public package for render, or it returns a graph and the public page renders it

A customer model key is never a field in the private repo. Bring-your-own-key stays on the public worker. Self-hosted Docker stays as it is. Do not create the private repo in phase 1.

```mermaid
flowchart LR
  page[GeneratorPage]
  byok[ByokWorker]
  server[BunServer]
  model[Provider]
  billing[BillingWorker]
  page -->|"header key plus text"| byok
  byok -->|"allowlisted host"| model
  byok -->|"JsonGraph"| page
  page -->|"graph only"| server
  page -->|"session, no model key"| billing
  billing -->|"our provider key"| model
```

## Trust rule

`workers/byok` is its own Worker script. Its Wrangler config has no KV, D1, R2, or secrets, and it does not import `server/llm.ts`, because that file reads `LLM_API_KEY` from the environment. The worker reads `X-Model-Key` for the current request, calls an allowlisted host, and returns the model's JSON. It does not log the request and does not forward provider error bodies. A test fails if the Wrangler file gains a storage binding or a secret. The page holds the key in tab memory only.

Customers who want the key to stay off these machines keep running the Docker server. The public worker is the path for people willing to send a key through a program they can read, one that has no database.

## Phase 1 — bring your own key

New worker, new config next to `wrangler.toml`. The existing compile worker is unchanged.

- `POST /v1/extract` and `POST /v1/locate`. Body is the procedure text plus `provider` (`grok`, `claude`, `openai`) and `model`. The key arrives in `X-Model-Key`.
- Grok and OpenAI use `/chat/completions`. Claude uses Anthropic `POST /v1/messages` with `x-api-key`. The prompt text is copied once from `SYSTEM_PROMPT` and `LOCATE_PROMPT` in `server/llm.ts` so the worker stays free of the env-key client.
- Hosts are fixed: `api.x.ai`, `api.anthropic.com`, `api.openai.com`. No caller-supplied base URL.
- Missing key or an unknown provider returns a short error. Input cap is 40,000 characters. More than 3 procedures on a public extract call is rejected.

Generator page `server/ui/index.html`:

- A provider select and a password field. The field is not written to `localStorage`. Closing the tab drops it.
- Find procedures stays the current heuristic call. It does not send the key. Locate runs only when confidence is under 0.5 and a key is present.
- Generate sends each selected procedure to the BYOK worker, then the page asks the Bun server to render the returned graph. The render request does not include the key. Thumbnails and the editor handoff stay as they are.
- The panel links to the worker source and says the worker has no database.
- With no key, Generate keeps the stub diagrams so the page is still playable.

## How a customer submits a model key

There is no zero-setup Generate button that bills a customer's Claude or Grok account. Those providers do not offer a sign-in that hands this site a token. The push-button path that does exist is: paste an API key once, then Generate. The same tab keeps the key in memory, so the rest of that visit is the button. A new visit asks for the key again, because this plan does not write it to `localStorage`. TypingMind and Cursor feel more push-button because they keep the key on the device. Doing that here would still keep it off our servers. It would also leave the key where a script on this page could read it. That tradeoff is not taken in phase 1.

On the generator, a "Your model" panel has three controls: provider, model, and a password field. The page does not send the field when it loads, when they paste, or when they click Find procedures. The first time it leaves the browser is Generate (or Locate, when the heuristic is unsure). Each of those requests puts the key only in the `X-Model-Key` header. It is not in the JSON body, not in the URL, and not in `localStorage`. The same tab reuses the field for the rest of the batch. A Forget button clears it. Closing the tab clears it.

A Flowscript account is a different login, and only for phase 2. That sign-in proves who is spending a Flowscript balance. It does not collect a model key. The paid path sends a session cookie to the private billing worker and no `X-Model-Key`.

An OAuth button would only appear if a provider later lets this site register an app whose token can call their model and bill the user. The token would live in the same password-field memory and travel in the same header. A refresh token would not be kept, because keeping it is storing a credential. Until a provider offers that, the panel does not pretend to.

## Comps

Checked 2026-12-17.

TypingMind sells a one-time license (Standard $39, Extended $79, Premium listed at $198 and shown discounted) and the customer pastes an OpenAI, Anthropic, or Google key. The license price does not include API costs. Their FAQ says the key is stored locally and is not sent to TypingMind, and they point at an OpenAI staff reply that local storage of a customer's own key is allowed. Sources: https://docs.typingmind.com/quickstart/typingmind-license-plans and https://www.typingmind.com/.

Cursor is the closer match to a hosted proxy. Settings, then Models: paste an OpenAI, Anthropic, Google, Azure, or Bedrock key. Cursor's help says the key is not stored on their servers. Each request still sends the key to their backend so they can build the prompt, and they do not persist it after the request. On individual plans the provider bills the customer and the call does not draw down Cursor's included usage. On team plans Cursor still charges its own token rate on top. Tab completion does not use the customer key. Source: https://cursor.com/help/models-and-usage/api-keys (also published in Chinese at https://cursor.com/cn/help/models-and-usage/api-keys). OpenAI's own help describes the same bring-your-own-key path for local Chat and Agent: https://help.openai.com/en/articles/20001506-using-openai-models-in-cursor.

Both products also sell their own model usage. The paste-a-key path is the one technical buyers already understand. People who have never opened a provider console are the ones a later Flowscript balance is for.

The self-hosted server ignores `X-Model-Key` and keeps using its env key. A public deployment of that server ships with `LLM_API_KEY` unset, so a request that skips the BYOK worker cannot spend the owner's key.

## Phase 2 — balance on the owner's tokens

The private repo contains one worker. It holds the owner's provider key as a secret and the customer balance in D1 or Stripe. It accepts a session cookie and has no route that reads `X-Model-Key`. The public generator's other choice, "Flowscript balance", calls this worker and then uses the same public render path.

- Stripe Checkout buys credits. A webhook adds them. Generate shows the cost first: one credit per procedure, cap 3 per click.
- The provider dashboard keeps a hard monthly cap.
- No project storage in this phase. A later Save may store `.flow` text. That table has no model-key column.
- The public BYOK config is never given the billing secret. The private worker is never deployed from this repo.

## Deploy

Pages still cannot run ingest. Phase 1 is real when the public BYOK worker is deployed and any public Bun server has no `LLM_API_KEY`. The compile worker at `flowscript.foxanddoveconsulting.com/compile` stays free and keyless. The private billing worker does not exist until phase 2.
