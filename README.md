# nano-pos-landing

Trang giới thiệu NanoPOS: một file `index.html` tĩnh (CSS/JS nằm trong file), không có bước build.

- Thiết kế: `nano-pos-doc/docs/specs/2026-11-16-landing-page-design.md`
- Plan: `nano-pos-doc/docs/plans/2026-11-16-landing-page.md`

## Chạy thử

```bash
bash tests/serve.sh          # http://127.0.0.1:4173
```

## Điền liên hệ, link store và thông tin chính sách

Mọi số điện thoại, Zalo, email, link store, link điều khoản nằm trong `site-config.js` (dùng chung cho `index.html` và `privacy.html`).
Ô nào để trống thì nút tương ứng tự ẩn; nút store hiện "Sắp có trên …" và không bấm được.

`privacy.html` là trang chính sách dữ liệu. Bốn ô `controllerName`, `policyEmail`, `hostingRegion`, `policyEffectiveDate` trong `site-config.js` còn trống thì trang hiện băng "Bản nháp". Điền đủ **và nhờ người có chuyên môn pháp lý rà soát** trước khi công bố. Danh sách dịch vụ bên ngoài ở mục 7 phải sửa cùng lúc khi ứng dụng thêm hoặc bỏ một dịch vụ. Khi trang lên sóng, dùng URL của nó cho dart-define `PRIVACY_URL` của Nano Manager.

## Trang Hướng dẫn (`guide.html`)

Hướng dẫn các luồng cơ bản (bắt đầu, bán ở quầy, sản phẩm và kho, cuối ngày), chỉ tiếng Việt như `privacy.html`. Tên nút/màn trích nguyên văn từ app (2026-12-21): **đổi chữ trên app thì sửa trang này cùng lúc**. Nút "Mở app quầy trên trình duyệt" và "Mở Nano Admin" lấy link từ `posWebUrl`, `webAppUrl` trong `site-config.js`, trống thì ẩn. Ảnh dùng lại `assets/shots/`.

## Chữ hai ngôn ngữ

Phần tử có `data-i18n="khoá"` lấy chữ từ `window.I18N.vi` / `window.I18N.en`. Thêm khoá thì thêm ở **cả hai** từ điển (test `i18n parity` canh).
Thêm `data-i18n-html` khi chữ có thẻ HTML.

## Test

Dùng Playwright đã cài trong `../nano-pos-web` (repo này không có `package.json`):

```bash
bash tests/run.sh
```

`tests/run.sh` tạo symlink `node_modules` (đã gitignore) trỏ sang `nano-pos-web/node_modules`. Đặt `NANO_POS_WEB` nếu repo web nằm chỗ khác.

## Deploy: Cloudflare Workers (static assets), tự động qua GitHub Actions

Cùng khuôn với app quầy trên trình duyệt (`nano_pos_flutter/docs/WEB.md` §5).

- `tools/build_dist.sh` chép **danh sách cho phép** các tệp công khai vào `dist/`: `index.html`, `privacy.html`, `guide.html`, `site-config.js`, `favicon.svg`, `apple-touch-icon.png`, `_headers`, `assets/`. `tools/` (có tài khoản demo) và `tests/` không bao giờ lên mạng. Thêm tệp mới ở gốc repo thì phải thêm vào script, nếu không nó không được deploy.
- Có biến `SITE_URL` thì script đổi `og:image` thành URL tuyệt đối và thêm `og:url` (Zalo/Facebook cần để hiện ảnh xem trước).
- `_headers`: trang và `site-config.js` luôn kiểm lại (`no-cache`), để số điện thoại hay link store mới hiện ngay; ảnh cache 1 giờ.
- `wrangler.jsonc`: Worker `nanopos-landing`, thư mục `dist/`, không có script. `/privacy` tự trả về `privacy.html`.

Workflow `.github/workflows/deploy.yml`:

