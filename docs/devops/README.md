# Lộ trình DevOps: học bằng cách làm trên chính dự án này

**Cách học:** mỗi bài có mục tiêu, kiến thức cần nắm, việc cần làm, tiêu chí hoàn thành, gợi ý và đáp án tham khảo (ẩn). Hãy **tự làm trước**, chỉ mở đáp án khi bí. Làm xong bài nào thì nhờ Claude review (ví dụ: "review bài 2 DevOps"), rồi mới sang bài sau.

**Đích đến:** push code lên GitHub thì CI tự chạy test, sau đó tự deploy; DB được sao lưu hằng đêm vào một repo GitHub private; extension được đóng gói tự động mỗi khi gắn tag phiên bản.

```
 git push ──► GitHub Actions: typecheck + test ──► build image ──► deploy server
                                                                  │
 cron hằng đêm ──► pg_dump ──► mã hóa age ──► commit repo backup ◄┘
 git tag v1.2.0 ──► build extension .zip ──► GitHub Release
```

| Bài | Chủ đề | Kỹ năng |
|---|---|---|
| 1 | Git và GitHub | commit, branch, .gitignore, secret không được lọt vào git |
| 2 | Docker hóa backend | image, layer cache, Dockerfile, biến môi trường |
| 3 | Docker Compose | nhiều service, network, volume, healthcheck, depends_on |
| 4 | CI với GitHub Actions | workflow, job, service container, cache |
| 5 | Deploy | VM, SSH, firewall, DNS, HTTPS (Caddy); hoặc Vercel + Neon |
| 6 | CD: deploy tự động | registry (GHCR), secrets, deploy qua SSH |
| 7 | Sao lưu lên GitHub | cron workflow, pg_dump, mã hóa age, **thử khôi phục** |
| 8 | Phát hành extension | tag, release, artifact |
| 9 | Vận hành | log, giám sát uptime, xoay vòng secret |

---

## Bài 1: Git và GitHub

**Mục tiêu:** đưa code lên một repo GitHub **private** mà không làm lộ bí mật.

**Kiến thức cần nắm:** `git init/add/commit/push`, `.gitignore`, nhánh `main`, branch protection.

**Việc cần làm**
1. Chạy `git init` ở thư mục gốc `account-management/`. Xem lại các file `.gitignore` trong `backend/` và `extension/`.
2. Trước khi commit, chạy `git status` và kiểm tra **không có `backend/.env`** trong danh sách.
3. Tạo repo private trên GitHub, commit lần đầu, rồi push.
4. Bật branch protection cho `main`: bắt buộc qua Pull Request. Phần "phải pass CI" sẽ thêm ở bài 4.

**Tiêu chí hoàn thành:** chạy `git log --all -- backend/.env` không ra kết quả nào.

<details><summary>Gợi ý: nếu lỡ commit file .env</summary>

Xóa file khỏi git thôi **chưa đủ**, vì nó vẫn còn trong lịch sử. Phải coi như secret đã lộ: tạo `JWT_SECRET` mới.
Riêng `VAULT_KEY` thì **không đổi bừa được**. Dữ liệu cũ được mã hóa bằng khóa này, nên đổi khóa cần một script mã hóa lại. Khi đó hãy hỏi Claude.
</details>

---

## Bài 2: Docker hóa backend

**Mục tiêu:** đóng gói backend thành một image chạy được ở bất kỳ đâu.

**Kiến thức cần nắm:**
- Image và container khác nhau thế nào.
- Mỗi lệnh trong Dockerfile tạo một layer, và layer được cache. Vì vậy thứ tự `COPY` ảnh hưởng tốc độ build.
- `.dockerignore`.
- Tại sao không đưa `.env` vào image.

**Việc cần làm**
1. Viết `backend/Dockerfile` dựa trên image `node:24-alpine`. Chỉ cài dependency production. Lệnh chạy là `node src/index.ts`; backend không có bước build vì Node 24 chạy TypeScript trực tiếp.
2. Viết `backend/.dockerignore`.
3. Build: `docker build -t vault-api .`
4. Chạy thử và truyền biến môi trường từ bên ngoài:
   `docker run --rm -p 3001:3000 --env-file .env -e DATABASE_URL=postgres://postgres:dev@host.docker.internal:5434/vault vault-api`
