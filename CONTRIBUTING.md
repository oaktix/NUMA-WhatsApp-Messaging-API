# Contributing

Thanks for helping. For anything larger than a small fix, please open an issue first so we can agree on the approach.

1. Fork the repo and create a branch.
2. Run `pnpm install`. You can work on most of the interface in [demo mode](README.md#try-the-demo).
3. Make your change, and add or update tests for behaviour you change.
4. Run the same checks as CI:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm check:private-data
pnpm check:wordpress
```

5. Open a pull request that explains what changed and how you tested it.

Some rules for specific areas:

- **Changelog:** add changes people will notice to `CHANGELOG.md`, under an `## Unreleased` heading at the top.
- **Database:** add a new file in `supabase/migrations`. Do not edit an existing one, because people have already run it.
- **WordPress plugin:** run `pnpm build:wordpress` after editing it, and commit the new zip.
- **Private data:** never commit keys, real phone numbers, message content or deployment URLs. Use `your-domain.example` and numbers such as `+12025550123` in examples.

Features for bulk unsolicited messaging, or for avoiding WhatsApp's limits, will not be accepted.

Contributions are released under the [MIT licence](LICENSE).
