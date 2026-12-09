import {
  createEmptyPaper,
  parseExamCodeConvention,
  type OmrPaperConfig,
  type Part1Choice,
  type Part2Choice,
} from './omrV32';

export interface ParsedExamResult {
  title: string;
  subject: string;
  grade: number | null;
  variant: string;
  examCode: string;
  paper: OmrPaperConfig;
  stats: {
    part1QuestionsFound: number;
    part1AnswersFound: number;
    part2QuestionsFound: number;
    part2SubItemsFound: number;
    part2AnswersFound: number;
    part3ShortAnswerFound?: number;
    part3ShortAnswerAnswersFound?: number;
  };
}

function cleanLine(s: string): string {
  return s
    .replace(/\u00a0/g, ' ')
    .replace(/\t+/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectMetadata(rawText: string): {
  title: string;
  subject: string;
  grade: number | null;
  variant: string;
  examCode: string;
  detectedFromDoc: boolean;
} {
  const head = rawText.slice(0, 1500);

  // Tên kỳ kiểm tra
  let title = '';
  const mTitle = head.match(/(KIỂM TRA[^\n|]{4,120}?)(?=\s+MÔN\s*:|\s+Thời gian|\n|\||$)/i);
  if (mTitle) {
    title = mTitle[1].replace(/\s+/g, ' ').trim();
  }

  // Môn học
  let subject = 'Tin học';
  const mSubj = head.match(/MÔN\s*[:\-]?\s*([A-ZÀ-Ỹa-zà-ỹ\s]{2,30}?)(?:\s*[–\-|]|\s+LỚP|\s+KHỐI|\n|$)/i);
  if (mSubj && mSubj[1].trim()) {
    const rawS = mSubj[1].trim();
    subject = rawS.charAt(0).toUpperCase() + rawS.slice(1).toLowerCase();
  }

  // Khối lớp
  let grade: number | null = null;
  const mGrade = head.match(/(?:LỚP|KHỐI)\s*[:\-]?\s*(\d{1,2})\b/i);
  if (mGrade) {
    const g = parseInt(mGrade[1], 10);
    if (g >= 1 && g <= 12) grade = g;
  }

  // Mã đề tường minh 3 hoặc 4 số (VD: Mã đề: 101 hoặc 0901)
  let explicitCode = '';
  const mExplicit = head.match(/MÃ\s*ĐỀ\s*[:\-]?\s*(\d{3,4})(?!\d)/i);
  if (mExplicit) explicitCode = mExplicit[1];

  // Đề gốc A / B / C / D (không dùng \b vì chữ Đ tiếng Việt không thuộc ASCII \w)
  let variant = '';
  const mVar = head.match(/(?<![A-Za-zÀ-ỹ])ĐỀ\s*(?:SỐ\s*)?([A-Z])(?![A-Za-zÀ-ỹ])/i);
  if (mVar) variant = mVar[1].toUpperCase();

  let examCode = explicitCode;
  let detectedFromDoc = Boolean(explicitCode || (grade && variant));
  if (!examCode) {
    // Đề gốc dùng cú pháp 4 số [Khối 2 số][Thứ tự Đề A=01, B=02, C=03...] (VD: 0901 = Khối 9 Đề A, 0702 = Khối 7 Đề B)
    // Còn Mã đề 3 số (101, 102, 201...) sẽ được sinh tự động khi bấm "Xáo mã đề"
    const gPart = grade ? String(grade).padStart(2, '0') : '09';
    const vNum = variant ? variant.charCodeAt(0) - 64 : 1;
    const vPart = String(vNum >= 1 && vNum <= 26 ? vNum : 1).padStart(2, '0');
    examCode = `${gPart}${vPart}`;
  }

  const parsed = parseExamCodeConvention(examCode);
  return {
    title: title || `Kiểm tra ${subject}${parsed.grade ? ` - Khối ${parsed.grade}` : ''}`,
    subject,
    grade: grade ?? parsed.grade,
    variant: variant || parsed.variant || 'A',
    examCode: parsed.examCode,
    detectedFromDoc,
  };
}

/**
 * Tách phần đề bài và phần Hướng dẫn chấm (nếu có trong cùng file)
 */
function splitExamAndAnswerKey(rawText: string): { examBody: string; answerBody: string } {
  const idxKey = rawText.search(/HƯỚNG\s*DẪN\s*CHẤM|ĐÁP\s*ÁN\s*(?:VÀ\s*)?(?:BIỂU\s*ĐIỂM|HƯỚNG\s*DẪN)/i);
  if (idxKey > 100) {
    return {
      examBody: rawText.slice(0, idxKey),
      answerBody: rawText.slice(idxKey),
    };
  }
  return { examBody: rawText, answerBody: '' };
}

/**
 * Bóc tách 4 phương án A. / B. / C. / D. dù nằm trên 1 dòng, 2 cột bảng hay 4 dòng riêng
 */
function extractPart1Options(blockText: string): {
  prompt: string;
  options: { A?: string; B?: string; C?: string; D?: string };
} {
  // Chuẩn hóa dấu phân cách bảng | thành xuống dòng nhẹ để regex bắt chính xác A. B. C. D.
  const normalized = blockText
    .replace(/\|/g, '\n')
    .replace(/\s+(?=[ABCD]\s*[.)]\s+)/g, '\n');

  const firstOptIdx = normalized.search(/(?:^|\n)\s*A\s*[.)]\s+/);
  if (firstOptIdx < 0) {
    return { prompt: cleanLine(blockText), options: {} };
  }

  const prompt = cleanLine(normalized.slice(0, firstOptIdx));
  const optRegion = normalized.slice(firstOptIdx);
  const options: { A?: string; B?: string; C?: string; D?: string } = {};

  const optRegex = /(?:^|\n)\s*([ABCD])\s*[.)]\s+([\s\S]*?)(?=(?:\n\s*[ABCD]\s*[.)]\s+)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = optRegex.exec(optRegion)) !== null) {
    const key = m[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    const val = cleanLine(m[2]);
    if (val) options[key] = val;
  }

  return { prompt, options };
}

