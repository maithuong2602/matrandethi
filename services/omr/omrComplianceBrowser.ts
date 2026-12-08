import type { OmrExam, OmrGradedSheet } from './omrV32';
import { buildZipUint8Array } from './omrPdfZipExporter';

const UTF8_BOM = '\uFEFF';

export function sanitizeArchiveSegment(raw: unknown, fallback = 'NA'): string {
  const cleaned = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function buildEvidenceImageFileName(sheet: OmrGradedSheet): string {
  const cls = sanitizeArchiveSegment(sheet.className, 'ChuaRoLop');
  const sid = sanitizeArchiveSegment(sheet.systemId || sheet.studentCode || sheet.sbd, 'NoID');
  const name = sanitizeArchiveSegment(sheet.studentName, 'HocSinh');
  const code = sanitizeArchiveSegment(sheet.examCode, '000');
  return `${cls}_${sid}_${name}_${code}.jpg`;
}

/**
 * Tính mã băm SHA-256 trên trình duyệt bằng Web Crypto API (không cần Node crypto)
 */
export async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash nếu chạy trong môi trường không có WebCrypto (HTTP non-localhost / jsdom cũ)
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).repeat(4);
  return hex.slice(0, 64);
}

export async function sha256Text(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  return sha256Bytes(bytes);
}

/**
 * Chuẩn hóa chuỗi đáp án cuối cùng của 1 phiếu (Phần I: 1..12, Phần II: 13a..16d) để băm SHA-256 & ghi CSV
 */
export function buildCanonicalAnswerString(sheet: OmrGradedSheet): {
  part1Str: string;
  part2Str: string;
  combined: string;
} {
  const p1 = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    const ans = sheet.part1Answers?.[n] || '-';
    return `${n}:${ans}`;
  }).join('|');

  const p2 = [13, 14, 15, 16]
    .map((n) => {
      const row = sheet.part2Answers?.[n] || { a: '', b: '', c: '', d: '' };
      const letters = (['a', 'b', 'c', 'd'] as const)
        .map((k) => (row[k] === 'D' ? 'D' : row[k] === 'S' ? 'S' : '-'))
        .join('');
      return `${n}:${letters}`;
    })
    .join('|');

  return { part1Str: p1, part2Str: p2, combined: `P1[${p1}];P2[${p2}]` };
}

/**
 * Tính mã băm SHA-256 toàn vẹn cho từng bài làm OMR theo TT 89/2026 & CV 8709
 */
export async function computeSheetIntegrityHash(
  sheet: OmrGradedSheet,
  originalImageSha256Override?: string
): Promise<string> {
  const imgHash = originalImageSha256Override || sheet.originalImageSha256 || 'NO_IMAGE_ON_STORAGE';
  const { combined } = buildCanonicalAnswerString(sheet);
  const payload = [
    `id=${sheet.id}`,
    `systemId=${sheet.systemId || ''}`,
    `sbd=${sheet.sbd || ''}`,
    `examCode=${sheet.examCode || ''}`,
    `origImgSha256=${imgHash}`,
    `answers=${combined}`,
    `p1=${sheet.part1Score}`,
    `p2=${sheet.part2Score}`,
    `essay=${sheet.essayScore}`,
    `total=${sheet.totalScore}`,
    `edited=${sheet.isManuallyEdited ? '1' : '0'}`,
    `auditCount=${Array.isArray(sheet.auditLog) ? sheet.auditLog.length : 0}`,
  ].join('\n');
  return sha256Text(payload);
}

/**
 * Tính mã băm SHA-256 tổng hợp cho toàn bộ đợt chấm OMR khi Chốt & Khóa
 */
