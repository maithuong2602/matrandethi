import { EDUTEAM_V1_SPEC } from './omrV32';

export interface OmrSheetPrintOptions {
  examTitle?: string;
  subject?: string;
  examDate?: string;
  schoolName?: string;
  prefillHeader?: boolean;
  pages?: 1 | 2; // 1 = 1 mặt A4 gọn, 2 = 2 mặt A4 (mặt sau có khung gạch chéo + dòng tự luận)
}

function escXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateVi(isoDate?: string): string {
  if (!isoDate) return '......../......../20........';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return isoDate;
}

/**
 * Sinh Trang 1 Phiếu Trả Lời Trắc Nghiệm & Tự Luận EduTeam-OMR v1.0 (khổ A4 210x297mm)
 * Dùng chung 100% tọa độ với EDUTEAM_V1_SPEC -> bộ quét OMR đọc khớp tâm từng 0.1mm.
 */
export function buildEduTeamOmrPage1Svg(opts: OmrSheetPrintOptions = {}): string {
  const S = EDUTEAM_V1_SPEC;
  const aHalf = S.anchor.size / 2;

  const titleText = opts.prefillHeader && opts.examTitle ? opts.examTitle : '..........................................................................';
  const subjText = opts.prefillHeader && opts.subject ? opts.subject : '.................................';
  const dateText = opts.prefillHeader && opts.examDate ? formatDateVi(opts.examDate) : '......../......../20........';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S.pageW} ${S.pageH}" width="210mm" height="297mm" style="background:#ffffff;display:block;font-family:'Times New Roman',Times,serif;">`
  );

  // 1. Khung viền ngoài mảnh + 4 dấu định vị góc (Corner Registration Squares)
  parts.push(`<rect x="8" y="8" width="194" height="281" fill="none" stroke="#cbd5e1" stroke-width="0.35"/>`);
  const corners = [
    [S.anchor.x0, S.anchor.y0],
    [S.anchor.x1, S.anchor.y0],
    [S.anchor.x0, S.anchor.y1],
    [S.anchor.x1, S.anchor.y1],
  ];
  corners.forEach(([cx, cy]) => {
    parts.push(
      `<rect x="${cx - aHalf}" y="${cy - aHalf}" width="${S.anchor.size}" height="${S.anchor.size}" fill="#000000"/>`
    );
  });

  // 2. Tiêu đề phiếu (cân đối chính giữa 2 mốc trên)
  parts.push(
    `<text x="105" y="16.8" text-anchor="middle" font-size="5.6" font-weight="bold" fill="#000000" letter-spacing="0.3">PHIẾU TRẢ LỜI TRẮC NGHIỆM &amp; TỰ LUẬN</text>`
  );
  parts.push(
    `<text x="105" y="23.2" text-anchor="middle" font-size="3.3" fill="#1e293b">Kỳ thi: ${escXml(titleText)}   |   Môn: ${escXml(subjText)}   |   Ngày thi: ${escXml(dateText)}</text>`
  );
  parts.push(`<line x1="16" y1="26.5" x2="194" y2="26.5" stroke="#0f172a" stroke-width="0.45"/>`);

  // 3. BĂNG TRÊN 3 CỘT CÂN ĐỐI (y = 29 .. 95 mm)
  // --- CỘT TRÁI: 9. Điểm tự luận (x = 16 .. 43) ---
  parts.push(`<rect x="16" y="29" width="27" height="66" rx="1.5" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="29.5" y="33.5" text-anchor="middle" font-size="3.0" font-weight="bold" fill="#000">9. Điểm tự luận</text>`);
  // 3 ô viết số [ ],[ ][ ]
  S.essay.colsX.forEach((cx, i) => {
    parts.push(`<rect x="${cx - 2.6}" y="35.5" width="5.2" height="5.8" fill="none" stroke="#000" stroke-width="0.35"/>`);
    if (i === 0) {
      parts.push(`<text x="${cx + 3.25}" y="41.5" text-anchor="middle" font-size="4.8" font-weight="bold" fill="#000">,</text>`);
    }
  });
  for (let d = 0; d <= 9; d++) {
    const cy = S.essay.y0 + d * S.essay.dy;
    parts.push(`<text x="19.2" y="${cy + 1.1}" text-anchor="middle" font-size="2.7" font-weight="bold" fill="#334155">${d}</text>`);
    S.essay.colsX.forEach((cx) => {
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${S.essay.r}" fill="none" stroke="#334155" stroke-width="0.32"/>`);
      parts.push(`<text x="${cx}" y="${cy + 0.9}" text-anchor="middle" font-size="2.1" fill="#94a3b8">${d}</text>`);
    });
  }

  // --- CỘT GIỮA: CBCT 1 & 2 + Thông tin thí sinh (x = 46 .. 113) ---
  // 2 ô chữ ký CBCT
  parts.push(`<rect x="46" y="29" width="32.5" height="26" rx="1.2" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="62.25" y="33.2" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#000">Họ tên, chữ ký</text>`);
  parts.push(`<text x="62.25" y="36.8" text-anchor="middle" font-size="2.7" fill="#334155">Cán bộ coi thi 1</text>`);

  parts.push(`<rect x="80.5" y="29" width="32.5" height="26" rx="1.2" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="96.75" y="33.2" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#000">Họ tên, chữ ký</text>`);
  parts.push(`<text x="96.75" y="36.8" text-anchor="middle" font-size="2.7" fill="#334155">Cán bộ coi thi 2</text>`);

  // Khung thông tin thí sinh (gọn, bỏ Ngày sinh / Nam Nữ; Lớp tự khớp qua SBD 8 số cuối Mã định danh)
  parts.push(`<rect x="46" y="57.5" width="67" height="37.5" rx="1.2" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="48.5" y="66.0" font-size="3.1" fill="#000">1. Họ và tên: ...................................................</text>`);
  parts.push(`<text x="48.5" y="76.0" font-size="3.1" fill="#000">2. Lớp: ......................   Phòng thi: .................</text>`);
  parts.push(`<text x="48.5" y="85.2" font-size="2.55" font-style="italic" fill="#475569">Lưu ý: Tô SBD (8 số cuối Mã định danh)</text>`);
  parts.push(`<text x="48.5" y="89.4" font-size="2.55" font-style="italic" fill="#475569">và Mã đề (3 số) vào khung bên phải.</text>`);

  // --- CỘT PHẢI 1: 7. Số báo danh (8 cột, x = 116 .. 167.5) ---
  parts.push(`<rect x="116" y="29" width="51.5" height="66" rx="1.5" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="141.75" y="33.5" text-anchor="middle" font-size="3.0" font-weight="bold" fill="#000">7. Số báo danh (8 số cuối)</text>`);
  for (let c = 0; c < S.sbd.cols; c++) {
    const cx = S.sbd.x0 + c * S.sbd.dx;
    parts.push(`<rect x="${cx - 2.6}" y="35.5" width="5.2" height="5.8" fill="none" stroke="#000" stroke-width="0.35"/>`);
  }
  for (let d = 0; d <= 9; d++) {
    const cy = S.sbd.y0 + d * S.sbd.dy;
    parts.push(`<text x="118.6" y="${cy + 1.1}" text-anchor="middle" font-size="2.6" font-weight="bold" fill="#334155">${d}</text>`);
    for (let c = 0; c < S.sbd.cols; c++) {
      const cx = S.sbd.x0 + c * S.sbd.dx;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${S.sbd.r}" fill="none" stroke="#334155" stroke-width="0.32"/>`);
      parts.push(`<text x="${cx}" y="${cy + 0.9}" text-anchor="middle" font-size="2.1" fill="#94a3b8">${d}</text>`);
    }
  }

  // --- CỘT PHẢI 2: 8. Mã đề (3 cột chuẩn Bộ GD&ĐT: 101, 102, 201..., x = 169.5 .. 195) ---
  parts.push(`<rect x="169.5" y="29" width="25.5" height="66" rx="1.5" fill="none" stroke="#334155" stroke-width="0.35"/>`);
  parts.push(`<text x="182.25" y="33.5" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#000">8. Mã đề (3 số)</text>`);
  for (let c = 0; c < S.examCode.cols; c++) {
    const cx = S.examCode.x0 + c * S.examCode.dx;
    parts.push(`<rect x="${cx - 2.6}" y="35.5" width="5.2" height="5.8" fill="none" stroke="#000" stroke-width="0.35"/>`);
  }
  for (let d = 0; d <= 9; d++) {
    const cy = S.examCode.y0 + d * S.examCode.dy;
    for (let c = 0; c < S.examCode.cols; c++) {
      const cx = S.examCode.x0 + c * S.examCode.dx;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${S.examCode.r}" fill="none" stroke="#334155" stroke-width="0.32"/>`);
      parts.push(`<text x="${cx}" y="${cy + 0.9}" text-anchor="middle" font-size="2.1" fill="#94a3b8">${d}</text>`);
    }
  }

  // 4. BĂNG GIỮA CÂN ĐỐI 2 NỬA (y = 99 .. 147 mm) — KHÔNG CÒN PHẦN III TRỐNG!
  // --- NỬA TRÁI: PHẦN I (12 câu chia 2 cột x 6 câu, x = 16 .. 100) ---
  parts.push(`<rect x="16" y="99" width="84" height="48" rx="1.8" fill="none" stroke="#0f172a" stroke-width="0.4"/>`);
  parts.push(`<rect x="16" y="99" width="84" height="6.8" rx="1.5" fill="#f1f5f9" stroke="#0f172a" stroke-width="0.35"/>`);
  parts.push(`<text x="58" y="103.6" text-anchor="middle" font-size="3.2" font-weight="bold" fill="#000">PHẦN I. TRẮC NGHIỆM 1 ĐÁP ÁN (Câu 1 → 12)</text>`);
  // Đường ngăn giữa cột 1..6 và cột 7..12
  parts.push(`<line x1="58" y1="106" x2="58" y2="147" stroke="#cbd5e1" stroke-width="0.3" stroke-dasharray="1.2,1.2"/>`);

  const letters = ['A', 'B', 'C', 'D'];
  // Header A B C D cho 2 cột
  letters.forEach((lt, idx) => {
    parts.push(`<text x="${S.part1.col1X[idx]}" y="109.6" text-anchor="middle" font-size="2.7" font-weight="bold" fill="#334155">${lt}</text>`);
    parts.push(`<text x="${S.part1.col2X[idx]}" y="109.6" text-anchor="middle" font-size="2.7" font-weight="bold" fill="#334155">${lt}</text>`);
  });

  for (let i = 0; i < 6; i++) {
    const cy = S.part1.y0 + i * S.part1.dy;
    // Câu 1..6
    const q1 = i + 1;
    parts.push(`<text x="23" y="${cy + 1.1}" text-anchor="end" font-size="3.0" font-weight="bold" fill="#000">${q1}.</text>`);
    S.part1.col1X.forEach((cx, idx) => {
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${S.part1.r}" fill="none" stroke="#334155" stroke-width="0.35"/>`);
      parts.push(`<text x="${cx}" y="${cy + 0.95}" text-anchor="middle" font-size="2.2" fill="#94a3b8">${letters[idx]}</text>`);
    });
    // Câu 7..12
    const q2 = i + 7;
    parts.push(`<text x="64" y="${cy + 1.1}" text-anchor="end" font-size="3.0" font-weight="bold" fill="#000">${q2}.</text>`);
    S.part1.col2X.forEach((cx, idx) => {
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${S.part1.r}" fill="none" stroke="#334155" stroke-width="0.35"/>`);
      parts.push(`<text x="${cx}" y="${cy + 0.95}" text-anchor="middle" font-size="2.2" fill="#94a3b8">${letters[idx]}</text>`);
    });
  }

  // --- NỬA PHẢI: PHẦN II (Câu 13, 14, 15, 16 xếp 4 cột 1 hàng ngang, x = 104 .. 195) ---
  parts.push(`<rect x="104" y="99" width="91" height="48" rx="1.8" fill="none" stroke="#0f172a" stroke-width="0.4"/>`);
  parts.push(`<rect x="104" y="99" width="91" height="6.8" rx="1.5" fill="#f1f5f9" stroke="#0f172a" stroke-width="0.35"/>`);
  parts.push(`<text x="149.5" y="103.6" text-anchor="middle" font-size="3.2" font-weight="bold" fill="#000">PHẦN II. TRẮC NGHIỆM ĐÚNG – SAI (Câu 13 → 16)</text>`);

  const subLabels = ['a)', 'b)', 'c)', 'd)'];
  S.part2.blocks.forEach((blk, bIdx) => {
    const midX = (blk.xD + blk.xS) / 2;
    if (bIdx > 0) {
      const divX = blk.xD - 8.2;
      parts.push(`<line x1="${divX}" y1="106" x2="${divX}" y2="147" stroke="#cbd5e1" stroke-width="0.3" stroke-dasharray="1.2,1.2"/>`);
    }
    parts.push(`<text x="${midX}" y="109.6" text-anchor="middle" font-size="2.9" font-weight="bold" fill="#000">Câu ${blk.number}</text>`);
    parts.push(`<text x="${blk.xD}" y="112.9" text-anchor="middle" font-size="2.5" font-weight="bold" fill="#0f766e">Đ</text>`);
    parts.push(`<text x="${blk.xS}" y="112.9" text-anchor="middle" font-size="2.5" font-weight="bold" fill="#be123c">S</text>`);

    subLabels.forEach((lb, rIdx) => {
      const cy = blk.y0 + rIdx * blk.dy;
      parts.push(`<text x="${blk.xD - 5.4}" y="${cy + 1.0}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#334155">${lb}</text>`);
      parts.push(`<circle cx="${blk.xD}" cy="${cy}" r="${S.part2.r}" fill="none" stroke="#334155" stroke-width="0.35"/>`);
      parts.push(`<text x="${blk.xD}" y="${cy + 0.95}" text-anchor="middle" font-size="2.1" fill="#94a3b8">Đ</text>`);
      parts.push(`<circle cx="${blk.xS}" cy="${cy}" r="${S.part2.r}" fill="none" stroke="#334155" stroke-width="0.35"/>`);
      parts.push(`<text x="${blk.xS}" y="${cy + 0.95}" text-anchor="middle" font-size="2.1" fill="#94a3b8">S</text>`);
    });
  });

  // 5. PHẦN TỰ LUẬN RỘNG RÃI CÂN ĐỐI TOÀN BỀ NGANG (y = 151 .. 274 mm)
  parts.push(`<rect x="16" y="151" width="179" height="123" rx="1.8" fill="none" stroke="#475569" stroke-width="0.4" stroke-dasharray="2,1.2"/>`);
  parts.push(`<text x="105.5" y="156.5" text-anchor="middle" font-size="3.4" font-weight="bold" fill="#000">PHẦN TỰ LUẬN</text>`);
  for (let y = 164; y <= 270; y += 7.8) {
    parts.push(`<line x1="20" y1="${y}" x2="191" y2="${y}" stroke="#cbd5e1" stroke-width="0.3" stroke-dasharray="1.2,1.2"/>`);
  }

  // 6. Chân trang nhận diện mẫu
  parts.push(
    `<text x="105" y="284.2" text-anchor="middle" font-size="2.8" fill="#475569">EduTeam-OMR v1.0  •  Tô đậm kín ô tròn bằng bút chì 2B hoặc bút bi xanh/đen  •  Không gấp hoặc làm rách 4 ô vuông đen ở góc</text>`
  );

  parts.push(`</svg>`);
  return parts.join('\n');
}

