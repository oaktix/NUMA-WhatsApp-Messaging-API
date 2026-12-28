# Numa user guide

Numa has a standard HTTPS and JSON API (`/api/v1/*`) and webhooks signed with HMAC-SHA256, so it works with **any programming language**. In these examples, replace `https://your-domain.example` with the address of your own dashboard.

---

## 1. What is Numa?

Instead of building WhatsApp connection management inside every app you own, you link your WhatsApp numbers to **Numa** once (via Linked Devices QR code), issue scoped **API Keys** to your apps, and let Numa handle queuing, retries, encryption, and inbound webhooks.

---

## 2. The 4-Step Quickstart

1. **Link a WhatsApp Number (`/senders`):** Click **Connect New Number**, then open **WhatsApp → Settings → Linked Devices → Link a Device** on your phone and scan the QR code.
2. **Create an API Key (`/api-keys`):** Enter your app name and copy the `numa_live_...` key (shown once).
3. **Send a Message (`POST /api/v1/messages`):** Pass `sender_id`, `to`, `type: "text"`, and `text`.
4. **Receive Replies (`/webhooks`):** Register your server URL to receive signed `message.received` and status events.

---

## 3. Send a Message in Any Language

### cURL
```bash
curl -X POST https://your-domain.example/api/v1/messages \
  -H "Authorization: Bearer numa_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "sender_id": "9f8c2a10-4b3e-4e1a-9a11-112233445566",
    "to": "+12025550123",
    "type": "text",
    "text": "Your payment has been confirmed.",
    "idempotency_key": "PAY-1001"
  }'
```

### TypeScript / Node.js
```ts
const res = await fetch('https://your-domain.example/api/v1/messages', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${process.env.NUMA_API_KEY}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    sender_id: '9f8c2a10-4b3e-4e1a-9a11-112233445566',
    to: '+12025550123',
    type: 'text',
    text: 'Your payment has been confirmed.',
    idempotency_key: 'PAY-1001',
  }),
});
```

### Python
```python
import os, requests

res = requests.post(
    "https://your-domain.example/api/v1/messages",
    headers={"Authorization": f"Bearer {os.environ['NUMA_API_KEY']}"},
    json={
        "sender_id": "9f8c2a10-4b3e-4e1a-9a11-112233445566",
        "to": "+12025550123",
        "type": "text",
        "text": "Your payment has been confirmed.",
        "idempotency_key": "PAY-1001",
    },
    timeout=10,
)
```

### Go
```go
body := []byte(`{"sender_id":"9f8c2a10-4b3e-4e1a-9a11-112233445566","to":"+12025550123","type":"text","text":"Your payment has been confirmed.","idempotency_key":"PAY-1001"}`)
req, _ := http.NewRequest("POST", "https://your-domain.example/api/v1/messages", bytes.NewBuffer(body))
req.Header.Set("Authorization", "Bearer "+os.Getenv("NUMA_API_KEY"))
req.Header.Set("Content-Type", "application/json")
resp, err := http.DefaultClient.Do(req)
```

### PHP
```php
$ch = curl_init("https://your-domain.example/api/v1/messages");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Authorization: Bearer " . getenv("NUMA_API_KEY"),
        "Content-Type: application/json"
    ],
    CURLOPT_POSTFIELDS => json_encode([
        "sender_id" => "9f8c2a10-4b3e-4e1a-9a11-112233445566",
        "to" => "+12025550123",
        "type" => "text",
        "text" => "Your payment has been confirmed.",
        "idempotency_key" => "PAY-1001"
    ]),
]);
$response = curl_exec($ch);
```

### Ruby
```ruby
uri = URI("https://your-domain.example/api/v1/messages")
req = Net::HTTP::Post.new(uri)
req["Authorization"] = "Bearer #{ENV.fetch('NUMA_API_KEY')}"
req["Content-Type"] = "application/json"
req.body = { sender_id: "9f8c2a10-4b3e-4e1a-9a11-112233445566", to: "+12025550123", type: "text", text: "Your payment has been confirmed.", idempotency_key: "PAY-1001" }.to_json
res = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) { |http| http.request(req) }
```

### Java & C# (.NET)
See the interactive **Java** and **C#** tabs directly on `/docs` (`http://localhost:3000/docs`).

---

## 4. Console Tabs Reference

| Tab | Use it to |
| :--- | :--- |
| **Overview** | Monitor total/connected senders, sent/received counts, and worker health |
| **Senders** | Link new WhatsApp numbers via QR code, reconnect, or disconnect numbers |
| **Messages** | Search inbound & outbound logs and inspect full JSON payloads |
| **API Keys** | Generate SHA-256 hashed Bearer keys and revoke compromised keys |
| **Webhooks** | Inspect registered endpoints, delivery attempts, and retry failed deliveries |
| **Event Log** | See messages, webhooks, connections and admin changes in one list, and filter for problems |
| **Settings** | Review retention policies (7d body / 30d metadata) and hosting notes |

