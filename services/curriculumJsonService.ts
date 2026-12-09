import type { MatrixData, NewMatrixFormatRowConfig } from '../types';
import { createEmptyNewFormatRow, getDefaultCompetencyForTopic } from '../data/matrixConstants';
import {
  CUSTOM_CRITERIA_STORAGE_KEY,
  loadCustomCriteriaStore,
  type GradeCriteriaMap,
} from './criteriaService';

export interface CurriculumKeyConcept {
  term: string;
  definition: string;
  example?: string;
}

export interface CurriculumLessonJson {
  lessonId: string;
  lessonNumber: string;
  lessonTitle: string;
  semester?: number;
  pages?: string;
  keywords?: string[];
  summary?: string;
  criteriaByLevel: {
    NB: string[];
    TH: string[];
    VD: string[];
  };
  keyConcepts?: CurriculumKeyConcept[];
  commonMisconceptions?: string[];
  recommendedQuestionTypes?: string[];
  practiceHints?: string[];
}

export interface CurriculumTopicJson {
  topicId: string;
  topicCode?: string;
  topicTitle: string;
  defaultCompetency?: string;
  lessons: CurriculumLessonJson[];
}

export interface CurriculumBookJson {
  id?: string;
  schemaVersion: string;
  importedAt?: number;
  bookMeta: {
    subject: string;
    grade: string;
    semesterScope?: string;
  };
  topics: CurriculumTopicJson[];
}

export interface CurriculumParseSummary {
  book: CurriculumBookJson;
  stats: {
    topicCount: number;
    lessonCount: number;
    nbCount: number;
    thCount: number;
    vdCount: number;
    mergedVdcCount: number;
  };
  warnings: string[];
}

const CURRICULUM_BOOKS_STORAGE_KEY = 'exammaster_curriculum_books_v1';

function toCleanStringArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((item) => String(item ?? '').trim())
      .filter(Boolean);
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/\r?\n/)
      .map((s) => s.replace(/^[\s+\-–—•*]+/, '').trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeCriteriaByLevel(raw: any): {
  criteriaByLevel: { NB: string[]; TH: string[]; VD: string[] };
  mergedVdcCount: number;
} {
  const src = raw && typeof raw === 'object' ? raw : {};
  const nb = [
    ...toCleanStringArray(src.NB),
    ...toCleanStringArray(src.nb),
    ...toCleanStringArray(src.B),
    ...toCleanStringArray(src['Biết']),
    ...toCleanStringArray(src['Nhận biết']),
  ];
  const th = [
    ...toCleanStringArray(src.TH),
    ...toCleanStringArray(src.th),
    ...toCleanStringArray(src.H),
    ...toCleanStringArray(src['Hiểu']),
    ...toCleanStringArray(src['Thông hiểu']),
  ];
  const vdDirect = [
    ...toCleanStringArray(src.VD),
    ...toCleanStringArray(src.vd),
    ...toCleanStringArray(src['Vận dụng']),
  ];
  const vdcLegacy = [
    ...toCleanStringArray(src.VDC),
    ...toCleanStringArray(src.vdc),
    ...toCleanStringArray(src['Vận dụng cao']),
  ];

  // Chuẩn CV 7991: Bỏ Vận dụng cao, tự động gộp VDC (nếu file cũ có) vào VD
  const vd = [...vdDirect, ...vdcLegacy];

  return {
    criteriaByLevel: {
      NB: Array.from(new Set(nb)),
      TH: Array.from(new Set(th)),
      VD: Array.from(new Set(vd)),
    },
    mergedVdcCount: vdcLegacy.length,
  };
}

/**
 * Bóc tách & chuẩn hóa file JSON SGK / YCCĐ chuẩn 3 mức độ CV 7991 (NB, TH, VD)
 * Tự động gỡ code fence ```json ... ``` nếu người dùng dán trực tiếp từ ChatGPT/Gemini/Claude
 */
export function parseAndValidateCurriculumJson(rawText: string): CurriculumParseSummary {
  const stripped = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:json)?\s*\r?\n/i, '')
    .replace(/\r?\n```\s*$/i, '')
    .trim();

  if (!stripped) {
    throw new Error('Nội dung JSON đang trống.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(stripped);
  } catch (e: any) {
    throw new Error(`JSON không hợp lệ (${e?.message || 'lỗi cú pháp'}). Hãy kiểm tra dấu ngoặc hoặc dấu phẩy thừa.`);
  }

  const warnings: string[] = [];
  const metaRaw = parsed.bookMeta || parsed.meta || {};
  const subject = String(metaRaw.subject || parsed.subject || 'Tin học').trim();
  const gradeRaw = String(metaRaw.grade || parsed.grade || '8').replace(/[^\d]/g, '') || '8';
  const semesterScope = String(metaRaw.semesterScope || parsed.semesterScope || 'Cả năm').trim();

  let rawTopics: any[] = [];
  if (Array.isArray(parsed.units) && parsed.units.length > 0) {
    rawTopics = parsed.units;
  } else if (Array.isArray(parsed.topics) && parsed.topics.length > 0) {
    rawTopics = parsed.topics;
  } else if (Array.isArray(parsed.chapters) && parsed.chapters.length > 0) {
    rawTopics = parsed.chapters;
  } else if (Array.isArray(parsed.lessons) && parsed.lessons.length > 0) {
    rawTopics = [
      {
        unitId: 'U1',
        unitTitle: `${subject} ${gradeRaw}`,
        lessons: parsed.lessons,
      },
    ];
  } else {
    throw new Error('JSON cần có mảng "units" (hoặc "topics" / "chapters" / "lessons") chứa danh sách bài học và yêu cầu cần đạt.');
  }

  let totalNb = 0;
  let totalTh = 0;
  let totalVd = 0;
  let totalMergedVdc = 0;
  let totalLessons = 0;

  const normalizedTopics: CurriculumTopicJson[] = rawTopics
    .map((t: any, tIdx: number) => {
      const topicTitle = String(t.unitTitle || t.topicTitle || t.chapterTitle || t.title || t.name || `Phần ${tIdx + 1}`).trim();
      const rawLessons = Array.isArray(t.lessons) ? t.lessons : [];
      const lessons: CurriculumLessonJson[] = rawLessons
        .map((l: any, lIdx: number) => {
          const lessonTitle = String(l.lessonTitle || l.title || l.name || '').trim();
          if (!lessonTitle) return null;
          const rawCrit = l.criteriaByLevel || l.criteria || l.yccd || {};
          const { criteriaByLevel, mergedVdcCount } = normalizeCriteriaByLevel(rawCrit);

          totalNb += criteriaByLevel.NB.length;
          totalTh += criteriaByLevel.TH.length;
          totalVd += criteriaByLevel.VD.length;
          totalMergedVdc += mergedVdcCount;
          totalLessons++;

          if (criteriaByLevel.NB.length + criteriaByLevel.TH.length + criteriaByLevel.VD.length === 0) {
            warnings.push(`"${lessonTitle}" chưa có YCCĐ ở cả 3 mức NB/TH/VD.`);
          }

          const numMatch = lessonTitle.match(/bài\s*(\d+[ab]?)/i);
          return {
            lessonId: String(l.lessonId || `L${gradeRaw}_T${tIdx + 1}_B${lIdx + 1}`),
            lessonNumber: String(l.lessonNumber || numMatch?.[1] || lIdx + 1),
            lessonTitle,
            semester: typeof l.semester === 'number' ? l.semester : undefined,
            pages: l.pages ? String(l.pages) : undefined,
            keywords: toCleanStringArray(l.keywords),
            summary: l.summary ? String(l.summary).trim() : undefined,
            criteriaByLevel,
            keyConcepts: Array.isArray(l.keyConcepts) ? l.keyConcepts : undefined,
            commonMisconceptions: toCleanStringArray(l.commonMisconceptions),
            recommendedQuestionTypes: toCleanStringArray(l.recommendedQuestionTypes),
            practiceHints: toCleanStringArray(l.practiceHints),
          } as CurriculumLessonJson;
        })
        .filter((x): x is CurriculumLessonJson => Boolean(x));

      return {
        topicId: String(t.unitId || t.topicId || `U${tIdx + 1}`),
        topicCode: t.unitCode || t.topicCode ? String(t.unitCode || t.topicCode) : undefined,
        topicTitle,
        defaultCompetency: t.defaultCompetency
          ? String(t.defaultCompetency).trim()
          : (/tin\s*h[oọ]c/i.test(subject) ? getDefaultCompetencyForTopic(topicTitle, '') : ''),
        lessons,
      };
    })
    .filter((t) => t.lessons.length > 0);

  if (normalizedTopics.length === 0 || totalLessons === 0) {
    throw new Error('Không tìm thấy bài học hợp lệ nào trong tệp JSON.');
  }

  if (totalMergedVdc > 0) {
    warnings.push(
      `Đã tự động gộp ${totalMergedVdc} YCCĐ từ mức VDC (cũ) vào mức VD theo chuẩn 3 mức độ Công văn 7991.`
    );
  }

  const book: CurriculumBookJson = {
    id:
      parsed.id ||
      `book_${subject.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_g${gradeRaw}_${Date.now()}`,
    schemaVersion: '2.1',
    importedAt: Date.now(),
    bookMeta: {
      subject,
      grade: gradeRaw,
      semesterScope,
    },
    topics: normalizedTopics,
  };

  return {
    book,
    stats: {
      topicCount: normalizedTopics.length,
      lessonCount: totalLessons,
      nbCount: totalNb,
      thCount: totalTh,
      vdCount: totalVd,
      mergedVdcCount: totalMergedVdc,
    },
    warnings,
  };
}

/**
 * Lưu bộ SGK JSON đã nhập & đồng bộ toàn bộ YCCĐ (NB, TH, VD) vào kho CUSTOM_CRITERIA_STORAGE_KEY
 * để Ma trận, Bản đặc tả, Ngân hàng câu hỏi và Sinh đề đều dùng chung 1 nguồn chuẩn.
 */
export function saveImportedCurriculumBook(book: CurriculumBookJson): CurriculumBookJson {
  const existing = listImportedCurriculumBooks();
  const stamped: CurriculumBookJson = {
    ...book,
    id: book.id || `book_${Date.now()}`,
    importedAt: Date.now(),
  };

  const nextList = [stamped, ...existing.filter((b) => b.id !== stamped.id)];
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CURRICULUM_BOOKS_STORAGE_KEY, JSON.stringify(nextList));
    } catch (e) {
      console.warn('[curriculumJsonService] Không thể lưu curriculum books:', e);
    }

    // Đồng bộ YCCĐ 3 mức độ (NB, TH, VD) vào CUSTOM_CRITERIA_STORAGE_KEY
    try {
      const store: GradeCriteriaMap = loadCustomCriteriaStore();
      const gradeKey = String(stamped.bookMeta.grade || '8');
      if (!store[gradeKey]) store[gradeKey] = {};

      for (const topic of stamped.topics) {
        for (const lesson of topic.lessons) {
          store[gradeKey][lesson.lessonTitle] = {
            NB: [...(lesson.criteriaByLevel.NB || [])],
            TH: [...(lesson.criteriaByLevel.TH || [])],
            VD: [...(lesson.criteriaByLevel.VD || [])],
          };
        }
      }
      localStorage.setItem(CUSTOM_CRITERIA_STORAGE_KEY, JSON.stringify(store));
    } catch (e) {
      console.warn('[curriculumJsonService] Không thể đồng bộ YCCĐ vào custom store:', e);
    }
  }

  return stamped;
}

export function listImportedCurriculumBooks(): CurriculumBookJson[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CURRICULUM_BOOKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function deleteImportedCurriculumBook(bookId: string): void {
  if (typeof window === 'undefined') return;
  const next = listImportedCurriculumBooks().filter((b) => b.id !== bookId);
  localStorage.setItem(CURRICULUM_BOOKS_STORAGE_KEY, JSON.stringify(next));
}

/**
 * Tạo HTML Yêu cầu cần đạt chuẩn Bản đặc tả CV 7991 (chỉ 3 mức độ: Biết, Hiểu, Vận dụng)
 */
export function buildSpecHtmlFromLessonCriteria(criteriaByLevel: {
  NB: string[];
  TH: string[];
  VD: string[];
}): string {
  const blocks: string[] = [];
  const pushSection = (title: string, items: string[]) => {
    if (!items || items.length === 0) return;
    const lines = items
      .map((it) => `<div>- ${it.replace(/^[\s+\-–—•*]+/, '').trim()}</div>`)
      .join('');
    blocks.push(`<div><b>${title}</b></div>${lines}`);
  };

  pushSection('* Nhận biết:', criteriaByLevel.NB);
  pushSection('* Thông hiểu:', criteriaByLevel.TH);
  pushSection('* Vận dụng:', criteriaByLevel.VD);

  return blocks.join('');
}

/**
 * Từ bộ SGK JSON chuẩn YCCĐ, tự động dựng hoàn chỉnh 1 bộ MatrixData chuẩn CV 7991 (`new_4part`)
 * để Ma trận & Bản đặc tả đi theo đúng từng Bài và đúng mức độ NB / TH / VD của bài đó.
 */
export function buildMatrixDataFromCurriculumBook(
  book: CurriculumBookJson,
  options?: {
    selectedLessonIds?: string[];
    useShortAnswer?: boolean;
    defaultPeriodsPerLesson?: number;
  }
): MatrixData {
  const selectedSet =
    options?.selectedLessonIds && options.selectedLessonIds.length > 0
      ? new Set(options.selectedLessonIds)
      : null;
  const defaultPeriods = options?.defaultPeriodsPerLesson ?? 2;
  const isIT = /tin\s*h[oọ]c/i.test(book.bookMeta.subject || '');
  const useShortAnswer = options?.useShortAnswer !== undefined ? options.useShortAnswer : !isIT;

  const matrixRows: any[][] = [];
  const specRows: any[][] = [];
  const newFormatRows: Record<number, NewMatrixFormatRowConfig> = {};

  let rowIdx = 0;
  for (const topic of book.topics) {
    const comp = topic.defaultCompetency || getDefaultCompetencyForTopic(topic.topicTitle, '');
    for (const lesson of topic.lessons) {
      if (selectedSet && !selectedSet.has(lesson.lessonId)) continue;

      const hasNB = (lesson.criteriaByLevel.NB || []).length > 0;
      const hasTH = (lesson.criteriaByLevel.TH || []).length > 0;
      const hasVD = (lesson.criteriaByLevel.VD || []).length > 0;

      // Gợi ý phân bổ khởi tạo thông minh bám sát đúng mức độ mà bài đó CÓ YCCĐ
      const nbCount = hasNB ? 1 : 0;
      const thCount = hasTH ? 1 : 0;
      const vdCount = hasVD ? 1 : 0;

      const row = createEmptyNewFormatRow(comp);
      if (nbCount > 0) {
        row.mc.B = { count: nbCount, competency: comp, criteria: lesson.criteriaByLevel.NB.slice(0, 2) };
      }
      if (thCount > 0) {
        row.mc.H = { count: thCount, competency: comp, criteria: lesson.criteriaByLevel.TH.slice(0, 2) };
      }
      if (vdCount > 0) {
        row.essay.VD = { count: 0, competency: comp, criteria: lesson.criteriaByLevel.VD.slice(0, 2) };
        if (useShortAnswer) {
          row.sa.VD = { count: 1, competency: comp, criteria: lesson.criteriaByLevel.VD.slice(0, 2) };
        } else {
          row.tf.VD = { count: 1, competency: comp, criteria: lesson.criteriaByLevel.VD.slice(0, 2) };
        }
      }

      newFormatRows[rowIdx] = row;

      const specHtml = buildSpecHtmlFromLessonCriteria(lesson.criteriaByLevel);
      matrixRows.push([
        rowIdx + 1,
        topic.topicTitle,
        lesson.lessonTitle,
        lesson.lessonTitle,
        defaultPeriods,
        nbCount,
        0,
        thCount,
        0,
        vdCount,
        0,
        0,
        0,
        0,
        0,
      ]);

      specRows.push([
        rowIdx + 1,
        topic.topicTitle,
        lesson.lessonTitle,
        specHtml,
        nbCount,
        0,
        thCount,
        0,
        vdCount,
        0,
        0,
        0,
      ]);

      rowIdx++;
    }
  }

  return {
    matrixFormat: 'new_4part',
    useShortAnswer,
    matrix: {
      rows: matrixRows,
    },
    specifications: {
      rows: specRows,
    },
    newFormatRows,
    newPointsConfig: {
      mcPoint: 0.25,
      tfPoint: 0.25,
      saPoint: 0.25,
      essayPoint: 1.0,
    },
    pointsConfig: {
      pointsTN: 0.25,
      pointsTL: 1.0,
      rowEssayPoints: {},
    },
  };
}

/**
 * Sinh Prompt AI đa môn chuẩn 3 mức độ CV 7991 (NB / TH / VD — KHÔNG CÓ VDC, KHÔNG cần series)
 * Dùng linh hoạt cho mọi môn học (Toán dùng Chương, Tin/KHTN dùng Chủ đề, Tiếng Anh dùng Unit, Ngữ văn dùng Bài/Thể loại...)
 */
export function buildMultiSubjectCurriculumJsonPrompt(opts: {
  subject: string;
  grade: string;
  chapterScope?: string;
}): string {
  const subj = opts.subject.trim() || 'Toán';
  const grade = opts.grade.trim() || '8';
  const scope = (opts.chapterScope || 'Toàn bộ các Chương / Chủ đề / Unit trong tài liệu đính kèm').trim();

  return `# VAI TRÒ
Bạn là Chuyên gia Chương trình GDPT 2018 & Khảo thí theo Công văn 7991/BGDĐT. Nhiệm vụ của bạn là chuyển đổi nội dung Sách giáo khoa / Chương trình môn **${subj} Lớp ${grade}** thành **01 tệp JSON chuẩn** để nạp trực tiếp vào hệ thống xây dựng Ma trận & Bản đặc tả (ExamMaster Pro).

# QUY TẮC BẮT BUỘC
1. **Chỉ xuất DUY NHẤT 01 khối JSON hợp lệ** (bọc trong \`\`\`json ... \`\`\`), không viết lời chào hay giải thích bên ngoài.
2. **TUYỆT ĐỐI CHỈ DÙNG 3 MỨC ĐỘ NHẬN THỨC CHUẨN CV 7991:**
   - \`NB\` (Biết / Nhận biết) — đánh mã \`1.1\`, \`1.2\`...
   - \`TH\` (Hiểu / Thông hiểu) — đánh mã \`2.1\`, \`2.2\`...
   - \`VD\` (Vận dụng) — đánh mã \`3.1\`, \`3.2\`...
   - **KHÔNG tạo trường \`VDC\` (đã bỏ Vận dụng cao).** Mọi yêu cầu thực hành, tổng hợp, giải quyết vấn đề thực tiễn đều xếp vào \`VD\`.
3. **Tên phân mục linh hoạt theo đúng đặc thù môn học:** Trong trường \`unitTitle\`, hãy giữ nguyên tên gọi đúng của môn học đó (VD: *Chương 1: ...* với Toán; *Chủ đề 1: ...* với Tin học/KHTN; *Unit 1: ...* với Tiếng Anh; *Bài 1 / Thể loại: ...* với Ngữ văn). Nếu SGK không chia Chương/Chủ đề mà chỉ có danh sách Bài, gom vào 1 phần tử \`units\` chung theo Học kì.
4. **Yêu cầu cần đạt (YCCĐ) của từng bài phải chính xác theo SGK:** Nếu một bài không có YCCĐ ở mức nào thì để mảng rỗng \`[]\` (không tự bịa).
5. **Hỗ trợ mọi môn học:** Gợi ý rõ dạng câu hỏi phù hợp trong \`recommendedQuestionTypes\` (\`single-choice\`, \`true-false\`, \`short-answer\`, \`essay\`).

# CẤU TRÚC JSON BẮT BUỘC
\`\`\`json
{
  "schemaVersion": "2.1",
  "bookMeta": {
    "subject": "${subj}",
    "grade": "${grade}",
    "semesterScope": "Cả năm"
  },
  "units": [
    {
      "unitId": "U1",
      "unitTitle": "Chương 1 / Chủ đề 1 / Unit 1: TÊN ĐÚNG THEO MỤC LỤC SGK",
      "defaultCompetency": "",
      "lessons": [
        {
          "lessonId": "L${grade}_B01",
          "lessonNumber": "1",
          "lessonTitle": "Bài 1: Tên bài học / đơn vị kiến thức chính xác theo SGK",
          "semester": 1,
          "pages": "SGK/5-9",
          "keywords": ["từ khóa 1", "tu khoa 1"],
          "summary": "Tóm tắt kiến thức trọng tâm cốt lõi của bài (2-3 câu).",
          "criteriaByLevel": {
            "NB": ["1.1 Yêu cầu cần đạt mức Biết..."],
            "TH": ["2.1 Yêu cầu cần đạt mức Hiểu..."],
            "VD": ["3.1 Yêu cầu cần đạt mức Vận dụng..."]
          },
          "keyConcepts": [
            {
              "term": "Khái niệm / Công thức / Định lí / Cấu trúc cốt lõi",
              "definition": "Diễn giải ngắn gọn, chính xác theo SGK",
              "example": "Ví dụ minh họa ngắn"
            }
          ],
          "recommendedQuestionTypes": ["single-choice", "true-false", "short-answer", "essay"]
        }
      ]
    }
  ]
}
\`\`\`

# PHẠM VI CẦN TRÍCH XUẤT
Hãy trích xuất: **${scope}** từ tài liệu SGK / Chương trình môn **${subj} ${grade}** tôi gửi kèm dưới đây thành đúng JSON hợp lệ trên.`;
}

/**
 * Tải xuống tệp JSON mẫu chuẩn 3 mức độ CV 7991 để giáo viên tham khảo hoặc chỉnh sửa tay
 */
export function downloadSampleCurriculumJson(subject = 'Toán', grade = '8'): void {
  const sample = {
    schemaVersion: '2.1',
    bookMeta: {
      subject,
      grade,
      semesterScope: 'Học kì I',
    },
    units: [
      {
        unitId: 'U1',
        unitTitle: /anh/i.test(subject)
          ? `Unit 1: Topic Sample (${subject} ${grade})`
          : /toán|toan/i.test(subject)
          ? `Chương 1: Kiến thức nền tảng (${subject} ${grade})`
          : `Chủ đề 1: Kiến thức nền tảng (${subject} ${grade})`,
        defaultCompetency: /tin/i.test(subject) ? 'NLa' : '',
        lessons: [
          {
            lessonId: `L${grade}_B01`,
            lessonNumber: '1',
            lessonTitle: 'Bài 1: Bài học mẫu số 1',
            semester: 1,
            pages: 'SGK/5-8',
            keywords: ['khái niệm cơ bản', 'khai niem co ban'],
            summary: 'Giới thiệu các khái niệm cốt lõi và ứng dụng thực tế.',
            criteriaByLevel: {
              NB: ['1.1 Nhận biết được các khái niệm cơ bản của bài học.'],
              TH: ['2.1 Giải thích được ý nghĩa và lấy được ví dụ minh họa.'],
              VD: ['3.1 Vận dụng kiến thức giải quyết được bài toán thực tiễn đơn giản.'],
            },
            keyConcepts: [
              {
                term: 'Khái niệm mẫu',
                definition: 'Định nghĩa ngắn gọn theo SGK.',
                example: 'Ví dụ minh họa cụ thể.',
              },
            ],
            recommendedQuestionTypes: ['single-choice', 'true-false', 'short-answer', 'essay'],
          },
        ],
      },
    ],
  };

  const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Mau_YCCD_SGK_${subject.replace(/\s+/g, '_')}_Lop${grade}_CV7991.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
