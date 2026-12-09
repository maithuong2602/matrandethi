import * as XLSX from 'xlsx';
import {
  createEmptyPaper,
  parseExamCodeConvention,
  type OmrPart3ShortAnswerQuestion,
  type Part1Choice,
  type Part2Choice,
} from './omrV32';
import type { ParsedExamResult } from './omrExamParser';

const UTF8_BOM = '\uFEFF';

export const OMR_TEMPLATE_HEADERS = [
  'Phan',
  'So_Cau',
  'Noi_Dung_Cau_Hoi',
  'Phuong_An_A_hoac_Ya',
  'Phuong_An_B_hoac_Yb',
  'Phuong_An_C_hoac_Yc',
  'Phuong_An_D_hoac_Yd',
  'Dap_An_Dung',
  'Diem',
  'Ma_De',
  'Mon_Hoc',
] as const;

export interface UniversalAiPromptOptions {
  subject: string;
  grade: string;
  examCode: string;
  includeShortAnswer: boolean;
  includeEssay: boolean;
}

/**
 * Tạo dữ liệu mẫu chuẩn 11 cột cho cả 4 dạng:
 * - P1: Trắc nghiệm 1 đáp án (A/B/C/D)
 * - P2: Trắc nghiệm Đúng - Sai (4 ý a, b, c, d -> Dap_An_Dung: D-S-D-S)
 * - P3: Điền khuyết / Trả lời ngắn (mở rộng cho Toán, Lý, Hóa, Sinh, Tiếng Anh...)
 * - TL: Tự luận
 */
