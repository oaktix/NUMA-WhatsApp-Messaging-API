# Deploy Numa

First create the database and admin account by following steps 1 to 3 in the [README](../README.md#set-up-the-real-thing). Then fork the repo to your own GitHub account, so your hosts can deploy from it.

## 1. Deploy the worker to Render

1. In Render, create a new **Blueprint** and choose your fork. Render reads [`render.yaml`](../render.yaml).
2. Enter the values it asks for: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `NUMA_ENCRYPTION_KEY` and `NUMA_INTERNAL_SECRET`. The Cloudinary values are optional.
3. When it finishes, open `/healthz` on the worker's URL. It should show `{"status":"ok"}`.

Run only one worker at a time. Two workers with the same `WORKER_ID` would compete for the same WhatsApp connections.

### Keep the worker awake

The worker must stay running to receive messages. `render.yaml` uses Render's free plan, which sleeps when it gets no traffic. Either:

- choose an always-on plan (recommended for real use), or
- set up an uptime monitor that calls your worker's `/healthz` URL every 5 minutes.

## 2. Deploy the dashboard to Vercel

1. Import your fork into Vercel.
2. Set **Root Directory** to `apps/dashboard`.
3. Add these environment variables:

| Variable | Value |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your publishable key |
| `SUPABASE_SECRET_KEY` | Your secret key |
| `NUMA_ENCRYPTION_KEY` | Same value as the worker |
| `NUMA_INTERNAL_SECRET` | Same value as the worker |
| `NUMA_WORKER_URL` | Your worker's URL from Render |

4. Deploy, then sign in at `/login`.

Do not set `NEXT_PUBLIC_NUMA_DEMO_MODE` or `NUMA_ALLOW_PRIVATE_URLS` on a public server.

## 3. Delete old data automatically

Numa keeps messages until you schedule the clean-up. Each run removes message text after 7 days, message records after 30 days and webhook history after 14 days.

To run it every day at 03:00 UTC, enable the `pg_cron` extension in Supabase and run:

```sql
select cron.schedule('numa-retention', '0 3 * * *', 'select public.run_retention_cleanup()');
```

This does not delete uploaded media files.

## Update Numa

Back up your database, pull the new code into your fork, and run any new files in `supabase/migrations` in order. Then redeploy the worker and the dashboard.
