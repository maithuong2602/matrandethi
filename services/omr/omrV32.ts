export type Part1Choice = 'A' | 'B' | 'C' | 'D' | '';
export type Part2Choice = 'D' | 'S' | ''; // D = Đúng, S = Sai
export type Part2ScoringMode = 'PER_ITEM' | 'PROGRESSIVE_2025';

export interface OmrPart1Question {
  number: number; // 1..12
  prompt: string;
  options?: { A?: string; B?: string; C?: string; D?: string };
  correctAnswer: Part1Choice;
}

export interface OmrPart2SubItem {
  key: 'a' | 'b' | 'c' | 'd';
  prompt: string;
  correctAnswer: Part2Choice;
}

export interface OmrPart2Question {
  number: number; // 13..16
  prompt: string;
  items: OmrPart2SubItem[];
}

export interface OmrPart3ShortAnswerQuestion {
  number: number; // VD: 17, 18, 19, 20...
  prompt: string; // Nội dung câu hỏi Điền khuyết / Trả lời ngắn
  correctAnswer: string; // Đáp án chuẩn (nhiều phương án tương đương phân cách bằng ;)
  points?: number; // Điểm mỗi câu (mặc định 0.25 hoặc 0.5)
}

export interface OmrPaperConfig {
  examCode: string; // e.g. '0901', '0902', '0802'
  label: string; // e.g. 'Khối 9 - Đề A'
  grade?: number | null;
  variant?: string; // 'A', 'B', ...
  sourceExamCode?: string; // Nếu là mã đề được xáo từ 1 đề gốc (VD: '0901')
  essayPrompt?: string; // Nội dung Phần Tự luận (VD: Câu 17...)
  part1: OmrPart1Question[]; // 12 questions
  part2: OmrPart2Question[]; // 4 questions (13..16)
  part3ShortAnswer?: OmrPart3ShortAnswerQuestion[]; // Mở rộng đa môn: Điền khuyết / Trả lời ngắn
}

export interface OmrScoringConfig {
  part1PointsPerQuestion: number; // default 0.25
  part2Mode: Part2ScoringMode; // default 'PER_ITEM' (0.25 per item)
  part2PointsPerItem: number; // default 0.25
  part3PointsPerQuestion?: number; // default 0.25 (Điền khuyết / Trả lời ngắn)
  essayMaxPoints: number; // default 3.0
}

export interface OmrGradedPart1Item {
  number: number;
  prompt: string;
  options?: { A?: string; B?: string; C?: string; D?: string };
  selected: Part1Choice;
  selectedText?: string;
  correctAnswer: Part1Choice;
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  ambiguous?: boolean;
}

export interface OmrGradedPart2SubItem {
  key: 'a' | 'b' | 'c' | 'd';
  prompt: string;
  selected: Part2Choice;
  correctAnswer: Part2Choice;
  isCorrect: boolean;
  ambiguous?: boolean;
}

export interface OmrGradedPart2Item {
  number: number;
  prompt: string;
  items: OmrGradedPart2SubItem[];
  correctCount: number;
  points: number;
  maxPoints: number;
}

export interface OmrAuditLogEntry {
  id: string;
  field: string; // 'sbd' | 'examCode' | 'essayScore' | 'part1' | 'part2'
  questionLabel: string; // VD: 'Câu 3', 'Câu 14b', 'Điểm tự luận', 'SBD', 'Mã đề'
  beforeValue: string;
  afterValue: string;
  editedAt: number;
  editedBy: string;
  reason: string;
}

export interface OmrGradedSheet {
  id: string;
  fileName: string;
  pageNumber?: number;
  sbd: string; // 8 digits (last 8 digits of systemId)
  examCode: string; // 3-4 digits e.g. '101', '0901'
  examLabel: string;
  studentName: string;
  studentCode: string;
  systemId: string;
  className: string;
  part1Answers: Record<number, Part1Choice>; // 1..12
  part2Answers: Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>>; // 13..16
  essayScore: number; // from section 9 or manual edit
  part1Score: number;
  part2Score: number;
  totalScore: number;
  maxScore: number;
  part1CorrectCount: number;
  part2CorrectItemCount: number;
  gradedPart1: OmrGradedPart1Item[];
  gradedPart2: OmrGradedPart2Item[];
  warnings: string[];
  isReleased: boolean;
  releasedAt?: number | null;
  gradedAt: number;
  // Mở rộng hậu kiểm theo TT 89/2026 & CV 8709 (tương thích ngược hoàn toàn)
  scannedAt?: number;
  originalImageUrl?: string;
  gradedImageUrl?: string;
  originalImageSha256?: string;
  isManuallyEdited?: boolean;
  auditLog?: OmrAuditLogEntry[];
  integrityHash?: string;
}

export interface OmrStudentAssignment {
  studentId: string;
  systemId: string;
  sbd8: string;
  studentName: string;
  className: string;
  groupName: string;
  examCode: string;
  assignedAt: number;
}

export interface OmrClassDistribution {
  classId: string;
  className: string;
  isPublished: boolean; // true = đang phát đề cho học sinh thấy trên /student/portal
  publishedAt?: number | null;
  paperCodes: string[];
  assignments: OmrStudentAssignment[];
}

