# Account Vault

Kho tài khoản dùng chung cho team, gồm một extension trình duyệt và một backend riêng.

- Lưu tài khoản web (URL, tên đăng nhập, email, mật khẩu). Mật khẩu được mã hóa AES-256-GCM phía server.
- Tự điền khi vào trang có tài khoản đã lưu. Sau khi đăng nhập, extension đề xuất lưu tài khoản mới hoặc cập nhật mật khẩu đã đổi.
- Đăng nhập nhanh: một nút mở cửa sổ ẩn danh mới tại "link màn hình đăng nhập" của tài khoản (mặc định là địa chỉ trang web, sửa được), tự điền và bấm đăng nhập. Cần bật **Cho phép ở chế độ ẩn danh** cho extension trong `chrome://extensions`; chưa bật thì mở cửa sổ thường và báo.
- Ghi lịch sử đăng nhập: ai, tài khoản nào, trang nào, IP, trình duyệt, thời gian.
- Chia sẻ tài khoản cho người dùng hoặc nhóm, chia sẻ được hàng loạt. Có 3 mức quyền: Xem, Sửa, Quản lý (xóa và chia sẻ tiếp).
- Quản lý nhóm và thành viên; mỗi thành viên có mức quyền riêng trong nhóm.
- Admin hệ thống có quyền Quản lý trên mọi tài khoản của mọi người, và quản lý người dùng (tạo, vô hiệu, đặt lại mật khẩu). Không ai tự đăng ký được; user đầu tiên tạo qua extension là admin.

```
extension/  WXT + React + Ant Design (popup, trang quản lý, content script tự điền)
backend/    Node 24 + Fastify + Drizzle ORM + PostgreSQL
demo/       Trang web giả có form đăng nhập để thử tính năng
docs/devops Lộ trình học DevOps: làm theo từng bài
```

## Chạy demo trên máy

Cần cài: Node 24+, pnpm, Docker, Chrome hoặc Edge.

**1. Database**

```bash
# Chỉ chạy lệnh này lần đầu. Từ lần sau dùng: docker start am-pg
docker run -d --name am-pg -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=vault -p 5434:5432 postgres:17-alpine
docker exec am-pg psql -U postgres -c "create database vault_test"   # DB riêng cho pnpm test
```

Cổng 5434 được chọn vì cổng 5432 trên máy này đang được Postgres của dự án khác dùng.

**2. Backend** (cổng 3000)

```bash
cd backend
pnpm install
cp .env.example .env     # sau đó điền JWT_SECRET và VAULT_KEY (lệnh tạo giá trị có ghi trong file)
pnpm db:migrate
pnpm dev
```

**3. Extension**

```bash
cd extension
pnpm install
pnpm build
```

Mở `chrome://extensions`, bật **Developer mode**, bấm **Load unpacked** rồi chọn thư mục `extension/.output/chrome-mv3`.
Cách khác: chạy `pnpm dev`. Lệnh này mở một Chrome riêng đã cài sẵn extension và tự nạp lại khi sửa code.

Chrome giấu icon extension mới sau nút ghép hình (puzzle) trên thanh công cụ: bấm vào đó và **ghim** Account Vault.
Trang quản lý tự mở lần đầu cài; sau này mở bằng nút **Trang quản lý** trong popup, hoặc chuột phải icon → **Tùy chọn**. Tab này có tên "Account Vault", bookmark được.

**4. Trang web demo** (cổng 5500)

```bash
node demo/login-site.mjs
```

## Kịch bản demo