5. Gọi `curl localhost:3001/health`, kết quả phải là `{"ok":true}`.

**Tiêu chí hoàn thành:** sửa một file trong `src/` rồi build lại, bước `pnpm install` phải dùng cache (hiện `CACHED`).

**Câu hỏi tự kiểm tra:**
- Tại sao phải `COPY package.json pnpm-lock.yaml` trước rồi mới `COPY src`?
- `USER node` để làm gì?

<details><summary>Đáp án tham khảo (đã build và chạy thử)</summary>

```dockerfile
FROM node:24-alpine
WORKDIR /app
RUN npm install -g pnpm@11
# Copy only the manifest first: this layer stays cached until dependencies change.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY src ./src
COPY drizzle ./drizzle
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "src/index.ts"]
```

`.dockerignore`:
```
node_modules
.env*
```
</details>

---

## Bài 3: Docker Compose

**Mục tiêu:** một lệnh `docker compose up` dựng được cả Postgres, bước migration và API.

**Kiến thức cần nắm:**
- Mỗi service có một hostname; trong compose, API gọi DB qua địa chỉ `db:5432`, không phải `localhost`.
- Volume giữ dữ liệu khi container bị xóa.
- `healthcheck` và `depends_on.condition`: `service_healthy`, `service_completed_successfully`.
- Biến lấy từ file `.env` nằm cạnh `compose.yaml`.

**Việc cần làm**
1. Viết `compose.yaml` ở thư mục gốc, gồm 3 service:
   - `db`: Postgres 17, dữ liệu lưu vào volume.
   - `migrate`: chạy `node src/db/migrate.ts` một lần rồi thoát.
   - `api`: chỉ khởi động sau khi `migrate` chạy thành công.
2. Không viết secret thẳng vào file compose. Đọc từ `.env` ở thư mục gốc (file này phải nằm trong `.gitignore`).
3. Chạy `docker compose up -d --build`, sau đó gọi `curl localhost:3001/health`.
4. Chạy `docker compose down` rồi `up` lại: dữ liệu vẫn còn. Chạy `down -v` thì dữ liệu mất. Hãy hiểu vì sao.

**Tiêu chí hoàn thành:** đổi `extension` sang dùng server `http://localhost:3001` và demo chạy bình thường.

<details><summary>Đáp án tham khảo (đã chạy thử)</summary>

```yaml
services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: vault
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 10

  migrate:
    build: ./backend
    command: ["node", "src/db/migrate.ts"]
    environment:
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/vault
    depends_on:
      db: { condition: service_healthy }

  api:
    build: ./backend
    environment:
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/vault
      JWT_SECRET: ${JWT_SECRET}
      VAULT_KEY: ${VAULT_KEY}
    ports:
      - "3001:3000"
    depends_on:
      migrate: { condition: service_completed_successfully }
    restart: unless-stopped

volumes:
  pgdata:
```

`.env` ở thư mục gốc (không commit):
```
POSTGRES_PASSWORD=...   # openssl rand -hex 16
JWT_SECRET=...          # openssl rand -base64 48
VAULT_KEY=...           # openssl rand -base64 32
```
</details>

---

## Bài 4: CI với GitHub Actions

**Mục tiêu:** mỗi lần push hoặc mở PR, GitHub tự chạy typecheck và test của backend, typecheck và build của extension. Có lỗi thì không merge được.

**Kiến thức cần nắm:**
- Workflow, job và step; `runs-on`.
- `services:` để có Postgres trong lúc chạy test.
- Cache pnpm.
- `defaults.run.working-directory`.

**Việc cần làm**
1. Tạo `.github/workflows/ci.yml` với 2 job chạy song song: `backend` và `extension`.
2. Job `backend` cần một Postgres làm service. Đặt `DATABASE_URL`, `JWT_SECRET`, `VAULT_KEY` ở dạng giá trị giả chỉ dùng cho CI.
   - Biến môi trường do CI đặt sẽ **thắng** giá trị trong file `.env.test`, vì `node --env-file` không ghi đè biến đã có sẵn.