export interface OmrExam {
  id: string;
  teacherId: string;
  teacherName?: string;
  title: string;
  subject: string;
  examDate: string;
  templateVersion: 'v32.0';
  scoring: OmrScoringConfig;
  papers: OmrPaperConfig[];
  sheets: OmrGradedSheet[];
  distributions?: OmrClassDistribution[];
  // Mở rộng chốt & khóa toàn vẹn đợt chấm OMR (TT 89/2026 & CV 8709)
  isLocked?: boolean;
  lockedAt?: number | null;
  lockedBy?: string;
  examIntegrityHash?: string;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_SCORING_CONFIG: OmrScoringConfig = {
  part1PointsPerQuestion: 0.25,
  part2Mode: 'PER_ITEM',
  part2PointsPerItem: 0.25,
  essayMaxPoints: 3.0,
};

/**
 * Quy ước mã đề chuẩn Bộ GD&ĐT (3 chữ số — dùng chung Khối 1 → 12, không trùng Mã lớp):
 * 101..199 -> Đề A (Mã 101..), 201..299 -> Đề B (Mã 201..), 301..399 -> Đề C, 401..499 -> Đề D.
 * (Vẫn tương thích ngược mã 4 chữ số cũ: 0901 -> Khối 9 - Đề A)
 */
export function parseExamCodeConvention(rawCode: string): {
  examCode: string;
  grade: number | null;
  variant: string;
  label: string;
} {
  const digits = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length === 3) {
    const first = parseInt(digits.charAt(0), 10);
    const variantMap: Record<number, string> = {
      1: 'A',
      2: 'B',
      3: 'C',
      4: 'D',
      5: 'E',
      6: 'F',
    };
    const variant = variantMap[first] || '';
    return {
      examCode: digits,
      grade: null,
      variant,
      label: variant ? `Đề ${variant} (Mã ${digits})` : `Mã đề ${digits}`,
    };
  }
  if (digits.length === 4) {
    const gradeNum = parseInt(digits.slice(0, 2), 10);
    const varNum = parseInt(digits.slice(2, 4), 10);
    const variant =
      varNum >= 1 && varNum <= 26 ? String.fromCharCode(64 + varNum) : digits.slice(2, 4);
    if (gradeNum >= 1 && gradeNum <= 12) {
      return {
        examCode: digits,
        grade: gradeNum,
        variant,
        label: `Khối ${gradeNum} - Đề ${variant}`,
      };
    }
  }
  return {
    examCode: digits || rawCode.trim(),
    grade: null,
    variant: '',
    label: digits ? `Mã đề ${digits}` : 'Chưa rõ mã đề',
  };
}

export function parseClassCodeConvention(rawCode: string): {
  classCode: string;
  grade: number | null;
  classNumber: number | null;
  className: string;
} {
  const digits = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length === 4) {
    const gradeNum = parseInt(digits.slice(0, 2), 10);
    const clsNum = parseInt(digits.slice(2, 4), 10);
    if (gradeNum >= 1 && gradeNum <= 12 && clsNum >= 1 && clsNum <= 99) {
      return {
        classCode: digits,
        grade: gradeNum,
        classNumber: clsNum,
        className: `${gradeNum}/${clsNum}`,
      };
    }
  }
  return {
    classCode: digits,
    grade: null,
    classNumber: null,
    className: '',
  };
}

/**
 * Số báo danh mặc định = 8 số cuối của Mã định danh hệ thống
 * VD: 4870560706 -> 70560706
 */
