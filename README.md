# Closer: AI sales agent for WhatsApp and Instagram

One inbox for WhatsApp and Instagram DMs. A Claude-powered agent:

- answers customers using **only your product catalog and business rules**, and can send a product's photo when asked (images the customer sends are shown in the inbox and passed to Claude vision)
- creates **Paystack payment links** (or bank-transfer instructions) that include the matching delivery-zone fee, and Paystack confirms payment automatically (webhook, then a verify call)
- **remembers each customer** (name, birthday, size, delivery area and so on) and uses it in later chats
- **hands off to a human** on complaints, refunds, keywords you choose, or when a team member replies. Optional **review mode** drafts every AI reply for the team to send or discard
- writes a **Money Brief** every morning at 7am about yesterday's sales, conversations and follow-ups, readable in the app (and regenerable on demand)

Stack: React (Vite, Tailwind v4) + Node/Express 5 + MongoDB (Mongoose) + Clerk + DeepSeek (or Anthropic Claude) via the Anthropic Messages API.

```
closer/
  server/   Express API, webhooks, AI agent, cron
  client/   React dashboard
```

## Run locally (no Meta or Paystack needed)

1. MongoDB running locally (or an Atlas URI).
2. Server:
   ```bash
   cd server
   cp .env.example .env      # set DEEPSEEK_API_KEY (or ANTHROPIC_API_KEY); keep DEV_AUTH_USER_ID for now
   npm install
   npm run dev
   ```
   DeepSeek is used automatically when `DEEPSEEK_API_KEY` is set (model `deepseek-flash` by default); set `AI_PROVIDER=anthropic` to force Claude.
3. Client:
   ```bash
   cd client
   cp .env.example .env      # leave VITE_CLERK_PUBLISHABLE_KEY empty for dev mode
   npm install
   npm run dev
   ```
4. Open http://localhost:5173. Create a business, add a few products, and fill in **Settings, then Business rules** (delivery fees, return policy and so on).
5. In the Inbox, open **"Test as a customer"** and send messages such as *"Hi, do you have black sneakers in size 42?"*. The AI replies within about 2 seconds. When it creates a payment link, open it: with no Paystack key you get a test checkout page, and "Simulate successful payment" marks the order paid and sends the customer a confirmation.

## Going live