3. Job `extension`: chạy `pnpm install`, `pnpm typecheck`, `pnpm build`, rồi upload thư mục `.output/chrome-mv3` làm artifact.
4. Vào branch protection, bật "Require status checks" cho 2 job này.

**Tiêu chí hoàn thành:**
- Cố tình làm hỏng một test rồi mở PR: PR bị chặn.
- Sửa lại: PR chuyển xanh.

<details><summary>Đáp án tham khảo (bản khung, hãy tự hoàn thiện job extension)</summary>

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  backend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_PASSWORD: dev
          POSTGRES_DB: vault_test
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s
          --health-retries 10
    env:
      DATABASE_URL: postgres://postgres:dev@localhost:5432/vault_test
      JWT_SECRET: ci-only-secret-that-is-at-least-32-chars
      VAULT_KEY: AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 11
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
          cache-dependency-path: backend/pnpm-lock.yaml
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck
      - run: pnpm test

  extension:
    runs-on: ubuntu-latest
    # TODO: tự viết: checkout, pnpm, node, install, typecheck, build, actions/upload-artifact
```
</details>

---

## Bài 5: Deploy lên server

Chọn **một** trong hai phương án.

### Phương án A: Oracle Cloud Free VM + Docker Compose + Caddy (khuyến nghị cho việc học)

Học được nhiều nhất: Linux, SSH, firewall, DNS, HTTPS.

1. Tạo VM ARM (Ubuntu) theo gói Always Free. Đăng nhập bằng **SSH key**, tắt đăng nhập bằng mật khẩu.
2. Mở cổng 80 và 443 ở **cả hai nơi**: Security List của Oracle và firewall trong VM (`iptables`/`ufw`). Đây là chỗ hay bị kẹt nhất.
3. Cài Docker, copy `compose.yaml` lên VM, tạo `.env` trên VM. Không bao giờ commit file `.env` này.
4. Trỏ domain hoặc subdomain (bản ghi A) về IP của VM. DuckDNS là lựa chọn miễn phí.
5. Thêm service `caddy` vào compose. Caddy tự xin chứng chỉ HTTPS từ Let's Encrypt.
6. **Bỏ** dòng `ports: 3001:3000` của service `api`. Chỉ Caddy được mở ra Internet.

<details><summary>Gợi ý Caddyfile</summary>

```
vault.example.com {
    reverse_proxy api:3000
}
```
Service caddy cần: image `caddy:2`, ports `80:80` và `443:443`, mount `./Caddyfile:/etc/caddy/Caddyfile`, và một volume cho `/data` (nơi lưu chứng chỉ, mất là phải xin lại).
</details>

### Phương án B: Vercel + Neon

- Lưu ý: gói Hobby của Vercel **chỉ cho mục đích phi thương mại**.
- Cần thêm một entry serverless cho Fastify. Phần này là code, **hãy nhờ Claude viết**, rồi bạn tự lo cấu hình Vercel, biến môi trường và Neon.
- Migration không chạy lúc khởi động được, nên phải chạy `pnpm db:migrate` từ GitHub Actions trước khi deploy.

**Tiêu chí hoàn thành:**
- Extension đăng nhập được vào `https://<domain-của-bạn>`.
- `curl -I http://<domain>` tự chuyển hướng sang https.

---

## Bài 6: CD, tự động deploy khi merge vào main

**Mục tiêu:** merge PR thì khoảng 3 phút sau server chạy bản mới, không phải SSH vào làm tay.

**Việc cần làm (phương án A)**
1. Workflow `deploy.yml` chạy khi `push` lên `main` và **sau khi CI pass**. Tìm hiểu `workflow_run` hoặc `needs`.
2. Build image và push lên **GHCR** (`ghcr.io/<user>/vault-api:<git-sha>` và `:latest`). Đăng nhập GHCR bằng `GITHUB_TOKEN` với `permissions: packages: write`.
3. SSH vào VM và chạy `docker compose pull && docker compose up -d`. Lưu SSH key vào GitHub **Secrets**.
4. Trong compose trên VM, đổi `build:` thành `image: ghcr.io/...`.

**Tiêu chí hoàn thành:** sửa nội dung trả về của `/health`, merge PR, rồi thấy server trả kết quả mới.

