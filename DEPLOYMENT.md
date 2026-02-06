# Checklist Triển khai Admin Dashboard

## Kiểm tra Code Trước Khi Deploy ✅

### Bảo mật
- ✅ Tất cả secrets được che dấu đúng cách trong API responses (sử dụng hàm maskSecret)
- ✅ Session tokens sử dụng HMAC-SHA256 signing
- ✅ HttpOnly, Secure cookies với SameSite protection
- ✅ Rate limiting (5 lần thử / 15 phút) cho đăng nhập
- ✅ Session hết hạn sau 24 giờ
- ✅ So sánh mật khẩu theo constant-time

### Chất lượng Code
- ✅ Không có lỗi TypeScript (build thành công)
- ✅ console.error được xử lý đúng trong try-catch blocks
- ✅ Error handling cho tất cả API calls
- ✅ Import đúng cách sử dụng từ khóa `type` cho types

### Kiến trúc
- ✅ Tương thích Cloudflare Workers (không dùng Node.js Buffer)
- ✅ Sử dụng Web Crypto API cho HMAC signing
- ✅ KV storage với key prefixes hợp lý (txn:, log:)
- ✅ Transactions được lưu với dữ liệu có cấu trúc
- ✅ Activity logs có TTL 7 ngày

### UI/UX
- ✅ Thiết kế responsive cho mobile (Tailwind CSS)
- ✅ Chart.js để hiển thị biểu đồ hoạt động
- ✅ Tự động refresh mỗi 30 giây
- ✅ Giám sát tình trạng hệ thống real-time
- ✅ Configuration tabs để quản lý dễ dàng

## Các Bước Triển khai

### 1. Thiết lập Secrets Bắt buộc

```bash
# Xác thực admin (bắt buộc)
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET

# Cloudflare API (bắt buộc để cập nhật config từ dashboard)
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_WORKER_NAME
```

#### Tạo Session Secret Mạnh

```bash
# Tạo secret ngẫu nhiên 32 ký tự
openssl rand -base64 32
# hoặc
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 2. Tạo Cloudflare API Token

1. Truy cập: https://dash.cloudflare.com/profile/api-tokens
2. Click "Create Token"
3. Sử dụng template "Edit Cloudflare Workers" hoặc tạo custom với:
   - **Permissions:** Account > Workers Scripts > Edit
   - **Account Resources:** Include your account
4. Copy token và lưu lại (bạn sẽ không thấy lại nữa!)

**Lấy Account ID:**
- Tìm trong Cloudflare Dashboard → Workers & Pages → Overview
- Hoặc trong URL khi xem worker của bạn

### 3. Deploy

```bash
# Deploy worker
npx wrangler deploy

# Kiểm tra deployment
curl https://your-worker.workers.dev/
```

### 4. Test Dashboard Production

1. Truy cập: `https://your-worker.workers.dev/admin`
2. Đăng nhập với ADMIN_PASSWORD
3. Kiểm tra tất cả tính năng hoạt động:
   - [ ] Metrics hiển thị đúng
   - [ ] Chart render thành công
   - [ ] System health hiển thị trạng thái
   - [ ] Configuration có thể xem được
   - [ ] Quick actions hoạt động
   - [ ] Logout hoạt động

### 5. Giám sát Logs

```bash
# Xem logs trực tiếp
npx wrangler tail

# Tìm các lỗi hoặc cảnh báo
```

## Kiểm tra Sau Deploy

### Kiểm tra Chức năng
- [ ] Luồng login/logout hoạt động
- [ ] Dashboard hiển thị metrics
- [ ] Manual check trigger hoạt động
- [ ] Telegram test gửi tin nhắn
- [ ] Configuration updates hoạt động (nếu đã cấu hình CF API)
- [ ] Session management hoạt động đúng
- [ ] Rate limiting ngăn chặn brute force

### Kiểm tra Bảo mật
- [ ] Không thể truy cập /admin mà không đăng nhập
- [ ] Session hết hạn sau 24 giờ
- [ ] Secrets được che dấu trong API responses
- [ ] Rate limiting hoạt động (thử 6 lần mật khẩu sai)