/**
 * Sinh Trang 2 (mặt sau khi in 2 mặt A4): vùng gạch chéo đối xứng mặt trắc nghiệm + dòng kẻ tự luận
 */
export function buildEduTeamOmrPage2Svg(): string {
  const S = EDUTEAM_V1_SPEC;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S.pageW} ${S.pageH}" width="210mm" height="297mm" style="background:#ffffff;display:block;font-family:'Times New Roman',Times,serif;">`
  );
  parts.push(`<rect x="8" y="8" width="194" height="281" fill="none" stroke="#cbd5e1" stroke-width="0.35"/>`);
  // Khung gạch chéo đối xứng vùng trắc nghiệm mặt trước (y = 14 .. 147)
  parts.push(`<rect x="16" y="14" width="179" height="133" fill="none" stroke="#64748b" stroke-width="0.45"/>`);
  parts.push(`<line x1="16" y1="14" x2="195" y2="147" stroke="#94a3b8" stroke-width="0.35"/>`);
  parts.push(`<line x1="195" y1="14" x2="16" y2="147" stroke="#94a3b8" stroke-width="0.35"/>`);
  parts.push(
    `<text x="105.5" y="82" text-anchor="middle" font-size="4.2" font-weight="bold" fill="#94a3b8">KHÔNG VIẾT VÀO PHẦN NÀY (MẶT SAU VÙNG TÔ TRẮC NGHIỆM)</text>`
  );

  // Phần Tự luận tiếp theo (y = 151 .. 278)
  parts.push(`<rect x="16" y="151" width="179" height="127" rx="1.8" fill="none" stroke="#475569" stroke-width="0.4" stroke-dasharray="2,1.2"/>`);
  parts.push(`<text x="105.5" y="156.5" text-anchor="middle" font-size="3.3" font-weight="bold" fill="#000">PHẦN TỰ LUẬN (TIẾP THEO)</text>`);
  for (let y = 164; y <= 274; y += 7.8) {
    parts.push(`<line x1="20" y1="${y}" x2="191" y2="${y}" stroke="#cbd5e1" stroke-width="0.3" stroke-dasharray="1.2,1.2"/>`);
  }
  parts.push(`<text x="105" y="284.5" text-anchor="middle" font-size="2.7" fill="#64748b">Trang 2 — EduTeam-OMR v1.0</text>`);
  parts.push(`</svg>`);
  return parts.join('\n');
}