/**
 * Bóc tách đáp án Phần I (12 câu A/B/C/D) từ phần Hướng dẫn chấm
 */
function parsePart1AnswerKey(answerBody: string): Record<number, Part1Choice> {
  const map: Record<number, Part1Choice> = {};
  if (!answerBody) return map;

  // Giới hạn vùng trước phần Đúng - Sai hoặc Tự luận
  const p2Idx = answerBody.search(/TRẮC\s*NGHIỆM\s*ĐÚNG\s*[\-–]\s*SAI|PHẦN\s*II\b/i);
  const region = p2Idx > 0 ? answerBody.slice(0, p2Idx) : answerBody;

  // Dạng 1: Tường minh "Câu 1: B" hoặc "1. B" / "1-B"
  const pairRegex = /(?:Câu\s*)?(\d{1,2})\s*[:.\-)]\s*([ABCD])\b/gi;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(region)) !== null) {
    const num = parseInt(m[1], 10);
    if (num >= 1 && num <= 12) {
      map[num] = m[2].toUpperCase() as Part1Choice;
    }
  }
  if (Object.keys(map).length >= 6) return map;

  // Dạng 2: Bảng ngang 1 2 3 ... 12 và hàng bên dưới là B C A C ... D (chuẩn Word bảng THCS)
  const tokens = region
    .replace(/\|/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  // Tìm vị trí chuỗi "1", "2", "3" liên tiếp
  for (let i = 0; i < tokens.length - 12; i++) {
    if (tokens[i] === '1' && tokens[i + 1] === '2' && tokens[i + 2] === '3') {
      // Tìm xem có bao nhiêu số liên tiếp (thường 12)
      let count = 0;
      while (i + count < tokens.length && tokens[i + count] === String(count + 1) && count < 12) {
        count++;
      }
      if (count >= 4) {
        // Lấy đúng `count` chữ cái A/B/C/D đứng ngay sau dãy số
        const letters: Part1Choice[] = [];
        for (let j = i + count; j < tokens.length && letters.length < count; j++) {
          const clean = tokens[j].replace(/[.,;:|]/g, '').toUpperCase();
          if (clean === 'A' || clean === 'B' || clean === 'C' || clean === 'D') {
            letters.push(clean as Part1Choice);
          }
        }
        letters.forEach((ans, idx) => {
          map[idx + 1] = ans;
        });
        if (Object.keys(map).length >= 4) return map;
      }
    }
  }

  return map;
}

/**
 * Bóc tách đáp án Phần II (Câu 13..16, mỗi câu 4 ý Đúng/Sai) từ Hướng dẫn chấm
 */