export function extractLast8Digits(rawId: unknown): string {
  const digits = String(rawId ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 8 ? digits.slice(-8) : digits.padStart(8, '0');
}

export function createEmptyPaper(examCode = '0901'): OmrPaperConfig {
  const parsed = parseExamCodeConvention(examCode);
  return {
    examCode: parsed.examCode || '0901',
    label: parsed.label,
    grade: parsed.grade,
    variant: parsed.variant,
    part1: Array.from({ length: 12 }, (_, idx) => ({
      number: idx + 1,
      prompt: `Câu ${idx + 1}`,
      correctAnswer: '',
    })),
    part2: [13, 14, 15, 16].map((num) => ({
      number: num,
      prompt: `Câu ${num}`,
      items: (['a', 'b', 'c', 'd'] as const).map((k) => ({
        key: k,
        prompt: `Ý ${k})`,
        correctAnswer: '',
      })),
    })),
  };
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function gradeOmrSheet(params: {
  part1Answers: Record<number, Part1Choice>;
  part2Answers: Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>>;
  essayScore: number;
  paper?: OmrPaperConfig | null;
  scoring?: OmrScoringConfig;
  part1Ambiguous?: Record<number, boolean>;
  part2Ambiguous?: Record<string, boolean>;
}): {
  part1Score: number;
  part2Score: number;
  totalScore: number;
  maxScore: number;
  part1CorrectCount: number;
  part2CorrectItemCount: number;
  gradedPart1: OmrGradedPart1Item[];
  gradedPart2: OmrGradedPart2Item[];
} {
  const scoring = params.scoring || DEFAULT_SCORING_CONFIG;
  const p1PerQ = Number(scoring.part1PointsPerQuestion) || 0.25;
  const p2PerItem = Number(scoring.part2PointsPerItem) || 0.25;
  const essayMax = Number(scoring.essayMaxPoints) || 0;

  let part1CorrectCount = 0;
  let part1Score = 0;

  const gradedPart1: OmrGradedPart1Item[] = Array.from({ length: 12 }, (_, i) => {
    const num = i + 1;
    const qCfg = params.paper?.part1?.find((q) => q.number === num);
    const selected = (params.part1Answers?.[num] || '') as Part1Choice;
    const correctAnswer = (qCfg?.correctAnswer || '') as Part1Choice;
    const isCorrect = Boolean(selected && correctAnswer && selected === correctAnswer);
    const pts = isCorrect ? p1PerQ : 0;
    if (isCorrect) part1CorrectCount++;
    part1Score += pts;
    const optText = selected && qCfg?.options?.[selected] ? `${selected}. ${qCfg.options[selected]}` : selected;
    return {
      number: num,
      prompt: qCfg?.prompt || `Câu ${num}`,
      options: qCfg?.options ? { ...qCfg.options } : undefined,
      selected,
      selectedText: optText || '',
      correctAnswer,
      isCorrect,
      points: round2(pts),
      maxPoints: round2(p1PerQ),
      ambiguous: Boolean(params.part1Ambiguous?.[num]),
    };
  });

  let part2CorrectItemCount = 0;
  let part2Score = 0;

  const gradedPart2: OmrGradedPart2Item[] = [13, 14, 15, 16].map((num) => {
    const qCfg = params.paper?.part2?.find((q) => q.number === num);
    const qAns = params.part2Answers?.[num] || { a: '', b: '', c: '', d: '' };
    let correctInQ = 0;
    const items: OmrGradedPart2SubItem[] = (['a', 'b', 'c', 'd'] as const).map((k) => {
      const subCfg = qCfg?.items?.find((it) => it.key === k);
      const selected = (qAns?.[k] || '') as Part2Choice;
      const correctAnswer = (subCfg?.correctAnswer || '') as Part2Choice;
      const isCorrect = Boolean(selected && correctAnswer && selected === correctAnswer);
      if (isCorrect) {
        correctInQ++;
        part2CorrectItemCount++;
      }
      return {
        key: k,
        prompt: subCfg?.prompt || `Ý ${k})`,
        selected,
        correctAnswer,
        isCorrect,
        ambiguous: Boolean(params.part2Ambiguous?.[`${num}_${k}`]),
      };
    });

    let qPts = 0;
    let qMax = p2PerItem * 4;
    if (scoring.part2Mode === 'PROGRESSIVE_2025') {
      qMax = 1.0;
      if (correctInQ === 1) qPts = 0.1;
      else if (correctInQ === 2) qPts = 0.25;
      else if (correctInQ === 3) qPts = 0.5;
      else if (correctInQ === 4) qPts = 1.0;
    } else {
      qPts = correctInQ * p2PerItem;
    }
    part2Score += qPts;
    return {
      number: num,
      prompt: qCfg?.prompt || `Câu ${num}`,
      items,
      correctCount: correctInQ,
      points: round2(qPts),
      maxPoints: round2(qMax),
    };
  });

  const cleanEssay = Math.max(0, round2(Number(params.essayScore) || 0));
  const totalScore = round2(part1Score + part2Score + cleanEssay);
  const maxScore = round2(12 * p1PerQ + gradedPart2.reduce((s, q) => s + q.maxPoints, 0) + essayMax);

  return {
    part1Score: round2(part1Score),
    part2Score: round2(part2Score),
    totalScore,
    maxScore,
    part1CorrectCount,
    part2CorrectItemCount,
    gradedPart1,
    gradedPart2,
  };
}

// ============================================================================
// BỘ QUÉT OMR CANVAS CHO PHIẾU TRẢ LỜI TRẮC NGHIỆM v32.0 (CHẠY TRÊN TRÌNH DUYỆT)
// ============================================================================

export interface OmrCalibration {
  offsetX: number; // normalized -0.03 .. +0.03
  offsetY: number; // normalized -0.03 .. +0.03
  fillThreshold: number; // 0.12 .. 0.45 (default 0.22)
}

export const DEFAULT_OMR_CALIBRATION: OmrCalibration = {
  offsetX: 0,
  offsetY: 0,
  fillThreshold: 0.22,
};

export interface OmrBubbleCoord {
  nx: number; // 0..1 relative to corner anchor bounding box
  ny: number; // 0..1 relative to corner anchor bounding box
  r: number; // normalized radius
}

export interface OmrScanResult {
  sbd: string;
  examCode: string;
  classCode?: string;
  detectedClassName?: string;
  essayScore: number;
  part1Answers: Record<number, Part1Choice>;
  part2Answers: Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>>;
  part1Ambiguous: Record<number, boolean>;
  part2Ambiguous: Record<string, boolean>;
  warnings: string[];
  anchorsDetected: boolean;
  previewDataUrl: string;
}

/**
 * Tọa độ chuẩn hóa (0..1 trong khung 4 dấu mốc đen 4 góc) của Phiếu v32.0:
 * Góc trên-trái (TL) đến góc dưới-phải (BR).
 */
const V32_LAYOUT = {
  // Mục 9. Điểm tự luận: 3 cột x 10 hàng (0..9)
  essay: {
    colsX: [0.044, 0.068, 0.092],
    y0: 0.105,
    dy: 0.0156,
    r: 0.009,
  },
  // Mục 7. Số báo danh: 8 cột x 10 hàng (0..9)
  sbd: {
    x0: 0.653,
    dx: 0.0242,
    cols: 8,
    y0: 0.105,
    dy: 0.0156,
    r: 0.009,
  },
  // Mục 8. Mã đề: 4 cột x 10 hàng (0..9)
  examCode: {
    x0: 0.861,
    dx: 0.0242,
    cols: 4,
    y0: 0.105,
    dy: 0.0156,
    r: 0.009,
  },
  // PHẦN I: 12 câu (1..12) x 4 đáp án A B C D
  part1: {
    colsX: [0.056, 0.080, 0.104, 0.128],
    y0: 0.338,
    dy: 0.0155,
    r: 0.009,
  },
  // PHẦN II: Câu 13, 14, 15 (hàng trên), Câu 16 (hàng dưới) x 4 ý (a,b,c,d) x 2 cột (Đ, S)
  part2: {
    blocks: [
      { number: 13, xD: 0.214, xS: 0.241, y0: 0.338, dy: 0.0155 },
      { number: 14, xD: 0.321, xS: 0.348, y0: 0.338, dy: 0.0155 },
      { number: 15, xD: 0.428, xS: 0.455, y0: 0.338, dy: 0.0155 },
      { number: 16, xD: 0.214, xS: 0.241, y0: 0.457, dy: 0.0155 },
    ],
    r: 0.009,
  },
};

function estimateGlobalPaperBg(gray: Uint8Array, w: number, h: number): number {
  const hist = new Uint32Array(256);
  const stepX = Math.max(2, Math.floor(w / 160));
  const stepY = Math.max(2, Math.floor(h / 200));
  let total = 0;
  for (let y = Math.floor(h * 0.08); y < Math.floor(h * 0.92); y += stepY) {
    const off = y * w;
    for (let x = Math.floor(w * 0.08); x < Math.floor(w * 0.92); x += stepX) {
      hist[gray[off + x]]++;
      total++;
    }
  }
  // 80th percentile = màu giấy trắng thực tế dưới ánh sáng phòng
  const target = Math.floor(total * 0.8);
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return Math.max(90, v);
  }
  return 200;
}

function findCornerAnchor(
  gray: Uint8Array,
  w: number,
  h: number,
  xMinFrac: number,
  xMaxFrac: number,
  yMinFrac: number,
  yMaxFrac: number,
  paperBg: number
): { x: number; y: number; found: boolean } {
  const x0 = Math.max(0, Math.floor(w * xMinFrac));
  const x1 = Math.min(w - 1, Math.floor(w * xMaxFrac));
  const y0 = Math.max(0, Math.floor(h * yMinFrac));
  const y1 = Math.min(h - 1, Math.floor(h * yMaxFrac));

  const darkThresh = Math.min(130, Math.max(60, Math.round(paperBg * 0.52)));
  // Kích thước ô mốc đen chuẩn 8mm trên 210mm (~3.8% chiều rộng); dùng cửa sổ dò ~2.6%
  const boxW = Math.max(8, Math.round(w * 0.026));
  const boxH = Math.max(8, Math.round(w * 0.026));
  const step = Math.max(2, Math.round(boxW / 4));

  let bestScore = 0;
  let bestX = (x0 + x1) / 2;
  let bestY = (y0 + y1) / 2;

  for (let y = y0; y <= y1 - boxH; y += step) {
    for (let x = x0; x <= x1 - boxW; x += step) {
      let dark = 0;
      let total = 0;
      for (let yy = y; yy < y + boxH; yy += 2) {
        const rowOff = yy * w;
        for (let xx = x; xx < x + boxW; xx += 2) {
          total++;
          if (gray[rowOff + xx] < darkThresh) dark++;
        }
      }
      const ratio = total > 0 ? dark / total : 0;
      if (ratio > bestScore) {
        bestScore = ratio;
        bestX = x + boxW / 2;
        bestY = y + boxH / 2;
      }
    }
  }

  if (bestScore < 0.55) {
    return { x: bestX, y: bestY, found: false };
  }

  // Tính trọng tâm hình học chính xác (Centroid) của toàn bộ khối vuông đen để khóa đúng tâm ±0.2px
  const refineR = Math.max(12, Math.round(w * 0.032));
  const rx0 = Math.max(x0, Math.floor(bestX - refineR));
  const rx1 = Math.min(x1, Math.ceil(bestX + refineR));
  const ry0 = Math.max(y0, Math.floor(bestY - refineR));
  const ry1 = Math.min(y1, Math.ceil(bestY + refineR));

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let y = ry0; y <= ry1; y++) {
    const rowOff = y * w;
    for (let x = rx0; x <= rx1; x++) {
      if (gray[rowOff + x] < darkThresh) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  if (count > 16) {
    return { x: sumX / count, y: sumY / count, found: true };
  }
  return { x: bestX, y: bestY, found: true };
}

/**
 * Đo độ đậm mực TƯƠNG ĐỐI so với nền giấy cục bộ quanh ô tròn (Adaptive Local Contrast).
 * Miễn nhiễm với ánh sáng phòng tối, ảnh chụp điện thoại nền xám và chữ in mờ bên trong ô.
 */
function sampleBubbleDarkness(
  gray: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rPx: number,
  globalPaperBg: number
): number {
  const innerR = Math.max(2, rPx * 0.68);
  const innerR2 = innerR * innerR;
  const ringIn2 = (rPx * 1.25) * (rPx * 1.25);
  const ringOut = rPx * 1.85;
  const ringOut2 = ringOut * ringOut;

  const x0 = Math.max(0, Math.floor(cx - ringOut));
  const x1 = Math.min(w - 1, Math.ceil(cx + ringOut));
  const y0 = Math.max(0, Math.floor(cy - ringOut));
  const y1 = Math.min(h - 1, Math.ceil(cy + ringOut));

  let innerSum = 0;
  let innerCount = 0;
  const ringSamples: number[] = [];

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const dy2 = dy * dy;
    const rowOff = y * w;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const d2 = dx * dx + dy2;
      if (d2 <= innerR2) {
        innerSum += gray[rowOff + x];
        innerCount++;
      } else if (d2 >= ringIn2 && d2 <= ringOut2) {
        ringSamples.push(gray[rowOff + x]);
      }
    }
  }

  if (innerCount === 0) return 0;
  const innerMean = innerSum / innerCount;

  // Lấy phân vị 75% độ sáng của vòng giấy xung quanh làm màu giấy cục bộ (tránh dính viền/chữ bên cạnh)
  let localBg = globalPaperBg;
  if (ringSamples.length >= 8) {
    ringSamples.sort((a, b) => a - b);
    localBg = Math.max(70, ringSamples[Math.floor(ringSamples.length * 0.75)]);
  }

  return Math.max(0, (localBg - innerMean) / Math.max(50, localBg));
}

