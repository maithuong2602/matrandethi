# KẾ HOẠCH MỞ RỘNG MODULE CHẤM PHIẾU OMR (EDUTEAM → EXAMMASTER PRO)

Tài liệu thiết kế kỹ thuật giúp dự án **`C:\DuAn\matrandethi-main`** (Vite 6 + React 19 + React Router v7 + Supabase) tích hợp **100% toàn bộ tính năng Chấm phiếu OMR & 4 lớp hậu kiểm pháp lý (TT 89/2026 & CV 8709)** từ hệ thống nguồn **`c:\Projects\eduteam`** mà **không cần dựng backend Node.js/Next.js riêng**.

---

## 1. Đánh giá Tương thích Kiến trúc (Nguồn → Đích)

| Thành phần | Hệ thống nguồn (`c:\Projects\eduteam`) | Hệ thống đích (`C:\DuAn\matrandethi-main`) | Chiến lược chuyển đổi |
|---|---|---|---|
| **Framework & Router** | Next.js 16 App Router (`/teacher/omr`) | Vite 6 + React 19 + `HashRouter` | Thêm route `/omr` trong `App.tsx` (bên trong `<Layout />`) và menu trong `Layout.tsx` / `Dashboard.tsx`. |
| **Lõi quét OMR & Trộn đề** | Pure TypeScript + HTML5 Canvas (client) | Pure TypeScript + HTML5 Canvas (client) | **Sao chép nguyên bản 100%** (6 file lõi không phụ thuộc Next.js). |
| **Lưu dữ liệu đợt chấm** | PostgreSQL (`omrStore.ts` + `/api/omr/exams`) | Supabase (`public.omr_exams`) + LocalStorage | Viết 1 adapter `services/omr/omrStorageService.ts` theo chuẩn `owner_email` của `supabase_schema.sql`. |
| **Lưu 2 ảnh đối chứng** | Đĩa VPS (`/api/history/omr-evidence`) | **Supabase Storage** (`omr-evidence`) + **IndexedDB** (offline) | Lưu ảnh gốc `_orig.jpg` (khóa bất biến) & `_graded.jpg` qua `services/omr/omrEvidenceService.ts`. |
| **SHA-256 & Gói ZIP hậu kiểm** | Node `crypto` + `adm-zip` trên server | **Web Crypto API** (`crypto.subtle.digest`) + Pure-TS ZIP | Chuyển `omrCompliance.ts` sang chạy 100% trên trình duyệt, dùng lại bộ nén ZIP thuần TS từ `omrPdfZipExporter.ts`. |
| **Nạp đề từ hệ thống có sẵn** | Upload `.docx` / nhập tay | **Tích hợp 1 chạm từ `ExamGenerator.tsx`** + Upload `.docx` | Nút **"Chuyển sang Chấm OMR"** đẩy trực tiếp đề từ Ma trận sang Tab 1 thành Đề gốc (`0901`, `0902`). |

---

## 2. Cấu trúc Thư mục Mở rộng trong `C:\DuAn\matrandethi-main`

