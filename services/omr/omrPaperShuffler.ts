import type {
  OmrExam,
  OmrPaperConfig,
  OmrPart1Question,
  OmrPart2Question,
  OmrPart2SubItem,
  OmrStudentAssignment,
  Part1Choice,
} from './omrV32';

export interface ShuffleOptions {
  count: number; // Số mã đề cần tạo thêm (VD: 3 để cùng đề gốc thành 4 mã đề)
  startCode: string; // Mã đề bắt đầu (4 chữ số, VD: '0902' hoặc '0911')
  shufflePart1Order: boolean;
  shufflePart1Options: boolean;
  shufflePart2Order: boolean;
  shufflePart2SubItems: boolean;
  baseVariantName?: string; // VD: 'Đề A' -> nhãn "Khối 9 - Đề A (Mã 0902)"
}

function fisherYates<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTT22Level(score: number): string {
  if (score >= 8) return 'Mức Tốt';
  if (score >= 6.5) return 'Mức Khá';
  if (score >= 5) return 'Mức Đạt';
  return 'Chưa đạt';
}

/**
 * Xáo 1 đề gốc thành 1 mã đề độc lập mới:
 * - Giữ nguyên độ chính xác của đáp án đúng sau khi xáo thứ tự câu & xáo A/B/C/D, a/b/c/d
 * - Lưu thành OmrPaperConfig độc lập để khi chấm & trả bài cho học sinh,
 *   thứ tự câu hỏi và phương án LUÔN giữ đúng theo mã đề của học sinh.
 */
export function shuffleOmrPaper(
  source: OmrPaperConfig,
  targetCode: string,
  opts: {
    shufflePart1Order: boolean;
    shufflePart1Options: boolean;
    shufflePart2Order: boolean;
    shufflePart2SubItems: boolean;
    label?: string;
  }
): OmrPaperConfig {
  const letters: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
  const subKeys: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

  // 1. Xáo Phần I (12 câu)
  const p1Ordered = opts.shufflePart1Order ? fisherYates(source.part1) : [...source.part1];
  const part1: OmrPart1Question[] = p1Ordered.map((q, idx) => {
    const newNumber = idx + 1;
    const rawOpts = q.options || {};
    const populatedKeys = letters.filter((k) => Boolean(rawOpts[k] && String(rawOpts[k]).trim()));

    if (opts.shufflePart1Options && populatedKeys.length >= 2) {
      // Chỉ xáo 4 phương án A/B/C/D nếu có nội dung phương án để tránh mất khớp đáp án
      const entries = letters.map((k) => ({
        oldKey: k,
        text: rawOpts[k] || '',
        isCorrect: q.correctAnswer === k,
      }));
      const shuffledEntries = fisherYates(entries);
      const newOptions: { A?: string; B?: string; C?: string; D?: string } = {};
      let newCorrect: Part1Choice = '';
      shuffledEntries.forEach((entry, pos) => {
        const newKey = letters[pos];
        if (entry.text) newOptions[newKey] = entry.text;
        if (entry.isCorrect) newCorrect = newKey;
      });
      return {
        number: newNumber,
        prompt: q.prompt,
        options: newOptions,
        correctAnswer: newCorrect,
      };
    }

    return {
      number: newNumber,
      prompt: q.prompt,
      options: q.options ? { ...q.options } : undefined,
      correctAnswer: q.correctAnswer,
    };
  });

  // 2. Xáo Phần II (Câu 13..16 và các ý a, b, c, d)
  const p2Ordered = opts.shufflePart2Order ? fisherYates(source.part2) : [...source.part2];
  const part2: OmrPart2Question[] = p2Ordered.map((q, idx) => {
    const newNumber = 13 + idx;
    const rawItems = Array.isArray(q.items) ? q.items : [];
    const orderedItems = opts.shufflePart2SubItems ? fisherYates(rawItems) : [...rawItems];
    const items: OmrPart2SubItem[] = orderedItems.map((it, subIdx) => ({
      key: subKeys[subIdx] || it.key,
      prompt: it.prompt,
      correctAnswer: it.correctAnswer,
    }));
    return {
      number: newNumber,
      prompt: q.prompt,
      items,
    };
  });

  const rawDigits = String(targetCode || '').replace(/\D/g, '');
  const cleanCode =
    rawDigits.length === 4 ? rawDigits : rawDigits.slice(0, 3).padStart(3, '0');
  const gradeLabel = source.grade ? `Khối ${source.grade}` : '';
  const baseTag = source.variant ? `Đề ${source.variant}` : `Đề gốc ${source.examCode}`;
  const defaultLabel = [gradeLabel, `${baseTag} (Mã ${cleanCode})`].filter(Boolean).join(' - ');

  const part3ShortAnswer = Array.isArray(source.part3ShortAnswer) && source.part3ShortAnswer.length > 0
    ? (opts.shufflePart1Order ? fisherYates(source.part3ShortAnswer) : [...source.part3ShortAnswer]).map((q, idx) => ({
        ...q,
        number: 17 + idx,
      }))
    : undefined;

  return {
    examCode: cleanCode,
    label: opts.label || defaultLabel,
    grade: source.grade ?? null,
    variant: source.variant || 'A',
    sourceExamCode: source.examCode,
    essayPrompt: source.essayPrompt || '',
    part1,
    part2,
    ...(part3ShortAnswer ? { part3ShortAnswer } : {}),
  };
}

/**
 * Tạo hàng loạt N mã đề xáo từ 1 đề gốc, tự động bỏ qua mã đã tồn tại.
 */
export function generateShuffledPaperBatch(
  source: OmrPaperConfig,
  existingCodes: string[],
  opts: ShuffleOptions
): OmrPaperConfig[] {
  const used = new Set(existingCodes.map((c) => String(c || '').trim()));
  const count = Math.max(1, Math.min(12, Math.floor(Number(opts.count) || 3)));
  const rawStart = String(opts.startCode || '').replace(/\D/g, '');
  const codeLen = rawStart.length === 4 ? 4 : 3;
  let cursor = parseInt(rawStart, 10);
  if (Number.isNaN(cursor) || cursor < 1) {
    const baseDigits = String(source.examCode || '101').replace(/\D/g, '');
    const baseNum = parseInt(baseDigits, 10);
    cursor = Number.isNaN(baseNum) ? 102 : baseNum + 1;
  }

  const generated: OmrPaperConfig[] = [];
  let guard = 0;
  while (generated.length < count && guard < 100) {
    guard++;
    const codeStr = String(cursor).padStart(codeLen, '0').slice(-codeLen);
    cursor++;
    if (used.has(codeStr)) continue;
    used.add(codeStr);

    const gradePart = source.grade ? `Khối ${source.grade}` : '';
    const baseName = opts.baseVariantName?.trim() || (source.variant ? `Đề ${source.variant}` : `Đề gốc ${source.examCode}`);
    const label = [gradePart, `${baseName} (Mã ${codeStr})`].filter(Boolean).join(' - ');

    generated.push(
      shuffleOmrPaper(source, codeStr, {
        shufflePart1Order: opts.shufflePart1Order,
        shufflePart1Options: opts.shufflePart1Options,
        shufflePart2Order: opts.shufflePart2Order,
        shufflePart2SubItems: opts.shufflePart2SubItems,
        label,
      })
    );
  }

  return generated;
}

