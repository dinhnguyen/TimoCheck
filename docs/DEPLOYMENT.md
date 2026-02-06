# Admin Dashboard Deployment Checklist

## Pre-Deployment Code Review ✅

### Security
- ✅ All secrets properly masked in API responses (using maskSecret function)
- ✅ Session tokens use HMAC-SHA256 signing
- ✅ HttpOnly, Secure cookies with SameSite protection
- ✅ Rate limiting (5 attempts per 15 minutes) for login
- ✅ Session expiration (24 hours)
- ✅ Constant-time password comparison

### Code Quality
- ✅ No TypeScript errors (build passes cleanly)
- ✅ console.error properly handled in try-catch blocks
- ✅ Error handling for all API calls
- ✅ Proper imports using `type` keyword for types

### Architecture
- ✅ Cloudflare Workers compatible (no Node.js Buffer usage)
- ✅ Uses Web Crypto API for HMAC signing
- ✅ KV storage with proper key prefixes (txn:, log:)
- ✅ Transactions stored with structured data
- ✅ Activity logs with 7-day TTL

### UI/UX
- ✅ Mobile responsive design (Tailwind CSS)
- ✅ Chart.js for activity visualization
- ✅ Auto-refresh every 30 seconds
- ✅ Real-time system health monitoring
- ✅ Configuration tabs for easy management

## Deployment Steps

### 1. Set Required Secrets

```bash
# Admin authentication (required)
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET

# Cloudflare API (required for in-dashboard config updates)
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_WORKER_NAME
```

#### Generate Strong Session Secret

```bash
# Generate a random 32-character secret
openssl rand -base64 32
# or
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 2. Create Cloudflare API Token

1. Visit: https://dash.cloudflare.com/profile/api-tokens
2. Click "Create Token"
3. Use "Edit Cloudflare Workers" template or create custom with:
   - **Permissions:** Account > Workers Scripts > Edit
   - **Account Resources:** Include your account
4. Copy the token and save it (you won't see it again!)

**Get your Account ID:**
- Found in Cloudflare Dashboard → Workers & Pages → Overview
- Or in the URL when viewing your worker

### 3. Deploy

```bash
# Deploy worker
npx wrangler deploy

# Verify deployment
curl https://your-worker.workers.dev/
```

### 4. Test Production Dashboard

1. Visit: `https://your-worker.workers.dev/admin`
2. Login with ADMIN_PASSWORD
3. Verify all features work:
   - [ ] Metrics display correctly
   - [ ] Chart renders
   - [ ] System health shows status
   - [ ] Configuration can be viewed
   - [ ] Quick actions work
   - [ ] Logout works

### 5. Monitor Logs

```bash
# Watch live logs
npx wrangler tail

# Look for any errors or warnings
```

## Post-Deployment Verification

### Functionality Tests
- [ ] Login/logout flow works
- [ ] Dashboard displays metrics
- [ ] Manual check trigger works
- [ ] Telegram test sends message
- [ ] Configuration updates work (if CF API configured)
- [ ] Session management works correctly
- [ ] Rate limiting prevents brute force

### Security Tests
- [ ] Cannot access /admin without login
- [ ] Session expires after 24 hours
- [ ] Secrets are masked in API responses
- [ ] Rate limiting works (try 6 wrong passwords)

### Performance Tests
- [ ] Dashboard loads in < 2 seconds
- [ ] API responses < 500ms
- [ ] No errors in browser console
- [ ] Auto-refresh works smoothly

## Environment Configuration

### Local Development (.dev.vars)
```bash
# Required for dashboard
ADMIN_PASSWORD="dev-password"
SESSION_SECRET="dev-secret-at-least-32-chars"

# Optional - for testing config updates
CLOUDFLARE_API_TOKEN="your-token"
CLOUDFLARE_ACCOUNT_ID="your-account-id"
CLOUDFLARE_WORKER_NAME="timocheck"

# Existing secrets
HASH_VERIFY_CODE="your-hash"
TELEGRAM_BOT_TOKEN="your-bot-token"
TELEGRAM_CHAT_ID="your-chat-id"
```

### Production (Wrangler Secrets)
All secrets must be set via `npx wrangler secret put <NAME>`

**Never** put secrets in:
- wrangler.toml
- source code
- environment variables in CI/CD (use Wrangler secrets)

## Troubleshooting

### "Unauthorized" error on /admin
- Verify ADMIN_PASSWORD secret is set
- Verify SESSION_SECRET secret is set
- Check browser cookies are enabled

### Configuration updates fail
- Verify CLOUDFLARE_API_TOKEN is set and valid
- Verify CLOUDFLARE_ACCOUNT_ID matches your account
- Verify CLOUDFLARE_WORKER_NAME matches worker name
- Check token permissions (needs Workers Scripts > Edit)

### Session expires too quickly
- SESSION_SECRET must be consistent
- Don't change SESSION_SECRET or all sessions will invalidate

### Rate limiting too aggressive
- Rate limit is 5 attempts per 15 minutes per IP
- Wait 15 minutes or restart worker to reset

## Security Best Practices

1. **Strong Passwords**
   - Use a password manager
   - Minimum 16 characters
   - Mix of letters, numbers, symbols

2. **Session Secret**
   - Generate with `openssl rand -base64 32`
   - Never share or commit
   - Rotate periodically

3. **Cloudflare API Token**
   - Use minimal required permissions
   - Rotate if compromised
   - Monitor API usage

4. **Access Control**
   - Only share admin password with trusted team members
   - Use Cloudflare Access for additional security layer
   - Monitor failed login attempts

## Success Criteria ✅

After deployment, verify:
- ✅ User can log in with password and access dashboard
- ✅ Dashboard displays real-time transaction statistics
- ✅ User can view (and optionally update) Worker secrets
- ✅ Manual actions work (check, test Telegram, reset)
- ✅ System health monitoring shows accurate status
- ✅ Recent transactions list displays correctly
- ✅ Mobile-responsive design works on all devices
- ✅ Session management handles expiration and logout

## Next Steps

After successful deployment:
1. Bookmark the admin dashboard URL
2. Save credentials in password manager
3. Set up monitoring/alerting
4. Document any custom configurations
5. Train team members on dashboard usage

## Support

For issues or questions:
- Check logs: `npx wrangler tail`
- Review testing results: `docs/testing-results.md`
- Check GitHub issues
