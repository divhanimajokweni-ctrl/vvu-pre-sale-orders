# VVU WhatsApp Bridge

A WhatsApp message bridge using `whatsapp-web.js` with signed event fan-out to Slack and Linea. Designed to run on Replit with pluggable adapters.

## Features

- **WhatsApp Integration**: Uses unofficial `whatsapp-web.js` library
- **Event Signing**: All events are HMAC-signed for verification
- **Pluggable Adapters**: Slack and Linea adapters included
- **Rate Limiting**: Built-in request rate limiting
- **Allowlist**: Only accepts messages from configured phone numbers
- **Workspace**: Persistent conversation storage

## Quick Start

### 1. Install Dependencies

```bash
cd whatsapp-bridge
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
nano .env
```

Required settings:
- `ALLOWED_SENDERS`: Comma-separated list of phone numbers (without +)
- `PORT`: Server port (default: 3000)

Optional settings:
- `SLACK_WEBHOOK_URL`: Slack webhook URL for notifications
- `LINEA_API_KEY`: Linea API key for anchoring
- `LINEA_API_SECRET`: Linea API secret for signing
- `GATEWAY_TOKEN`: Custom gateway token (auto-generated if not set)

### 3. Run the Bridge

```bash
node server.js
```

The server will start and generate a QR code. Scan it in WhatsApp:
1. Open WhatsApp on your phone
2. Tap the three dots → Linked Devices → Link a Device
3. Scan the QR code displayed in the console

### 4. Configure the Handler

The handler route (`src/app/api/whatsapp/handler/route.ts`) needs the gateway token:

```javascript
const BRIDGE_URL = process.env.WHATSAPP_BRIDGE_URL || 'http://localhost:3000'
```

Get the token:
```bash
curl http://localhost:3000/token
```

Set it in your app's environment:
```bash
export WHATSAPP_BRIDGE_URL=http://localhost:3000
export WHATSAPP_GATEWAY_TOKEN=your_token_here
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/status` | Get WhatsApp connection status (includes QR code) |
| GET | `/token` | Get the gateway token for the handler |
| POST | `/webhook` | Receive events from the handler |
| POST | `/send` | Send a WhatsApp message (requires gateway token) |

### Send Message

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{
    "token": "YOUR_GATEWAY_TOKEN",
    "to": "27123456789",
    "message": "Hello from VVU Bridge"
  }'
```

### Webhook

The handler posts events to the bridge webhook:

```bash
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "token": "YOUR_GATEWAY_TOKEN",
    "event": {
      "type": "whatsapp_message",
      "from": "27123456789",
      "body": "Test message",
      "timestamp": "2024-01-01T00:00:00.000Z"
    }
  }'
```

## Adapters

### Slack

Set `SLACK_WEBHOOK_URL` in `.env`. All WhatsApp messages will be forwarded to Slack.

### Linea

Set `LINEA_API_KEY` and `LINEA_API_SECRET` in `.env`. WhatsApp messages will be anchored on Linea blockchain.

## Security

- **Allowlist**: Only phone numbers in `ALLOWED_SENDERS` can send messages
- **Gateway Token**: All API calls require a valid gateway token
- **Rate Limiting**: Configurable request limits (default: 60/minute)
- **Session Persistence**: WhatsApp sessions are stored locally (not in git)

## File Structure

```
whatsapp-bridge/
├── server.js           # Main server
├── phone.js            # WhatsApp client
├── config.js           # Configuration loader
├── events.js           # Event system with signing
├── workspace.js        # Conversation storage
├── ratelimit.js        # Rate limiting
├── auth.js             # Authentication helpers
├── slack.js            # Slack adapter
├── linea.js            # Linea adapter
├── package.json
├── .env.example
└── test/
    └── bridge.test.js

src/app/api/whatsapp/handler/
└── route.ts            # Next.js handler route
```

## Running on Replit

1. Create a new Replit project
2. Copy the `whatsapp-bridge` directory to the root
3. Set environment variables in Replit Secrets:
   - `ALLOWED_SENDERS`
   - `SLACK_WEBHOOK_URL` (optional)
   - `LINEA_API_KEY` (optional)
   - `LINEA_API_SECRET` (optional)
4. Run: `node server.js`

Note: Replit may have issues with Puppeteer/Chromium. You may need to use a custom Replit configuration.

## Troubleshooting

### QR Code Not Generating

- Ensure Puppeteer is installed: `npm install puppeteer`
- Check for Chromium dependencies on your system

### Authentication Failing

- Delete the session directory and restart
- Ensure you're scanning the QR code before it expires

### Messages Not Received

- Check `ALLOWED_SENDERS` configuration
- Verify the phone number format (no +, just digits)

## License

MIT
