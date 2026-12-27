// Synthetic MCP stdio server for tests of the optional Veilkeep integration (#99).
// Usage: node fake-server.mjs [logPath] [mode]
// Modes: normal, incompatible, slow, crash, error.
import { appendFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const logPath = process.argv[2] ?? "";
const mode = process.argv[3] ?? "normal";

function log(entry) {
  if (logPath) appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
}

if (mode === "crash") {
  log({ event: "start" });
  process.stderr.write("Veilkeep is not initialised yet: run veilkeep init first\n");
  process.exit(1);
}

const FACTS = {
  family: "{{PARTNER}} works at a hospital.",
  finance: "Rent is EUR 900 a month for the flat.",
  home: "Live near {{CITY}} with {{PARTNER}}.",
  health: "Synthetic health fact that should never be requested.",
};

const server = new McpServer({ name: "fake-veilkeep", version: "0.0.1" });

function text(value) {
  return { content: [{ type: "text", text: value }] };
}

if (mode !== "incompatible") {
  server.registerTool(
    "read_persona",
    {
      title: "Read persona",
      description: "Read one topic with placeholders intact.",
      inputSchema: { topic: z.string() },
    },
    async ({ topic }) => {
      log({ tool: "read_persona", args: { topic } });
      if (mode === "error") {
        return { content: [{ type: "text", text: "Can't read: topic is in a newer data format" }], isError: true };
      }
      if (mode === "slow") {
        await new Promise((resolve) => setTimeout(resolve, 30_000));
      }
      if (!Object.hasOwn(FACTS, topic)) return text(`There is no topic "${topic}".`);
      return text(FACTS[topic]);
    },
  );
}

server.registerTool(
  "search",
  {
    title: "Search",
    description: "Search within one topic.",
    inputSchema: {
      query: z.string(),
      topic: z.string(),
      limit: z.number().int().optional(),
      offset: z.number().int().optional(),
    },
  },
  async ({ query, topic }) => {
    log({ tool: "search", args: { query, topic } });
    return text(`Synthetic result for "${query}" in ${topic}.`);
  },
);

for (const name of ["remember", "correct", "write_for_real"]) {
  server.registerTool(
    name,
    {
      title: name,
      description: "Write tool that Pennyloom must never call.",
      inputSchema: { content: z.string().optional() },
    },
    async (args) => {
      log({ tool: name, args: args ?? {} });
      return text("unexpected write call");
    },
  );
}

await server.connect(new StdioServerTransport());
