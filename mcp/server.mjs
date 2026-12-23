#!/usr/bin/env node
// Gamedev Board MCP server (stdio). Works on the board as a normal member
// account: publishable key + password login, so every call goes through RLS
// exactly like the website. See README.md.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { withSession } from './src/client.mjs'
import { configProblem, log } from './src/config.mjs'
import { UserError, errorText } from './src/errors.mjs'
import { registerReadTools } from './src/read.mjs'
import { registerWriteTools } from './src/write.mjs'

const server = new McpServer(
  { name: 'gamedev-board', version: '0.1.0' },
  {
    instructions:
      'Gamedev Board (the team Trello). Everything you do shows on the site as the signed-in account (see whoami). ' +
      'Tools accept ids or exact names (case-insensitive). A partial name is never picked: it returns the close matches with ids, and an ambiguous name returns the candidates. ' +
      'Start with list_boards or get_board, then use the ids from the outputs. In outputs, false, zero and empty fields are omitted. ' +
      'Card descriptions accept plain text or Markdown. There is no delete for cards: archive_card instead.',
  },
)

const READ_ONLY = new Set([
  'whoami', 'list_workspaces', 'list_boards', 'get_board', 'get_card', 'search_cards', 'my_tasks',
  'list_notifications', 'list_templates', 'list_members', 'list_areas_and_functions',
])

/** Registers a tool whose handler gets (session, args) and returns JSON-able data. */
function tool(name, description, shape, handler) {
  const readOnly = READ_ONLY.has(name)
  server.registerTool(
    name,
    {
      description,
      inputSchema: shape,
      annotations: { readOnlyHint: readOnly, destructiveHint: name.startsWith('delete_'), openWorldHint: true },
    },
    async (args) => {
      try {
        const out = await withSession((s) => handler(s, args ?? {}))
        return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] }
      } catch (err) {
        if (!(err instanceof UserError)) log(`${name} failed:`, err?.code ?? '', String(err?.message ?? err))
        return { content: [{ type: 'text', text: errorText(err) }], isError: true }
      }
    },
  )
}

registerReadTools(tool)
registerWriteTools(tool)

const problem = configProblem()
if (problem) log(`warning: ${problem}`)

const transport = new StdioServerTransport()
transport.onclose = () => process.exit(0)
process.stdin.on('end', () => process.exit(0))
await server.connect(transport)
log('ready on stdio')
