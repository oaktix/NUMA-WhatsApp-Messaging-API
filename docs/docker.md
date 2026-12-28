# Run Numa with Docker

Docker runs the worker and the dashboard. The database stays in Supabase.

1. Create the database and the first admin, and fill in `apps/worker/.env` and `apps/dashboard/.env.local`.
2. From the main folder, run:

```bash
docker compose --env-file apps/dashboard/.env.local up -d --build
```

3. Open <http://localhost:3000/login>.

Run the same command after changing a setting or updating Numa. Use `docker compose logs -f worker` to see what the worker is doing, and `docker compose down` to stop.

## Open it to the internet

By default, only the same computer can reach the dashboard. To share it, put a reverse proxy with HTTPS, such as Caddy or Nginx, in front of port 3000. The worker does not need to be public.

If you limit API keys to certain IP addresses, also set `NUMA_TRUSTED_PROXIES=1` in `apps/dashboard/.env.local`. It is the number of proxies in front of the dashboard. Without it, Numa cannot tell who is calling and refuses those keys.