/**
 * Mở cửa sổ In / Lưu PDF chuẩn A4 (600 DPI vector)
 */
export function openPrintOmrSheetWindow(opts: OmrSheetPrintOptions = {}): void {
  const page1 = buildEduTeamOmrPage1Svg(opts);
  const page2 = opts.pages === 2 ? buildEduTeamOmrPage2Svg() : '';
  const win = window.open('', '_blank', 'width=920,height=1000');
  if (!win) {
    alert('Trình duyệt đang chặn cửa sổ bật lên (Popup). Vui lòng cho phép popup rồi bấm Xuất phiếu lại nhé!');
    return;
  }

  const docTitle = `Phieu_Tra_Loi_OMR_EduTeam_${opts.pages === 2 ? '2Mat' : '1Mat'}`;
  win.document.open();
  win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escXml(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      font-family: system-ui, -apple-system, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      background: #0f172a;
      color: #fff;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.25);
    }
    .toolbar button {
      border: none;
      border-radius: 10px;
      padding: 10px 18px;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }
    .btn-print { background: #10b981; color: #fff; }
    .btn-print:hover { background: #059669; }
    .btn-close { background: #334155; color: #e2e8f0; }
    .sheet-page {
      width: 210mm;
      height: 297mm;
      margin: 16px auto;
      background: #fff;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.25);
      page-break-after: always;
      overflow: hidden;
    }
    .sheet-page:last-child { page-break-after: auto; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .sheet-page { margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>🖨️ Phiếu Trả Lời Trắc Nghiệm EduTeam-OMR v1.0 (A4 cân đối)</strong>
      <div style="font-size:12px;color:#94a3b8;margin-top:2px;">Chọn "Lưu dưới dạng PDF" hoặc chọn máy in trường • Tỉ lệ 100% (Không co lề)</div>
    </div>
    <div style="display:flex;gap:8px;">
      <button class="btn-print" onclick="window.print()">🖨️ In / Lưu PDF (A4)</button>
      <button class="btn-close" onclick="window.close()">Đóng</button>
    </div>
  </div>
  <div class="sheet-page">${page1}</div>
  ${page2 ? `<div class="sheet-page">${page2}</div>` : ''}
</body>
</html>`);
  win.document.close();
}