### Clerk
Create an application and put the keys in `server/.env` (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`) and `client/.env` (`VITE_CLERK_PUBLISHABLE_KEY`). Remove `DEV_AUTH_USER_ID`.

### Meta app (one app serves every business)
1. developers.facebook.com: create a **Business** app, then add **WhatsApp** and **Instagram** (choose "Instagram API with Instagram Login").
2. Webhook callback URL: `https://YOUR_API/webhooks/meta`, verify token = `META_VERIFY_TOKEN`.
   - WhatsApp: subscribe to the `messages` field.
   - Instagram: subscribe to `messages` (and `message_echoes` so replies from the IG app pause the AI).
3. Put the app secret in `META_APP_SECRET` (and the Instagram app secret in `INSTAGRAM_APP_SECRET`). Every webhook is signature-checked.
4. In the dashboard **Settings**, connect each business's channels:
   - WhatsApp: use **Connect WhatsApp** (Meta Embedded Signup) or **Enter IDs & token** to paste the phone number ID, WABA ID, and a **system user / provider** access token with `whatsapp_business_messaging`. The manual route skips Meta's popup and verifies the credentials directly with Graph.
   - Instagram: Instagram account ID and an Instagram-login access token with `instagram_business_basic` and `instagram_business_manage_messages`.
5. Before real customers can use it, Meta **App Review** must approve those permissions, and the business must be verified. Plan for this; it is the slow part.

### Paystack
Save the secret key in Settings (or `PAYSTACK_SECRET_KEY`). Set the Paystack webhook URL to `https://YOUR_API/webhooks/paystack`.

## Platform rules built in

| Rule | How Closer handles it |
|---|---|
| WhatsApp: free-form replies only within 24h of the customer's last message | The AI and the team are blocked after 24h, and the inbox shows why. Re-opening uses an approved template from the composer's Template button. |
| Instagram: automated replies within 24h; humans up to 7 days with the HUMAN_AGENT tag | The AI stops at 24h. Team replies between 24h and 7 days are sent with the tag automatically. |
| Instagram requires a path to a human | Handoff tool, keywords, "Take over" button, and a native-app reply auto-pauses the AI. |
| WhatsApp's 2026 policy bans *general-purpose* chatbots | The agent is scoped to the business's catalog and rules, which is the allowed customer-service/sales use. |
| Payments | The AI never confirms payment itself. Only the Paystack webhook, followed by a server-side verify, marks an order paid. Prices always come from the catalog, and discounts are capped. |

## API overview

All `/api/*` routes need a Clerk session and an `X-Business-Id` header.

- `GET /api/me`, `POST /api/businesses`, `GET|PATCH /api/business`
- `GET /api/conversations`, `GET /api/conversations/:id`, `POST /api/conversations/:id/messages`, `POST /api/conversations/:id/mode` (`ai` | `human` | `closed`), `POST /api/conversations/:id/payment-link` (optional `deliveryZoneId`), `POST /api/conversations/:id/template` (approved WhatsApp template)
- `POST /api/channels/whatsapp/connect` (Embedded Signup code), `POST /api/channels/whatsapp/manual` (phone number ID, WABA ID and access token from a shared Meta app or BSP), `GET /api/channels/whatsapp/templates` (approved templates from Meta)
- `POST /api/messages/:id/approve`, `POST /api/messages/:id/discard` (review mode drafts)
- `GET|PATCH /api/customers/:id`, `GET /api/customers`
- `GET|POST /api/products`, `PATCH|DELETE /api/products/:id`, `GET|POST|PATCH|DELETE /api/delivery-zones`
- `GET /api/orders`, `PATCH /api/orders/:id` (`paid` → `fulfilled`, `pending_payment` → `cancelled`), `POST /api/orders/:id/mark-paid` (bank transfer), `POST /api/orders/:id/follow-up` (send a reminder now)
- `GET /api/events` (Server-Sent Events stream for live dashboard updates; polled fallback stays on)
- `GET /api/stats?days=7|14` (live dashboard totals and daily series, independent of cron)
- `GET /api/briefs`, `POST /api/briefs/generate` (optional `date`), `POST /api/briefs/:id/whatsapp` (send a saved brief to the owner's WhatsApp)
- `POST /api/campaigns/birthday/run` (owner only; sends today's birthday greetings now)
- Webhooks: `GET|POST /webhooks/meta`, `POST /webhooks/paystack`
- Dev only: `POST /api/dev/simulate`, `GET /api/dev/pay/:reference`

## Notes and next steps
- By default the reply queue (debounce plus one reply at a time per conversation) and the live-events bus are in memory, so run **one server instance**. Set `REDIS_URL` to switch both to **BullMQ + Redis** (per-conversation locks for the queue, Redis pub/sub for events) and scale out if needed. If an AI call fails, the conversation is handed to a human with a system note rather than left unanswered.
- The inbox updates live over Server-Sent Events (`GET /api/events`) and keeps polling as a fallback when the stream is unavailable.
- Voice notes are transcribed automatically when `TRANSCRIPTION_API_KEY` (any OpenAI-compatible `/audio/transcriptions` endpoint, default Whisper) is set; the transcript is shown in the inbox and passed to the AI. Without a key, the audio still plays in the inbox.
- Birthday greetings run daily at 09:00 business time (`BIRTHDAY_CRON`) for businesses that switch on `birthdayEnabled` in Settings → AI agent, using an approved WhatsApp template (`birthdayTemplate`, default `birthday_greeting`) once per customer per year. `POST /api/campaigns/birthday/run` triggers it on demand.
- The daily Money Brief is also sent to the owner's WhatsApp when a number and template are set in Settings → General (`briefTemplateName`, default `money_brief`); `POST /api/briefs/:id/whatsapp` sends a saved brief on demand.
- **Prototype mode (sandbox channels):** each business/channel has a `provider` (`live` | `sandbox`), switched in Settings → Channels. In sandbox mode the whole flow works without Meta/TikTok credentials or network calls: sends are recorded with `sandbox:<channel>:<kind>:<id>` external ids, the template picker lists built-in sample templates, and the existing inbox simulator exercises inbound messages. The channel seam lives in `server/src/services/channels/providers.js` (`ChannelProvider` with `sendText`/`sendImage`/`sendTemplate`); adding another provider (BSP, unofficial wrapper, etc.) means implementing that interface without touching the agent or inbox logic.
- **WhatsApp without Embedded Signup:** Settings → Channels → **Enter IDs & token** connects a number using a phone number ID, WhatsApp Business Account ID and an access token from a shared Meta app, a system user, or a provider/BSP that fronts the Cloud API (`POST /api/channels/whatsapp/manual`). The server verifies the token with Graph, subscribes the app to the account's webhooks on a best-effort basis, and stores the token encrypted; it does not register the number, so an existing two-step verification PIN is untouched. Point the shared app's WhatsApp webhook at `PUBLIC_URL/webhooks/meta` and subscribe to `messages`.
- Access tokens are stored in MongoDB with `select: false` and encrypted at rest when `TOKEN_ENCRYPTION_KEY` is set.
- Agent settings that are enforced: max discount, automatic payment links (off = hand off instead), review replies before sending (`requireApproval` drafts each reply for Send/Discard in the inbox), handoff keywords, handoff on upset / asks-for-human / big order (above `handoffOrderOver`, checked server-side), and unpaid-link follow-ups (`followUpsEnabled`, `followUpAfterHours`; one reminder per link while the 24h window is open and the customer hasn't replied, plus a manual "Send reminder" button). Tune the sweep with `FOLLOW_UP_CRON` (default every 15 minutes).
- Approved WhatsApp templates can be sent from the inbox (`GET /api/channels/whatsapp/templates`, shown when the 24h window has closed and from the composer's Template button). Automated follow-ups use free-form messages, so they only go out while the channel window is open; once it has closed, send a template by hand.
- Media: outbound product images need a public `https://` `imageUrl` (Meta fetches the link; TikTok image sending isn't supported yet). Inbound images and voice notes are downloaded when small (≤1.5MB) and stored as data URLs, so they stay visible after Meta's CDN links expire; voice notes are transcribed when a transcription key is configured. The two most recent customer images are sent to Claude vision.
- Ideas: TikTok (Business Messaging API, needs TikTok partner review), bulk product-photo attachments.

## Tests
```bash
cd server && npm test
cd client && npm test
```
Server unit tests cover webhook parsing, signature checks, messaging-window rules, prompt building, history mapping, timezone maths, live events, follow-up eligibility, WhatsApp templates, voice-note transcription, birthday helpers, Money Brief WhatsApp params, the reply queue and the channel provider abstraction (including sandbox mode). Integration tests (`api.integration.test.js`) boot the API against an in-memory MongoDB (downloaded by `mongodb-memory-server` on first run) and exercise auth/business scoping, Meta webhooks + dedupe, the SSE stream, order follow-ups, template routes, Money Brief WhatsApp, birthday greetings and a full sandbox-mode flow with no Meta calls. Client tests (Vitest) cover inbox helpers and the live-update client.

### Model evals
```bash
cd server && npm run eval
```
Runs a handful of scripted selling scenarios (price lookup, stock, discount cap, delivery fee, handoff, product photo) against the configured model and checks the tool calls and replies. Skips with a message when no API key is configured. Set `EVAL_MODEL` to try a different model for one run.