| Sự kiện | Làm gì |
|---|---|
| PR vào `master` | dựng `dist/` rồi chạy test Playwright **trên `dist/`** (thiếu tệp nào trong danh sách là test ảnh đỏ). Không deploy, không đọc secret |
| Push/merge vào `master` | như trên, `dist/` dựng với `SITE_URL` = biến `LANDING_URL`, rồi **chờ duyệt** |
| Bấm Approve ở environment `landing-production` | `wrangler deploy` đẩy `dist/` lên Worker `nanopos-landing` |
| `workflow_dispatch` trên `master` | chạy lại như push (vd. deploy lại sau khi sửa biến) |

Thử trên máy: `tools/build_dist.sh && SERVE_ROOT=$PWD/dist bash tests/run.sh`.

### Cài đặt một lần

Dùng chung API token và Account ID với app quầy được (token đó có quyền *Workers Scripts · Edit* trên cả tài khoản). Lần deploy đầu `wrangler deploy` tự tạo Worker `nanopos-landing`.

1. **GitHub (repo nano-pos-landing) → Settings → Environments → New** `landing-production`:
   - *Required reviewers*: chủ dự án (đây là nút duyệt deploy).
   - *Deployment branches and tags*: chỉ `master`.
   - Environment secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
2. **Settings → Secrets and variables → Actions → Variables**: `LANDING_URL` = `https://<domain>` (không có `/` cuối). Chưa có domain thì để trống: trang vẫn deploy, chỉ chưa có ảnh xem trước khi chia sẻ link.
3. **Sau lần deploy đầu, gắn domain**: *Workers & Pages* → `nanopos-landing` → *Settings* → *Domains & Routes* → *Add* → **Custom domain** → `<domain>` (và `www.<domain>` nếu muốn). Domain phải dùng DNS của Cloudflare. Trước đó trang chạy ở `https://nanopos-landing.<tên>.workers.dev`.
4. Khi có URL chính thức: điền `LANDING_URL`, và dùng `<LANDING_URL>/privacy.html` cho dart-define `PRIVACY_URL` của Nano Manager.

### Phát hành

Merge PR vào `master` → Actions chạy → **Review deployments → Approve**. Quay lại bản cũ: Worker `nanopos-landing` → *Deployments* → bản trước → *Rollback*.

## Ảnh giao diện (`assets/shots/`)

Ảnh là giao diện thật trên dữ liệu demo của cửa hàng "Hoa Mai" (chăm sóc cá nhân, gia dụng, phụ kiện; tên hàng chung, không dùng nhãn hiệu thật), **chỉ dựng trên Supabase local**:

1. `bash tools/demo/seed.sh`: tạo tài khoản `demo-owner@nanopos.local` / `demo-landing-2026` và shop demo, 75 ngày bán hàng (gọi lại an toàn; `DEMO_RESET=1` để sinh lại đơn). Script từ chối chạy nếu API không phải `http://127.0.0.1:54321`.
2. `bash tools/shots/web.sh`: Nano Admin (chạy `nano-pos-web` ở cổng 3100 với `NEXT_PUBLIC_SUPABASE_*` ép về local, Playwright chụp 1440×900).
3. `python3 tools/shots/manager.py`: Nano Manager, dựng lại test golden của `nano-pos-manager` với hàng của cửa hàng demo; file test chép tạm rồi tự xoá, golden của app không đổi.
4. `bash tools/shots/pos.sh`: app quầy, dựng bằng `flutter test` (không build, không thiết bị); file test chép tạm vào `nano_pos_flutter/test/` rồi tự xoá.
5. `node tools/shots/render.mjs tools/shots/og.html assets/og.png 1200 630`: ảnh chia sẻ.

Mỗi lúc chạy một bước: các bước đều nặng (dev server, Flutter).

**Ảnh xem trước khi chia sẻ:** trong repo `og:image` là đường dẫn tương đối (`assets/og.png`); bản deploy được đổi thành URL tuyệt đối nhờ biến `LANDING_URL` (xem Deploy). Tài khoản demo trong `tools/` chỉ dùng cho Supabase local và không nằm trong `dist/`.
