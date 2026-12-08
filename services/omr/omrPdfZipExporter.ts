import type { OmrExam, OmrGradedSheet, OmrPaperConfig } from './omrV32';

// ============================================================================
// 1. BỘ ĐÓNG GÓI PDF 1.4 THUẦN TYPESCRIPT (KHÔNG PHỤ THUỘC THƯ VIỆN NGOÀI)
// ============================================================================

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const res = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    res.set(c, offset);
    offset += c.length;
  }
  return res;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Tạo file PDF 1.4 chuẩn A4 (595.28 x 841.89 pt) từ danh sách ảnh trang JPEG sắc nét.
 */
function buildPdfFromJpegPages(
  pages: Array<{ jpegBytes: Uint8Array; pxW: number; pxH: number }>
): Uint8Array {
  const A4_W = 595.28;
  const A4_H = 841.89;

  // Object IDs:
  // 1: Catalog
  // 2: Pages
  // For page i (0..n-1):
  //   pageObjId    = 3 + i * 3
  //   imgObjId     = 4 + i * 3
  //   contentObjId = 5 + i * 3
  const objects: Array<{ id: number; data: Uint8Array }> = [];
  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const pageObjId = 3 + i * 3;
    const imgObjId = 4 + i * 3;
    const contentObjId = 5 + i * 3;
    pageIds.push(pageObjId);

    const imgHeader = asciiBytes(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    const imgFooter = asciiBytes(`\nendstream\nendobj\n`);
    objects.push({
      id: imgObjId,
      data: concatUint8Arrays([imgHeader, p.jpegBytes, imgFooter]),
    });

    const contentStream = `q\n${A4_W.toFixed(2)} 0 0 ${A4_H.toFixed(2)} 0 0 cm\n/Im${i} Do\nQ\n`;
    const contentBytes = asciiBytes(contentStream);
    objects.push({
      id: contentObjId,
      data: concatUint8Arrays([
        asciiBytes(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`),
        contentBytes,
        asciiBytes(`endstream\nendobj\n`),
      ]),
    });

    objects.push({
      id: pageObjId,
      data: asciiBytes(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W.toFixed(2)} ${A4_H.toFixed(2)}] /Resources << /XObject << /Im${i} ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      ),
    });
  }

  const catalogObj = {
    id: 1,
    data: asciiBytes(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`),
  };
  const pagesObj = {
    id: 2,
    data: asciiBytes(
      `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`
    ),
  };

  const allObjs = [catalogObj, pagesObj, ...objects].sort((a, b) => a.id - b.id);
  const header = asciiBytes('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const parts: Uint8Array[] = [header];
  const offsets: number[] = [0];
  let cursor = header.length;

  for (const obj of allObjs) {
    offsets[obj.id] = cursor;
    parts.push(obj.data);
    cursor += obj.data.length;
  }

  const xrefStart = cursor;
  const maxId = allObjs.length;
  const xrefLines = [`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`];
  for (let id = 1; id <= maxId; id++) {
    xrefLines.push(`${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`);
  }
  xrefLines.push(
    `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );
  parts.push(asciiBytes(xrefLines.join('')));

  return concatUint8Arrays(parts);
}

// ============================================================================
// 2. BỘ NÉN ZIP THUẦN TYPESCRIPT (PKZIP STORE + CRC32 + UTF-8 FILENAME)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipUint8Array(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const sum = crc32(data);

    // Local File Header (30 bytes + filename)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true); // version needed
    lhv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lhv.setUint16(8, 0, true); // method: STORE (PDF JPEG is already compressed)
    lhv.setUint16(10, dosTime, true);
    lhv.setUint16(12, dosDate, true);
    lhv.setUint32(14, sum, true);
    lhv.setUint32(18, data.length, true);
    lhv.setUint32(22, data.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lhv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    // Central Directory Header (46 bytes + filename)
    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true);
    chv.setUint16(4, 20, true);
    chv.setUint16(6, 20, true);
    chv.setUint16(8, 0x0800, true);
    chv.setUint16(10, 0, true);
    chv.setUint16(12, dosTime, true);
    chv.setUint16(14, dosDate, true);
    chv.setUint32(16, sum, true);
    chv.setUint32(20, data.length, true);
    chv.setUint32(24, data.length, true);
    chv.setUint16(28, nameBytes.length, true);
    chv.setUint16(30, 0, true);
    chv.setUint16(32, 0, true);
    chv.setUint16(34, 0, true);
    chv.setUint16(36, 0, true);
    chv.setUint32(38, 0, true);
    chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + data.length;
  }

  const centralDir = concatUint8Arrays(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDir.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatUint8Arrays([...localParts, centralDir, eocd]);
}

// ============================================================================
// 3. BỘ VẼ TRANG A4 SẮC NÉT CHO BÀI LÀM TỪNG HỌC SINH (100% UNICODE TIẾNG VIỆT)
// ============================================================================

function getTT22LevelVi(score: number): string {
  if (score >= 8) return 'Mức Tốt';
  if (score >= 6.5) return 'Mức Khá';
  if (score >= 5) return 'Mức Đạt';
  return 'Chưa đạt';
}

function sanitizeFileSegment(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1.5
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function renderStudentExamToJpegPages(
  exam: OmrExam,
  sheet: OmrGradedSheet,
  matchedPaper?: OmrPaperConfig
): Array<{ jpegBytes: Uint8Array; pxW: number; pxH: number }> {
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN_X = 68;
  const MARGIN_TOP = 60;
  const MARGIN_BOTTOM = 72;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const FONT_MAIN = '"Segoe UI", Arial, "Times New Roman", sans-serif';

  const canvases: HTMLCanvasElement[] = [];
  let canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  let ctx = canvas.getContext('2d')!;
  let y = MARGIN_TOP;

  const initPage = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    y = MARGIN_TOP;
  };

  const newPage = () => {
    canvases.push(canvas);
    canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    ctx = canvas.getContext('2d')!;
    initPage();
  };

  const ensureSpace = (neededH: number) => {
    if (y + neededH > PAGE_H - MARGIN_BOTTOM) {
      newPage();
    }
  };

  initPage();

  const p1MaxTotal =
    Math.round((sheet.gradedPart1 || []).reduce((s, q) => s + (q.maxPoints || 0), 0) * 100) / 100 || 3;
  const p2MaxTotal =
    Math.round((sheet.gradedPart2 || []).reduce((s, q) => s + (q.maxPoints || 0), 0) * 100) / 100 || 4;
  const essayMax = exam.scoring?.essayMaxPoints ?? 3;
  const tt22 = getTT22LevelVi(sheet.totalScore);

  // ==================== 1. KHUNG TIÊU ĐỀ & BẢNG ĐIỂM TỔNG HỢP ====================
  const headerH = 264;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, headerH, 12, '#f8fafc', '#1e293b', 2);

  // Tiêu đề kỳ thi + Mã đề
  ctx.fillStyle = '#0f172a';
  ctx.font = `bold 24px ${FONT_MAIN}`;
  const titleLines = wrapCanvasText(ctx, String(exam.title || 'KIỂM TRA ĐỊNH KỲ').toUpperCase(), CONTENT_W - 230);
  titleLines.slice(0, 2).forEach((ln, i) => {
    ctx.fillText(ln, MARGIN_X + 20, y + 36 + i * 28);
  });

  ctx.fillStyle = '#334155';
  ctx.font = `600 18px ${FONT_MAIN}`;
  ctx.fillText(
    `Môn: ${exam.subject || 'Tin học'}${exam.examDate ? `  •  Ngày thi: ${exam.examDate}` : ''}`,
    MARGIN_X + 20,
    y + 92
  );

  // Ô Mã đề nổi bật góc trên phải
  drawRoundedRect(ctx, MARGIN_X + CONTENT_W - 196, y + 16, 176, 82, 10, '#eef2ff', '#4338ca', 2);
  ctx.fillStyle = '#4338ca';
  ctx.font = `bold 14px ${FONT_MAIN}`;
  ctx.textAlign = 'center';
  ctx.fillText('MÃ ĐỀ', MARGIN_X + CONTENT_W - 108, y + 40);
  ctx.font = `bold 30px monospace`;
  ctx.fillText(String(sheet.examCode || '—'), MARGIN_X + CONTENT_W - 108, y + 76);
  ctx.textAlign = 'left';

  // Đường kẻ phân cách
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X + 18, y + 110);
  ctx.lineTo(MARGIN_X + CONTENT_W - 18, y + 110);
  ctx.stroke();

  // Thông tin học sinh (2 cột x 2 hàng)
  ctx.fillStyle = '#0f172a';
  ctx.font = `600 18px ${FONT_MAIN}`;
  ctx.fillText(
    `Họ và tên: ${sheet.studentName || '(Chưa khớp học sinh)'}`,
    MARGIN_X + 20,
    y + 138,
    CONTENT_W / 2 - 16
  );
  ctx.fillText(`Lớp: ${sheet.className || '—'}`, MARGIN_X + CONTENT_W / 2 + 20, y + 138);
  ctx.fillText(`Số báo danh: ${sheet.sbd || '—'}`, MARGIN_X + 20, y + 166);
  ctx.fillText(`Mã định danh: ${sheet.systemId || sheet.studentCode || '—'}`, MARGIN_X + CONTENT_W / 2 + 20, y + 166);

  // 4 ô điểm tóm tắt
  const boxGap = 14;
  const boxW = (CONTENT_W - 40 - boxGap * 3) / 4;
  const boxY = y + 182;
  const scoreBoxes = [
    { label: `PHẦN I (${sheet.part1CorrectCount}/12)`, val: `${sheet.part1Score}/${p1MaxTotal}đ`, highlight: false },
    { label: `PHẦN II (${sheet.part2CorrectItemCount}/16 ý)`, val: `${sheet.part2Score}/${p2MaxTotal}đ`, highlight: false },
    { label: 'PHẦN III (TỰ LUẬN)', val: `${sheet.essayScore}/${essayMax}đ`, highlight: false },
    { label: `TỔNG ĐIỂM • ${tt22.toUpperCase()}`, val: `${sheet.totalScore}/${sheet.maxScore}đ`, highlight: true },
  ];
  scoreBoxes.forEach((sb, idx) => {
    const bx = MARGIN_X + 20 + idx * (boxW + boxGap);
    drawRoundedRect(
      ctx,
      bx,
      boxY,
      boxW,
      66,
      8,
      sb.highlight ? '#ccfbf1' : '#ffffff',
      sb.highlight ? '#0d9488' : '#cbd5e1',
      sb.highlight ? 2 : 1.2
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = sb.highlight ? '#0f766e' : '#475569';
    ctx.font = `bold 13px ${FONT_MAIN}`;
    ctx.fillText(sb.label, bx + boxW / 2, boxY + 23);
    ctx.fillStyle = sb.highlight ? '#115e59' : '#0f172a';
    ctx.font = `bold ${sb.highlight ? 24 : 21}px ${FONT_MAIN}`;
    ctx.fillText(sb.val, bx + boxW / 2, boxY + 53);
  });
  ctx.textAlign = 'left';
  y += headerH + 22;

  // ==================== 2. PHẦN I: TRẮC NGHIỆM 1 ĐÁP ÁN ====================
  const drawSectionHeader = (title: string, rightText: string) => {
    ensureSpace(46);
    ctx.fillStyle = '#1e3a8a';
    ctx.font = `bold 20px ${FONT_MAIN}`;
    ctx.fillText(title, MARGIN_X, y + 22);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `bold 18px ${FONT_MAIN}`;
    ctx.fillText(rightText, MARGIN_X + CONTENT_W, y + 22);
    ctx.textAlign = 'left';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y + 32);
    ctx.lineTo(MARGIN_X + CONTENT_W, y + 32);
    ctx.stroke();
    y += 44;
  };

  drawSectionHeader(
    'I. TRẮC NGHIỆM 1 ĐÁP ÁN (CÂU 1 → CÂU 12)',
    `${sheet.part1Score}/${p1MaxTotal} điểm (${sheet.part1CorrectCount}/12 câu)`
  );

  const p1List = sheet.gradedPart1 || [];
  for (const q of p1List) {
    const paperQ = matchedPaper?.part1?.find((pq) => pq.number === q.number);
    const opts = q.options || paperQ?.options || {};
    const optKeys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
    const populatedKeys = optKeys.filter((k) => Boolean(opts[k]));

    const promptText =
      q.prompt && q.prompt.trim().toLowerCase() !== `câu ${q.number}`
        ? `Câu ${q.number}. ${q.prompt}`
        : `Câu ${q.number}.`;

    ctx.font = `bold 17px ${FONT_MAIN}`;
    const qLines = wrapCanvasText(ctx, promptText, CONTENT_W - 210);

    ctx.font = `16px ${FONT_MAIN}`;
    const optLinesList = populatedKeys.map((k) => ({
      key: k,
      lines: wrapCanvasText(ctx, `${k}. ${opts[k]}`, CONTENT_W - 56),
    }));
    const optsTotalH = optLinesList.reduce((sum, item) => sum + item.lines.length * 22 + 8, 0);
    const cardH = 16 + qLines.length * 23 + (populatedKeys.length > 0 ? 8 + optsTotalH : 6) + 28;

    ensureSpace(cardH + 10);
    drawRoundedRect(
      ctx,
      MARGIN_X,
      y,
      CONTENT_W,
      cardH,
      8,
      '#ffffff',
      q.isCorrect ? '#86efac' : '#fca5a5',
      1.5
    );

    // Tiêu đề câu hỏi
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold 17px ${FONT_MAIN}`;
    qLines.forEach((ln, idx) => {
      ctx.fillText(ln, MARGIN_X + 16, y + 26 + idx * 23);
    });

    // Badge điểm & Đúng/Sai góc phải
    const badgeX = MARGIN_X + CONTENT_W - 182;
    drawRoundedRect(ctx, badgeX, y + 10, 74, 26, 6, '#e0e7ff');
    ctx.fillStyle = '#3730a3';
    ctx.font = `bold 14px ${FONT_MAIN}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${q.points}/${q.maxPoints}đ`, badgeX + 37, y + 28);

    drawRoundedRect(ctx, badgeX + 82, y + 10, 86, 26, 13, q.isCorrect ? '#16a34a' : '#dc2626');
    ctx.fillStyle = '#ffffff';
    ctx.fillText(q.isCorrect ? '✓ Đúng' : '✗ Sai', badgeX + 125, y + 28);
    ctx.textAlign = 'left';

    let cy = y + 20 + qLines.length * 23;
    const chosenKey = q.selected || '';

    for (const item of optLinesList) {
      const isChosen = chosenKey === item.key;
      const boxH = item.lines.length * 22 + 4;
      if (isChosen) {
        drawRoundedRect(
          ctx,
          MARGIN_X + 16,
          cy,
          CONTENT_W - 32,
          boxH,
          5,
          q.isCorrect ? '#dcfce7' : '#fee2e2',
          q.isCorrect ? '#4ade80' : '#f87171',
          1.2
        );
      }
      ctx.fillStyle = isChosen ? (q.isCorrect ? '#14532d' : '#7f1d1d') : '#334155';
      ctx.font = `${isChosen ? 'bold ' : ''}16px ${FONT_MAIN}`;
      item.lines.forEach((ln, lIdx) => {
        ctx.fillText(ln, MARGIN_X + 24, cy + 17 + lIdx * 22);
      });
      cy += boxH + 4;
    }

    ctx.fillStyle = q.isCorrect ? '#166534' : '#991b1b';
    ctx.font = `bold 15px ${FONT_MAIN}`;
    ctx.fillText(
      `Phương án em chọn: ${q.selected || '(Chưa tô)'}`,
      MARGIN_X + 16,
      y + cardH - 11
    );
    y += cardH + 10;
  }

  // ==================== 3. PHẦN II: TRẮC NGHIỆM ĐÚNG – SAI ====================
  y += 8;
  drawSectionHeader(
    'II. TRẮC NGHIỆM ĐÚNG – SAI (CÂU 13 → CÂU 16)',
    `${sheet.part2Score}/${p2MaxTotal} điểm (${sheet.part2CorrectItemCount}/16 ý)`
  );

  const p2List = sheet.gradedPart2 || [];
  for (const q of p2List) {
    ctx.font = `bold 17px ${FONT_MAIN}`;
    const stemLines = wrapCanvasText(ctx, `Câu ${q.number}. ${q.prompt}`, CONTENT_W - 130);

    ctx.font = `15.5px ${FONT_MAIN}`;
    const subRows = (q.items || []).map((sub) => ({
      sub,
      lines: wrapCanvasText(ctx, `${sub.key}) ${sub.prompt}`, CONTENT_W - 285),
    }));
    const rowsH = subRows.reduce((s, r) => s + Math.max(34, r.lines.length * 21 + 12), 0);
    const cardH = 20 + stemLines.length * 23 + 10 + rowsH + 12;

    ensureSpace(cardH + 12);
    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, cardH, 8, '#ffffff', '#cbd5e1', 1.5);

    ctx.fillStyle = '#0f172a';
    ctx.font = `bold 17px ${FONT_MAIN}`;
    stemLines.forEach((ln, i) => {
      ctx.fillText(ln, MARGIN_X + 16, y + 26 + i * 23);
    });

    // Điểm câu Phần II
    drawRoundedRect(ctx, MARGIN_X + CONTENT_W - 102, y + 10, 86, 26, 6, '#e0e7ff');
    ctx.fillStyle = '#3730a3';
    ctx.font = `bold 14px ${FONT_MAIN}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${q.points}/${q.maxPoints}đ`, MARGIN_X + CONTENT_W - 59, y + 28);
    ctx.textAlign = 'left';

    let ry = y + 24 + stemLines.length * 23;
    for (const r of subRows) {
      const rh = Math.max(34, r.lines.length * 21 + 12);
      drawRoundedRect(
        ctx,
        MARGIN_X + 16,
        ry,
        CONTENT_W - 32,
        rh - 4,
        6,
        r.sub.isCorrect ? '#f0fdf4' : '#fef2f2',
        r.sub.isCorrect ? '#bbf7d0' : '#fecaca',
        1
      );
      ctx.fillStyle = '#1e293b';
      ctx.font = `15.5px ${FONT_MAIN}`;
      r.lines.forEach((ln, i) => {
        ctx.fillText(ln, MARGIN_X + 26, ry + 20 + i * 21);
      });

      const selText = r.sub.selected === 'D' ? 'Đúng' : r.sub.selected === 'S' ? 'Sai' : '(Chưa tô)';
      ctx.fillStyle = '#334155';
      ctx.font = `bold 14px ${FONT_MAIN}`;
      ctx.textAlign = 'right';
      ctx.fillText(`Chọn: ${selText}`, MARGIN_X + CONTENT_W - 118, ry + 21);

      drawRoundedRect(
        ctx,
        MARGIN_X + CONTENT_W - 108,
        ry + 5,
        82,
        24,
        12,
        r.sub.isCorrect ? '#16a34a' : '#dc2626'
      );
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(r.sub.isCorrect ? '✓ Đúng' : '✗ Sai', MARGIN_X + CONTENT_W - 67, ry + 22);
      ctx.textAlign = 'left';

      ry += rh;
    }

    y += cardH + 12;
  }

  // ==================== 4. PHẦN III: TỰ LUẬN ====================
  y += 8;
  drawSectionHeader('III. TỰ LUẬN', `${sheet.essayScore}/${essayMax} điểm`);

  const essayPrompt = String(matchedPaper?.essayPrompt || '').trim();
  ctx.font = `16px ${FONT_MAIN}`;
  const essayLines = essayPrompt
    ? wrapCanvasText(ctx, essayPrompt, CONTENT_W - 36)
    : ['Phần tự luận làm trực tiếp trên giấy thi và được Giáo viên chấm trực tiếp.'];
  const essayCardH = 24 + essayLines.length * 23 + 38;

  ensureSpace(essayCardH + 12);
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, essayCardH, 8, '#ffffff', '#cbd5e1', 1.5);
  ctx.fillStyle = essayPrompt ? '#1e293b' : '#64748b';
  ctx.font = `${essayPrompt ? '' : 'italic '}16px ${FONT_MAIN}`;
  essayLines.forEach((ln, i) => {
    ctx.fillText(ln, MARGIN_X + 18, y + 28 + i * 23);
  });
  ctx.fillStyle = '#0f766e';
  ctx.font = `bold 17px ${FONT_MAIN}`;
  ctx.fillText(
    `Điểm Tự luận giáo viên chấm: ${sheet.essayScore} / ${essayMax} điểm`,
    MARGIN_X + 18,
    y + essayCardH - 14
  );

  canvases.push(canvas);

  // Ghi chân trang (Trang X/Y + xác nhận giữ nguyên mã đề của HS) và xuất JPEG
  const totalPages = canvases.length;
  return canvases.map((c, idx) => {
    const cctx = c.getContext('2d')!;
    cctx.fillStyle = '#64748b';
    cctx.font = `italic 14px ${FONT_MAIN}`;
    cctx.fillText(
      `Giữ nguyên thứ tự câu hỏi theo Mã đề ${sheet.examCode} • EduTeam (bimproject.vn)`,
      MARGIN_X,
      PAGE_H - 28
    );
    cctx.textAlign = 'right';
    cctx.fillText(`Trang ${idx + 1}/${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 28);
    cctx.textAlign = 'left';

    const dataUrl = c.toDataURL('image/jpeg', 0.86);
    return {
      jpegBytes: dataUrlToUint8Array(dataUrl),
      pxW: PAGE_W,
      pxH: PAGE_H,
    };
  });
}

/**
 * Xuất file ZIP chứa toàn bộ bài kiểm tra dạng PDF của cả lớp (mỗi học sinh 1 file .pdf riêng biệt,
 * đầy đủ dữ liệu như bên học sinh được nhận và giữ nguyên thứ tự câu hỏi theo đúng Mã đề của học sinh).
 */
export async function exportClassOmrPdfsAsZip(params: {
  exam: OmrExam;
  sheets: OmrGradedSheet[];
  classLabel?: string;
  onProgress?: (done: number, total: number) => void;
}): Promise<number> {
  if (typeof window === 'undefined' || !params.sheets.length) return 0;

  const { exam, sheets, classLabel, onProgress } = params;
  const pdfEntries: Array<{ name: string; data: Uint8Array }> = [];
  const usedNames = new Set<string>();

  for (let i = 0; i < sheets.length; i++) {
    const sh = sheets[i];
    // Khớp ĐÚNG mã đề của học sinh (tuyệt đối không fallback sang đề gốc khác)
    const matchedPaper = (exam.papers || []).find(
      (p) => String(p.examCode || '').trim() === String(sh.examCode || '').trim()
    );

    const pages = renderStudentExamToJpegPages(exam, sh, matchedPaper);
    const pdfBytes = buildPdfFromJpegPages(pages);

    const stt = String(i + 1).padStart(2, '0');
    const clsSeg = sanitizeFileSegment(sh.className || 'Lop');
    const nameSeg = sanitizeFileSegment(sh.studentName || 'HocSinh');
    const sbdSeg = sanitizeFileSegment(sh.sbd || sh.systemId || String(i + 1));
    const codeSeg = sanitizeFileSegment(sh.examCode || '000');

    let fileName = `${stt}_${clsSeg}_${nameSeg}_${sbdSeg}_MaDe_${codeSeg}.pdf`;
    let dup = 2;
    while (usedNames.has(fileName)) {
      fileName = `${stt}_${clsSeg}_${nameSeg}_${sbdSeg}_MaDe_${codeSeg}_${dup}.pdf`;
      dup++;
    }
    usedNames.add(fileName);
    pdfEntries.push({ name: fileName, data: pdfBytes });

    if (onProgress) onProgress(i + 1, sheets.length);
    // Nhường luồng UI để hiển thị thanh tiến độ mượt mà không đứng trình duyệt
    await new Promise((r) => setTimeout(r, 0));
  }

  const zipBytes = buildZipUint8Array(pdfEntries);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeCls = sanitizeFileSegment(classLabel && classLabel !== 'ALL' ? classLabel : 'CaLop');
  const safeDate = sanitizeFileSegment(exam.examDate || 'omr');
  a.href = url;
  a.download = `BaiLam_PDF_${safeCls}_${safeDate}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  return pdfEntries.length;
}
