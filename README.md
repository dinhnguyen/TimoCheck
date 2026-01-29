# TimoCheck - Timo Transaction Monitor

Monitor Timo "Hũ" (piggy bank) transactions and get Telegram notifications when new transactions occur.

## Features

- Automatic transaction monitoring via cron jobs
- **Monitors last 3 days**: "Hôm nay", "Hôm qua", "Ngày hôm trước"
- Telegram notifications for new transactions
- Deduplication using Cloudflare KV storage
- Manual trigger and state management APIs
- Development mode with local testing

## Setup

### Prerequisites

- Node.js 18+
- Cloudflare account with Workers & KV
- Telegram bot (optional, for notifications)

### Installation

```bash
npm install
```

### Environment Configuration

#### Development (.dev.vars)

Create `.dev.vars` file:

```bash
# Timo account hash verify code
HASH_VERIFY_CODE="your-hash-verify-code"

# Telegram bot token
TELEGRAM_BOT_TOKEN="your-bot-token"

# Telegram chat ID
TELEGRAM_CHAT_ID="your-chat-id"
```

To get `HASH_VERIFY_CODE`:
1. Open Timo app or share.timo.vn
2. Open DevTools (F12) -> Network tab
3. Find the API request to `moneypots/public/txn`
4. Copy the `hashVerifyCode` value from request body

#### Production (wrangler.toml & secrets)

For production, use `wrangler.toml` for config and `wrangler secrets` for sensitive data:

```bash
# Set secrets
npx wrangler secrets put TELEGRAM_BOT_TOKEN
npx wrangler secrets put TELEGRAM_CHAT_ID

# Update wrangler.toml with HASH_VERIFY_CODE
```

## Development

```bash
# Start local dev server
npx wrangler dev

# Test endpoints
curl http://localhost:8787/              # Health check
curl -X POST http://localhost:8787/check # Trigger check manually
curl http://localhost:8787/state         # View seen transactions
curl -X POST http://localhost:8787/reset # Reset state
```

## Deployment

```bash
# Deploy to production
npx wrangler deploy

# Update triggers only (after config change)
npx wrangler triggers deploy
```

## Configuration

### wrangler.toml

```toml
name = "timocheck"
main = "src/worker.ts"
compatibility_date = "2026-01-29"

[triggers]
crons = ["*/1 * * * *"]  # Check every 1 minute

[[kv_namespaces]]
binding = "KV_STATE"
id = "your-kv-namespace-id"

[vars]
HASH_VERIFY_CODE = ""  # Your Timo hash verify code
```

### Cron Schedule

| Expression | Description |
|------------|-------------|
| `*/1 * * * *` | Every minute |
| `*/5 * * * *` | Every 5 minutes |
| `0 * * * *` | Every hour |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Health check |
| POST | `/check` | Manual trigger check |
| GET | `/state` | View current state |
| POST | `/reset` | Reset seen transactions |

## Transaction Monitoring

The worker monitors transactions from the last 3 days:

- **Hôm nay** - Today's transactions
- **Hôm qua** - Yesterday's transactions
- **Ngày hôm trước** - Day before yesterday

Transactions are tracked using a deduplication system stored in KV. Each unique transaction (identified by description + amount) is only notified once.

### CLI Output Example

```
[Timo] Available groups:
  - Hôm nay: 3 transactions [MONITORED]
  - Hôm qua: 5 transactions [MONITORED]
  - Ngày hôm trước: 2 transactions [MONITORED]
[Check] Total: 10, New: 0
[Telegram] Sent 0 notification(s)
```

## Telegram Notification Format

```
📥 PotName - Giao dịch mới

💰 Số tiền: +16.000 VND
📋 Tiêu đề: Từ NGUYEN NGOC DINH
📝 Mô tả: Nguyen Ngoc Dinh chuyen tien QR
```

## Project Structure

```
timocheck/
├── src/
│   └── worker.ts      # Main worker code
├── wrangler.toml      # Cloudflare Workers config
├── .dev.vars          # Dev environment variables
├── tsconfig.json      # TypeScript config
└── package.json
```

## License

MIT
