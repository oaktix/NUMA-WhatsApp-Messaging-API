# NUMA WhatsApp Messaging API

Send and receive WhatsApp messages from your own number through a simple API that you host yourself. Link a number by scanning a QR code. There are no Meta per-message fees or tokens to buy.

If Numa is useful to you, please star the repo. It helps other people find it.

> [!WARNING]
> Numa connects through [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial WhatsApp Web client. It is not affiliated with or approved by WhatsApp or Meta, and using it may break WhatsApp's terms. **Your number could be banned.** Use a number you can afford to lose, message only people who expect to hear from you, and never send spam.

## What you get

- **REST API** for text, images, video, audio, voice notes, documents, locations and contacts
- **Replies, reactions, edits and deletes**
- **Delivery status** that shows when messages are delivered and read
- **Several numbers** on one server, with API keys limited to the numbers you choose
- **Signed webhooks** for replies and message status
- **Dashboard** for linking numbers, chatting, API keys, webhooks and an event log
- **MCP server** so AI assistants can send messages
- **WordPress plugin** with WooCommerce order notifications
- **Limits for each API key**, by sends per minute and IP address
- **Encrypted sessions** stored in your own database

Numa itself is free. You may still pay for hosting, depending on the plans you choose.

## How it works

```mermaid
flowchart LR
  App[Your app, WordPress or MCP] -->|API key| Dash[Dashboard and API<br/>Next.js]
  Dash --> DB[(Supabase<br/>database and queues)]
  DB --> Worker[Worker<br/>Node.js]
  Worker <--> WA[WhatsApp]
  Worker -->|signed webhooks| Hook[Your server]
```

You run three parts: a **Supabase** project, the **worker** that stays connected to WhatsApp, and the **dashboard**, which also serves the API.

## Try the demo

The demo shows the interface with sample data. It needs no accounts and cannot send real messages.

You need [Node.js](https://nodejs.org) 22.2 or newer and [pnpm](https://pnpm.io/installation) 9.

```bash
git clone https://github.com/oaktix/NUMA-WhatsApp-Messaging-API.git
cd NUMA-WhatsApp-Messaging-API
pnpm install
```

Create `apps/dashboard/.env.local` containing:

```ini
NEXT_PUBLIC_NUMA_DEMO_MODE=true
```

Then run `pnpm dev:dashboard`, open <http://localhost:3000/login> and use the login shown on the page.

## Set up the real thing

### 1. Create the database

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run each file in [`supabase/migrations`](supabase/migrations) once, in order of file name:
   1. `20261228000000_initial_schema.sql`
   2. `20261229000000_reactions_and_receipts.sql`
   3. `20261229000001_replies_edits_and_key_limits.sql`
3. In the **Authentication** settings, turn off new user sign-ups.

### 2. Create the first admin

1. In **Authentication > Users**, add a user with your email and a strong password.
2. In **SQL Editor**, run this with your email:

```sql
insert into public.profiles (id, email, role)
select id, email, 'admin' from auth.users where email = 'you@example.com'
on conflict (id) do update set role = 'admin';
```

Accounts without an admin profile cannot use the dashboard.

### 3. Add your settings

Copy the two example files:

```bash
cp apps/dashboard/.env.example apps/dashboard/.env.local
cp apps/worker/.env.example apps/worker/.env
```

Fill in the Supabase URL and keys. Then run this command twice, once for `NUMA_ENCRYPTION_KEY` and once for `NUMA_INTERNAL_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Both values must be **the same in the two files**. Back up the encryption key: if you lose or change it, you must link every number again and recreate your webhooks.

See [all settings](docs/environment-variables.md).

### 4. Run it on your computer

Use two terminals:

```bash
pnpm dev:worker
```

```bash
pnpm dev:dashboard
```

Open <http://localhost:3000/login>, sign in and go to **Senders** to link a number. On your phone, open **WhatsApp > Settings > Linked devices > Link a device** and scan the QR code.

### 5. Put it online

Host the worker on Render and the dashboard on Vercel, or use any hosts that run Node.js. Follow the [deployment guide](docs/deployment.md). To run both on your own server, see [Docker](docs/docker.md).

## Send your first message

Create a key under **API Keys** and choose the numbers it can use. Then:

```bash
curl -X POST https://your-domain.example/api/v1/messages \
  -H "Authorization: Bearer numa_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "sender_id": "YOUR_SENDER_ID",
    "to": "+12025550123",
    "type": "text",
    "text": "Hello from Numa!"
  }'
```

Replace `https://your-domain.example` with your dashboard's address, or `http://localhost:3000` on your computer.

| Method | Path | Use |
| :--- | :--- | :--- |
| `POST` | `/api/v1/messages` | Send a message |
| `GET` | `/api/v1/messages` | List messages your app sent, and replies |
| `GET` | `/api/v1/messages/:id` | Check one message |
| `PATCH` | `/api/v1/messages/:id` | Edit a message you sent |
| `DELETE` | `/api/v1/messages/:id` | Delete a message you sent |
| `POST` | `/api/v1/messages/:id/reaction` | React with an emoji |
| `DELETE` | `/api/v1/messages/:id/reaction` | Remove your reaction |
| `POST` | `/api/v1/media/upload-url` | Upload a file of up to 50 MB |
| `POST` | `/api/v1/media` | Upload a small file |
| `GET` | `/api/v1/media?path=...` | Get a new link to a stored file |
| `GET` | `/api/v1/senders` | List the numbers your key can use |
| `GET` | `/api/v1/senders/:id` | Check one number |
| `GET` | `/api/v1/senders/:id/groups` | List the groups a number is in |
| `GET` | `/api/v1/health` | Check that the API is up |

To receive messages, add a webhook. The [user guide](docs/USER-GUIDE.md) has examples in several languages, webhook details and error codes. Your dashboard serves the same docs at `/docs`, and an interactive API reference at `/docs/api`.

## Connect WordPress

1. Download the plugin from `/docs#wordpress` on your dashboard, or use [`numa-whatsapp.zip`](apps/dashboard/public/downloads/numa-whatsapp.zip).
2. In WordPress, go to **Plugins > Add New > Upload Plugin**, upload it and activate it.
3. In **Settings > Numa WhatsApp**, enter **your own dashboard's URL**, an API key and a sender ID, then save.
4. Click **Test connection**.
5. To receive messages, add the webhook URL shown there to your dashboard, then save its signing secret in the plugin.

## Connect an AI assistant (MCP)

Run `pnpm build` in this repo, then add this to your MCP client's settings:

```json
{
  "mcpServers": {
    "numa-whatsapp": {
      "command": "node",
      "args": ["/full/path/to/NUMA-WhatsApp-Messaging-API/apps/mcp/dist/index.js"],
      "env": {
        "NUMA_BASE_URL": "https://your-domain.example",
        "NUMA_API_KEY": "numa_live_YOUR_KEY"
      }
    }
  }
}
```

Both values are required, and the URL must be your own dashboard. An assistant with this key can send real messages, so give it a key limited to one number.

## Common problems

| Problem | Fix |
| :--- | :--- |
| "This account is not an admin" | Run the SQL in [step 2](#2-create-the-first-admin). |
| No QR code appears | Check that the worker is running, `NUMA_WORKER_URL` is right, and `NUMA_INTERNAL_SECRET` matches in both apps. |
| Messages stay `queued` | The worker is stopped or asleep. |
| Messages arrive late or numbers disconnect | Your worker's host is putting it to sleep. See [keeping the worker awake](docs/deployment.md#keep-the-worker-awake). |
| `unauthorized_sender` | Give the API key access to that number under **API Keys**. |
| Webhook to `localhost` is refused | Private addresses are blocked. For local development only, set `NUMA_ALLOW_PRIVATE_URLS=true` in both apps. |

## Project layout

| Path | What it is |
| :--- | :--- |
| `apps/dashboard` | Dashboard and REST API |
| `apps/worker` | WhatsApp connections, queues and webhooks |
| `apps/mcp` | MCP server |
| `packages/*` | Shared code |
| `integrations/wordpress` | WordPress plugin source |
| `supabase` | Database schema |

## Contributors

Thank you to everyone who has helped build Numa.

<a href="https://github.com/oaktix/NUMA-WhatsApp-Messaging-API/graphs/contributors">See all contributors</a>. For what changed in each version, read the [changelog](CHANGELOG.md).

## Contributing and security

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE) © 2026 Qudus Oyedeji. Dependencies have their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

WhatsApp is a trademark of its owner. It is used here only to describe what Numa works with.
