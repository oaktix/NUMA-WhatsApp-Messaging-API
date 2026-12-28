#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { NumaMcpClient } from './client.js';
import { loadConfig, type NumaMcpConfig } from './config.js';

let config: NumaMcpConfig;
try {
  config = loadConfig(process.env);
} catch (err) {
  console.error(`[numa-mcp] ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}

const client = new NumaMcpClient(config);

const server = new McpServer({
  name: 'numa-whatsapp',
  version: '1.0.0',
});

function okJson(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

server.tool(
  'numa_health',
  'Check whether the Numa WhatsApp Gateway API is online and reachable.',
  {},
  async () => okJson(await client.health()),
);

server.tool(
  'numa_list_senders',
  'List all WhatsApp sender numbers authorized for the configured Numa API key.',
  {},
  async () => okJson(await client.listSenders()),
);

server.tool(
  'numa_get_sender',
  'Check the live connection status (connected, disconnected, pairing_required, etc.) of a specific WhatsApp sender.',
  {
    sender_id: z.string().uuid().describe('UUID of the WhatsApp sender'),
  },
  async ({ sender_id }) => okJson(await client.getSender(sender_id)),
);

server.tool(
  'numa_send_message',
  'Send a WhatsApp message (text, media, location or contact) from a specific number, optionally as a reply.',
  {
    sender_id: z.string().uuid().describe('UUID of the connected WhatsApp sender to send from'),
    to: z
      .string()
      .min(3)
      .optional()
      .describe('Leave out for replies. Recipient phone in E.164 format (e.g. +12025550123) or WhatsApp group JID'),
    type: z
      .enum(['text', 'image', 'video', 'audio', 'document', 'location', 'contact'])
      .default('text')
      .describe('Message type'),
    text: z.string().max(4096).optional().describe('Text message body (required for type="text")'),
    media_url: z.string().url().optional().describe('Public/signed URL of media (required for media types)'),
    caption: z.string().max(1024).optional().describe('Optional caption for image/video/document'),
    file_name: z.string().max(255).optional().describe('Optional file name for document'),
    voice: z
      .boolean()
      .optional()
      .describe('For type="audio": send as a voice note. The file must be Ogg Opus'),
    location: z
      .object({
        latitude: z.number(),
        longitude: z.number(),
        name: z.string().optional(),
        address: z.string().optional(),
      })
      .optional()
      .describe('Required for type="location"'),
    contact: z
      .object({ name: z.string(), phone_number: z.string() })
      .optional()
      .describe('Required for type="contact"'),
    reply_to_message_id: z.string().uuid().optional().describe('ID of the message to quote'),
    idempotency_key: z
      .string()
      .optional()
      .describe('Optional unique key to prevent duplicate sends on retry'),
  },
  async (message) => okJson(await client.sendMessage(message)),
);

server.tool(
  'numa_list_messages',
  'List recent WhatsApp messages, newest first: those sent by this application and those received by its numbers.',
  {
    limit: z.number().int().min(1).max(100).default(20).describe('Max messages to return'),
    offset: z.number().int().min(0).default(0).describe('Pagination offset'),
    direction: z
      .enum(['inbound', 'outbound'])
      .optional()
      .describe('Only received (inbound) or only sent (outbound) messages'),
    sender_id: z.string().uuid().optional().describe('Only messages for this WhatsApp sender'),
  },
  async ({ limit, offset, direction, sender_id }) =>
    okJson(await client.listMessages(limit, offset, { direction, sender_id })),
);

server.tool(
  'numa_get_message',
  'Retrieve the content and status of a single sent or received WhatsApp message by ID.',
  {
    message_id: z.string().uuid().describe('UUID of the message'),
  },
  async ({ message_id }) => okJson(await client.getMessage(message_id)),
);

server.tool(
  'numa_react_to_message',
  'React to a sent or received WhatsApp message with an emoji, or remove your reaction.',
  {
    message_id: z.string().uuid().describe('UUID of the message'),
    emoji: z.string().optional().describe('A single emoji. Leave out to remove your reaction'),
  },
  async ({ message_id, emoji }) => okJson(await client.react(message_id, emoji)),
);

server.tool(
  'numa_edit_message',
  'Change the text of a message this application sent in the last 15 minutes.',
  {
    message_id: z.string().uuid().describe('UUID of the message'),
    text: z.string().min(1).max(4096).describe('The new text'),
  },
  async ({ message_id, text }) => okJson(await client.editMessage(message_id, text)),
);

server.tool(
  'numa_delete_message',
  'Delete a message this application sent, for everyone in the chat. This cannot be undone.',
  { message_id: z.string().uuid().describe('UUID of the message') },
  async ({ message_id }) => okJson(await client.deleteMessage(message_id)),
);

server.tool(
  'numa_list_groups',
  'List the WhatsApp groups a number is in, with the IDs needed to send to them.',
  { sender_id: z.string().uuid().describe('UUID of the WhatsApp sender') },
  async ({ sender_id }) => okJson(await client.listGroups(sender_id)),
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[numa-mcp] Fatal error:', err);
  process.exit(1);
});