/**
 * Tính ma trận biến đổi phối cảnh Homography 3x3 từ hình vuông đơn vị (0,0)-(1,1) -> 4 góc thực tế (pTL, pTR, pBL, pBR).
 * Khử hoàn toàn sai lệch hình thang khi chụp ảnh bằng điện thoại hơi nghiêng.
 */
function computeUnitHomography(
  tl: { x: number; y: number },
  tr: { x: number; y: number },
  bl: { x: number; y: number },
  br: { x: number; y: number }
): number[] {
  const x0 = tl.x, y0 = tl.y;
  const x1 = tr.x, y1 = tr.y;
  const x2 = br.x, y2 = br.y;
  const x3 = bl.x, y3 = bl.y;

  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;

  const denom = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(denom) < 1e-8) {
    // Fallback tuyến tính nếu suy biến
    return [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0, 0, 0, 1];
  }

  const g = (dx3 * dy2 - dx2 * dy3) / denom;
  const h = (dx1 * dy3 - dx3 * dy1) / denom;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;

  return [a, b, c, d, e, f, g, h, 1];
}

function applyHomography(H: number[], nx: number, ny: number): { x: number; y: number } {
  const w = H[6] * nx + H[7] * ny + H[8];
  const invW = Math.abs(w) > 1e-8 ? 1 / w : 1;
  return {
    x: (H[0] * nx + H[1] * ny + H[2]) * invW,
    y: (H[3] * nx + H[4] * ny + H[5]) * invW,
  };
}