/**
 * Mở cửa sổ In / Lưu PDF cho Bộ đề đã xáo (dành cho Giáo viên phát cho học sinh + kèm Bảng đáp án).
 */
export function openPrintableShuffledPapersWindow(params: {
  exam: OmrExam;
  papers: OmrPaperConfig[];
  includeAnswerKey?: boolean;
  agencyName?: string;
  schoolName?: string;
  durationText?: string;
}): boolean {
  if (typeof window === 'undefined' || !params.papers.length) return false;
  const win = window.open('', '_blank', 'width=960,height=1100');
  if (!win) return false;

  const {
    exam,
    papers,
    includeAnswerKey = true,
    agencyName = 'UBND PHƯỜNG HẢI CHÂU',
    schoolName = 'TRƯỜNG TRUNG HỌC CƠ SỞ\nLÊ HỒNG PHONG',
    durationText = 'Thời gian làm bài: 45 phút (Không kể thời gian giao đề)',
  } = params;
  const p1Total = Math.round(12 * (exam.scoring?.part1PointsPerQuestion || 0.25) * 100) / 100;
  const p2Total =
    exam.scoring?.part2Mode === 'PROGRESSIVE_2025'
      ? 4
      : Math.round(16 * (exam.scoring?.part2PointsPerItem || 0.25) * 100) / 100;
  const essayMax = exam.scoring?.essayMaxPoints ?? 3;

  const paperPagesHtml = papers
    .map((paper, pIdx) => {
      const p1Html = paper.part1
        .map((q) => {
          const opts = q.options || {};
          const keys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
          const populated = keys.filter((k) => Boolean(opts[k]));
          const maxLen = populated.reduce((m, k) => Math.max(m, String(opts[k] || '').length), 0);
          // Bám chuẩn Word đề THCS: phương án ngắn (<= 34 ký tự) xếp 2 cột gọn; phương án dài xếp 1 cột mỗi dòng 1 ý
          const useTwoCol = populated.length > 0 && maxLen <= 34;
          const optsHtml =
            populated.length > 0
              ? `<div class="${useTwoCol ? 'opts-grid-2' : 'opts-list-1'}">${keys
                  .map((k) =>
                    opts[k]
                      ? `<div class="opt-item"><strong>${k}.</strong> ${escapeHtml(opts[k])}</div>`
                      : ''
                  )
                  .join('')}</div>`
              : '';
          return `<div class="q-block">
            <div class="q-title"><strong>Câu ${q.number}.</strong> ${escapeHtml(q.prompt)}</div>
            ${optsHtml}
          </div>`;
        })
        .join('');

      const p2Html = paper.part2
        .map((q) => {
          const itemsHtml = (q.items || [])
            .map(
              (it) =>
                `<div class="sub-item"><strong>${it.key})</strong> ${escapeHtml(it.prompt)}</div>`
            )
            .join('');
          return `<div class="q-block">
            <div class="q-title"><strong>Câu ${q.number}.</strong> ${escapeHtml(q.prompt)}</div>
            <div class="sub-list">${itemsHtml}</div>
          </div>`;
        })
        .join('');

      const p3List = Array.isArray(paper.part3ShortAnswer) ? paper.part3ShortAnswer.filter((q) => q.prompt?.trim()) : [];
      const p3Points = p3List.reduce((sum, q) => sum + (q.points ?? (exam.scoring?.part3PointsPerQuestion ?? 0.25)), 0);
      const shortAnswerHtml = p3List.length > 0
        ? `<section class="section">
            <h2 class="sec-title">III. TRẮC NGHIỆM TRẢ LỜI NGẮN / ĐIỀN KHUYẾT (${p3Points.toFixed(1).replace('.', ',')} điểm)</h2>
            <p class="sec-note">Thí sinh điền kết quả ngắn gọn vào chỗ trống tương ứng:</p>
            ${p3List
              .map(
                (q) => `<div class="q-block">
                  <div class="q-title"><strong>Câu ${q.number}.</strong> ${escapeHtml(q.prompt)}</div>
                  <div style="margin:4px 0 6px 14px; font-style:italic;">Trả lời: ............................................................................................</div>
                </div>`
              )
              .join('')}
          </section>`
        : '';

      const rawEssay = String(paper.essayPrompt || '').trim();
      const hasFlowchartFrame = /vẽ\s+sơ\s+đồ\s+khối\s+vào\s+khung/i.test(rawEssay);
      const cleanedEssay = rawEssay.replace(/\|\s*Vẽ sơ đồ khối vào khung dưới đây\s*:?\s*\|/gi, '').trim();
      const essayRoman = p3List.length > 0 ? 'IV' : 'III';
      const essayHtml = `${shortAnswerHtml}${
        rawEssay
          ? `<section class="section">
            <h2 class="sec-title">${essayRoman}. TỰ LUẬN (${essayMax.toFixed(1).replace('.', ',')} điểm)</h2>
            <div class="essay-box">${escapeHtml(cleanedEssay).replace(/\n/g, '<br/>')}</div>
            ${
              hasFlowchartFrame
                ? `<div class="draw-frame"><div class="draw-frame-title">Vẽ sơ đồ khối vào khung dưới đây:</div></div>`
                : ''
            }
          </section>`
          : ''
      }`;

      const variantTag = paper.variant ? `ĐỀ ${paper.variant}` : '';
      const isShuffled3 = String(paper.examCode || '').length === 3;
      const codeLine = isShuffled3
        ? `${variantTag ? `${variantTag} – ` : ''}MÃ ĐỀ: ${paper.examCode}`
        : `${variantTag || `MÃ ĐỀ ${paper.examCode}`} (${paper.examCode})`;

      return `<div class="exam-page ${pIdx < papers.length - 1 || includeAnswerKey ? 'page-break' : ''}">
        <table class="header-tbl">
          <tr>
            <td style="width:43%; text-align:center; vertical-align:top;">
              <div style="font-size:11.5pt; text-transform:uppercase;">${escapeHtml(agencyName)}</div>
              <div style="font-weight:700; font-size:11.5pt; text-transform:uppercase; margin-top:2px;">${escapeHtml(schoolName).replace(/\n/g, '<br/>')}</div>
              <div class="school-underline"></div>
            </td>
            <td style="width:57%; text-align:center; vertical-align:top;">
              <div style="font-weight:700; font-size:12pt; text-transform:uppercase;">${escapeHtml(exam.title)}</div>
              <div style="font-weight:700; font-size:12pt; text-transform:uppercase; margin-top:2px;">MÔN: ${escapeHtml(exam.subject || 'TIN HỌC').toUpperCase()}${paper.grade ? ` – LỚP ${paper.grade}` : ''}</div>
              <div style="font-style:italic; font-size:11pt; margin-top:2px;">${escapeHtml(durationText)}</div>
              <div class="code-badge">${escapeHtml(codeLine)}</div>
            </td>
          </tr>
        </table>
        <div class="student-line">
          <span>Họ và tên học sinh: ........................................................................</span>
          <span>Lớp${paper.grade ? ` ${paper.grade}/` : ': '}................</span>
          <span>SBD: ......................</span>
        </div>

        <section class="section">
          <h2 class="sec-title">I. TRẮC NGHIỆM 1 ĐÁP ÁN (${p1Total.toFixed(1).replace('.', ',')} điểm)</h2>
          <p class="sec-note">Mỗi câu hỏi học sinh chỉ chọn 01 phương án đúng nhất:</p>
          <table class="ans-grid">
            <tr>${Array.from({ length: 12 }, (_, i) => `<th>Câu ${i + 1}</th>`).join('')}</tr>
            <tr>${Array.from({ length: 12 }, () => `<td style="height:24px;">&nbsp;</td>`).join('')}</tr>
          </table>
          ${p1Html}
        </section>

        <section class="section">
          <h2 class="sec-title">II. TRẮC NGHIỆM ĐÚNG - SAI (${p2Total.toFixed(1).replace('.', ',')} điểm)</h2>
          <p class="sec-note">Trong mỗi ý a), b), c), d) ở mỗi câu, học sinh chọn Đúng (Đ) hoặc Sai (S):</p>
          <table class="ans-grid">
            <tr>
              <th style="width:14%;">Câu hỏi</th>
              <th colspan="4">Câu 13</th>
              <th colspan="4">Câu 14</th>
              <th colspan="4">Câu 15</th>
              <th colspan="4">Câu 16</th>
            </tr>
            <tr>
              <th>Lệnh hỏi</th>
              ${Array.from({ length: 4 }, () => `<th>a</th><th>b</th><th>c</th><th>d</th>`).join('')}
            </tr>
            <tr>
              <th>Điền (Đ/S)</th>
              ${Array.from({ length: 16 }, () => `<td style="height:24px;">&nbsp;</td>`).join('')}
            </tr>
          </table>
          ${p2Html}
        </section>

        ${essayHtml}
        <div class="end-mark">------Hết------</div>
      </div>`;
    })
    .join('');

  const answerKeyHtml = includeAnswerKey
    ? `<div class="exam-page">
        <table class="header-tbl">
          <tr>
            <td style="width:43%; text-align:center; vertical-align:top;">
              <div style="font-size:11.5pt; text-transform:uppercase;">${escapeHtml(agencyName)}</div>
              <div style="font-weight:700; font-size:11.5pt; text-transform:uppercase; margin-top:2px;">${escapeHtml(schoolName).replace(/\n/g, '<br/>')}</div>
              <div class="school-underline"></div>
            </td>
            <td style="width:57%; text-align:center; vertical-align:top;">
              <div style="font-weight:700; font-size:12pt; text-transform:uppercase;">HƯỚNG DẪN CHẤM ${escapeHtml(exam.title)}</div>
              <div style="font-weight:700; font-size:12pt; text-transform:uppercase; margin-top:2px;">MÔN: ${escapeHtml(exam.subject || 'TIN HỌC').toUpperCase()}</div>
              <div style="font-style:italic; font-size:11pt; margin-top:2px;">(Bảng tổng hợp đáp án ${papers.length} đề / mã đề)</div>
            </td>
          </tr>
        </table>
        <h3 class="sec-title" style="margin-top:12px;">I. ĐÁP ÁN TRẮC NGHIỆM 1 ĐÁP ÁN (${p1Total.toFixed(1).replace('.', ',')} điểm — mỗi câu đúng ${(exam.scoring?.part1PointsPerQuestion ?? 0.25).toString().replace('.', ',')}đ)</h3>
        <table class="key-tbl">
          <thead>
            <tr>
              <th>Mã đề</th>
              ${Array.from({ length: 12 }, (_, i) => `<th>${i + 1}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${papers
              .map(
                (p) => `<tr>
                  <td><strong>${escapeHtml(p.examCode)}</strong></td>
                  ${p.part1.map((q) => `<td><strong>${escapeHtml(q.correctAnswer || '—')}</strong></td>`).join('')}
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
        <h3 class="sec-title" style="margin-top:16px;">II. ĐÁP ÁN TRẮC NGHIỆM ĐÚNG - SAI (${p2Total.toFixed(1).replace('.', ',')} điểm)</h3>
        <table class="key-tbl">
          <thead>
            <tr>
              <th>Mã đề</th>
              <th>Câu 13 (a – b – c – d)</th>
              <th>Câu 14 (a – b – c – d)</th>
              <th>Câu 15 (a – b – c – d)</th>
              <th>Câu 16 (a – b – c – d)</th>
            </tr>
          </thead>
          <tbody>
            ${papers
              .map(
                (p) => `<tr>
                  <td><strong>${escapeHtml(p.examCode)}</strong></td>
                  ${p.part2
                    .map(
                      (q) =>
                        `<td>${q.items
                          .map((it) => (it.correctAnswer === 'D' ? 'Đúng' : it.correctAnswer === 'S' ? 'Sai' : '—'))
                          .join(' – ')}</td>`
                    )
                    .join('')}
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    : '';

  win.document.open();
  win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>In Bộ Đề (${papers.map((p) => p.examCode).join(', ')}) - ${escapeHtml(exam.title)}</title>
  <style>
    @page { size: A4; margin: 15mm 15mm 15mm 18mm; }
    * { box-sizing: border-box; }
    body { font-family: "Times New Roman", Times, serif; font-size: 12.5pt; line-height: 1.38; color: #000; margin: 0; padding: 0; background: #f1f5f9; }
    .toolbar { position: sticky; top: 0; z-index: 100; background: #0f172a; color: #fff; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; font-family: system-ui, sans-serif; font-size: 13px; }
    .toolbar button { background: #10b981; color: #fff; border: 0; border-radius: 8px; padding: 8px 16px; font-weight: 700; cursor: pointer; margin-left: 8px; }
    .toolbar button.sec { background: #475569; }
    .exam-page { background: #fff; max-width: 210mm; margin: 16px auto; padding: 15mm 15mm 15mm 18mm; box-shadow: 0 2px 10px rgba(0,0,0,0.08); }
    .header-tbl { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    .header-tbl td { border: 0; padding: 2px 4px; }
    .school-underline { width: 92px; border-bottom: 1.2px solid #000; margin: 5px auto 0; }
    .code-badge { display: inline-block; margin-top: 5px; padding: 2px 12px; border: 1.2px solid #000; font-weight: 700; font-size: 11.5pt; letter-spacing: 0.3px; }
    .student-line { display: flex; justify-content: space-between; gap: 8px; font-size: 12pt; margin: 8px 0 10px; }
    .section { margin-top: 10px; }
    .sec-title { font-size: 12.5pt; font-weight: 700; margin: 0 0 3px; text-transform: uppercase; }
    .sec-note { font-style: italic; font-size: 11.5pt; margin: 0 0 6px; }
    .ans-grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5pt; text-align: center; }
    .ans-grid th, .ans-grid td { border: 1px solid #000; padding: 3px 2px; }
    .q-block { margin-bottom: 7px; break-inside: avoid; }
    .q-title { margin-bottom: 2px; text-align: justify; }
    .opts-list-1 { padding-left: 14px; }
    .opts-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; padding-left: 14px; }
    .opt-item { text-align: justify; margin-bottom: 1px; }
    .sub-list { padding-left: 14px; }
    .sub-item { margin-bottom: 2px; text-align: justify; }
    .essay-box { text-align: justify; margin-top: 4px; }
    .draw-frame { margin-top: 8px; border: 1px solid #000; min-height: 185px; padding: 6px 10px; break-inside: avoid; }
    .draw-frame-title { font-style: italic; font-size: 11pt; }
    .end-mark { text-align: center; font-weight: 700; margin-top: 14px; font-size: 12pt; }
    .key-tbl { width: 100%; border-collapse: collapse; font-size: 11pt; text-align: center; margin-top: 6px; }
    .key-tbl th, .key-tbl td { border: 1px solid #000; padding: 5px 4px; }
    .key-tbl th { background: #f1f5f9; }
    .page-break { page-break-after: always; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .exam-page { margin: 0; padding: 0; max-width: none; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>Bộ đề kiểm tra (${papers.length} đề/mã đề):</strong> ${escapeHtml(papers.map((p) => p.examCode).join(', '))}</div>
    <div>
      <button onclick="window.print()">🖨️ In / Lưu PDF</button>
      <button class="sec" onclick="window.close()">Đóng</button>
    </div>
  </div>
  ${paperPagesHtml}
  ${answerKeyHtml}
</body>
</html>`);
  win.document.close();
  return true;
}

export interface StudentPeriodicExamPrintData {
  examTitle: string;
  subject: string;
  examDate: string;
  examCode: string;
  examLabel: string;
  studentName?: string;
  systemId?: string;
  sbd: string;
  className: string;
  part1Score: number;
  part2Score: number;
  essayScore: number;
  essayMaxPoints?: number;
  essayPrompt?: string;
  totalScore: number;
  maxScore: number;
  part1CorrectCount: number;
  part2CorrectItemCount: number;
  part1Details: Array<{
    number: number;
    prompt: string;
    options?: { A?: string; B?: string; C?: string; D?: string };
    selectedKey?: string;
    selected: string;
    isCorrect: boolean;
    points: number;
    maxPoints: number;
  }>;
  part2Details: Array<{
    number: number;
    prompt: string;
    points: number;
    maxPoints: number;
    items: Array<{
      key: string;
      prompt: string;
      selected: string;
      isCorrect: boolean;
    }>;
  }>;
}

/**
 * Mở cửa sổ Xuất PDF bài kiểm tra định kỳ cho Học sinh / Phụ huynh.
 * CAM KẾT: Giữ nguyên 100% thứ tự câu hỏi và phương án theo đúng MÃ ĐỀ của học sinh.
 */
export function openPrintableStudentExamPdfWindow(
  pex: StudentPeriodicExamPrintData,
  fallbackStudentName?: string,
  fallbackSystemId?: string
): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=940,height=1080');
  if (!win) return false;

  const studentName = pex.studentName || fallbackStudentName || 'Học sinh';
  const systemId = pex.systemId || fallbackSystemId || '';
  const tt22 = getTT22Level(pex.totalScore);
  const essayMax = pex.essayMaxPoints ?? 3;
  const p1MaxTotal = Math.round(pex.part1Details.reduce((s, q) => s + (q.maxPoints || 0), 0) * 100) / 100 || 3;
  const p2MaxTotal = Math.round(pex.part2Details.reduce((s, q) => s + (q.maxPoints || 0), 0) * 100) / 100 || 4;

  const part1Html = pex.part1Details
    .map((q) => {
      const opts = q.options || {};
      const keys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
      const hasOpts = keys.some((k) => Boolean(opts[k]));
      const chosenKey =
        q.selectedKey ||
        (['A', 'B', 'C', 'D'].includes(String(q.selected || '').trim().charAt(0).toUpperCase())
          ? String(q.selected || '').trim().charAt(0).toUpperCase()
          : '');

      const optsHtml = hasOpts
        ? `<div class="opts-grid">${keys
            .map((k) => {
              if (!opts[k]) return '';
              const isChosen = chosenKey === k;
              const cls = isChosen ? (q.isCorrect ? 'opt-item opt-correct' : 'opt-item opt-wrong') : 'opt-item';
              const tag = isChosen ? (q.isCorrect ? ' ✓' : ' ✗') : '';
              return `<div class="${cls}"><strong>${k}.</strong> ${escapeHtml(opts[k])}${tag}</div>`;
            })
            .join('')}</div>`
        : '';

      const titleText =
        q.prompt && q.prompt.trim().toLowerCase() !== `câu ${q.number}`
          ? `<strong>Câu ${q.number}.</strong> ${escapeHtml(q.prompt)}`
          : `<strong>Câu ${q.number}.</strong>`;

      return `<div class="q-card">
        <div class="q-head">
          <div class="q-title">${titleText}</div>
          <div class="q-meta">
            <span class="pts-pill">${q.points}/${q.maxPoints}đ</span>
            <span class="badge ${q.isCorrect ? 'badge-ok' : 'badge-err'}">${q.isCorrect ? '✓ Đúng' : '✗ Sai'}</span>
          </div>
        </div>
        ${optsHtml}
        <div class="chosen-line">Phương án em chọn: <strong class="${q.isCorrect ? 'txt-ok' : 'txt-err'}">${escapeHtml(q.selected || '(Chưa tô)')}</strong></div>
      </div>`;
    })
    .join('');

  const part2Html = pex.part2Details
    .map((q) => {
      const rows = (q.items || [])
        .map(
          (sub) => `<tr>
            <td style="width:72%; text-align:justify;"><strong>${escapeHtml(sub.key)})</strong> ${escapeHtml(sub.prompt)}</td>
            <td style="width:14%; text-align:center; font-weight:700;">${escapeHtml(sub.selected)}</td>
            <td style="width:14%; text-align:center;"><span class="badge ${sub.isCorrect ? 'badge-ok' : 'badge-err'}">${sub.isCorrect ? '✓ Đúng' : '✗ Sai'}</span></td>
          </tr>`
        )
        .join('');
      return `<div class="q-card">
        <div class="q-head">
          <div class="q-title"><strong>Câu ${q.number}.</strong> ${escapeHtml(q.prompt)}</div>
          <div class="q-meta"><span class="pts-pill">${q.points}/${q.maxPoints}đ</span></div>
        </div>
        <table class="p2-tbl">
          <thead>
            <tr>
              <th style="text-align:left;">Nội dung lệnh hỏi</th>
              <th>Em chọn</th>
              <th>Kết quả</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    })
    .join('');

  const essaySectionHtml = `<section class="section">
    <h2 class="sec-title">III. TỰ LUẬN (${pex.essayScore}/${essayMax} điểm)</h2>
    <div class="q-card">
      ${
        pex.essayPrompt
          ? `<div class="essay-prompt">${escapeHtml(pex.essayPrompt).replace(/\n/g, '<br/>')}</div>`
          : `<div class="essay-prompt" style="font-style:italic; color:#475569;">Phần tự luận làm trực tiếp trên giấy thi và được Giáo viên chấm trực tiếp.</div>`
      }
      <div class="essay-score-bar">Điểm phần Tự luận giáo viên chấm: <strong>${pex.essayScore} / ${essayMax} điểm</strong></div>
    </div>
  </section>`;

  win.document.open();
  win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Bài kiểm tra - ${escapeHtml(studentName)} - Mã đề ${escapeHtml(pex.examCode)}</title>
  <style>
    @page { size: A4; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "Times New Roman", Times, serif; font-size: 11pt; line-height: 1.4; color: #0f172a; margin: 0; padding: 0; background: #f1f5f9; }
    .toolbar { position: sticky; top: 0; z-index: 100; background: #0f172a; color: #fff; padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; font-family: system-ui, sans-serif; font-size: 13px; }
    .toolbar button { background: #0d9488; color: #fff; border: 0; border-radius: 8px; padding: 8px 16px; font-weight: 700; cursor: pointer; margin-left: 8px; }
    .toolbar button.sec { background: #475569; }
    .sheet { background: #fff; max-width: 210mm; margin: 14px auto; padding: 12mm 14mm; box-shadow: 0 2px 10px rgba(0,0,0,0.08); }
    .top-box { border: 1.5px solid #1e293b; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px; }
    .top-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; }
    .exam-title { font-size: 13pt; font-weight: 700; text-transform: uppercase; margin: 0; }
    .exam-sub { font-size: 10.5pt; color: #334155; margin-top: 2px; }
    .code-box { border: 1.5px solid #1e3a8a; background: #eff6ff; color: #1e3a8a; font-weight: 700; padding: 4px 10px; border-radius: 6px; text-align: center; white-space: nowrap; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin-top: 8px; font-size: 10.5pt; }
    .score-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 10px; }
    .score-cell { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; text-align: center; background: #f8fafc; }
    .score-cell.total { border-color: #0d9488; background: #f0fdfa; }
    .score-label { font-size: 9pt; text-transform: uppercase; color: #475569; font-weight: 700; }
    .score-val { font-size: 12.5pt; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .score-cell.total .score-val { color: #0f766e; font-size: 14pt; }
    .section { margin-top: 12px; }
    .sec-title { font-size: 11.5pt; font-weight: 700; text-transform: uppercase; border-bottom: 1.5px solid #334155; padding-bottom: 3px; margin: 0 0 8px; color: #1e293b; }
    .q-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; break-inside: avoid; }
    .q-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .q-title { flex: 1; text-align: justify; }
    .q-meta { display: flex; align-items: center; gap: 5px; white-space: nowrap; }
    .pts-pill { font-size: 9.5pt; font-weight: 700; padding: 1px 6px; border-radius: 4px; background: #e0e7ff; color: #3730a3; }
    .badge { font-size: 9pt; font-weight: 700; padding: 1px 7px; border-radius: 999px; display: inline-block; }
    .badge-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-err { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .opts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; margin-top: 6px; padding-left: 8px; }
    .opt-item { padding: 3px 6px; border-radius: 4px; text-align: justify; }
    .opt-correct { background: #dcfce7; border: 1px solid #4ade80; font-weight: 700; color: #14532d; }
    .opt-wrong { background: #fee2e2; border: 1px solid #f87171; font-weight: 700; color: #7f1d1d; }
    .chosen-line { margin-top: 5px; font-size: 10pt; color: #334155; }
    .txt-ok { color: #166534; }
    .txt-err { color: #991b1b; }
    .p2-tbl { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10.2pt; }
    .p2-tbl th, .p2-tbl td { border: 1px solid #cbd5e1; padding: 4px 6px; }
    .p2-tbl th { background: #f1f5f9; font-weight: 700; }
    .essay-prompt { text-align: justify; margin-bottom: 8px; }
    .essay-score-bar { border-top: 1px dashed #cbd5e1; padding-top: 6px; font-size: 10.5pt; color: #0f766e; }
    .footer-note { margin-top: 12px; text-align: center; font-size: 9.5pt; font-style: italic; color: #64748b; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .sheet { margin: 0; padding: 0; max-width: none; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>Bản xuất bài kiểm tra (PDF)</strong> — Giữ nguyên thứ tự câu hỏi theo <strong>Mã đề ${escapeHtml(pex.examCode)}</strong></div>
    <div>
      <button onclick="window.print()">📄 Lưu PDF / In bài</button>
      <button class="sec" onclick="window.close()">Đóng</button>
    </div>
  </div>
  <div class="sheet">
    <div class="top-box">
      <div class="top-head">
        <div>
          <h1 class="exam-title">${escapeHtml(pex.examTitle)}</h1>
          <div class="exam-sub">Môn: <strong>${escapeHtml(pex.subject || 'Tin học')}</strong>${pex.examDate ? ` • Ngày thi: ${escapeHtml(pex.examDate)}` : ''}</div>
        </div>
        <div class="code-box">
          MÃ ĐỀ: ${escapeHtml(pex.examCode)}<br/>
          <span style="font-size:9pt; font-weight:400;">${escapeHtml(pex.examLabel)}</span>
        </div>
      </div>
      <div class="info-grid">
        <div>Họ và tên: <strong>${escapeHtml(studentName)}</strong></div>
        <div>Lớp: <strong>${escapeHtml(pex.className || '—')}</strong></div>
        <div>Số báo danh: <strong style="font-family:monospace;">${escapeHtml(pex.sbd || '—')}</strong></div>
        <div>Mã định danh: <strong style="font-family:monospace;">${escapeHtml(systemId || '—')}</strong></div>
      </div>
      <div class="score-strip">
        <div class="score-cell">
          <div class="score-label">Phần I (${pex.part1CorrectCount}/12)</div>
          <div class="score-val">${pex.part1Score}/${p1MaxTotal}đ</div>
        </div>
        <div class="score-cell">
          <div class="score-label">Phần II (${pex.part2CorrectItemCount}/16 ý)</div>
          <div class="score-val">${pex.part2Score}/${p2MaxTotal}đ</div>
        </div>
        <div class="score-cell">
          <div class="score-label">Phần III (Tự luận)</div>
          <div class="score-val">${pex.essayScore}/${essayMax}đ</div>
        </div>
        <div class="score-cell total">
          <div class="score-label">Tổng điểm • ${tt22}</div>
          <div class="score-val">${pex.totalScore}/${pex.maxScore}đ</div>
        </div>
      </div>
    </div>

    <section class="section">
      <h2 class="sec-title">I. TRẮC NGHIỆM 1 ĐÁP ÁN (${pex.part1Score}/${p1MaxTotal} điểm)</h2>
      ${part1Html}
    </section>

    <section class="section">
      <h2 class="sec-title">II. TRẮC NGHIỆM ĐÚNG – SAI (${pex.part2Score}/${p2MaxTotal} điểm)</h2>
      ${part2Html}
    </section>

    ${essaySectionHtml}

    <div class="footer-note">
      Bản kết quả bài làm giữ nguyên thứ tự câu hỏi và phương án theo đúng Mã đề ${escapeHtml(pex.examCode)} của học sinh • Xuất từ Hệ thống EduTeam (bimproject.vn).
    </div>
  </div>
</body>
</html>`);
  win.document.close();
  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {}
  }, 300);
  return true;
}

export interface ClassGroupStudentInput {
  studentId: string;
  systemId: string;
  sbd8: string;
  name: string;
  className: string;
}

export interface ClassGroupInput {
  id: string;
  name: string;
  classId?: string;
  className?: string;
  members: Array<{
    studentId?: string;
    systemId?: string;
    name?: string;
  }>;
}

function normKeyVi(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

/**
 * Chia mã đề theo nhóm hiện có của lớp học, ĐẢM BẢO KHÔNG TRÙNG MÃ ĐỀ TRONG CÙNG 1 NHÓM
 * (miễn là số lượng mã đề >= số thành viên lớn nhất trong nhóm).
 */
export function assignExamCodesByClassGroups(params: {
  classId: string;
  className: string;
  students: ClassGroupStudentInput[];
  groups: ClassGroupInput[];
  paperCodes: string[];
}): {
  assignments: OmrStudentAssignment[];
  duplicateWarnings: string[];
  groupCount: number;
  ungroupedCount: number;
} {
  const uniqueCodes = Array.from(
    new Set(params.paperCodes.map((c) => String(c || '').trim()).filter(Boolean))
  );
  if (uniqueCodes.length === 0 || params.students.length === 0) {
    return {
      assignments: [],
      duplicateWarnings: uniqueCodes.length === 0 ? ['Chưa chọn mã đề nào để phát.'] : [],
      groupCount: 0,
      ungroupedCount: params.students.length,
    };
  }

  const normClsId = normKeyVi(params.classId);
  const normClsName = normKeyVi(params.className);

  // Lập bảng tra cứu nhanh học sinh của lớp theo systemId / studentId / name
  const studentBySys = new Map<string, ClassGroupStudentInput>();
  const studentById = new Map<string, ClassGroupStudentInput>();
  const studentByName = new Map<string, ClassGroupStudentInput>();
  params.students.forEach((st) => {
    const sys = String(st.systemId || '').replace(/\D/g, '');
    const sid = normKeyVi(st.studentId);
    const nm = normKeyVi(st.name);
    if (sys) studentBySys.set(sys, st);
    if (sid) studentById.set(sid, st);
    if (nm) studentByName.set(nm, st);
  });

  // Khớp từng học sinh vào nhóm hiện tại của lớp
  const studentGroupName = new Map<string, string>(); // key = studentKey
  const getStKey = (st: ClassGroupStudentInput) =>
    String(st.systemId || st.studentId || normKeyVi(st.name));

  const matchesClassMeta = (g: ClassGroupInput) => {
    const gcName = g.className ? normKeyVi(g.className) : '';
    const gcId = g.classId ? normKeyVi(g.classId) : '';
    return (
      (Boolean(gcName) && (gcName === normClsName || gcName === normClsId)) ||
      (Boolean(gcId) && (gcId === normClsId || gcId === normClsName))
    );
  };

  // Ưu tiên các nhóm khai báo rõ thuộc lớp này, sau đó mới xét nhóm khớp theo thành viên
  const sortedGroups = [...params.groups].sort((a, b) => {
    const aExact = matchesClassMeta(a) ? 0 : 1;
    const bExact = matchesClassMeta(b) ? 0 : 1;
    return aExact - bExact || String(a.name || '').localeCompare(String(b.name || ''), 'vi', { numeric: true });
  });

  for (const g of sortedGroups) {
    if (!Array.isArray(g.members) || g.members.length === 0) continue;
    const gHasClassMeta = Boolean(g.className || g.classId);
    const gMatchesClass = matchesClassMeta(g);
    if (gHasClassMeta && !gMatchesClass) continue;

    for (const m of g.members) {
      const mSys = String(m.systemId || '').replace(/\D/g, '');
      const mSid = normKeyVi(m.studentId);
      const mName = normKeyVi(m.name);
      const matched =
        (mSys && studentBySys.get(mSys)) ||
        (mSid && studentById.get(mSid)) ||
        (mName && studentByName.get(mName));
      if (matched) {
        const key = getStKey(matched);
        if (!studentGroupName.has(key)) {
          studentGroupName.set(key, String(g.name || 'Nhóm').trim());
        }
      }
    }
  }

  // Gom danh sách học sinh theo từng nhóm
  const groupedMap = new Map<string, ClassGroupStudentInput[]>();
  const ungrouped: ClassGroupStudentInput[] = [];
  params.students.forEach((st) => {
    const gName = studentGroupName.get(getStKey(st));
    if (gName) {
      const list = groupedMap.get(gName) || [];
      list.push(st);
      groupedMap.set(gName, list);
    } else {
      ungrouped.push(st);
    }
  });

  const orderedGroupNames = Array.from(groupedMap.keys()).sort((a, b) =>
    a.localeCompare(b, 'vi', { numeric: true })
  );

  // Tạo chuỗi mã đề xen kẽ KHÁC ĐỀ GỐC cho từng nhóm (VD: 101 [Đề A] -> 202 [Đề B] -> 103 [Đề A] -> 201 [Đề B])
  // Đảm bảo 2 bạn ngồi kề nhau trong nhóm vừa khác Mã đề vừa khác Đề gốc tối đa
  const buildInterleavedVariantPool = (codes: string[]): string[] => {
    const byVariant = new Map<string, string[]>();
    codes.forEach((c) => {
      const clean = String(c || '').replace(/\D/g, '');
      // Mã 3 số: chữ số đầu là Đề gốc (1=A, 2=B, 3=C, 4=D); mã 4 số: 2 chữ số cuối là Đề gốc
      const vKey =
        clean.length === 3
          ? clean.charAt(0)
          : clean.length === 4
          ? clean.slice(2, 4)
          : clean;
      const arr = byVariant.get(vKey) || [];
      arr.push(c);
      byVariant.set(vKey, arr);
    });
    const buckets = fisherYates(Array.from(byVariant.values())).map((arr) => fisherYates(arr));
    const interleaved: string[] = [];
    let maxLen = 0;
    buckets.forEach((b) => {
      if (b.length > maxLen) maxLen = b.length;
    });
    for (let round = 0; round < maxLen; round++) {
      for (const b of buckets) {
        if (round < b.length) interleaved.push(b[round]);
      }
    }
    return interleaved;
  };

  const now = Date.now();
  const assignments: OmrStudentAssignment[] = [];
  const duplicateWarnings: string[] = [];

  for (const gName of orderedGroupNames) {
    const members = groupedMap.get(gName) || [];
    // Xáo xen kẽ khác Đề gốc riêng cho từng nhóm (VD: 101, 202, 103...)
    const pool = buildInterleavedVariantPool(uniqueCodes);
    if (members.length > uniqueCodes.length) {
      duplicateWarnings.push(
        `${gName} có ${members.length} HS nhưng chỉ có ${uniqueCodes.length} mã đề — nên xáo thêm ${members.length - uniqueCodes.length} mã đề để 100% không trùng.`
      );
    }
    members.forEach((st, idx) => {
      const code = pool[idx % pool.length];
      assignments.push({
        studentId: st.studentId,
        systemId: st.systemId,
        sbd8: st.sbd8,
        studentName: st.name,
        className: params.className,
        groupName: gName,
        examCode: code,
        assignedAt: now,
      });
    });
  }

  if (ungrouped.length > 0) {
    const pool = buildInterleavedVariantPool(uniqueCodes);
    ungrouped.forEach((st, idx) => {
      assignments.push({
        studentId: st.studentId,
        systemId: st.systemId,
        sbd8: st.sbd8,
        studentName: st.name,
        className: params.className,
        groupName: 'Chưa phân nhóm',
        examCode: pool[idx % pool.length],
        assignedAt: now,
      });
    });
  }

  return {
    assignments,
    duplicateWarnings,
    groupCount: orderedGroupNames.length,
    ungroupedCount: ungrouped.length,
  };
}

function buildMiniOmrGridSvgHtml(title: string, digits: string, cols: number, accentFill: string): string {
  const cleanDigits = String(digits || '')
    .replace(/\D/g, '')
    .slice(-cols)
    .padStart(cols, ' ');
  const leftAxisW = 14;
  const padR = 6;
  const colStep = 17;
  const rowStep = 14.5;
  const boxY = 18;
  const boxH = 16;
  const gridY0 = 44;
  const r = 5.6;
  const width = leftAxisW + cols * colStep + padR;
  const height = gridY0 + 9 * rowStep + 12;

  const boxes = Array.from({ length: cols }, (_, c) => {
    const cx = leftAxisW + c * colStep + colStep / 2;
    const ch = escapeHtml(cleanDigits[c] || '');
    return `<rect x="${cx - 7}" y="${boxY}" width="14" height="${boxH}" rx="2" fill="#f8fafc" stroke="#0f172a" stroke-width="1"/>
      <text x="${cx}" y="${boxY + 11.5}" text-anchor="middle" font-size="10.5" font-weight="900" font-family="monospace" fill="#0f172a">${ch}</text>`;
  }).join('');

  const rows = Array.from({ length: 10 }, (_, d) => {
    const cy = gridY0 + d * rowStep;
    const cells = Array.from({ length: cols }, (_, c) => {
      const cx = leftAxisW + c * colStep + colStep / 2;
      const isFilled = cleanDigits[c] === String(d);
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${isFilled ? accentFill : '#fff'}" stroke="${isFilled ? accentFill : '#94a3b8'}" stroke-width="${isFilled ? '1.3' : '0.9'}"/>
        <text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7" font-weight="${isFilled ? '900' : '600'}" fill="${isFilled ? '#fff' : '#94a3b8'}">${d}</text>`;
    }).join('');
    return `<text x="7.5" y="${cy + 2.8}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#475569">${d}</text>${cells}`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;">
    <rect x="0.8" y="0.8" width="${width - 1.6}" height="${height - 1.6}" rx="5" fill="#fff" stroke="#94a3b8" stroke-width="0.9"/>
    <text x="${width / 2}" y="12.5" text-anchor="middle" font-size="8.5" font-weight="800" fill="#0f172a">${escapeHtml(title)}</text>
    ${boxes}
    ${rows}
  </svg>`;
}

/**
 * In / Xuất PDF "Thẻ Mã đề + Mẫu tô OMR" (4 thẻ / trang A4) cho học sinh không có máy tính / máy hỏng.
 * Có sẵn ô tìm kiếm lọc nhanh 1 học sinh cụ thể ngay trên thanh công cụ trước khi bấm In!
 */
export function openPrintableStudentExamSlipsWindow(params: {
  exam: OmrExam;
  className: string;
  assignments: OmrStudentAssignment[];
}): boolean {
  if (typeof window === 'undefined' || !params.assignments.length) return false;
  const win = window.open('', '_blank', 'width=980,height=1100');
  if (!win) return false;

  const { exam, className, assignments } = params;
  const mCls = String(className || '').match(/(\d{1,2})\s*[/.\-A-Za-z]\s*(\d{1,2})/);
  const clsCode4 = mCls ? `${mCls[1].padStart(2, '0')}${mCls[2].padStart(2, '0')}` : '';

  const sorted = [...assignments].sort((a, b) =>
    String(a.groupName || '').localeCompare(String(b.groupName || ''), 'vi', { numeric: true }) ||
    a.studentName.localeCompare(b.studentName, 'vi')
  );

  const cardsHtml = sorted
    .map((a) => {
      const codeCols = String(a.examCode || '').replace(/\D/g, '').length === 4 ? 4 : 3;
      const sbdSvg = buildMiniOmrGridSvgHtml('7. Số báo danh (8 số)', a.sbd8 || '', 8, '#1e293b');
      const codeSvg = buildMiniOmrGridSvgHtml(`8. Mã đề (${codeCols} số)`, a.examCode || '', codeCols, '#4f46e5');
      const searchKey = escapeHtml(
        `${a.studentName} ${a.sbd8} ${a.systemId} ${a.groupName} ${a.examCode}`.toLowerCase()
      );
      return `<div class="slip-card" data-search="${searchKey}">
        <div class="slip-head">
          <div style="min-width:0;">
            <div class="slip-title">${escapeHtml(exam.title)}</div>
            <div class="slip-name">${escapeHtml(a.studentName)}</div>
            <div class="slip-meta">Lớp <strong>${escapeHtml(a.className || className)}</strong>${clsCode4 ? ` (${clsCode4})` : ''} • Nhóm <strong>${escapeHtml(a.groupName || '—')}</strong> • Mã ĐD: <span style="font-family:monospace;">${escapeHtml(a.systemId || '—')}</span></div>
          </div>
          <div class="slip-code-box">
            <div class="slip-code-lbl">MÃ ĐỀ</div>
            <div class="slip-code-val">${escapeHtml(a.examCode)}</div>
          </div>
        </div>
        <div class="slip-grids">
          <div style="flex:1.95;">${sbdSvg}</div>
          <div style="flex:1;">${codeSvg}</div>
        </div>
        <div class="slip-foot">Nhìn và tô đúng các ô tô đậm vào Mục 7 (SBD: <strong>${escapeHtml(a.sbd8 || '—')}</strong>) &amp; Mục 8 (Mã đề: <strong>${escapeHtml(a.examCode)}</strong>).</div>
      </div>`;
    })
    .join('');

  win.document.open();
  win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Thẻ Mã đề &amp; Mẫu tô OMR - Lớp ${escapeHtml(className)}</title>
  <style>
    @page { size: A4; margin: 8mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; margin: 0; padding: 0; background: #f1f5f9; }
    .toolbar { position: sticky; top: 0; z-index: 100; background: #0f172a; color: #fff; padding: 10px 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; }
    .toolbar input { padding: 7px 12px; border-radius: 8px; border: 1px solid #475569; background: #1e293b; color: #fff; min-width: 240px; font-size: 13px; }
    .toolbar button { background: #10b981; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 700; cursor: pointer; }
    .toolbar button.sec { background: #475569; }
    .wrap { max-width: 210mm; margin: 12px auto; padding: 6mm; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,0.08); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
    .slip-card { border: 1.4px dashed #64748b; border-radius: 8px; padding: 8px 9px; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .slip-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 6px; }
    .slip-title { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #475569; }
    .slip-name { font-size: 13px; font-weight: 900; color: #0f172a; margin-top: 1px; }
    .slip-meta { font-size: 9.5px; color: #334155; margin-top: 2px; }
    .slip-code-box { border: 1.5px solid #4f46e5; background: #eef2ff; color: #3730a3; border-radius: 6px; padding: 3px 8px; text-align: center; flex-shrink: 0; }
    .slip-code-lbl { font-size: 8px; font-weight: 800; }
    .slip-code-val { font-size: 17px; font-weight: 900; font-family: monospace; line-height: 1.1; }
    .slip-grids { display: flex; align-items: flex-start; gap: 6px; }
    .slip-foot { margin-top: 5px; font-size: 9px; text-align: center; color: #334155; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .wrap { margin: 0; padding: 0; max-width: none; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>Thẻ Mã đề &amp; Mẫu tô OMR — Lớp ${escapeHtml(className)}</strong> (4 thẻ/trang A4 — dùng cho HS máy hỏng)</div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <input id="filterInput" type="text" placeholder="Lọc theo tên HS / nhóm / SBD (để trống = in cả lớp)..." oninput="filterSlips(this.value)" />
      <button onclick="window.print()">🖨️ In / Lưu PDF</button>
      <button class="sec" onclick="window.close()">Đóng</button>
    </div>
  </div>
  <div class="wrap">
    <div class="grid" id="slipGrid">${cardsHtml}</div>
  </div>
  <script>
    function filterSlips(q) {
      var term = (q || '').trim().toLowerCase();
      var cards = document.querySelectorAll('.slip-card');
      cards.forEach(function(el) {
        var key = el.getAttribute('data-search') || '';
        el.style.display = (!term || key.indexOf(term) !== -1) ? '' : 'none';
      });
    }
  </script>
</body>
</html>`);
  win.document.close();
  return true;
}