```text
C:\DuAn\matrandethi-main\
├── services\omr\
│   ├── omrV32.ts                  # [COPY 100%] Lõi quét Homography, nhận diện SBD/Mã đề/P1/P2, chấm điểm, types
│   ├── omrExamParser.ts           # [COPY 100%] Bóc tách đề Word/Text thành Phần I, II, III
│   ├── omrPaperShuffler.ts        # [COPY 100%] Phân biệt Đề gốc (4 số) vs Mã đề xáo (3 số), in đề A4 chuẩn THCS, in thẻ 4 phiếu/A4
│   ├── omrPdfZipExporter.ts       # [COPY 100%] Xuất PDF cả lớp gom file .zip thuần TS trên trình duyệt
│   ├── omrSheetGenerator.ts       # [COPY 100%] Sinh mẫu phiếu tô EduTeam-OMR v1.0 chuẩn in A4
│   ├── omrComplianceBrowser.ts    # [ADAPT] SHA-256 bằng Web Crypto API, sinh CSV UTF-8 BOM & gói ZIP hậu kiểm
│   ├── omrStorageService.ts       # [NEW] Lưu/đọc/khóa đợt chấm OMR trên Supabase + LocalStorage fallback
│   └── omrEvidenceService.ts      # [NEW] Lưu/đọc 2 ảnh đối chứng (_orig.jpg, _graded.jpg) trên Supabase Storage / IndexedDB
├── components\omr\
│   ├── OmrBubbleGuide.tsx         # [COPY 100%] Khung tô mẫu SBD & Mã đề trực quan cho học sinh
│   └── OmrLockConfirmModal.tsx    # [TÁCH GỌN] Hộp thoại xác nhận Chốt & Khóa đợt chấm (Read-only + SHA-256)
└── pages\
    └── OmrGradingPage.tsx         # [PORT từ src/app/teacher/omr/page.tsx] 4 Tab khép kín dùng chung Tailwind & authService
```

---

## 3. Cài đặt Thư viện Bổ sung (3 gói duy nhất)

Chạy tại `C:\DuAn\matrandethi-main`:

```bash
npm install pdfjs-dist xlsx mammoth
```

- `pdfjs-dist`: Render từng trang file PDF bài làm scan lên HTML5 Canvas để `omrV32.ts` quét chấm.
- `xlsx`: Nhập danh sách lớp (Mã định danh, SBD, Nhóm) và xuất Excel bảng điểm / danh sách phát đề (2 sheet `Theo_Nhom`, `Theo_Ten_ABC`).
- `mammoth`: Đọc file `.docx` trực tiếp trên trình duyệt (không cần gọi API server `/api/omr/parse-exam`).

*(Lưu ý: `lucide-react`, `react`, `react-router-dom` đã có sẵn trong `package.json` của `matrandethi-main`).*

---

## 4. Mở rộng Schema Database (`supabase_schema.sql`)

Bổ sung đoạn SQL sau vào cuối `C:\DuAn\matrandethi-main\supabase_schema.sql` và chạy trên Supabase SQL Editor:

```sql
-- 5. Bảng Đợt Chấm Phiếu OMR & Hồ sơ Hậu kiểm (Cô lập theo owner_email)
CREATE TABLE IF NOT EXISTS public.omr_exams (
  id TEXT PRIMARY KEY,
  owner_email TEXT NOT NULL,
  title TEXT NOT NULL,
  subject TEXT DEFAULT 'Tin học',
  exam_date TEXT,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  exam_integrity_hash TEXT,
  payload JSONB NOT NULL, -- Chứa scoring, papers, distributions, sheets (KHÔNG chứa base64 ảnh)
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_omr_exams_owner
  ON public.omr_exams (owner_email, updated_at DESC);

-- Bảng danh sách lớp / học sinh nhẹ phục vụ khớp SBD (8 số cuối) & chia đề theo Nhóm
CREATE TABLE IF NOT EXISTS public.omr_rosters (
  id TEXT PRIMARY KEY,
  owner_email TEXT NOT NULL,
  class_name TEXT NOT NULL,
  class_code TEXT,
  students JSONB NOT NULL, -- [{ systemId, sbd8, studentCode, name, groupName }]
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Storage Bucket cho ảnh đối chứng OMR (tạo trong Supabase Storage: bucket "omr-evidence", Private)
-- Cấu trúc đường dẫn: {owner_email}/{examId}/{sheetId}_orig.jpg và {sheetId}_graded.jpg
```

---

## 5. Danh sách File Nguồn cần Sao chép & Quy tắc Chuyển đổi