**Câu hỏi:** bản mới bị lỗi thì quay lại bản trước thế nào? Gợi ý: dùng tag `<git-sha>`, đừng chỉ dựa vào `latest`.

---

## Bài 7: Sao lưu DB lên GitHub

**Mục tiêu:** mỗi đêm có một bản backup đã **mã hóa** nằm trong một repo private riêng, và bạn đã **thử khôi phục thành công** ít nhất một lần.

**Kiến thức cần nắm:**
- Workflow chạy theo lịch (`schedule: cron`, giờ tính theo **UTC**).
- `pg_dump` và `psql`/`pg_restore`.
- Mã hóa bất đối xứng bằng `age`: public key nằm trong workflow, **private key giữ offline**.
- Personal Access Token (fine-grained) để push sang repo khác.

**Việc cần làm**
1. Tạo repo private `vault-backups`.
2. Chạy `age-keygen -o backup.key` trên máy bạn. Public key (`age1...`) lưu vào GitHub Variables. File `backup.key` cất offline cùng với `VAULT_KEY`.
3. Workflow `backup.yml` chạy lúc 02:00 giờ Việt Nam (19:00 UTC), các bước:
   `pg_dump` → `gzip` → `age -r <public key>` → commit file `vault-YYYY-MM-DD.sql.gz.age` vào repo backup.
4. **Diễn tập khôi phục:** tải một file backup về, giải mã, nạp vào một Postgres trống rồi chạy backend trên đó. Đăng nhập được và thấy dữ liệu thì mới tính là xong.

**Lưu ý**
- Dùng `shell: bash` để bật `pipefail`. Nếu thiếu, `pg_dump` lỗi mà workflow vẫn báo xanh.
- `pg_dump` phải cùng phiên bản hoặc mới hơn server. Cách dễ nhất là chạy qua image `postgres:17-alpine`.
- Phương án A (Postgres trên VM, không mở ra Internet): GitHub runner không kết nối vào được DB. Hãy chạy `pg_dump` **trên VM** qua SSH, hoặc dùng cron ngay trên VM rồi push từ đó.
- Backup **phải** đi kèm `VAULT_KEY`. Có DB mà mất `VAULT_KEY` thì vẫn không đọc được mật khẩu.

<details><summary>Gợi ý lệnh chính</summary>

```bash
set -euo pipefail
docker run --rm postgres:17-alpine pg_dump --no-owner "$DATABASE_URL" \
  | gzip | age -r "$AGE_PUBLIC_KEY" > "vault-$(date -u +%F).sql.gz.age"

# Restore
age -d -i backup.key vault-2026-10-23.sql.gz.age | gunzip | psql "$RESTORE_DATABASE_URL"
```
</details>

---

## Bài 8: Phát hành extension

1. Workflow `release.yml` chạy khi push một tag `v*`. Các bước: `pnpm zip` trong `extension/`, rồi tạo GitHub Release đính kèm file zip.
2. Version của extension lấy từ `extension/package.json`. Phải tăng version trước khi gắn tag.
3. Cài cho team: tải file zip về, giải nén, rồi Load unpacked. Sau này có thể cài bắt buộc qua Group Policy (`ExtensionInstallForcelist`) hoặc đưa lên Chrome Web Store ở chế độ unlisted.

**Tiêu chí hoàn thành:** chạy `git tag v0.1.0 && git push --tags` thì có Release kèm file zip.

---

## Bài 9: Vận hành

- **Log:** `docker compose logs -f api`. Fastify ghi log dạng JSON, nên tìm hiểu cách lọc bằng `jq`.
- **Giám sát uptime:** dùng UptimeRobot hoặc BetterStack bản miễn phí, kiểm tra `https://<domain>/health` mỗi 5 phút và báo qua email hoặc Telegram.
- **Cập nhật:** Dependabot cho npm, Docker và GitHub Actions.
- **Xoay vòng secret:** đổi `JWT_SECRET` làm mọi người phải đăng nhập lại, ngoài ra vô hại. Đổi `VAULT_KEY` cần script mã hóa lại toàn bộ dữ liệu, hãy nhờ Claude viết.