function parsePart2AnswerKey(answerBody: string): Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>> {
  const map: Record<number, Record<'a' | 'b' | 'c' | 'd', Part2Choice>> = {};
  if (!answerBody) return map;

  const p2Idx = answerBody.search(/TRẮC\s*NGHIỆM\s*ĐÚNG\s*[\-–]\s*SAI|PHẦN\s*II\b/i);
  const p3Idx = answerBody.search(/(?:^|\n)\s*(?:III\.|PHẦN\s*III|TỰ\s*LUẬN\s*:)/i);
  const region =
    p2Idx >= 0
      ? answerBody.slice(p2Idx, p3Idx > p2Idx ? p3Idx : undefined)
      : answerBody;

  const subKeys: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

  for (const num of [13, 14, 15, 16]) {
    const qRegex = new RegExp(`Câu\\s*${num}\\b([\\s\\S]*?)(?=Câu\\s*${num + 1}\\b|TỰ\\s*LUẬN|4,0đ|$)`, 'i');
    const m = region.match(qRegex);
    if (!m) continue;
    const chunk = m[1];
    // Không dùng \b vì chữ Đ tiếng Việt không thuộc ASCII \w trong JS regex
    const tokens = chunk.match(/(?<![A-Za-zÀ-ỹ])(Đúng|Sai|Đ|S)(?![A-Za-zÀ-ỹ])/gi) || [];
    if (tokens.length >= 4) {
      map[num] = { a: '', b: '', c: '', d: '' };
      subKeys.forEach((k, idx) => {
        const t = tokens[idx].toLowerCase();
        map[num][k] = t.startsWith('đ') ? 'D' : 'S';
      });
    }
  }

  return map;
}

/**
 * Phân tích toàn bộ text đề kiểm tra (và Hướng dẫn chấm nếu có) -> OmrPaperConfig chuẩn v32.0
 */
