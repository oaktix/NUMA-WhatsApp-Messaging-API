# Changelog

All notable changes to Numa are listed here. Versions follow [Semantic Versioning](https://semver.org).

## 1.1.0 - 2026-12-28

Before deploying this version, run the two new files in `supabase/migrations`, in order of file name.

### Added

- Delivery status: see when messages are delivered and read
- Reactions: add, change and remove them, and get a webhook when someone reacts
- Replies that quote a specific message
- Editing sent text messages, and deleting sent messages for everyone
- Locations and contacts as message types
- Voice notes, and uploads of up to 50 MB
- Linking a number with a code instead of a QR code
- A list of the groups a number is in, with their IDs
- A sending limit and allowed IP addresses for each API key
- Interactive API reference at `/docs/api`, and an OpenAPI file at `/api/v1/openapi.json`
- Docker setup for the worker and the dashboard
- A choice of which events each webhook receives

### Changed

- New API keys can send 60 times a minute by default. Existing keys keep no limit until you set one.
- Failed webhooks are retried after 30 seconds, 2 minutes, 10 minutes and 1 hour, instead of every 30 seconds

### Fixed

- The number picker on the Messages page now filters the chats
- A sent message is no longer occasionally saved twice
- API keys now show when they were last used

## 1.0.0 - 2026-12-28

### Added

- First open source release, with a REST API, signed webhooks, dashboard, MCP server and WordPress plugin