### Nhóm A — Sao chép trực tiếp (6 file từ `c:\Projects\eduteam\src\`)
1. `src/lib/omrV32.ts` → `services/omr/omrV32.ts`
2. `src/lib/omrExamParser.ts` → `services/omr/omrExamParser.ts`
3. `src/lib/omrPaperShuffler.ts` → `services/omr/omrPaperShuffler.ts`
4. `src/lib/omrPdfZipExporter.ts` → `services/omr/omrPdfZipExporter.ts`
5. `src/lib/omrSheetGenerator.ts` → `services/omr/omrSheetGenerator.ts`
6. `src/components/OmrBubbleGuide.tsx` → `components/omr/OmrBubbleGuide.tsx`

*Chỉnh sửa nhỏ khi copy:* Đổi đường dẫn import `@/lib/...` thành relative path `./...` (hoặc cấu hình alias `@` trong `vite.config.ts`).

### Nhóm B — Chuyển đổi Server → Client Adapter (3 file mới)
1. **`services/omr/omrComplianceBrowser.ts`** (chuyển từ `src/lib/omrCompliance.ts`):
   - Thay `crypto.createHash('sha256')` bằng Web Crypto API:
     ```ts
     export async function sha256Bytes(bytes: Uint8Array): Promise<string> {
       const digest = await crypto.subtle.digest('SHA-256', bytes);
       return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
     }
     ```
   - Giữ nguyên 100% logic tạo 4 file chuẩn hậu kiểm UTF-8 BOM (`ket-qua-omr.csv`, `nhat-ky-sua-tay.csv`, `dap-an-cac-ma-de.csv`, `checksum.txt`) và quy tắc đổi tên ảnh `[Lop]_[MaDinhDanh]_[HoTen]_[MaDe].jpg`.
   - Đóng gói file `.zip` hậu kiểm trực tiếp trên trình duyệt bằng bộ nén ZIP thuần TS đã có sẵn trong `omrPdfZipExporter.ts`.
2. **`services/omr/omrEvidenceService.ts`**:
   - Khi quét phiếu: chuyển Canvas gốc & Canvas đã chấm sang `Blob` JPEG (`quality = 0.86`), tính `originalImageSha256`.
   - Upload lên Supabase Storage bucket `omr-evidence` (chặn ghi đè `_orig.jpg` bằng `{ upsert: false }`, cho phép cập nhật `_graded.jpg` khi chưa khóa bằng `{ upsert: true }`). Nếu chưa cấu hình Supabase, tự động fallback lưu vào **IndexedDB** (`omr_evidence_store`) để hoạt động offline 100%.
3. **`services/omr/omrStorageService.ts`**:
   - CRUD `omr_exams` & `omr_rosters` gắn `owner_email` lấy từ `services/authService.ts`.
   - Trước khi `save`, bắt buộc kiểm tra `if (existing?.isLocked) throw new Error('Đợt chấm đã Chốt & Khóa (Read-only)')` và tước bỏ mọi `previewDataUrl` base64 khỏi JSONB.
   - Hàm `lockOmrExam(exam)` tính SHA-256 cho từng bài làm (đọc bytes ảnh gốc từ `omrEvidenceService` + mã đề + chuỗi đáp án cuối + điểm số) và `examIntegrityHash`, cập nhật `isLocked = true`.