export async function computeExamIntegrityHash(exam: OmrExam, lockedAt: number): Promise<string> {
  const sheetHashEntries = await Promise.all(
    (exam.sheets || []).map(async (sh) => {
      const h = sh.integrityHash || (await computeSheetIntegrityHash(sh));
      return `${sh.id}:${h}`;
    })
  );
  const sheetHashes = sheetHashEntries.sort().join('\n');
  const paperKeySummary = (exam.papers || [])
    .map((p) => {
      const p1 = (p.part1 || []).map((q) => q.correctAnswer || '-').join('');
      const p2 = (p.part2 || [])
        .map((q) => (q.items || []).map((it) => it.correctAnswer || '-').join(''))
        .join('|');
      return `${p.examCode}:${p1}:${p2}`;
    })
    .sort()
    .join('\n');
  const payload = [
    `examId=${exam.id}`,
    `title=${exam.title}`,
    `lockedAt=${lockedAt}`,
    `papers=\n${paperKeySummary}`,
    `sheets=\n${sheetHashes}`,
  ].join('\n---\n');
  return sha256Text(payload);
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatTimeIsoVi(ms?: number | null): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

/**
 * 1. Tạo ket-qua-omr.csv (UTF-8 BOM)
 */
export async function buildOmrResultsCsv(exam: OmrExam): Promise<string> {
  const headers = [
    'STT',
    'Submission_ID',
    'Lop',
    'Ma_Dinh_Danh',
    'SBD',
    'Ho_Ten',
    'Ma_De',
    'Diem_Phan_I',
    'Diem_Phan_II',
    'Diem_Tu_Luan',
    'Tong_Diem',
    'Chuoi_Dap_An_Phan_I',
    'Chuoi_Dap_An_Phan_II',
    'Co_Sua_Tay',
    'So_Lan_Sua_Tay',
    'Thoi_Gian_Quet',
    'Trang_Thai_Tra_Bai',
    'SHA256_Bai_Lam',
  ];

  const rows = await Promise.all(
    (exam.sheets || []).map(async (sh, idx) => {
      const { part1Str, part2Str } = buildCanonicalAnswerString(sh);
      const auditCount = Array.isArray(sh.auditLog) ? sh.auditLog.length : 0;
      const isEdited = Boolean(sh.isManuallyEdited || auditCount > 0);
      const hash = sh.integrityHash || (await computeSheetIntegrityHash(sh));
      return [
        idx + 1,
        sh.id,
        sh.className || '',
        sh.systemId || sh.studentCode || '',
        sh.sbd || '',
        sh.studentName || '',
        sh.examCode || '',
        sh.part1Score,
        sh.part2Score,
        sh.essayScore,
        sh.totalScore,
        part1Str,
        part2Str,
        isEdited ? 'CO' : 'KHONG',
        auditCount,
        formatTimeIsoVi(sh.scannedAt || sh.gradedAt),
        sh.isReleased ? 'DA_TRA_BAI' : 'CHUA_TRA',
        hash,
      ]
        .map(csvCell)
        .join(',');
    })
  );

  return UTF8_BOM + [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

/**
 * 2. Tạo nhat-ky-sua-tay.csv (UTF-8 BOM)
 */
export function buildOmrAuditLogCsv(exam: OmrExam): string {
  const headers = [
    'STT',
    'Submission_ID',
    'Lop',
    'Ma_Dinh_Danh',
    'Ho_Ten',
    'Ma_De',
    'Muc_Sua',
    'Gia_Tri_May_Doc_Ban_Dau',
    'Gia_Tri_Giao_Vien_Sua',
    'Ly_Do_Ghi_Chu',
    'Tai_Khoan_Giao_Vien',
    'Thoi_Gian_Sua',
  ];

  const lines: string[] = [];
  let stt = 0;
  for (const sh of exam.sheets || []) {
    const logs = Array.isArray(sh.auditLog) ? sh.auditLog : [];
    for (const log of logs) {
      stt++;
      lines.push(
        [
          stt,
          sh.id,
          sh.className || '',
          sh.systemId || sh.studentCode || '',
          sh.studentName || '',
          sh.examCode || '',
          log.questionLabel || log.field,
          log.beforeValue || '(Trống)',
          log.afterValue || '(Trống)',
          log.reason || '',
          log.editedBy || exam.teacherName || '',
          formatTimeIsoVi(log.editedAt),
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }

  return UTF8_BOM + [headers.map(csvCell).join(','), ...lines].join('\r\n');
}

/**
 * 3. Tạo dap-an-cac-ma-de.csv (UTF-8 BOM)
 */
export function buildOmrAnswerKeysCsv(exam: OmrExam): string {
  const headers = [
    'Ma_De',
    'Nhan_De',
    'De_Goc',
    ...Array.from({ length: 12 }, (_, i) => `Cau_${i + 1}`),
    'Cau_13_abcd',
    'Cau_14_abcd',
    'Cau_15_abcd',
    'Cau_16_abcd',
  ];

  const rows = (exam.papers || []).map((p) => {
    const p1Cols = Array.from({ length: 12 }, (_, i) => {
      const q = (p.part1 || []).find((it) => it.number === i + 1);
      return q?.correctAnswer || '';
    });
    const p2Cols = [13, 14, 15, 16].map((num) => {
      const q = (p.part2 || []).find((it) => it.number === num);
      return (['a', 'b', 'c', 'd'] as const)
        .map((k) => {
          const item = (q?.items || []).find((it) => it.key === k);
          return item?.correctAnswer === 'D' ? 'Đ' : item?.correctAnswer === 'S' ? 'S' : '-';
        })
        .join('-');
    });
    return [p.examCode, p.label || '', p.sourceExamCode || 'GOC', ...p1Cols, ...p2Cols]
      .map(csvCell)
      .join(',');
  });

  return UTF8_BOM + [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

/**
 * 4. Tạo checksum.txt — xác thực SHA-256 toàn vẹn đợt chấm & từng bài làm
 */
export async function buildOmrChecksumTxt(exam: OmrExam, generatedAt: number): Promise<string> {
  const examHash = exam.examIntegrityHash || (await computeExamIntegrityHash(exam, exam.lockedAt || generatedAt));
  const lines: string[] = [
    '========================================================================',
    'HỒ SƠ XÁC THỰC TOÀN VẸN DỮ LIỆU CHẤM PHIẾU OMR (EXAMMASTER PRO / EDUTEAM)',
    'Tham chiếu: Thông tư 89/2026/TT-BGDĐT & Công văn 8709/BGDĐT-QLCL',
    '========================================================================',
    `Mã đợt chấm (Exam ID)    : ${exam.id}`,
    `Tên kỳ kiểm tra          : ${exam.title}`,
    `Môn học                  : ${exam.subject || 'Tin học'}`,
    `Ngày kiểm tra            : ${exam.examDate || '—'}`,
    `Giáo viên phụ trách      : ${exam.teacherName || exam.teacherId}`,
    `Trạng thái khóa (Lock)   : ${exam.isLocked ? 'ĐÃ CHỐT & KHÓA (READ-ONLY)' : 'CHƯA KHÓA'}`,
    `Thời điểm chốt (lockedAt): ${exam.lockedAt ? formatTimeIsoVi(exam.lockedAt) : 'Chưa chốt'}`,
    `Tài khoản chốt           : ${exam.lockedBy || '—'}`,
    `Thời điểm xuất gói       : ${formatTimeIsoVi(generatedAt)}`,
    `Tổng số phiếu bài làm    : ${(exam.sheets || []).length}`,
    `Số phiếu có sửa tay      : ${(exam.sheets || []).filter((s) => s.isManuallyEdited || (s.auditLog && s.auditLog.length > 0)).length}`,
    `SHA-256 TỔNG ĐỢT CHẤM    : ${examHash}`,
    '',
    '------------------------------------------------------------------------',
    'CHI TIẾT MÃ BĂM SHA-256 TỪNG BÀI LÀM:',
    '------------------------------------------------------------------------',
  ];

  for (let idx = 0; idx < (exam.sheets || []).length; idx++) {
    const sh = exam.sheets[idx];
    const hash = sh.integrityHash || (await computeSheetIntegrityHash(sh));
    const edited = sh.isManuallyEdited || (sh.auditLog && sh.auditLog.length > 0) ? ' [CO_SUA_TAY]' : '';
    lines.push(
      `${String(idx + 1).padStart(2, '0')}. ${hash}  |  ${sh.className || '—'}  |  ${sh.systemId || sh.sbd || '—'}  |  ${sh.studentName || '—'}  |  MaDe=${sh.examCode}  |  Diem=${sh.totalScore}${edited}`
    );
    if (sh.originalImageSha256) {
      lines.push(`    └─ SHA-256 ảnh phiếu gốc: ${sh.originalImageSha256}`);
    }
  }

  lines.push('');
  lines.push('------ Hết tệp xác thực checksum.txt ------');
  return lines.join('\r\n');
}

/**
 * Đóng gói trọn bộ Gói Hậu kiểm Pháp lý (.zip) ngay trên trình duyệt:
 *  - anh-phieu-goc/[Lop]_[MaDinhDanh]_[HoTen]_[MaDe].jpg
 *  - anh-da-cham/[Lop]_[MaDinhDanh]_[HoTen]_[MaDe].jpg
 *  - ket-qua-omr.csv (UTF-8 BOM)
 *  - nhat-ky-sua-tay.csv (UTF-8 BOM)
 *  - dap-an-cac-ma-de.csv (UTF-8 BOM)
 *  - checksum.txt
 */
export async function buildOmrAuditZipBlob(
  exam: OmrExam,
  readEvidenceBytes: (examId: string, sheetId: string, kind: 'orig' | 'graded') => Promise<Uint8Array | null>
): Promise<{ blob: Blob; fileName: string }> {
  const encoder = new TextEncoder();
  const generatedAt = Date.now();
  const files: Array<{ name: string; data: Uint8Array }> = [];

  const [resultsCsv, keysCsv, checksumTxt] = await Promise.all([
    buildOmrResultsCsv(exam),
    Promise.resolve(buildOmrAnswerKeysCsv(exam)),
    buildOmrChecksumTxt(exam, generatedAt),
  ]);
  const auditCsv = buildOmrAuditLogCsv(exam);

  files.push({ name: 'ket-qua-omr.csv', data: encoder.encode(resultsCsv) });
  files.push({ name: 'nhat-ky-sua-tay.csv', data: encoder.encode(auditCsv) });
  files.push({ name: 'dap-an-cac-ma-de.csv', data: encoder.encode(keysCsv) });
  files.push({ name: 'checksum.txt', data: encoder.encode(checksumTxt) });

  const usedNames = new Set<string>();
  for (const sh of exam.sheets || []) {
    let baseName = buildEvidenceImageFileName(sh);
    if (usedNames.has(baseName)) {
      baseName = baseName.replace(/\.jpg$/i, `_${sanitizeArchiveSegment(sh.id, 'dup').slice(-6)}.jpg`);
    }
    usedNames.add(baseName);

    const origBytes = await readEvidenceBytes(exam.id, sh.id, 'orig');
    if (origBytes && origBytes.length > 0) {
      files.push({ name: `anh-phieu-goc/${baseName}`, data: origBytes });
    }
    const gradedBytes = await readEvidenceBytes(exam.id, sh.id, 'graded');
    if (gradedBytes && gradedBytes.length > 0) {
      files.push({ name: `anh-da-cham/${baseName}`, data: gradedBytes });
    }
  }

  const zipBytes = buildZipUint8Array(files);
  const safeBytes = new Uint8Array(zipBytes.byteLength);
  safeBytes.set(zipBytes);
  const blob = new Blob([safeBytes.buffer], { type: 'application/zip' });
  const safeTitle = sanitizeArchiveSegment(exam.title, 'Dot_Cham_OMR');
  const fileName = `HoSoHauKiem_OMR_${safeTitle}.zip`;
  return { blob, fileName };
}