function buildTemplateSampleRows(subject = 'Tin học'): Record<string, string | number>[] {
  return [
    {
      Phan: 'P1',
      So_Cau: 1,
      Noi_Dung_Cau_Hoi: 'Thiết bị nào sau đây là thiết bị vào của máy tính?',
      Phuong_An_A_hoac_Ya: 'Màn hình',
      Phuong_An_B_hoac_Yb: 'Bàn phím',
      Phuong_An_C_hoac_Yc: 'Máy in',
      Phuong_An_D_hoac_Yd: 'Loa',
      Dap_An_Dung: 'B',
      Diem: 0.25,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
    {
      Phan: 'P1',
      So_Cau: 2,
      Noi_Dung_Cau_Hoi: 'Địa chỉ tuyệt đối của ô A1 trong phần mềm bảng tính được viết là gì?',
      Phuong_An_A_hoac_Ya: 'A1',
      Phuong_An_B_hoac_Yb: '$A1',
      Phuong_An_C_hoac_Yc: '$A$1',
      Phuong_An_D_hoac_Yd: 'A$1',
      Dap_An_Dung: 'C',
      Diem: 0.25,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
    {
      Phan: 'P2',
      So_Cau: 13,
      Noi_Dung_Cau_Hoi: 'Khi sử dụng thông tin trên Internet để làm bài báo cáo học tập, nhận định nào Đúng hoặc Sai?',
      Phuong_An_A_hoac_Ya: 'Cần kiểm tra nguồn gốc và thời điểm đăng tải thông tin.',
      Phuong_An_B_hoac_Yb: 'Có thể sao chép nguyên văn bài viết của người khác mà không cần ghi nguồn.',
      Phuong_An_C_hoac_Yc: 'Nên đối chiếu thông tin từ ít nhất 2 nguồn uy tín.',
      Phuong_An_D_hoac_Yd: 'Mọi bài viết có nhiều lượt thích đều chính xác tuyệt đối.',
      Dap_An_Dung: 'D-S-D-S',
      Diem: 1.0,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
    {
      Phan: 'P3',
      So_Cau: 17,
      Noi_Dung_Cau_Hoi: 'Điền khuyết: Giá trị của biểu thức 2^3 + 4 bằng bao nhiêu? (Nhập số nguyên)',
      Phuong_An_A_hoac_Ya: '',
      Phuong_An_B_hoac_Yb: '',
      Phuong_An_C_hoac_Yc: '',
      Phuong_An_D_hoac_Yd: '',
      Dap_An_Dung: '12',
      Diem: 0.5,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
    {
      Phan: 'P3',
      So_Cau: 18,
      Noi_Dung_Cau_Hoi: 'Điền từ thích hợp vào chỗ trống: Hàm tính tổng trong Excel là ____.',
      Phuong_An_A_hoac_Ya: '',
      Phuong_An_B_hoac_Yb: '',
      Phuong_An_C_hoac_Yc: '',
      Phuong_An_D_hoac_Yd: '',
      Dap_An_Dung: 'SUM; =SUM()',
      Diem: 0.5,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
    {
      Phan: 'TL',
      So_Cau: 19,
      Noi_Dung_Cau_Hoi: 'Câu 19 (2,0 điểm): Mô tả thuật toán kiểm tra một số nguyên n là số chẵn hay số lẻ bằng sơ đồ khối.',
      Phuong_An_A_hoac_Ya: '',
      Phuong_An_B_hoac_Yb: '',
      Phuong_An_C_hoac_Yc: '',
      Phuong_An_D_hoac_Yd: '',
      Dap_An_Dung: 'Xác định Input/Output (0,5đ); Vẽ đúng sơ đồ khối rẽ nhánh n mod 2 = 0 (1,5đ)',
      Diem: 2.0,
      Ma_De: '0801',
      Mon_Hoc: subject,
    },
  ];
}

function buildInstructionRows(): Array<Record<string, string>> {
  return [
    {
      Muc: '1. Cột Phan (Bắt buộc)',
      Quy_Uoc: 'P1 | P2 | P3 | TL',
      Giai_Thich_Chi_Tiet:
        'P1 = Trắc nghiệm 1 đáp án (Câu 1..12); P2 = Trắc nghiệm Đúng-Sai 4 ý (Câu 13..16); P3 = Điền khuyết / Trả lời ngắn (mở rộng cho Toán, KHTN, Tiếng Anh, Địa lý...); TL = Tự luận.',
    },
    {
      Muc: '2. Cột So_Cau',
      Quy_Uoc: 'Số nguyên dương',
      Giai_Thich_Chi_Tiet:
        'P1 nhập 1..12; P2 nhập 13..16; P3 nhập từ 17 trở đi (VD: 17, 18, 19, 20); TL nhập số câu tự luận tương ứng.',
    },
    {
      Muc: '3. Cột Noi_Dung_Cau_Hoi',
      Quy_Uoc: 'Văn bản câu dẫn',
      Giai_Thich_Chi_Tiet:
        'Nhập nguyên văn câu dẫn/tình huống. Với câu P3 (Điền khuyết), có thể dùng dấu ____ để đánh dấu chỗ trống.',
    },
    {
      Muc: '4. Cột Phuong_An_A..D',
      Quy_Uoc: '4 cột phương án / 4 ý',
      Giai_Thich_Chi_Tiet:
        'Với P1: nhập nội dung 4 phương án A, B, C, D (không cần gõ lặp lại A., B.). Với P2: nhập 4 mệnh đề a), b), c), d). Với P3 và TL: để trống.',
    },
    {
      Muc: '5. Cột Dap_An_Dung (Quan trọng)',
      Quy_Uoc: 'Theo từng dạng câu',
      Giai_Thich_Chi_Tiet:
        'P1: nhập 1 chữ cái A, B, C hoặc D. P2: nhập 4 chữ cái phân cách dấu gạch ngang, VD: D-S-D-S hoặc Đ-S-Đ-S. P3 (Điền khuyết): nhập đáp án ngắn; nếu có nhiều cách viết đúng phân cách bằng dấu chấm phẩy (;), VD: 12,5; 12.5. TL: nhập gợi ý chấm (không bắt buộc).',
    },
    {
      Muc: '6. Cột Diem, Ma_De, Mon_Hoc',
      Quy_Uoc: 'Tùy chọn nhưng nên nhập',
      Giai_Thich_Chi_Tiet:
        'Diem: số thập phân (dùng dấu chấm, VD 0.25, 0.5, 1.0). Ma_De: Đề gốc 4 chữ số (VD 0801 = Khối 8 Đề A, 0902 = Khối 9 Đề B) hoặc 3 số (101). Mon_Hoc: tên môn (Tin học 8, Toán 9, KHTN 7, Tiếng Anh 8...).',
    },
    {
      Muc: '7. Mẹo dùng AI cực nhanh',
      Quy_Uoc: 'Copy Prompt từ nút Upload Đề',
      Giai_Thich_Chi_Tiet:
        'Nếu Thầy/Cô có sẵn đề Word/PDF/ảnh chụp chưa đúng bảng, hãy bấm Upload Đề -> Sinh Prompt AI -> Copy dán vào ChatGPT/Gemini/Claude kèm đề gốc -> dán kết quả CSV trở lại hệ thống là xong trong 10 giây.',
    },
  ];
}

/**
 * 1A. Tải file Excel mẫu (.xlsx) gồm 2 sheet: De_Thi_Mau + Huong_Dan_Nhap
 */
export function downloadOmrExamTemplateXlsx(subject = 'Tin học'): void {
  const wb = XLSX.utils.book_new();
  const sampleRows = buildTemplateSampleRows(subject);
  const wsData = XLSX.utils.json_to_sheet(sampleRows, {
    header: [...OMR_TEMPLATE_HEADERS],
  });
  wsData['!cols'] = [
    { wch: 8 },
    { wch: 9 },
    { wch: 52 },
    { wch: 26 },
    { wch: 26 },
    { wch: 26 },
    { wch: 26 },
    { wch: 18 },
    { wch: 8 },
    { wch: 10 },
    { wch: 16 },
  ];

  const wsGuide = XLSX.utils.json_to_sheet(buildInstructionRows());
  wsGuide['!cols'] = [{ wch: 28 }, { wch: 26 }, { wch: 88 }];

  XLSX.utils.book_append_sheet(wb, wsData, 'De_Thi_Mau');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong_Dan_Nhap');
  XLSX.writeFile(wb, 'Mau_Upload_De_OMR_Chuan.xlsx');
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * 1B. Tải file CSV mẫu (UTF-8 BOM, mở trực tiếp bằng Excel không lỗi tiếng Việt)
 */
export function downloadOmrExamTemplateCsv(subject = 'Tin học'): void {
  const rows = buildTemplateSampleRows(subject);
  const lines = [
    OMR_TEMPLATE_HEADERS.join(','),
    ...rows.map((r) => OMR_TEMPLATE_HEADERS.map((h) => escapeCsvCell(r[h])).join(',')),
  ];
  const blob = new Blob([UTF8_BOM + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Mau_Upload_De_OMR_Chuan.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/**
 * Chuẩn hóa chuỗi khóa cột không dấu để nhận diện linh hoạt tên cột Excel/CSV
 */
function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getRowField(row: Record<string, any>, patterns: RegExp[]): string {
  for (const [k, v] of Object.entries(row)) {
    const nk = normalizeHeaderKey(k);
    if (patterns.some((re) => re.test(nk))) {
      return String(v ?? '').trim();
    }
  }
  return '';
}

function parsePart2AnswerSequence(raw: string): Part2Choice[] {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/ĐÚNG|DUNG|TRUE|T/g, 'D')
    .replace(/SAI|FALSE|F/g, 'S')
    .replace(/Đ/g, 'D');
  const tokens = cleaned.match(/[DS]/g) || [];
  return [0, 1, 2, 3].map((i) => (tokens[i] === 'D' ? 'D' : tokens[i] === 'S' ? 'S' : ''));
}

function parseRowsToExamResult(
  rows: Record<string, any>[],
  fallbackExamCode?: string
): ParsedExamResult {
  let detectedCode = '';
  let detectedSubject = '';

  for (const row of rows) {
    if (!detectedCode) {
      const c = getRowField(row, [/^ma_de$/, /exam_code/, /made/]).replace(/\D/g, '');
      if (c.length === 3 || c.length === 4) detectedCode = c;
    }
    if (!detectedSubject) {
      const s = getRowField(row, [/^mon_hoc$/, /^mon$/, /subject/]);
      if (s) detectedSubject = s;
    }
  }

  const finalCode = detectedCode || (fallbackExamCode || '0901').replace(/\D/g, '') || '0901';
  const conv = parseExamCodeConvention(finalCode);
  const paper = createEmptyPaper(finalCode);
  paper.grade = conv.grade;
  paper.variant = conv.variant || 'A';

  let part1QuestionsFound = 0;
  let part1AnswersFound = 0;
  let part2QuestionsFound = 0;
  let part2SubItemsFound = 0;
  let part2AnswersFound = 0;
  let part3ShortAnswerFound = 0;
  let part3ShortAnswerAnswersFound = 0;

  let p1Cursor = 0;
  let p2Cursor = 0;
  const p3List: OmrPart3ShortAnswerQuestion[] = [];
  const essayLines: string[] = [];

  for (const row of rows) {
    const rawPart = getRowField(row, [/^phan$/, /^loai$/, /^type$/, /^part$/]).toUpperCase();
    const prompt = getRowField(row, [/noi_dung/, /cau_hoi/, /^prompt$/, /^question$/]);
    if (!prompt && !rawPart) continue;

    const numRaw = parseInt(getRowField(row, [/so_cau/, /^cau$/, /^stt$/, /^number$/]).replace(/\D/g, ''), 10);
    const optA = getRowField(row, [/phuong_an_a/, /_a$/, /^a$/, /y_a/, /hoac_ya/]);
    const optB = getRowField(row, [/phuong_an_b/, /_b$/, /^b$/, /y_b/, /hoac_yb/]);
    const optC = getRowField(row, [/phuong_an_c/, /_c$/, /^c$/, /y_c/, /hoac_yc/]);
    const optD = getRowField(row, [/phuong_an_d/, /_d$/, /^d$/, /y_d/, /hoac_yd/]);
    const ansRaw = getRowField(row, [/dap_an/, /^answer$/, /^key$/]);
    const ptsRaw = parseFloat(getRowField(row, [/^diem$/, /^point/]).replace(',', '.'));

    const isP1 =
      rawPart === 'P1' ||
      rawPart === '1' ||
      rawPart.includes('TN') ||
      rawPart.includes('NHIEU') ||
      rawPart === 'MCQ';
    const isP2 =
      rawPart === 'P2' ||
      rawPart === '2' ||
      rawPart.includes('DS') ||
      rawPart.includes('DUNG');
    const isP3 =
      rawPart === 'P3' ||
      rawPart === '3' ||
      rawPart.includes('DIEN') ||
      rawPart.includes('NGAN') ||
      rawPart === 'FIB' ||
      rawPart === 'SA';
    const isTL = rawPart === 'TL' || rawPart === 'P4' || rawPart === '4' || rawPart.includes('LUAN') || rawPart === 'ESSAY';

    if (isP1) {
      const idx = !isNaN(numRaw) && numRaw >= 1 && numRaw <= 12 ? numRaw - 1 : p1Cursor;
      if (idx >= 0 && idx < 12) {
        p1Cursor = Math.max(p1Cursor, idx + 1);
        paper.part1[idx].prompt = prompt;
        paper.part1[idx].options = {
          ...(optA ? { A: optA } : {}),
          ...(optB ? { B: optB } : {}),
          ...(optC ? { C: optC } : {}),
          ...(optD ? { D: optD } : {}),
        };
        part1QuestionsFound++;
        const ansLetter = ansRaw.trim().toUpperCase().replace(/[^ABCD]/g, '').slice(0, 1) as Part1Choice;
        if (ansLetter) {
          paper.part1[idx].correctAnswer = ansLetter;
          part1AnswersFound++;
        }
      }
    } else if (isP2) {
      const idx = !isNaN(numRaw) && numRaw >= 13 && numRaw <= 16 ? numRaw - 13 : p2Cursor;
      if (idx >= 0 && idx < 4) {
        p2Cursor = Math.max(p2Cursor, idx + 1);
        paper.part2[idx].prompt = prompt;
        part2QuestionsFound++;
        const subTexts = [optA, optB, optC, optD];
        const subKeys: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];
        const ansSeq = parsePart2AnswerSequence(ansRaw);
        subKeys.forEach((k, sIdx) => {
          const targetItem = paper.part2[idx].items.find((it) => it.key === k);
          if (!targetItem) return;
          if (subTexts[sIdx]) {
            targetItem.prompt = subTexts[sIdx];
            part2SubItemsFound++;
          }
          if (ansSeq[sIdx]) {
            targetItem.correctAnswer = ansSeq[sIdx];
            part2AnswersFound++;
          }
        });
      }
    } else if (isP3) {
      const qNum = !isNaN(numRaw) && numRaw > 0 ? numRaw : 17 + p3List.length;
      p3List.push({
        number: qNum,
        prompt,
        correctAnswer: ansRaw,
        points: !isNaN(ptsRaw) && ptsRaw > 0 ? ptsRaw : 0.25,
      });
      part3ShortAnswerFound++;
      if (ansRaw) part3ShortAnswerAnswersFound++;
    } else if (isTL) {
      const ptLabel = !isNaN(ptsRaw) && ptsRaw > 0 ? ` (${ptsRaw.toString().replace('.', ',')} điểm)` : '';
      const prefix = !/^câu\s*\d+/i.test(prompt) && !isNaN(numRaw) ? `Câu ${numRaw}${ptLabel}: ` : '';
      essayLines.push(`${prefix}${prompt}${ansRaw ? `\n  [HDC: ${ansRaw}]` : ''}`);
    }
  }

  if (p3List.length > 0) {
    paper.part3ShortAnswer = p3List;
  }
  if (essayLines.length > 0) {
    paper.essayPrompt = essayLines.join('\n\n');
  }

  return {
    title: `Kiểm tra ${detectedSubject || 'định kỳ'} (Mã ${finalCode})`,
    subject: detectedSubject || 'Tin học',
    grade: conv.grade,
    variant: conv.variant || 'A',
    examCode: finalCode,
    paper,
    stats: {
      part1QuestionsFound,
      part1AnswersFound,
      part2QuestionsFound,
      part2SubItemsFound,
      part2AnswersFound,
      part3ShortAnswerFound,
      part3ShortAnswerAnswersFound,
    },
  };
}

/**
 * Đọc file Excel (.xlsx / .xls) hoặc CSV (.csv) thành ParsedExamResult chuẩn
 */
export function parseOmrExamFromSpreadsheet(
  buffer: ArrayBuffer,
  _fileName: string,
  fallbackExamCode?: string
): ParsedExamResult {
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '', raw: false });
  return parseRowsToExamResult(rows, fallbackExamCode);
}

/**
 * Đọc trực tiếp văn bản CSV (ví dụ người dùng copy từ ChatGPT / Gemini / Claude dán vào)
 */
export function parseOmrExamFromCsvText(
  rawCsvText: string,
  fallbackExamCode?: string
): ParsedExamResult {
  // Gỡ bỏ code fence ```csv ... ``` nếu người dùng copy nguyên khối từ AI
  const stripped = String(rawCsvText || '')
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:csv|tsv|text)?\s*\r?\n/i, '')
    .replace(/\r?\n```\s*$/i, '')
    .trim();
  const wb = XLSX.read(stripped, { type: 'string', raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '', raw: false });
  return parseRowsToExamResult(rows, fallbackExamCode);
}

/**
 * 2. Sinh Prompt AI đa năng (dùng cho ChatGPT, Gemini, Claude, DeepSeek, Copilot...)
 * Giúp giáo viên chuyển bất kỳ đề Word/PDF/ảnh nào sang đúng định dạng CSV 11 cột để nạp 1 chạm
 */
export function buildUniversalAiExamPrompt(opts: UniversalAiPromptOptions): string {
  const subj = opts.subject.trim() || 'Tin học';
  const grade = opts.grade.trim() || '8';
  const code = opts.examCode.trim() || `0${grade.replace(/\D/g, '').slice(0, 1) || '8'}01`;

  const partRules: string[] = [
    '- **P1 (Trắc nghiệm nhiều lựa chọn — 1 đáp án đúng):** `So_Cau` từ 1 đến 12. Điền đủ 4 phương án vào 4 cột `Phuong_An_A_hoac_Ya`..`Phuong_An_D_hoac_Yd` (bỏ tiền tố A., B., C., D.). Cột `Dap_An_Dung` chỉ ghi 1 chữ cái: `A`, `B`, `C` hoặc `D`.',
    '- **P2 (Trắc nghiệm Đúng – Sai — mỗi câu 4 ý a, b, c, d):** `So_Cau` từ 13 đến 16. Cột `Noi_Dung_Cau_Hoi` ghi đoạn tình huống/câu dẫn; 4 cột phương án ghi lần lượt nội dung 4 ý a, b, c, d (bỏ a), b)...). Cột `Dap_An_Dung` ghi đúng 4 kí tự ngăn bởi dấu gạch ngang, ví dụ: `D-S-D-S` (D = Đúng, S = Sai).',
  ];

  if (opts.includeShortAnswer) {
    partRules.push(
      '- **P3 (Điền khuyết / Trả lời ngắn):** `So_Cau` đánh tiếp từ 17 trở đi. Cột `Noi_Dung_Cau_Hoi` ghi câu hỏi (dùng `____` cho chỗ trống nếu là điền khuyết); để trống 4 cột phương án; cột `Dap_An_Dung` ghi đáp án ngắn gọn chuẩn (nếu có nhiều cách viết tương đương thì ngăn bằng dấu chấm phẩy `;`, ví dụ: `12,5; 12.5`).'
    );
  }

  if (opts.includeEssay) {
    partRules.push(
      '- **TL (Tự luận):** Ghi toàn bộ đề câu tự luận vào cột `Noi_Dung_Cau_Hoi`, để trống 4 cột phương án, ghi tóm tắt hướng dẫn chấm vào cột `Dap_An_Dung` và điểm tối đa vào cột `Diem`.'
    );
  }

  return `# VAI TRÒ
Bạn là Chuyên gia Chuyển đổi Đề kiểm tra chuẩn Công văn 7991/BGDĐT.

# NHIỆM VỤ
Hãy đọc đề kiểm tra môn **${subj} (Lớp ${grade})** mà tôi dán ở cuối prompt này, và xuất ra **DUY NHẤT 01 khối CSV chuẩn (UTF-8)** theo đúng 11 cột dưới đây để tôi nhập trực tiếp vào phần mềm Chấm phiếu OMR:

\`\`\`csv
${OMR_TEMPLATE_HEADERS.join(',')}
\`\`\`

# QUY TẮC BẮT BUỘC
1. **Dòng đầu tiên** phải giữ nguyên chính xác 11 tên cột trên, không thêm/bớt/đổi tên cột.
2. **Nếu ô nào chứa dấu phẩy (\`,\`) hoặc dấu xuống dòng**, BẮT BUỘC bọc toàn bộ nội dung ô đó trong dấu ngoặc kép \`"..."\` theo chuẩn CSV RFC 4180.
3. **Giá trị cột \`Ma_De\`** điền \`${code}\`, cột \`Mon_Hoc\` điền \`${subj} ${grade}\`.
4. **Phân loại chính xác cột \`Phan\`:**
${partRules.join('\n')}
5. **Tuyệt đối không thêm lời chào hay giải thích ngoài khối \`\`\`csv ... \`\`\`**. Nếu đề gốc thiếu đáp án ở câu nào thì tự giải chính xác theo chuẩn SGK GDPT 2018 rồi điền vào cột \`Dap_An_Dung\`.

# ĐỀ KIỂM TRA GỐC CỦA TÔI (DÁN NỘI DUNG ĐỀ VÀO DƯỚI ĐÂY):
[...Dán toàn bộ nội dung đề kiểm tra hoặc đính kèm file/ảnh đề tại đây...]`;
}
