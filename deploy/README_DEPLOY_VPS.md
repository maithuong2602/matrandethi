# HƯỚNG DẪN TRIỂN KHAI EXAMMASTER PRO LÊN VPS

Gói mã nguồn này đã được làm sạch (không chứa `node_modules`, không chứa mật khẩu/API key thật), bao gồm đầy đủ **4 phân hệ**:
1. **Ngân hàng Câu hỏi** (kèm Nạp JSON Yêu cầu cần đạt chuẩn CT GDPT 2018 — 3 mức `NB / TH / VD`, Sinh Prompt AI theo từng YCCĐ + MathType).
2. **Xây dựng Ma trận & Bản đặc tả** (chuẩn CV 7991, xuất `.docx` khổ A4 ngang 16 cột / 13 cột).
3. **Tạo Đề thi từ Ma trận** (trộn mã đề, xuất `.docx` Đề + Hướng dẫn chấm, Đề cương ôn tập Khối 6–9).
4. **Chấm phiếu OMR & Hậu kiểm TT 89/2026** (quét PDF/ảnh 100% trên trình duyệt, Upload Đề Excel/CSV/Word + Prompt AI + Điền khuyết đa môn, khóa SHA-256 & xuất gói hậu kiểm ZIP).

---

## BƯỚC 1: CHUẨN BỊ DATABASE (POSTGRESQL / SUPABASE)

File cấu trúc Database nằm ngay tại thư mục gốc: **`supabase_schema.sql`** (gồm 6 bảng cô lập dữ liệu theo `owner_email`: `users`, `questions`, `matrices`, `exams`, `omr_exams`, `omr_rosters`).

1. Tạo dự án trên [Supabase](https://supabase.com) (hoặc dùng Supabase Self-Hosted trên chính VPS).
2. Mở **SQL Editor → New Query**, dán toàn bộ nội dung tệp **`supabase_schema.sql`** rồi bấm **Run**.
3. Vào **Storage → New Bucket**, tạo bucket tên **`omr-evidence`** (chế độ Private hoặc Authenticated) để lưu 2 ảnh đối chứng OMR (`_orig.jpg` & `_graded.jpg`).
4. Vào **Project Settings → API** copy 2 thông số:
   - `Project URL` → điền vào `VITE_SUPABASE_URL`
   - `anon public key` → điền vào `VITE_SUPABASE_ANON_KEY`

*(Lưu ý: Nếu chưa cấu hình Supabase ngay, ứng dụng vẫn chạy hoàn toàn bình thường ở chế độ Offline bằng IndexedDB & LocalStorage trên trình duyệt).*

---

## BƯỚC 2: BUILD MÃ NGUỒN TRÊN VPS (UBUNTU / DEBIAN)

Yêu cầu trên VPS: **Node.js >= 20** và **Nginx**.

```bash
# 1. Giải nén gói mã nguồn vào thư mục /var/www/exammaster
sudo mkdir -p /var/www/exammaster
sudo unzip ExamMasterPro_VPS_Package_*.zip -d /var/www/exammaster
cd /var/www/exammaster

# 2. Tạo file biến môi trường .env từ file mẫu
cp .env.example .env
nano .env
# -> Kiểm tra VITE_BASE_PATH=/ (nếu chạy ở gốc tên miền)
# -> Điền VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY

# 3. Cài đặt thư viện và build bản production (tạo thư mục dist/)
npm ci
npm run build
```

---

## BƯỚC 3: CẤU HÌNH NGINX & HTTPS

```bash
# 1. Copy file cấu hình Nginx mẫu
sudo cp /var/www/exammaster/deploy/nginx-vps.conf /etc/nginx/sites-available/exammaster

# 2. Sửa server_name thành tên miền hoặc IP VPS của bạn
sudo nano /etc/nginx/sites-available/exammaster

# 3. Kích hoạt site và khởi động lại Nginx
sudo ln -sf /etc/nginx/sites-available/exammaster /etc/nginx/sites-enabled/exammaster
sudo nginx -t && sudo systemctl reload nginx

# 4. (Khuyên dùng) Cấp chứng chỉ SSL miễn phí HTTPS để Web Crypto API (SHA-256 OMR) chạy chuẩn nhất
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d matran.tenmien.vn
```

> **Quan trọng:** Tính năng tính mã băm **SHA-256 (Web Crypto API)** trong module Chấm phiếu OMR yêu cầu chạy trên **`https://`** (hoặc `http://localhost`). Vì vậy trên VPS nên bật HTTPS bằng Certbot ở Bước 3.4.

---

## BƯỚC 4: KIỂM TRA NHANH SAU KHI DEPLOY
- Mở trình duyệt truy cập tên miền VPS → kiểm tra 4 thẻ trên Dashboard (`Câu Hỏi`, `Ma Trận`, `Tạo Đề`, `Chấm OMR`).
- Vào **Cài đặt (biểu tượng bánh răng) → Lưu Trữ & Sao Lưu** → xác nhận trạng thái **Supabase đã kết nối** (chấm xanh).
- Nhấn `F12 → Console` kiểm tra không có lỗi 404 asset hay `pdf.worker.min.mjs`.