export function parseOmrExamFromText(rawText: string, fallbackExamCode?: string): ParsedExamResult {
  const meta = detectMetadata(rawText);
  const finalCode =
    !meta.detectedFromDoc && fallbackExamCode
      ? parseExamCodeConvention(fallbackExamCode).examCode
      : meta.examCode;
  const paper = createEmptyPaper(finalCode);

  const { examBody, answerBody } = splitExamAndAnswerKey(rawText);

  // Tách 3 phần trong thân đề
  const p2Start = examBody.search(/(?:^|\n)\s*(?:II\.|PHẦN\s*II\b)[^\n]*ĐÚNG/i);
  const p3Start = examBody.search(/(?:^|\n)\s*(?:III\.|PHẦN\s*III\b)[^\n]*TỰ\s*LUẬN/i);

  const part1Body = p2Start > 0 ? examBody.slice(0, p2Start) : examBody;
  const part2Body =
    p2Start >= 0
      ? examBody.slice(p2Start, p3Start > p2Start ? p3Start : undefined)
      : '';

  // 1. Parse Phần I (Câu 1 .. Câu 12)
  let part1QuestionsFound = 0;
  for (let num = 1; num <= 12; num++) {
    const nextNum = num + 1;
    const qReg = new RegExp(
      `(?:^|\\n)\\s*Câu\\s*${num}\\s*[.:)]\\s*([\\s\\S]*?)(?=(?:\\n\\s*Câu\\s*${nextNum}\\s*[.:)])|$)`,
      'i'
    );
    const m = part1Body.match(qReg);
    if (m && m[1]) {
      const { prompt, options } = extractPart1Options(m[1]);
      if (prompt) {
        paper.part1[num - 1].prompt = prompt;
        if (Object.keys(options).length > 0) {
          paper.part1[num - 1].options = options;
        }
        part1QuestionsFound++;
      }
    }
  }

  // 2. Parse Phần II (Câu 13 .. Câu 16)
  let part2QuestionsFound = 0;
  let part2SubItemsFound = 0;
  for (let idx = 0; idx < 4; idx++) {
    const num = 13 + idx;
    const nextNum = num + 1;
    const qReg = new RegExp(
      `(?:^|\\n)\\s*Câu\\s*${num}\\s*[.:)]\\s*([\\s\\S]*?)(?=(?:\\n\\s*Câu\\s*${nextNum}\\s*[.:)])|$)`,
      'i'
    );
    const m = part2Body.match(qReg);
    if (m && m[1]) {
      const block = m[1];
      const firstSubIdx = block.search(/(?:^|\n)\s*a\s*[).:\-]\s+/i);
      const stem = firstSubIdx >= 0 ? cleanLine(block.slice(0, firstSubIdx)) : cleanLine(block);
      if (stem) {
        paper.part2[idx].prompt = stem;
        part2QuestionsFound++;
      }
      if (firstSubIdx >= 0) {
        const subRegion = block.slice(firstSubIdx);
        const subRegex = /(?:^|\n)\s*([abcd])\s*[).:\-]\s+([\s\S]*?)(?=(?:\n\s*[abcd]\s*[).:\-]\s+)|$)/gi;
        let sm: RegExpExecArray | null;
        while ((sm = subRegex.exec(subRegion)) !== null) {
          const k = sm[1].toLowerCase() as 'a' | 'b' | 'c' | 'd';
          const text = cleanLine(sm[2]);
          const targetItem = paper.part2[idx].items.find((it) => it.key === k);
          if (targetItem && text) {
            targetItem.prompt = text;
            part2SubItemsFound++;
          }
        }
      }
    }
  }

  // 2B. Parse Phần III (hỗ trợ cả Điền khuyết / Trả lời ngắn cho môn học khác VÀ Tự luận)
  let part3ShortAnswerFound = 0;
  let part3ShortAnswerAnswersFound = 0;
  const saHeaderMatch = examBody.match(/(?:^|\n)\s*(?:III\.|PHẦN\s*(?:III|3))\s*[.:\-–]?\s*(?:TRẮC\s*NGHIỆM\s*)?(?:TRẢ\s*LỜI\s*NGẮN|ĐIỀN\s*KHUYẾT)[^\n]*/i);
  const essayHeaderMatch = examBody.match(/(?:^|\n)\s*(?:IV\.|III\.|PHẦN\s*(?:IV|III|4|3))\s*[.:\-–]?\s*TỰ\s*LUẬN[^\n]*/i);

  if (saHeaderMatch && saHeaderMatch.index !== undefined) {
    const saStart = saHeaderMatch.index + saHeaderMatch[0].length;
    const saEnd =
      essayHeaderMatch && essayHeaderMatch.index !== undefined && essayHeaderMatch.index > saStart
        ? essayHeaderMatch.index
        : examBody.length;
    const saBody = examBody
      .slice(saStart, saEnd)
      .replace(/-{3,}\s*Hết\s*-{3,}[\s\S]*$/i, '')
      .trim();

    const saItems: Array<{ number: number; prompt: string; correctAnswer: string; points?: number }> = [];
    const saQRegex = /(?:^|\n)\s*Câu\s*(\d+)\s*[.:]\s*([\s\S]*?)(?=(?:\n\s*Câu\s*\d+\s*[.:])|$)/gi;
    let sam: RegExpExecArray | null;
    while ((sam = saQRegex.exec(saBody)) !== null) {
      const qNum = parseInt(sam[1], 10);
      const rawBlock = cleanLine(sam[2]);
      const ansMatch = rawBlock.match(/(?:Đáp án|Trả lời|Key)\s*[:\-]\s*(.+)$/i);
      const prompt = ansMatch ? rawBlock.slice(0, ansMatch.index).trim() : rawBlock;
      const correctAnswer = ansMatch ? ansMatch[1].trim() : '';
      if (prompt) {
        saItems.push({ number: qNum || 17 + saItems.length, prompt, correctAnswer, points: 0.25 });
        part3ShortAnswerFound++;
        if (correctAnswer) part3ShortAnswerAnswersFound++;
      }
    }
    if (saItems.length > 0) {
      paper.part3ShortAnswer = saItems;
    }
  }

  if (essayHeaderMatch && essayHeaderMatch.index !== undefined) {
    const rawEssay = examBody
      .slice(essayHeaderMatch.index)
      .replace(/^\s*(?:IV\.|III\.|PHẦN\s*(?:IV|III|4|3))[^\n]*\n?/i, '')
      .replace(/-{3,}\s*Hết\s*-{3,}[\s\S]*$/i, '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (rawEssay) {
      paper.essayPrompt = rawEssay;
    }
  } else if (p3Start >= 0 && !saHeaderMatch) {
    const rawPart3 = examBody
      .slice(p3Start)
      .replace(/^\s*(?:III\.|PHẦN\s*III\b)[^\n]*\n?/i, '')
      .replace(/-{3,}\s*Hết\s*-{3,}[\s\S]*$/i, '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (rawPart3) {
      paper.essayPrompt = rawPart3;
    }
  }

  // 3. Parse Đáp án từ Hướng dẫn chấm (nếu có)
  const p1Key = parsePart1AnswerKey(answerBody);
  let part1AnswersFound = 0;
  Object.entries(p1Key).forEach(([k, ans]) => {
    const num = Number(k);
    if (num >= 1 && num <= 12 && ans) {
      paper.part1[num - 1].correctAnswer = ans;
      part1AnswersFound++;
    }
  });

  const p2Key = parsePart2AnswerKey(answerBody);
  let part2AnswersFound = 0;
  [13, 14, 15, 16].forEach((num, idx) => {
    const row = p2Key[num];
    if (!row) return;
    (['a', 'b', 'c', 'd'] as const).forEach((subKey) => {
      const ans = row[subKey];
      const item = paper.part2[idx].items.find((it) => it.key === subKey);
      if (item && ans) {
        item.correctAnswer = ans;
        part2AnswersFound++;
      }
    });
  });

  return {
    title: meta.title,
    subject: meta.subject,
    grade: meta.grade,
    variant: meta.variant,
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