### Kiểm tra Hiệu năng
- [ ] Dashboard load trong < 2 giây
- [ ] API responses < 500ms
- [ ] Không có lỗi trong browser console
- [ ] Auto-refresh hoạt động mượt mà

## Cấu hình Môi trường

### Local Development (.dev.vars)
```bash
# Bắt buộc cho dashboard
ADMIN_PASSWORD="dev-password"
SESSION_SECRET="dev-secret-at-least-32-chars"

# Tùy chọn - để test config updates
CLOUDFLARE_API_TOKEN="your-token"
CLOUDFLARE_ACCOUNT_ID="your-account-id"
CLOUDFLARE_WORKER_NAME="timocheck"

# Secrets hiện có
HASH_VERIFY_CODE="your-hash"
TELEGRAM_BOT_TOKEN="your-bot-token"
TELEGRAM_CHAT_ID="your-chat-id"
```

### Production (Wrangler Secrets)
Tất cả secrets phải được thiết lập qua `npx wrangler secret put <NAME>`

**Không bao giờ** đặt secrets trong:
- wrangler.toml
- source code
- environment variables trong CI/CD (dùng Wrangler secrets)

## Xử lý Sự cố

### Lỗi "Unauthorized" trên /admin
- Kiểm tra ADMIN_PASSWORD secret đã được set
- Kiểm tra SESSION_SECRET secret đã được set
- Kiểm tra browser cookies đã bật

### Configuration updates thất bại
- Kiểm tra CLOUDFLARE_API_TOKEN đã set và hợp lệ
- Kiểm tra CLOUDFLARE_ACCOUNT_ID khớp với account của bạn
- Kiểm tra CLOUDFLARE_WORKER_NAME khớp với tên worker
- Kiểm tra quyền của token (cần Workers Scripts > Edit)

### Session hết hạn quá nhanh
- SESSION_SECRET phải nhất quán
- Đừng thay đổi SESSION_SECRET hoặc tất cả sessions sẽ bị vô hiệu

### Rate limiting quá nghiêm ngặt
- Rate limit là 5 lần thử / 15 phút mỗi IP
- Đợi 15 phút hoặc restart worker để reset

## Best Practices Bảo mật

1. **Mật khẩu Mạnh**
   - Sử dụng password manager
   - Tối thiểu 16 ký tự
   - Kết hợp chữ cái, số, ký tự đặc biệt

2. **Session Secret**
   - Tạo bằng `openssl rand -base64 32`
   - Không bao giờ chia sẻ hoặc commit
   - Xoay vòng định kỳ

3. **Cloudflare API Token**
   - Sử dụng quyền tối thiểu cần thiết
   - Xoay vòng nếu bị lộ
   - Giám sát việc sử dụng API

4. **Kiểm soát Truy cập**
   - Chỉ chia sẻ admin password với thành viên đáng tin cậy
   - Sử dụng Cloudflare Access để tăng cường bảo mật
   - Giám sát các lần đăng nhập thất bại

## Tiêu chí Thành công ✅

Sau khi deploy, kiểm tra:
- ✅ User có thể đăng nhập bằng password và truy cập dashboard
- ✅ Dashboard hiển thị thống kê giao dịch real-time
- ✅ User có thể xem (và tùy chọn cập nhật) Worker secrets
- ✅ Manual actions hoạt động (check, test Telegram, reset)
- ✅ System health monitoring hiển thị trạng thái chính xác
- ✅ Recent transactions list hiển thị đúng
- ✅ Mobile-responsive design hoạt động trên tất cả thiết bị
- ✅ Session management xử lý expiration và logout

## Bước Tiếp theo

Sau khi deploy thành công:
1. Bookmark URL admin dashboard
2. Lưu credentials vào password manager
3. Thiết lập monitoring/alerting
4. Ghi chép các cấu hình tùy chỉnh
5. Đào tạo thành viên nhóm cách sử dụng dashboard

## Hỗ trợ

Khi gặp vấn đề hoặc có câu hỏi:
- Kiểm tra logs: `npx wrangler tail`
- Xem kết quả testing: `docs/testing-results.md`
- Kiểm tra GitHub issues