---

## 5. All REST API Endpoints & Error Codes

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/messages` | Send a text or media message |
| `GET` | `/api/v1/messages` | List messages your app sent and replies to its numbers. Optional: `limit`, `offset`, `direction` (`inbound` or `outbound`), `sender_id` |
| `GET` | `/api/v1/messages/:id` | Check status and error details of one message |
| `POST` | `/api/v1/messages/:id/reaction` | React with one emoji: `{"emoji": "👍"}` |
| `DELETE` | `/api/v1/messages/:id/reaction` | Remove your reaction |
| `POST` | `/api/v1/media/upload-url` | Upload a file of up to 50 MB (see [section 8](#8-media-voice-notes-status-and-reactions)) |
| `POST` | `/api/v1/media` | Upload a small file (`multipart/form-data`, field `file`) and get a `media_url` |
| `GET` | `/api/v1/media?path=...` | Get a new link to your upload, or to media received by a number your key can use |
| `GET` | `/api/v1/senders` | List senders authorized for your API key |
| `GET` | `/api/v1/senders/:id` | Check live connection status of one sender |
| `GET` | `/api/v1/senders/:id/groups` | List the groups a number is in, with their IDs |
| `PATCH` | `/api/v1/messages/:id` | Edit a text message you sent: `{"text": "..."}` |
| `DELETE` | `/api/v1/messages/:id` | Delete a message you sent, for everyone |
| `GET` | `/api/v1/health` | Public health endpoint |

| Error Code | HTTP | Fix |
| :--- | :--- | :--- |
| `invalid_api_key` | 401 | Check `Authorization: Bearer numa_live_...` header |
| `missing_sender_id` | 400 | Always include `sender_id` in the JSON body |
| `unauthorized_sender` | 403 | Assign `sender_id` to the API key in Console → API Keys |
| `sender_disconnected` | 409 | Reconnect/scan QR in Console → Senders |
| `invalid_recipient` | 400 | Use E.164 format like `+12025550123` |
| `rate_limited` | 429 | Wait for the seconds in the `Retry-After` header |
| `ip_not_allowed` | 403 | Add your server's IP address to the key under API Keys > Limits |

---

## 6. Incoming Messages & Sender Phone Numbers

In `message.received`, `data.from` is the phone number of the person who wrote to you. WhatsApp can hide a number behind a privacy ID (LID); Numa looks up the real number and sends the privacy ID separately in `data.lid`.

```json
{
  "event": "message.received",
  "event_id": "3f0c7c1e-5a52-4a0e-9d0b-112233445566",
  "created_at": "2026-12-25T10:15:00.000Z",
  "data": {
    "message_id": "7a91c4e2-3d11-4f8a-9b22-112233445566",
    "sender_id": "9f8c2a10-4b3e-4e1a-9a11-112233445566",
    "from": "+12025550123",
    "phone_number": "+12025550123",
    "lid": "123456789012345@lid",
    "chat_id": "123456789012345@lid",
    "is_group": false,
    "from_me": false,
    "chat_name": "Ada",
    "participant_name": null,
    "message_type": "text",
    "text": "Thanks, received!"
  }
}
```

| Field | Description |
| :--- | :--- |
| `from` | Phone number of the person who wrote. In groups, this is the author, not the group. `null` if WhatsApp does not reveal it; never an ID |
| `phone_number` | Same value as `from` |
| `lid` | That person's WhatsApp privacy ID, or `null` if unknown |
| `chat_id` | The chat or group. Always present; pass it as `to` in `POST /api/v1/messages` to reply |
| `is_group` | `true` for group messages |
| `sender_id` | Your own connected number's Numa ID. Your own phone number is never put in `from` |

- **Always handle `from: null`.** WhatsApp does not reveal every number, especially in groups.
- **Replying to groups:** use `chat_id`. `from` used to hold the group ID.
- **`message.sent` from your linked phone:** `to` is the recipient.
- **Who receives a webhook:** only apps with an active API key assigned to that number. Assign numbers in Console → API Keys and choose the webhook's app in Console → Webhooks.

### Read replies without a webhook

`GET /api/v1/messages?direction=inbound` lists messages received by the numbers your key can use, newest first. To reply, send the message's `recipient` value back as `to`: for received messages, it holds the chat ID. The person's phone number, when known, is in `content.phoneNumber`.

Messages sent by other apps, from the dashboard or from the linked phone are not listed.

---

## 7. Success Codes & Example Responses

| HTTP Status | Endpoint | Meaning |
| :--- | :--- | :--- |
| `202 Accepted` | `POST /api/v1/messages` | Message validated, saved to PostgreSQL, and queued in PGMQ |
| `200 OK` | `POST /api/v1/messages` | Idempotent retry matched an existing `idempotency_key` (`"duplicate": true`) |
| `200 OK` | `GET /api/v1/*` | Read succeeded (senders, messages, or health check) |
| `201 Created` | `POST /api/admin/*` | Admin resource created (sender, API key, or webhook endpoint) |

Example `202 Accepted` response:
```json
{
  "success": true,
  "message_id": "7a91c4e2-3d11-4f8a-9b22-112233445566",
  "status": "queued"
}
```

---

## 8. Media, Voice Notes, Status and Reactions

### Upload files of up to 50 MB

Some hosts limit the size of requests (about 4.5 MB on Vercel), so larger files go straight to storage:

1. Send `file_name`, `mime_type` and `file_size` (in bytes) as JSON to `POST /api/v1/media/upload-url`.
2. Upload the file using the `upload` object you get back, within an hour:
   - **`provider: "supabase"`:** send the file as the body of a `PUT` request to `url`, with the given `headers`. Then call `GET /api/v1/media?path=...` with `path` to get the `media_url`.
   - **`provider: "cloudinary"`:** send a multipart `POST` to `url` with everything in `fields`, plus the file in a field named `file`. The `secure_url` in the response is the `media_url`.
3. Send the message with that `media_url`.

Your Supabase or Cloudinary plan may have a lower limit.

### Voice notes

Send `"type": "audio"` with `"voice": true`. The file must be Ogg Opus; any other audio is sent as a normal audio file. You can convert a file with `ffmpeg -i input.mp3 -c:a libopus -ac 1 voice.ogg`. If you upload it with `POST /api/v1/media`, also set the form field `voice` to `true`.

### Delivery status

Sent messages move from `sent` to `delivered` to `read`, and never backwards. The `message.delivered` and `message.read` webhooks contain `message_id`, `sender_id`, `to` and `external_message_id`.

- `read` only appears if the recipient has read receipts turned on, and may arrive without `delivered` before it.
- In groups, a message counts as delivered or read once at least one member has received or read it.
- `message.failed` is also sent if WhatsApp rejects a message after it was sent.

### Reactions

Messages from the API include a `reactions` list. When someone reacts, or removes a reaction, subscribed webhooks receive `message.reaction`:

```json
{
  "event": "message.reaction",
  "data": {
    "message_id": "7a91c4e2-3d11-4f8a-9b22-112233445566",
    "sender_id": "9f8c2a10-4b3e-4e1a-9a11-112233445566",
    "emoji": "👍",
    "removed": false,
    "from": "+12025550123",
    "lid": null,
    "name": "Ada",
    "chat_id": "12025550123@s.whatsapp.net",
    "is_group": false
  }
}
```

When a reaction is removed, `emoji` is `null` and `removed` is `true`. Webhooks created before this feature need `message.reaction` turned on under **Webhooks > Change events**.

---

## 9. Replies, Edits, Locations, Contacts and Limits

### Reply to a message

Add `reply_to_message_id` with the Numa ID of the message to quote. You can leave out `to`, because the reply goes to the same chat.

```json
{
  "sender_id": "9f8c2a10-4b3e-4e1a-9a11-112233445566",
  "type": "text",
  "text": "It arrives tomorrow.",
  "reply_to_message_id": "7a91c4e2-3d11-4f8a-9b22-112233445566"
}
```

### Edit or delete a message

You can edit text messages for 15 minutes after sending, and delete any message for 60 hours. These limits come from WhatsApp. Apps can only change messages they sent. Deleting also removes the text stored in Numa, but uploaded media files stay in your storage.

### Send a location or a contact

```json
{ "type": "location", "location": { "latitude": 6.5244, "longitude": 3.3792, "name": "Our shop", "address": "1 Example Street" } }
```

```json
{ "type": "contact", "contact": { "name": "Support", "phone_number": "+12025550188" } }
```

Add `sender_id` and `to` as usual.

When someone sends you a location or a contact, `message.received` has `message_type` set to `location` or `contact`, with the details in `location` or `contact`. If they share several contacts at once, `contacts` lists them all. A contact's `phone_number` can be `null`. In the message list, the same details are inside `content`.

### Link a number with a code

If you cannot scan the QR code, open **Link with a code instead** below it, enter the phone number and type the code into WhatsApp.

### Limit an API key

Under **API Keys > Limits**, you can set:

- **Sends per minute:** counts messages, edits, deletes and reactions. Above the limit, the API answers `429` with a `Retry-After` header.
- **Allowed IP addresses:** single addresses or ranges such as `203.0.113.0/24`. This works on Vercel without setup. On other hosts, set `NUMA_TRUSTED_PROXIES` first.

### Webhook retries

If your server does not answer with a 2xx status, Numa tries again after 30 seconds, 2 minutes, 10 minutes and 1 hour, then marks the delivery as failed. You can retry it by hand under **Webhooks**.