export type OmrTemplateType = 'EDUTEAM_V1' | 'V32';

/**
 * Thông số hình học tuyệt đối (mm trên khổ A4 210x297) cho Mẫu Phiếu EduTeam-OMR v1.0 cân đối.
 * Dùng chung duy nhất giữa bộ Xuất/In Phiếu (SVG/PDF) và bộ Quét Chấm OMR -> khớp tâm 100%.
 */
export const EDUTEAM_V1_SPEC = {
  pageW: 210,
  pageH: 297,
  anchor: { x0: 14, y0: 14, x1: 196, y1: 283, size: 8 }, // frameW = 182, frameH = 269
  essay: {
    colsX: [24, 30.5, 37],
    y0: 48.5,
    dy: 4.7,
    r: 1.95,
  },
  sbd: {
    x0: 123,
    dx: 5.8,
    cols: 8,
    y0: 48.5,
    dy: 4.7,
    r: 1.95,
  },
  examCode: {
    // 3 cột Mã đề chuẩn Bộ GD&ĐT (101, 102, 103, 104, 201...) — không trùng Mã lớp
    x0: 175.75,
    dx: 6.5,
    cols: 3,
    y0: 48.5,
    dy: 4.7,
    r: 1.95,
  },
  // Mục 3 trong khung thí sinh: chọn Đề A / B / C / D (thay thế dòng Ngày sinh / Nam Nữ)
  variantRow: {
    colsX: [69, 79, 89, 99],
    y: 87.0,
    r: 2.2,
  },
  part1: {
    // 2 cột cân đối: Câu 1..6 (trái) & Câu 7..12 (phải)
    col1X: [30, 37, 44, 51],
    col2X: [71, 78, 85, 92],
    y0: 113,
    dy: 5.6,
    r: 2.1,
  },
  part2: {
    // 4 câu 13..16 xếp 1 hàng ngang cân xứng bên phải
    blocks: [
      { number: 13, xD: 115.5, xS: 123.5, y0: 116, dy: 6.5 },
      { number: 14, xD: 138.0, xS: 146.0, y0: 116, dy: 6.5 },
      { number: 15, xD: 160.5, xS: 168.5, y0: 116, dy: 6.5 },
      { number: 16, xD: 183.0, xS: 191.0, y0: 116, dy: 6.5 },
    ],
    r: 2.1,
  },
};

function mmToNormX(xMm: number): number {
  return (xMm - EDUTEAM_V1_SPEC.anchor.x0) / (EDUTEAM_V1_SPEC.anchor.x1 - EDUTEAM_V1_SPEC.anchor.x0);
}
function mmToNormY(yMm: number): number {
  return (yMm - EDUTEAM_V1_SPEC.anchor.y0) / (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0);
}
function mmToNormR(rMm: number): number {
  return rMm / (EDUTEAM_V1_SPEC.anchor.x1 - EDUTEAM_V1_SPEC.anchor.x0);
}

/**
 * Quét OMR trực tiếp trên HTMLCanvasElement (hỗ trợ cả Mẫu EduTeam v1.0 cân đối và Mẫu cũ v32.0)
 * và vẽ lớp kết quả chấm (xanh/đỏ/vàng) giống Azota.
 */