1. **Cài đặt lần đầu:** bấm icon extension, tích **"Lần đầu cài đặt: tạo tài khoản admin"**, nhập email và mật khẩu rồi đăng nhập.
2. **Đề xuất lưu tài khoản:** mở http://localhost:5500, đăng nhập bằng thông tin bất kỳ, ví dụ `bob` / `bob-secret`. Góc phải trang hiện hộp thoại "Lưu tài khoản?". Bấm **Lưu**.
3. **Tự điền:** mở lại http://localhost:5500 và bấm vào ô tên đăng nhập. Một danh sách hiện ra; chọn `bob` thì cả hai ô được điền. Bấm đăng nhập, một lượt đăng nhập được ghi vào lịch sử.
4. **Trang quản lý:** bấm icon bánh răng trong popup.
   - **Người dùng:** tạo user thứ hai.
   - **Nhóm:** tạo nhóm "Kế toán", bấm **Thành viên**, thêm user vừa tạo với quyền **Xem**.
   - **Tài khoản:** tích chọn một hoặc nhiều dòng, bấm **Chia sẻ**, chọn nhóm "Kế toán" với quyền **Sửa**.
   - **Lịch sử đăng nhập:** lọc theo tài khoản, người dùng hoặc khoảng ngày.
5. **Đăng nhập bằng user thứ hai:** đăng xuất rồi đăng nhập lại bằng user vừa tạo. User này thấy tài khoản `bob` với quyền **Xem**. Lý do: quyền qua nhóm bằng MIN(quyền chia sẻ cho nhóm là Sửa, quyền thành viên là Xem), tức là Xem. User này không sửa, xóa hay chia sẻ được.

## Kiểm thử

```bash
cd backend && pnpm typecheck && pnpm test     # gồm test mã hóa và test API phân quyền, chạy trên DB vault_test
cd extension && pnpm typecheck && pnpm build
```

## Lưu ý khi triển khai thật

- **Bắt buộc HTTPS.** Extension gửi token và mật khẩu dạng JSON thường; `http://localhost:3000` chỉ dùng khi phát triển. Đặt API sau reverse proxy có TLS (nginx, Caddy, traefik...).
- Khi đứng sau reverse proxy, đặt `TRUST_PROXY=1` để IP trong lịch sử đăng nhập là IP thật của người dùng. Không có proxy thì để `0`, nếu không client có thể giả IP bằng header `X-Forwarded-For`.
- Đăng nhập sai 10 lần trong 15 phút từ cùng một IP sẽ bị chặn tạm (HTTP 429). Bộ đếm nằm trong bộ nhớ của process, nên chỉ đúng khi chạy một instance API.
- Khi dừng container, server đợi các request đang chạy xong rồi mới thoát (bắt `SIGTERM`).
- Host miễn phí hay ngủ khi rảnh (Render: sau 15 phút). Đặt `KEEPALIVE_URL=https://<domain>/health` để server tự gọi chính nó mỗi 10 phút. Một service chạy 24/7 ≈ 744 giờ/tháng, vừa trong 750 giờ free của Render.

## Giới hạn hiện tại (có chủ đích)

- Mã hóa phía server: ai nắm cả DB lẫn `VAULT_KEY` thì đọc được mật khẩu. Mất `VAULT_KEY` thì mất toàn bộ dữ liệu, nên phải giữ một bản offline.
- Admin thấy toàn bộ mật khẩu, nên tài khoản admin bị lộ là lộ cả kho. Giữ ít admin, mật khẩu admin mạnh.
- Admin nhóm là người được tin cậy: họ tự đặt mức quyền cho thành viên (kể cả chính mình) lên tới mức mà tài khoản đã được chia sẻ cho nhóm.
- Extension chỉ hỏi server khi trang có ô mật khẩu hoặc ô tên đăng nhập được bấm vào, nhưng log server vẫn thấy origin của các trang đăng nhập mà người dùng ghé.
- Tự điền chỉ hoạt động ở frame chính của trang, không điền vào form nằm trong iframe.
- Lịch sử ghi nhận lúc **bấm đăng nhập**, không xác nhận được đăng nhập có thành công hay không.
- Thu hồi quyền không xóa được những gì người đó đã thấy. Hãy đổi mật khẩu sau khi thu hồi.
- Chưa có: mức quyền "chỉ điền, không xem mật khẩu", TOTP/2FA, tạo mật khẩu mạnh, lịch sử thao tác chia sẻ (audit), web quản trị tách khỏi extension.
