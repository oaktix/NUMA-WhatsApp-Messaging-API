# Settings

Set these in `apps/dashboard/.env.local` and `apps/worker/.env` on your computer, or in your host's settings when deployed. Never commit real values.

## Dashboard and worker

| Variable | Required | Description |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Yes | Your Supabase project URL. |
| `SUPABASE_SECRET_KEY` | Yes | Supabase secret key. It has full database access, so keep it on the server. The older `SUPABASE_SERVICE_ROLE_KEY` also works. |
| `NUMA_ENCRYPTION_KEY` | Yes | Encrypts WhatsApp sessions and webhook secrets. Use the same value in both apps, and back it up. |
| `NUMA_INTERNAL_SECRET` | Yes | Lets the dashboard control the worker. Use the same value in both apps. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Set all three to store media in Cloudinary instead of Supabase Storage. Cloudinary links are public to anyone who has them. |
| `NUMA_ALLOW_PRIVATE_URLS` | No | Set to `true` to allow webhooks and media on private addresses. For local development only. |

## Dashboard only

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL, used for signing in. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key. The older `NEXT_PUBLIC_SUPABASE_ANON_KEY` also works. |
| `NUMA_WORKER_URL` | Yes | Your worker's URL, for example `http://localhost:3001`. |
| `NEXT_PUBLIC_NUMA_DEMO_MODE` | No | Set to `true` to try the interface with sample data. Ignored once Supabase is configured. |
| `NUMA_TRUSTED_PROXIES` | No | How many reverse proxies are in front of the dashboard, usually `1`. Needed to limit API keys by IP address, except on Vercel. Do not set it if people can reach the dashboard without the proxy. |

Values starting with `NEXT_PUBLIC_` are visible in the browser. Rebuild the dashboard after changing them.

## Worker only

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Port to listen on. Most hosts set this for you. |
| `WORKER_ID` | `numa-primary-worker` | Name used to claim WhatsApp connections. |
| `QUEUE_POLL_MIN_MS` | `1000` | Shortest wait between queue checks. |
| `QUEUE_POLL_MAX_MS` | `10000` | Longest wait between queue checks when idle. |

## MCP server

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NUMA_BASE_URL` | Yes | Your own dashboard's URL. There is no default. |
| `NUMA_API_KEY` | Yes | An API key from your dashboard. |

Set these in your MCP client's settings. The server does not read a `.env` file.