export function scanOmrV32Canvas(
  sourceCanvas: HTMLCanvasElement,
  paper?: OmrPaperConfig | null,
  calibration: OmrCalibration = DEFAULT_OMR_CALIBRATION,
  template: OmrTemplateType = 'EDUTEAM_V1'
): OmrScanResult {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Không thể khởi tạo bộ xử lý ảnh Canvas.');
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }

  const globalPaperBg = estimateGlobalPaperBg(gray, w, h);

  // Tìm 4 dấu mốc đen 4 góc (quét sát mép 0.00..0.18 để bắt chuẩn cả khi ảnh chụp cắt sát góc)
  const tl = findCornerAnchor(gray, w, h, 0.0, 0.18, 0.0, 0.14, globalPaperBg);
  const tr = findCornerAnchor(gray, w, h, 0.82, 1.0, 0.0, 0.14, globalPaperBg);
  const bl = findCornerAnchor(gray, w, h, 0.0, 0.18, 0.86, 1.0, globalPaperBg);
  const br = findCornerAnchor(gray, w, h, 0.82, 1.0, 0.86, 1.0, globalPaperBg);

  const isEduV1 = template === 'EDUTEAM_V1';
  const anchorsDetected = tl.found && tr.found && bl.found && br.found;

  // Fallback hình học chuẩn tỉ lệ A4 nếu ảnh chụp bị cắt mất 2 mốc góc dưới
  const aspectHOverW = isEduV1
    ? (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0) /
      (EDUTEAM_V1_SPEC.anchor.x1 - EDUTEAM_V1_SPEC.anchor.x0)
    : 1.48;

  const pTL = tl.found ? tl : { x: w * 0.067, y: h * 0.047 };
  const pTR = tr.found ? tr : { x: w * 0.933, y: h * 0.047 };
  const topDx = pTR.x - pTL.x;
  const topDy = pTR.y - pTL.y;
  // Vector vuông góc hướng xuống theo đúng tỉ lệ khung 182x269mm
  const perpX = -topDy * aspectHOverW;
  const perpY = topDx * aspectHOverW;

  const pBL = bl.found ? bl : { x: pTL.x + perpX, y: pTL.y + perpY };
  const pBR = br.found ? br : { x: pTR.x + perpX, y: pTR.y + perpY };

  const H = computeUnitHomography(pTL, pTR, pBL, pBR);
  const frameW = Math.hypot(topDx, topDy);
  const ox = calibration.offsetX || 0;
  const oy = calibration.offsetY || 0;
  // Ngưỡng độ đậm mực tương đối (adaptive local contrast): mặc định 0.24
  const threshold = calibration.fillThreshold || 0.24;

  const warnings: string[] = [];
  if (!anchorsDetected) {
    warnings.push(
      tl.found && tr.found
        ? 'Ảnh bị cắt mất mốc góc dưới — đã tự suy luận khung chuẩn A4 từ 2 mốc trên.'
        : 'Không phát hiện đủ 4 dấu mốc đen 4 góc — vui lòng chụp đủ trọn tờ A4.'
    );
  }

  // Tạo bản sao canvas để vẽ lớp chấm trực quan giống Azota
  const overlayCanvas = document.createElement('canvas');
  const maxPreviewW = 920;
  const scale = w > maxPreviewW ? maxPreviewW / w : 1;
  overlayCanvas.width = Math.round(w * scale);
  overlayCanvas.height = Math.round(h * scale);
  const octx = overlayCanvas.getContext('2d')!;
  octx.drawImage(sourceCanvas, 0, 0, overlayCanvas.width, overlayCanvas.height);

  // Vẽ khung 4 góc nhận diện
  octx.save();
  octx.strokeStyle = anchorsDetected ? '#10b981' : '#f59e0b';
  octx.lineWidth = 2;
  octx.beginPath();
  octx.moveTo(pTL.x * scale, pTL.y * scale);
  octx.lineTo(pTR.x * scale, pTR.y * scale);
  octx.lineTo(pBR.x * scale, pBR.y * scale);
  octx.lineTo(pBL.x * scale, pBL.y * scale);
  octx.closePath();
  octx.stroke();
  octx.restore();

  const drawCircle = (px: number, py: number, rPx: number, color: string, fillAlpha = 0.22) => {
    octx.save();
    octx.beginPath();
    octx.arc(px * scale, py * scale, Math.max(4, rPx * scale * 1.15), 0, Math.PI * 2);
    octx.fillStyle = color;
    octx.globalAlpha = fillAlpha;
    octx.fill();
    octx.globalAlpha = 1;
    octx.lineWidth = 2;
    octx.strokeStyle = color;
    octx.stroke();
    octx.restore();
  };

  // Helper xác định các ô thực sự được tô dựa trên ngưỡng tương đối + độ chênh lệch so với nền ô trống trong cùng hàng/cột
  const pickFilled = <T extends { val: number }>(items: T[]): T[] => {
    if (items.length === 0) return [];
    const valsAsc = items.map((it) => it.val).sort((a, b) => a - b);
    // Nền ô trống (median của nửa sáng nhất trong hàng/cột)
    const emptyBase = valsAsc[Math.floor(valsAsc.length * 0.4)];
    const minEffective = Math.max(threshold, emptyBase + 0.13);
    return items.filter((it) => it.val >= minEffective);
  };

  // Helper đọc 1 cột 0..9
  const readDigitColumn = (nx: number, y0: number, dy: number, rNorm: number): { digit: string; filledCount: number } => {
    const rPx = frameW * rNorm;
    const scores: { d: number; val: number; px: number; py: number }[] = [];
    for (let d = 0; d <= 9; d++) {
      const pt = applyHomography(H, nx + ox, y0 + d * dy + oy);
      const val = sampleBubbleDarkness(gray, w, h, pt.x, pt.y, rPx, globalPaperBg);
      scores.push({ d, val, px: pt.x, py: pt.y });
    }
    const sorted = [...scores].sort((a, b) => b.val - a.val);
    const filled = pickFilled(scores);
    if (filled.length > 0) {
      drawCircle(sorted[0].px, sorted[0].py, rPx, filled.length > 1 ? '#f59e0b' : '#06b6d4', 0.25);
      return { digit: String(sorted[0].d), filledCount: filled.length };
    }
    return { digit: '', filledCount: 0 };
  };

  const layout = isEduV1
    ? {
        essay: {
          colsX: EDUTEAM_V1_SPEC.essay.colsX.map(mmToNormX),
          y0: mmToNormY(EDUTEAM_V1_SPEC.essay.y0),
          dy: EDUTEAM_V1_SPEC.essay.dy / (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0),
          r: mmToNormR(EDUTEAM_V1_SPEC.essay.r),
        },
        sbd: {
          x0: mmToNormX(EDUTEAM_V1_SPEC.sbd.x0),
          dx: EDUTEAM_V1_SPEC.sbd.dx / (EDUTEAM_V1_SPEC.anchor.x1 - EDUTEAM_V1_SPEC.anchor.x0),
          cols: EDUTEAM_V1_SPEC.sbd.cols,
          y0: mmToNormY(EDUTEAM_V1_SPEC.sbd.y0),
          dy: EDUTEAM_V1_SPEC.sbd.dy / (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0),
          r: mmToNormR(EDUTEAM_V1_SPEC.sbd.r),
        },
        examCode: {
          x0: mmToNormX(EDUTEAM_V1_SPEC.examCode.x0),
          dx: EDUTEAM_V1_SPEC.examCode.dx / (EDUTEAM_V1_SPEC.anchor.x1 - EDUTEAM_V1_SPEC.anchor.x0),
          cols: EDUTEAM_V1_SPEC.examCode.cols,
          y0: mmToNormY(EDUTEAM_V1_SPEC.examCode.y0),
          dy: EDUTEAM_V1_SPEC.examCode.dy / (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0),
          r: mmToNormR(EDUTEAM_V1_SPEC.examCode.r),
        },
        part2: {
          blocks: EDUTEAM_V1_SPEC.part2.blocks.map((b) => ({
            number: b.number,
            xD: mmToNormX(b.xD),
            xS: mmToNormX(b.xS),
            y0: mmToNormY(b.y0),
            dy: b.dy / (EDUTEAM_V1_SPEC.anchor.y1 - EDUTEAM_V1_SPEC.anchor.y0),
          })),
          r: mmToNormR(EDUTEAM_V1_SPEC.part2.r),
        },
      }
    : V32_LAYOUT;

  // 1. Đọc 7. Số báo danh (8 cột)
  let sbd = '';
  let sbdMissing = 0;
  for (let c = 0; c < layout.sbd.cols; c++) {
    const nx = layout.sbd.x0 + c * layout.sbd.dx;
    const res = readDigitColumn(nx, layout.sbd.y0, layout.sbd.dy, layout.sbd.r);
    if (res.digit) sbd += res.digit;
    else {
      sbd += '_';
      sbdMissing++;
    }
  }
  const cleanSbd = sbd.replace(/_/g, '');
  if (sbdMissing > 0) {
    warnings.push(`Số báo danh chưa tô đủ 8 số (${sbd}).`);
  }

  // 2. Đọc 8. Mã đề (EduTeam v1.0: 3 số chuẩn Bộ GD&ĐT 101..499; mẫu cũ v32.0: 4 số)
  let col8Raw = '';
  let col8Missing = 0;
  for (let c = 0; c < layout.examCode.cols; c++) {
    const nx = layout.examCode.x0 + c * layout.examCode.dx;
    const res = readDigitColumn(nx, layout.examCode.y0, layout.examCode.dy, layout.examCode.r);
    if (res.digit) col8Raw += res.digit;
    else {
      col8Raw += '_';
      col8Missing++;
    }
  }
  const cleanExamCode = col8Raw.replace(/_/g, '');
  const detectedClassCode = '';
  const detectedClassName = '';

  if (col8Missing > 0) {
    warnings.push(`Mã đề chưa tô đủ ${layout.examCode.cols} số (${col8Raw}).`);
  }

  // 3. Đọc 9. Điểm tự luận (3 cột: [đơn vị],[phần mười][phần trăm])
  const essayDigits: string[] = [];
  for (let c = 0; c < layout.essay.colsX.length; c++) {
    const res = readDigitColumn(layout.essay.colsX[c], layout.essay.y0, layout.essay.dy, layout.essay.r);
    essayDigits.push(res.digit);
  }
  let essayScore = 0;
  if (essayDigits.some(Boolean)) {
    const d0 = Number(essayDigits[0] || 0);
    const d1 = Number(essayDigits[1] || 0);
    const d2 = Number(essayDigits[2] || 0);
    essayScore = round2(d0 + d1 * 0.1 + d2 * 0.01);
  }

  // 4. Đọc PHẦN I (12 câu A B C D)
  const part1Answers: Record<number, Part1Choice> = {};
  const part1Ambiguous: Record<number, boolean> = {};
  const letters: Part1Choice[] = ['A', 'B', 'C', 'D'];
  const p1R = frameW * (isEduV1 ? mmToNormR(EDUTEAM_V1_SPEC.part1.r) : V32_LAYOUT.part1.r);

  for (let q = 1; q <= 12; q++) {
    let ny: number;
    let colsX: number[];
    if (isEduV1) {
      const isSecondCol = q > 6;
      const rowIdx = isSecondCol ? q - 7 : q - 1;
      ny = mmToNormY(EDUTEAM_V1_SPEC.part1.y0 + rowIdx * EDUTEAM_V1_SPEC.part1.dy) + oy;
      colsX = (isSecondCol ? EDUTEAM_V1_SPEC.part1.col2X : EDUTEAM_V1_SPEC.part1.col1X).map(mmToNormX);
    } else {
      ny = V32_LAYOUT.part1.y0 + (q - 1) * V32_LAYOUT.part1.dy + oy;
      colsX = V32_LAYOUT.part1.colsX;
    }

    const row = letters.map((letter, idx) => {
      const pt = applyHomography(H, colsX[idx] + ox, ny);
      const val = sampleBubbleDarkness(gray, w, h, pt.x, pt.y, p1R, globalPaperBg);
      return { letter, val, px: pt.x, py: pt.y };
    });
    const filled = pickFilled(row);
    const best = [...row].sort((a, b) => b.val - a.val)[0];
    const correct = paper?.part1?.find((it) => it.number === q)?.correctAnswer || '';

    if (filled.length === 1) {
      part1Answers[q] = filled[0].letter;
      const isOk = Boolean(correct && filled[0].letter === correct);
      drawCircle(filled[0].px, filled[0].py, p1R, correct ? (isOk ? '#10b981' : '#ef4444') : '#3b82f6', 0.28);
      if (correct && !isOk) {
        const cItem = row.find((r) => r.letter === correct);
        if (cItem) drawCircle(cItem.px, cItem.py, p1R, '#10b981', 0.1);
      }
    } else if (filled.length > 1) {
      part1Answers[q] = best.letter;
      part1Ambiguous[q] = true;
      filled.forEach((f) => drawCircle(f.px, f.py, p1R, '#f59e0b', 0.28));
      warnings.push(`Phần I - Câu ${q}: tô nhiều hơn 1 ô (${filled.map((f) => f.letter).join(',')}).`);
    } else {
      part1Answers[q] = '';
      if (correct) {
        const cItem = row.find((r) => r.letter === correct);
        if (cItem) drawCircle(cItem.px, cItem.py, p1R, '#10b981', 0.08);
      }
    }
  }

  // 5. Đọc PHẦN II (Câu 13..16 x a,b,c,d x Đ/S)
  const part2Answers: Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>> = {};
  const part2Ambiguous: Record<string, boolean> = {};
  const p2R = frameW * layout.part2.r;
  const subKeys: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

  for (const blk of layout.part2.blocks) {
    part2Answers[blk.number] = { a: '', b: '', c: '', d: '' };
    const qCfg = paper?.part2?.find((q) => q.number === blk.number);

    subKeys.forEach((k, idx) => {
      const ny = blk.y0 + idx * blk.dy + oy;
      const ptD = applyHomography(H, blk.xD + ox, ny);
      const ptS = applyHomography(H, blk.xS + ox, ny);
      const valD = sampleBubbleDarkness(gray, w, h, ptD.x, ptD.y, p2R, globalPaperBg);
      const valS = sampleBubbleDarkness(gray, w, h, ptS.x, ptS.y, p2R, globalPaperBg);
      const filledD = valD >= threshold && (valD - valS >= 0.08 || valD >= threshold + 0.14);
      const filledS = valS >= threshold && (valS - valD >= 0.08 || valS >= threshold + 0.14);
      const correct = qCfg?.items?.find((it) => it.key === k)?.correctAnswer || '';

      if (filledD && !filledS) {
        part2Answers[blk.number][k] = 'D';
        const isOk = Boolean(correct && correct === 'D');
        drawCircle(ptD.x, ptD.y, p2R, correct ? (isOk ? '#10b981' : '#ef4444') : '#3b82f6', 0.28);
        if (correct === 'S') drawCircle(ptS.x, ptS.y, p2R, '#10b981', 0.1);
      } else if (filledS && !filledD) {
        part2Answers[blk.number][k] = 'S';
        const isOk = Boolean(correct && correct === 'S');
        drawCircle(ptS.x, ptS.y, p2R, correct ? (isOk ? '#10b981' : '#ef4444') : '#3b82f6', 0.28);
        if (correct === 'D') drawCircle(ptD.x, ptD.y, p2R, '#10b981', 0.1);
      } else if (filledD && filledS) {
        part2Answers[blk.number][k] = valD >= valS ? 'D' : 'S';
        part2Ambiguous[`${blk.number}_${k}`] = true;
        drawCircle(ptD.x, ptD.y, p2R, '#f59e0b', 0.28);
        drawCircle(ptS.x, ptS.y, p2R, '#f59e0b', 0.28);
        warnings.push(`Phần II - Câu ${blk.number}${k}: tô cả Đ và S.`);
      } else {
        part2Answers[blk.number][k] = '';
        if (correct === 'D') drawCircle(ptD.x, ptD.y, p2R, '#10b981', 0.08);
        if (correct === 'S') drawCircle(ptS.x, ptS.y, p2R, '#10b981', 0.08);
      }
    });
  }

  return {
    sbd: cleanSbd,
    examCode: cleanExamCode,
    classCode: detectedClassCode || undefined,
    detectedClassName: detectedClassName || undefined,
    essayScore,
    part1Answers,
    part2Answers,
    part1Ambiguous,
    part2Ambiguous,
    warnings,
    anchorsDetected,
    previewDataUrl: overlayCanvas.toDataURL('image/jpeg', 0.72),
  };
}
