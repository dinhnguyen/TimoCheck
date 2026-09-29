# Hướng dẫn Deploy Landing Page lên Cloudflare Pages

## Tổng quan

Landing page được deploy riêng biệt trên **Cloudflare Pages**, hoàn toàn độc lập với Worker. Việc deploy/update landing page **không ảnh hưởng** đến Worker đang chạy.

### URLs

- **Production:** https://timocheck-landing.pages.dev
- **Dashboard:** https://dash.cloudflare.com → Pages → timocheck-landing

---

## Deploy lần đầu tiên

### Bước 1: Tạo project trên Cloudflare Pages

```bash
npx wrangler pages project create timocheck-landing --production-branch=main
```

**Output:**
```
✨ Successfully created the 'timocheck-landing' project.
It will be available at https://timocheck-landing.pages.dev/
```

### Bước 2: Deploy landing page

```bash
npx wrangler pages deploy landing/ --project-name=timocheck-landing --commit-dirty=true
```

**Output:**
```
Uploading... (2/2)
✨ Success! Uploaded 2 files
🌎 Deploying...
✨ Deployment complete! Take a peek over at https://xxx.timocheck-landing.pages.dev
```

✅ **Hoàn tất!** Landing page đã live tại: https://timocheck-landing.pages.dev

---

## Update landing page (các lần sau)

Sau khi đã tạo project, các lần update chỉ cần 1 lệnh:

```bash
npx wrangler pages deploy landing/
```

### Quy trình update thông thường:

1. **Chỉnh sửa file trong thư mục `landing/`**
   - `index.html` - nội dung trang
   - `og_image.png` - hình ảnh preview
   - Thêm file CSS/JS nếu cần

2. **Deploy**
   ```bash
   npx wrangler pages deploy landing/
   ```

3. **Kiểm tra**
   - Mở https://timocheck-landing.pages.dev
   - Hoặc mở preview URL trong output

---

## Cấu trúc thư mục Landing

```
landing/
├── index.html      # Trang chủ
├── og_image.png    # Open Graph image
└── ...             # Các file tĩnh khác (CSS, JS, images)
```

**Lưu ý:**
- Mọi file trong `landing/` sẽ được deploy
- File `index.html` sẽ là trang mặc định khi truy cập root URL
- Hỗ trợ HTML, CSS, JavaScript, hình ảnh, fonts, etc.

---

## Deployment URLs

Mỗi lần deploy tạo ra 2 loại URL:

### 1. Preview URL (tạm thời)
```
https://[hash].timocheck-landing.pages.dev
```
- Mỗi lần deploy có 1 hash khác nhau
- Dùng để xem trước trước khi lên production
- Tồn tại vĩnh viễn cho mục đích rollback

### 2. Production URL (cố định)
```
https://timocheck-landing.pages.dev
```
- URL chính thức, không đổi
- Tự động cập nhật sau mỗi lần deploy
- URL này để share cho người dùng

---

## Quản lý Deployments

### Xem lịch sử deployments

```bash
npx wrangler pages deployments list --project-name=timocheck-landing
```

### Xem thông tin project

```bash
npx wrangler pages project list
```

### Rollback về deployment cũ

Vào Cloudflare Dashboard → Pages → timocheck-landing → Deployments → Chọn deployment cũ → "Rollback to this deployment"

---

## Custom Domain (Tùy chọn)

Nếu muốn dùng domain riêng (ví dụ: `landing.timocheck.com`):

### 1. Thêm domain qua Dashboard

1. Vào https://dash.cloudflare.com
2. Pages → timocheck-landing → Custom domains
3. Click "Set up a custom domain"
4. Nhập domain (ví dụ: `landing.timocheck.com`)
5. Follow hướng dẫn setup DNS

### 2. Hoặc dùng CLI

```bash
npx wrangler pages domain add landing.timocheck.com --project-name=timocheck-landing
```

---

## Environment Variables (Nếu cần)

Landing page hiện tại là static HTML, không cần env vars. Nhưng nếu sau này cần:

```bash
# Production environment
npx wrangler pages secret put SECRET_NAME --project-name=timocheck-landing

# Preview environment
npx wrangler pages secret put SECRET_NAME --env=preview --project-name=timocheck-landing
```

---

## Troubleshooting

### Lỗi "Project not found"

Chạy lệnh tạo project trước:
```bash
npx wrangler pages project create timocheck-landing --production-branch=main
```

### Warning về uncommitted changes

Thêm flag `--commit-dirty=true`:
```bash
npx wrangler pages deploy landing/ --commit-dirty=true
```

### File không cập nhật sau deploy

- **Hard refresh trình duyệt:** Ctrl+F5 (Windows) hoặc Cmd+Shift+R (Mac)
- **Xóa cache:** Cloudflare Pages có CDN cache, đợi vài giây rồi thử lại
- **Kiểm tra preview URL:** Dùng preview URL để chắc chắn deploy đã thành công

### Lỗi 404 khi truy cập

- Đảm bảo có file `index.html` trong thư mục `landing/`
- Kiểm tra tên file có chính xác không (phân biệt hoa/thường)

---

## Monitoring & Analytics

### Xem analytics

1. Vào https://dash.cloudflare.com
2. Pages → timocheck-landing → Analytics
3. Xem traffic, bandwidth, requests

### Xem logs

```bash
npx wrangler pages deployment tail --project-name=timocheck-landing
```

---

## So sánh Pages vs Worker

| Tính năng | Cloudflare Pages | Cloudflare Worker |
|-----------|------------------|-------------------|
| **Mục đích** | Static websites | Serverless functions |
| **File trong dự án** | `landing/` | `src/worker.ts` |
| **Deploy command** | `wrangler pages deploy` | `wrangler deploy` |
| **Config file** | Không cần (hoặc riêng) | `wrangler.toml` |
| **URL** | https://timocheck-landing.pages.dev | https://timocheck.*.workers.dev |
| **Ảnh hưởng lẫn nhau** | ❌ Không | ❌ Không |

---

## Checklist Deploy

- [ ] Kiểm tra nội dung `landing/index.html`
- [ ] Kiểm tra hình ảnh `landing/og_image.png`
- [ ] Chạy `npx wrangler pages deploy landing/`
- [ ] Xác nhận output "✨ Deployment complete!"
- [ ] Mở production URL để kiểm tra
- [ ] Test responsive trên mobile
- [ ] Test Open Graph preview (share link trên social media)

---

## Tips

1. **Tách biệt rõ ràng:** Landing (Pages) và Worker là 2 service riêng, không can thiệp lẫn nhau
2. **Instant rollback:** Mọi deployment đều được lưu, có thể rollback bất cứ lúc nào
3. **Free tier:** Cloudflare Pages miễn phí với unlimited bandwidth
4. **Global CDN:** Landing page được cache trên toàn cầu, load cực nhanh
5. **Commit trước khi deploy:** Tuy không bắt buộc, nhưng nên commit changes để dễ track

---

## Resources

- **Cloudflare Pages Docs:** https://developers.cloudflare.com/pages
- **Wrangler CLI Docs:** https://developers.cloudflare.com/workers/wrangler
- **Dashboard:** https://dash.cloudflare.com

---

*Cập nhật lần cuối: 2026-01-30*