### Nhóm C — Giao diện & Kết nối với ExamMaster Pro
1. **`pages/OmrGradingPage.tsx`** (port từ `src/app/teacher/omr/page.tsx`):
   - Giữ trọn vẹn **4 Tab**:
     - `1. Đề & Đáp án` (Đề gốc 4 số `0901/0902`, xáo mã đề 3 số `101..206`, in PDF A4 chuẩn THCS, in phiếu OMR).
     - `2. Phát đề theo Nhóm` (nhập danh sách lớp từ Excel/nhập nhanh, chia đề xen kẽ A/B 0% trùng trong nhóm, xuất Excel 2 sheet, in thẻ 4 phiếu/A4 kèm `OmrBubbleGuide`).
     - `3. Upload & Chấm OMR` (tải PDF/ảnh, quét trực tiếp, chuyển Ảnh đã chấm / Ảnh phiếu gốc, tinh chỉnh khung quét, ô Lý do sửa tay tự ghi Audit Log + gộp phím gõ 8 giây).
     - `4. Bảng điểm & Trả bài` (lọc Lớp/Mã đề/Có sửa tay, Xuất Excel, Xuất PDF cả lớp ZIP, Xuất gói hậu kiểm ZIP, Chốt & Khóa đợt chấm).
   - Thay `fetch('/api/history/omr-exams')` → gọi `omrStorageService`.
   - Thay `fetch('/api/history/omr-evidence')` → gọi `omrEvidenceService` & `omrComplianceBrowser`.
   - Thay `fetch('/api/omr/parse-exam')` → gọi `mammoth.extractRawText({ arrayBuffer })` + `parseOmrExamFromText(...)` ngay trên trình duyệt.
2. **Tích hợp 1 chạm từ `pages/ExamGenerator.tsx`:**
   - Thêm nút **"Chấm phiếu OMR từ đề này"** → chuyển đổi cấu trúc câu hỏi hiện tại của ExamMaster Pro sang đối tượng `OmrPaper` (Đề gốc 4 số) rồi điều hướng `navigate('/omr', { state: { importPaper } })`.
3. **Khai báo Route trong `App.tsx` & Menu trong `components/Layout.tsx` / `components/Dashboard.tsx`:**
   - Thêm `<Route path="/omr" element={<OmrGradingPage />} />`.

---

## 6. Lộ trình Triển khai theo 4 Giai đoạn (Khuyến nghị)

1. **Giai đoạn 1 — Cài gói & Copy lõi (15 phút):** Cài `pdfjs-dist`, `xlsx`, `mammoth`; copy 6 file Nhóm A sang `services/omr/` và `components/omr/`; chạy `npm run build` xác nhận biên dịch xanh.
2. **Giai đoạn 2 — Viết 3 Adapter trình duyệt & Supabase (30 phút):** Tạo `omrComplianceBrowser.ts`, `omrEvidenceService.ts`, `omrStorageService.ts` + cập nhật `supabase_schema.sql`.
3. **Giai đoạn 3 — Port UI 4 Tab & Danh sách lớp (45 phút):** Tạo `pages/OmrGradingPage.tsx`, gắn route `/omr` vào `App.tsx` & menu `Layout.tsx`, bổ sung nút nhập danh sách lớp từ Excel cho Tab 2.
4. **Giai đoạn 4 — Cầu nối 1 chạm từ `ExamGenerator.tsx` & Kiểm thử (20 phút):** Bấm tạo đề từ Ma trận → đẩy sang OMR → trộn mã đề → quét thử PDF → sửa tay ghi Audit Log → Chốt khóa SHA-256 → xuất gói hậu kiểm ZIP → chạy `npm run test:run` & `npm run build`.

---

## 7. Checklist Kiểm định trước khi Nghiệm thu
- [ ] `npm run build` (Vite) và `npm run test:run` (Vitest) xanh 100%, không ảnh hưởng các tính năng Ma trận / Ngân hàng câu hỏi hiện có.
- [ ] Quét phiếu OMR hoạt động 100% trên trình duyệt, không phụ thuộc server Next.js.
- [ ] Đề gốc 4 số (`0901`, `0902`) bị chặn cứng khi phát đề ở Tab 2; chỉ phát mã đề xáo 3 số xen kẽ A/B.
- [ ] Chốt & Khóa đợt chấm chuyển sang chế độ Chỉ đọc, có hộp thoại xác nhận, sinh đủ SHA-256.
- [ ] Gói hậu kiểm ZIP mở ra có đủ 5 thành phần: `anh-phieu-goc/`, `anh-da-cham/`, `ket-qua-omr.csv`, `nhat-ky-sua-tay.csv`, `dap-an-cac-ma-de.csv` (UTF-8 BOM), `checksum.txt`.
