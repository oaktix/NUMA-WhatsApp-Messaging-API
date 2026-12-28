# Security

## Report a problem

Please do not open a public issue. On GitHub, go to this repo's **Security** tab and choose **Report a vulnerability**. Include the steps to reproduce it and what an attacker could do. Leave out real keys, phone numbers and messages.

Only the latest version on the `main` branch gets security fixes.

## Keep your server safe

- Turn off public sign-ups in Supabase, and give admin profiles only to people you trust. Admins can read every message.
- Keep `SUPABASE_SECRET_KEY`, `NUMA_ENCRYPTION_KEY` and `NUMA_INTERNAL_SECRET` private.
- Give each app its own API key, limited to the numbers it needs.
- Check the signature on every webhook you receive.
- Leave `NUMA_ALLOW_PRIVATE_URLS` off on public servers.
- If someone may have copied your database and encryption key, remove the device under **Linked devices** in WhatsApp straight away.
