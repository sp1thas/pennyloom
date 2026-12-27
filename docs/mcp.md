# Context and MCP

`/context` holds the facts the transactions cannot tell: where the household lives, when its tax year starts, what housing costs, its goals and targets, each earner's employment and pay, and a monthly cap per category compared against actuals. You enter these facts yourself; Pennyloom never infers them from transactions or lets a model overwrite them.

## Read-only MCP endpoint

The same data, plus the ledger, is exposed over the [Model Context Protocol](https://modelcontextprotocol.io) at `/api/mcp` (streamable HTTP), so an AI assistant can analyse your finances and recommend changes. The surface is deliberately **read-only**: no tool can write to the ledger, approve a rule or confirm a transfer. Every change still happens in the UI, where you approve it.

- Tools: `get_context`, `list_accounts`, `list_categories`, `query_transactions`, `summarize_spending`, `budget_status`, `get_uncategorised`, `find_duplicates`, `list_rules`, `list_transfers`, `get_transaction`
- Resources: `ledger://context`, `ledger://taxonomy`, `ledger://accounts`
- Prompts: `monthly_review`, `family_budget_check`, `rule_from_merchants`

## Tokens

On the Context page, create one named bearer token per client and revoke any of them individually.

- Tokens are stored only as SHA-256 hashes and shown once.
- Each token shows when it was last used, and the last calls are listed without their arguments.
- Calls are rate limited per token (120 a minute; `PENNYLOOM_MCP_RATE_LIMIT` changes it).

## Connecting a client

```json
{
  "mcp": {
    "pennyloom": {
      "type": "remote",
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer <token from /context>" }
    }
  }
}
```

The exact shape depends on the client; what matters is the URL and the `Authorization` header. Keep in mind that whatever an MCP client reads, its model provider sees. The [threat model](threat-model.md) covers what that means.

## Optional: household facts from Veilkeep

If the owner keeps household facts in [Veilkeep](https://github.com/sp1thas/veilkeep), Pennyloom can read them over MCP stdio instead of asking for the same facts twice. It is **off by default**: while **Settings → Veilkeep → Use Veilkeep** is off, nothing is spawned and prompts do not change.

- **Settings.** Enable the switch, set the command (default `veilkeep`, an absolute path recommended; `uvx` also works), arguments (default `serve`; `veilkeep-mcp` with no arguments is equivalent) and the allowed topics (default `family`, `finance`, `home`). The command runs directly as the server's user, without a shell.
- **Read-only.** Pennyloom only calls `read_persona(topic)` for allow-listed topics and `search(query, topic)` with an allow-listed topic. It never calls `remember`, `correct` or `write_for_real`, never calls `read_persona` without a topic, and never reads a topic outside the list (enforced in code).
- **Placeholders stay placeholders.** Facts are passed to the categoriser and rule-prompt requests verbatim, `{{PARTNER}}` included. Pennyloom never resolves them or writes model output with placeholders anywhere else.
- **In memory only.** Facts are cached for five minutes in the server process, never in `db.sqlite`, config backups or exports, and not exposed through `/api/mcp`. The Context page shows them read-only under **From Veilkeep**, exactly as they reach the model, next to (never merged into) the owner-authored context.
- **Degrades quietly.** A missing binary, a misconfigured Veilkeep that exits at start, an incompatible server without `read_persona`, a crash or a timeout (5 s to connect, 5 s per call) means the AI task runs without Veilkeep facts and Settings shows the last error. A failed launch is retried at most once a minute.

What reaches the model vendor is Pennyloom's request as before, plus the allow-listed facts with placeholders; Veilkeep vault values are never received. See [ai-data-flow.md](ai-data-flow.md).
