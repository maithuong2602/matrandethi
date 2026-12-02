/**
 * Module xuất file Microsoft Word (.docx) chuẩn OOXML theo Công văn 7991/BGDĐT
 * Sử dụng thư viện `docx` (docx.js) sinh tệp .docx gốc trực tiếp trên trình duyệt:
 *  - Phần A: Đề kiểm tra (Section 1 - 3 trang) + Hướng dẫn chấm (Section 2 - 1 trang) [A4 Đứng]
 *  - Phần B: Ma trận (16 cột) + Bản đặc tả (13 cột) [A4 Ngang]
 */

import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  VerticalAlign,
  VerticalMergeType,
  PageOrientation,
  SectionType,
  TableLayoutType,
  convertMillimetersToTwip
} from 'docx';
import { MatrixData, ExerciseQuestion, getQuestionSubtype } from '../types';
import { cleanQuestionContentForWord, parseParts } from '../utils';
import { getDefaultCompetencyForTopic } from '../data/matrixConstants';
import { parseYccdSections, getLevelCodeFromTitle } from './criteriaService';

const FONT_NAME = 'Times New Roman';
const cm = (val: number) => convertMillimetersToTwip(val * 10);

const SINGLE_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const ALL_BORDERS = {
  top: SINGLE_BORDER,
  bottom: SINGLE_BORDER,
  left: SINGLE_BORDER,
  right: SINGLE_BORDER
};
const GRAY_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: '666666' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '666666' },
  left: { style: BorderStyle.SINGLE, size: 4, color: '666666' },
  right: { style: BorderStyle.SINGLE, size: 4, color: '666666' }
};
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER };

const CELL_MARGINS_COMPACT = { top: 40, bottom: 40, left: 70, right: 70 };
const CELL_MARGINS_TIGHT = { top: 25, bottom: 25, left: 50, right: 50 };

const formatDiemVN = (val: number): string => {
  const fixed = Number(val.toFixed(2));
  return fixed.toFixed(fixed % 1 === 0 ? 1 : (Math.round(fixed * 100) % 10 === 0 ? 1 : 2)).replace('.', ',');
};

const run = (text: string, opts?: { bold?: boolean; italics?: boolean; size?: number; underline?: boolean }): TextRun =>
  new TextRun({
    text: (text || '').normalize('NFC'),
    font: FONT_NAME,
    size: opts?.size ?? 26, // 13pt default
    bold: opts?.bold,
    italics: opts?.italics,
    underline: opts?.underline ? {} : undefined
  });

const buildLeftSchoolCell = (donVi: string, tenTruong: string, widthDxa: number): TableCell => {
  const upperSchool = (tenTruong || 'TRƯỜNG TRUNG HỌC CƠ SỞ LÊ HỒNG PHONG').toUpperCase();
  let line2 = 'TRƯỜNG TRUNG HỌC CƠ SỞ';
  let line3 = upperSchool;
  if (upperSchool.includes('TRUNG HỌC CƠ SỞ')) {
    const parts = upperSchool.split('TRUNG HỌC CƠ SỞ');
    line2 = 'TRƯỜNG TRUNG HỌC CƠ SỞ';
    line3 = (parts[1] || '').trim() || 'LÊ HỒNG PHONG';
  } else if (upperSchool.includes('THCS')) {
    const parts = upperSchool.split('THCS');
    line2 = 'TRƯỜNG TRUNG HỌC CƠ SỞ';
    line3 = (parts[1] || '').trim() || 'LÊ HỒNG PHONG';
  }

  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    borders: NO_BORDERS,
    verticalAlign: VerticalAlign.TOP,
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [run((donVi || 'UBND PHƯỜNG HẢI CHÂU').toUpperCase(), { size: 26 })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [run(line2, { bold: true, size: 26 })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [run(line3, { bold: true, size: 26 })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [run('──────────────', { size: 20 })]
      })
    ]
  });
};

/**
 * Tự động phát hiện mẫu vùng làm bài Tự luận (1: Viết chữ, 2: Bảng mô phỏng, 3: Vẽ sơ đồ khối)
 */
const buildEssayWorkArea = (questionContent: string): (Paragraph | Table)[] => {
  const lower = (questionContent || '').toLowerCase();

  // Mẫu 3: Vẽ sơ đồ khối
  if (lower.includes('sơ đồ khối') || lower.includes('vẽ sơ đồ')) {
    return [
      new Paragraph({
        spacing: { before: 40, after: 20 },
        children: [run('Đầu vào: ………………………………………………………………………………………………………', { size: 24 })]
      }),
      new Paragraph({
        spacing: { before: 20, after: 40 },
        children: [run('Đầu ra: ………………………………………………………………………………………………………..', { size: 24 })]
      }),
      new Table({
        width: { size: cm(17.6), type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            height: { value: cm(4.2), rule: 'atLeast' },
            children: [
              new TableCell({
                width: { size: cm(17.6), type: WidthType.DXA },
                borders: GRAY_BORDERS,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 40, after: 0 },
                    children: [run('(Khung vẽ sơ đồ khối)', { italics: true, size: 20 })]
                  })
                ]
              })
            ]
          })
        ]
      })
    ];
  }

  // Mẫu 2: Bảng mô phỏng thuật toán
  if (lower.includes('bảng mô phỏng') || lower.includes('mô phỏng thuật toán') || lower.includes('bảng theo dõi')) {
    const colW = Math.floor(cm(17.6) / 4);
    const headerRow = new TableRow({
      children: ['Bước / Lần lặp', 'Biến 1', 'Biến 2', 'Điều kiện / Kết quả'].map(
        label =>
          new TableCell({
            width: { size: colW, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_TIGHT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [run(label, { bold: true, size: 22 })]
              })
            ]
          })
      )
    });
    const emptyRows = Array.from({ length: 5 }).map(
      () =>
        new TableRow({
          height: { value: cm(0.6), rule: 'atLeast' },
          children: Array.from({ length: 4 }).map(
            () =>
              new TableCell({
                width: { size: colW, type: WidthType.DXA },
                borders: ALL_BORDERS,
                children: [new Paragraph({ children: [run('', { size: 22 })] })]
              })
          )
        })
    );
    return [
      new Table({
        width: { size: cm(17.6), type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows: [headerRow, ...emptyRows]
      }),
      new Paragraph({
        spacing: { before: 40, after: 20 },
        children: [run('Kết luận đầu ra: ……………………………………………………………………………………………..', { size: 24 })]
      })
    ];
  }

  // Mẫu 1 (Mặc định): Bảng 1x2 không viền, mỗi cột 7 dòng dấu chấm
  const halfW = Math.floor(cm(17.6) / 2);
  const dottedLines = Array.from({ length: 7 }).map(
    () =>
      new Paragraph({
        spacing: { before: 20, after: 20 },
        children: [run('……………………………………………..', { size: 24 })]
      })
  );
  return [
    new Table({
      width: { size: cm(17.6), type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            new TableCell({ width: { size: halfW, type: WidthType.DXA }, borders: NO_BORDERS, children: dottedLines }),
            new TableCell({
              width: { size: halfW, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: Array.from({ length: 7 }).map(
                () =>
                  new Paragraph({
                    spacing: { before: 20, after: 20 },
                    children: [run('……………………………………………..', { size: 24 })]
                  })
              )
            })
          ]
        })
      ]
    })
  ];
};

export interface ExamDocxHeaderInfo {
  donVi?: string;
  tenTruong?: string;
  tenKyThi?: string;
  monHoc?: string;
  thoiGian?: string;
  maDe?: string;
  isHsktExam?: boolean;
  grade?: string;
  /** Chế độ tính điểm Đúng-Sai: 'equal' (0,25đ/ý) hoặc 'progressive' (CV 7991: 0,1 / 0,25 / 0,5 / 1,0đ) */
  tfScoringMode?: 'equal' | 'progressive';
}

/**
 * Sinh phiên bản Đề B từ Đề A đảm bảo chống quay cóp:
 * - 0/N vị trí câu trắc nghiệm 1 đáp án trùng đáp án với Đề A
 * - Phân bố đều A/B/C/D (ví dụ 12 câu -> 3A - 3B - 3C - 3D)
 */
export const generateBalancedDeBFromDeA = (deAQuestions: ExerciseQuestion[]): ExerciseQuestion[] => {
  const letters = ['A', 'B', 'C', 'D'];
  const mcIndices: number[] = [];
  const deAAnswers: string[] = [];

  deAQuestions.forEach((q, idx) => {
    if (getQuestionSubtype(q) === 'single-choice' && Array.isArray(q.options) && q.options.length === 4) {
      mcIndices.push(idx);
      const corrIdx = q.options.findIndex(o => o.isCorrect);
      deAAnswers.push(letters[corrIdx >= 0 ? corrIdx : 0]);
    }
  });

  const n = mcIndices.length;
  if (n === 0) return deAQuestions.map(q => ({ ...q }));

  // Xây dựng mục tiêu phân bố đều A/B/C/D và không trùng vị trí với Đề A
  const targetPool: string[] = [];
  for (let i = 0; i < n; i++) targetPool.push(letters[i % 4]);

  // Tìm hoán vị derangement (target[i] !== deAAnswers[i]) đơn giản bằng greedy + swap
  const targetLetters: string[] = new Array(n).fill('A');
  const pool = [...targetPool];
  for (let i = 0; i < n; i++) {
    const pickIdx = pool.findIndex(l => l !== deAAnswers[i]);
    if (pickIdx >= 0) {
      targetLetters[i] = pool.splice(pickIdx, 1)[0];
    } else {
      targetLetters[i] = pool.shift()!;
      // Hoán đổi với vị trí trước đó hợp lệ
      for (let j = 0; j < i; j++) {
        if (targetLetters[j] !== deAAnswers[i] && targetLetters[i] !== deAAnswers[j]) {
          const tmp = targetLetters[j];
          targetLetters[j] = targetLetters[i];
          targetLetters[i] = tmp;
          break;
        }
      }
    }
  }

  const mcMap = new Map<number, string>();
  mcIndices.forEach((qIdx, i) => mcMap.set(qIdx, targetLetters[i]));

  return deAQuestions.map((q, idx) => {
    const desiredLetter = mcMap.get(idx);
    if (!desiredLetter || !q.options || q.options.length !== 4) return { ...q };

    const desiredPos = letters.indexOf(desiredLetter);
    const clonedOpts = q.options.map(o => ({ ...o }));
    const currPos = clonedOpts.findIndex(o => o.isCorrect);
    if (currPos >= 0 && currPos !== desiredPos) {
      const tmp = clonedOpts[desiredPos];
      clonedOpts[desiredPos] = clonedOpts[currPos];
      clonedOpts[currPos] = tmp;
    }
    const relabeled = clonedOpts.map((o, i) => ({ ...o, id: letters[i] }));
    return {
      ...q,
      options: relabeled,
      answer: desiredLetter
    };
  });
};

/**
 * PHẦN A: Tạo Document (.docx) gồm Section 1 (Đề kiểm tra) & Section 2 (Hướng dẫn chấm)
 * Chuẩn A4 đứng (21.0 x 29.7 cm), lề 1.0cm trên/dưới, 1.7cm trái/phải, Times New Roman 13pt
 */
export const buildExamAndKeyDocxDocument = (
  questions: ExerciseQuestion[],
  headerInfo: ExamDocxHeaderInfo
): Document => {
  const isHskt = !!headerInfo.isHsktExam;
  const gradeMatch = (headerInfo.monHoc || headerInfo.grade || '8').match(/\d+/);
  const gradeNum = gradeMatch ? gradeMatch[0] : '8';
  const examCodeLabel = isHskt ? 'HÒA NHẬP' : (headerInfo.maDe || 'A');

  const mcQuestions = questions.filter(q => getQuestionSubtype(q) === 'single-choice');
  const tfQuestions = questions.filter(q => {
    const sub = getQuestionSubtype(q);
    return sub === 'true-false' || sub === 'multiple-answer';
  });
  const saQuestions = questions.filter(q => getQuestionSubtype(q) === 'short-answer');
  const essayQuestions = questions.filter(q => getQuestionSubtype(q) === 'essay');

  const mcPtEach = isHskt ? 0.5 : 0.25;
  const mcTotalPts = mcQuestions.length > 0 ? mcQuestions.reduce((s, q) => s + (q.points ?? mcPtEach), 0) : 0;
  const tfTotalPts = tfQuestions.length > 0 ? tfQuestions.reduce((s, q) => s + (q.points ?? 1.0), 0) : 0;
  const saTotalPts = saQuestions.length > 0 ? saQuestions.reduce((s, q) => s + (q.points ?? 0.25), 0) : 0;
  const essayTotalPts = essayQuestions.length > 0 ? essayQuestions.reduce((s, q) => s + (q.points ?? 1.0), 0) : 0;
  const grandExamPts = mcTotalPts + tfTotalPts + saTotalPts + essayTotalPts;

  const usableW = cm(17.6);
  const leftW = Math.round(usableW * 0.42);
  const rightW = usableW - leftW;

  // =========================================================================
  // SECTION 1: ĐỀ KIỂM TRA
  // =========================================================================
  const sec1Children: (Paragraph | Table)[] = [];

  // 1. Header Table 1x2
  sec1Children.push(
    new Table({
      width: { size: usableW, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            buildLeftSchoolCell(headerInfo.donVi || 'UBND PHƯỜNG HẢI CHÂU', headerInfo.tenTruong || 'TRƯỜNG TRUNG HỌC CƠ SỞ LÊ HỒNG PHONG', leftW),
            new TableCell({
              width: { size: rightW, type: WidthType.DXA },
              borders: NO_BORDERS,
              verticalAlign: VerticalAlign.TOP,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [run((headerInfo.tenKyThi || 'KIỂM TRA CUỐI KÌ I - NĂM HỌC: 2026 – 2027').toUpperCase(), { bold: true, size: 26 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [run(`MÔN: TIN HỌC – LỚP ${gradeNum}`, { bold: true, size: 26 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [run(`Thời gian làm bài: ${headerInfo.thoiGian || '45 phút'} (Không kể thời gian giao đề)`, { italics: true, size: 26 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0 },
                  children: [
                    run(`ĐỀ ${examCodeLabel} `, { bold: true, size: 26 }),
                    run('(Đề có 03 trang)', { italics: true, size: 26 })
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  );

  // 2. Dòng thông tin học sinh
  sec1Children.push(
    new Paragraph({
      spacing: { before: 120, after: 80 },
      children: [
        run(`Họ và tên học sinh...........................................................................Lớp ${gradeNum}/..................`, { size: 26 })
      ]
    })
  );

  // 3. PHẦN I: TRẮC NGHIỆM 1 ĐÁP ÁN
  let qCounter = 1;
  if (mcQuestions.length > 0) {
    sec1Children.push(
      new Paragraph({
        spacing: { before: 80, after: 40 },
        keepNext: true,
        children: [run(`I. TRẮC NGHIỆM 1 ĐÁP ÁN (${formatDiemVN(mcTotalPts)} điểm)`, { bold: true, size: 26 })]
      }),
      new Paragraph({
        spacing: { before: 0, after: 60 },
        keepNext: true,
        children: [run('Mỗi câu hỏi học sinh chỉ chọn 01 phương án đúng nhất và điền vào bảng trả lời bên dưới:', { italics: true, size: 26 })]
      })
    );

    // Bảng trả lời 2 x N
    const mcColW = Math.floor(usableW / mcQuestions.length);
    sec1Children.push(
      new Table({
        width: { size: usableW, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: mcQuestions.map(
              (_, i) =>
                new TableCell({
                  width: { size: mcColW, type: WidthType.DXA },
                  borders: ALL_BORDERS,
                  margins: CELL_MARGINS_TIGHT,
                  verticalAlign: VerticalAlign.CENTER,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [run(`Câu ${i + 1}`, { bold: true, size: 24 })]
                    })
                  ]
                })
            )
          }),
          new TableRow({
            height: { value: cm(0.75), rule: 'atLeast' },
            children: mcQuestions.map(
              () =>
                new TableCell({
                  width: { size: mcColW, type: WidthType.DXA },
                  borders: ALL_BORDERS,
                  children: [new Paragraph({ children: [run('', { size: 24 })] })]
                })
            )
          })
        ]
      })
    );

    // Từng câu hỏi Trắc nghiệm 1 đáp án
    mcQuestions.forEach(q => {
      const stemText = cleanQuestionContentForWord(q.content || '');
      sec1Children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          keepNext: true,
          children: [run(`Câu ${qCounter}. `, { bold: true, size: 26 }), run(stemText, { size: 26 })]
        })
      );

      const opts = (q.options || []).slice(0, 4);
      const allShort = opts.length === 4 && opts.every(o => (o.text || '').trim().length < 45);
      if (allShort) {
        const halfW = Math.floor(usableW / 2);
        sec1Children.push(
          new Table({
            width: { size: usableW, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [0, 1].map(idx => {
                  const lbl = opts[idx].id || String.fromCharCode(65 + idx);
                  return new TableCell({
                    width: { size: halfW, type: WidthType.DXA },
                    borders: NO_BORDERS,
                    margins: { top: 10, bottom: 10, left: cm(0.4), right: 40 },
                    children: [
                      new Paragraph({
                        spacing: { before: 10, after: 10 },
                        children: [run(`${lbl}. `, { bold: true, size: 26 }), run(opts[idx].text || '', { size: 26 })]
                      })
                    ]
                  });
                })
              }),
              new TableRow({
                children: [2, 3].map(idx => {
                  const lbl = opts[idx].id || String.fromCharCode(65 + idx);
                  return new TableCell({
                    width: { size: halfW, type: WidthType.DXA },
                    borders: NO_BORDERS,
                    margins: { top: 10, bottom: 10, left: cm(0.4), right: 40 },
                    children: [
                      new Paragraph({
                        spacing: { before: 10, after: 10 },
                        children: [run(`${lbl}. `, { bold: true, size: 26 }), run(opts[idx].text || '', { size: 26 })]
                      })
                    ]
                  });
                })
              })
            ]
          })
        );
      } else {
        opts.forEach((o, idx) => {
          const lbl = o.id || String.fromCharCode(65 + idx);
          sec1Children.push(
            new Paragraph({
              indent: { left: cm(0.4) },
              spacing: { before: 10, after: 10 },
              children: [run(`${lbl}. `, { bold: true, size: 26 }), run(o.text || '', { size: 26 })]
            })
          );
        });
      }
      qCounter++;
    });
  }

  // 4. PHẦN II: TRẮC NGHIỆM ĐÚNG - SAI
  const tfStartNum = qCounter;
  if (tfQuestions.length > 0) {
    sec1Children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        keepNext: true,
        children: [run(`II. TRẮC NGHIỆM ĐÚNG - SAI (${formatDiemVN(tfTotalPts)} điểm)`, { bold: true, size: 26 })]
      }),
      new Paragraph({
        spacing: { before: 0, after: 60 },
        keepNext: true,
        children: [run('Trong mỗi ý a), b), c), d) ở mỗi câu, học sinh chọn Đúng (Đ) hoặc Sai (S) và điền vào bảng trả lời bên dưới:', { italics: true, size: 26 })]
      })
    );

    // Bảng trả lời 3 x (1 + 4*N) -> 3x17 đại trà / 3x9 Hòa nhập
    const firstColW = cm(3.2);
    const totalSubCols = tfQuestions.length * 4;
    const subColW = Math.floor((usableW - firstColW) / Math.max(totalSubCols, 1));

    const tfRow0Cells: TableCell[] = [
      new TableCell({
        width: { size: firstColW, type: WidthType.DXA },
        borders: ALL_BORDERS,
        margins: CELL_MARGINS_TIGHT,
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Câu hỏi', { bold: true, size: 22 })] })]
      }),
      ...tfQuestions.map(
        (_, i) =>
          new TableCell({
            columnSpan: 4,
            width: { size: subColW * 4, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_TIGHT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`Câu ${tfStartNum + i}`, { bold: true, size: 22 })] })]
          })
      )
    ];

    const tfRow1Cells: TableCell[] = [
      new TableCell({
        width: { size: firstColW, type: WidthType.DXA },
        borders: ALL_BORDERS,
        margins: CELL_MARGINS_TIGHT,
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Lệnh hỏi', { bold: true, size: 22 })] })]
      }),
      ...tfQuestions.flatMap(() =>
        ['a', 'b', 'c', 'd'].map(
          lbl =>
            new TableCell({
              width: { size: subColW, type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(lbl, { bold: true, size: 22 })] })]
            })
        )
      )
    ];

    const tfRow2Cells: TableCell[] = [
      new TableCell({
        width: { size: firstColW, type: WidthType.DXA },
        borders: ALL_BORDERS,
        margins: CELL_MARGINS_TIGHT,
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Học sinh điền (Đ/S)', { bold: true, size: 20 })] })]
      }),
      ...Array.from({ length: totalSubCols }).map(
        () =>
          new TableCell({
            width: { size: subColW, type: WidthType.DXA },
            borders: ALL_BORDERS,
            children: [new Paragraph({ children: [run('', { size: 22 })] })]
          })
      )
    ];

    sec1Children.push(
      new Table({
        width: { size: usableW, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({ children: tfRow0Cells }),
          new TableRow({ children: tfRow1Cells }),
          new TableRow({ height: { value: cm(0.7), rule: 'atLeast' }, children: tfRow2Cells })
        ]
      })
    );

    tfQuestions.forEach(q => {
      const stemText = cleanQuestionContentForWord(q.content || '');
      sec1Children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          keepNext: true,
          children: [run(`Câu ${qCounter}. `, { bold: true, size: 26 }), run(stemText, { size: 26 })]
        })
      );
      (q.options || []).forEach((o, idx) => {
        const lbl = ['a', 'b', 'c', 'd'][idx] || o.id || String.fromCharCode(97 + idx);
        sec1Children.push(
          new Paragraph({
            indent: { left: cm(0.4) },
            spacing: { before: 10, after: 10 },
            children: [run(`${lbl}) `, { bold: true, size: 26 }), run(o.text || '', { size: 26 })]
          })
        );
      });
      qCounter++;
    });
  }

  // 5. PHẦN TRẢ LỜI NGẮN (nếu có)
  const saStartNum = qCounter;
  if (saQuestions.length > 0) {
    const saRoman = tfQuestions.length > 0 ? 'III' : 'II';
    sec1Children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        keepNext: true,
        children: [run(`${saRoman}. TRẮC NGHIỆM TRẢ LỜI NGẮN (${formatDiemVN(saTotalPts)} điểm)`, { bold: true, size: 26 })]
      }),
      new Paragraph({
        spacing: { before: 0, after: 60 },
        keepNext: true,
        children: [run('Học sinh ghi kết quả ngắn gọn vào chỗ trống tương ứng:', { italics: true, size: 26 })]
      })
    );
    saQuestions.forEach(q => {
      const stemText = cleanQuestionContentForWord(q.content || '');
      sec1Children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          keepNext: true,
          children: [run(`Câu ${qCounter}. `, { bold: true, size: 26 }), run(stemText, { size: 26 })]
        }),
        new Paragraph({
          indent: { left: cm(0.4) },
          spacing: { before: 20, after: 40 },
          children: [run('Trả lời: ............................................................................................................', { size: 26 })]
        })
      );
      qCounter++;
    });
  }

  // 6. PHẦN TỰ LUẬN
  const essayStartNum = qCounter;
  if (essayQuestions.length > 0) {
    const essayRoman = saQuestions.length > 0 ? (tfQuestions.length > 0 ? 'IV' : 'III') : 'III';
    sec1Children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        keepNext: true,
        children: [run(`${essayRoman}. TỰ LUẬN (${formatDiemVN(essayTotalPts)} điểm)`, { bold: true, size: 26 })]
      })
    );

    essayQuestions.forEach(q => {
      const pts = q.points ?? 1.0;
      const cleaned = cleanQuestionContentForWord(q.content || '');
      const lines = cleaned.split('\n').map(l => l.trim()).filter(Boolean);
      const firstLine = lines[0] || cleaned;
      sec1Children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          keepNext: true,
          children: [run(`Câu ${qCounter} (${formatDiemVN(pts)} điểm): `, { bold: true, size: 26 }), run(firstLine, { size: 26 })]
        })
      );
      lines.slice(1).forEach(line => {
        sec1Children.push(
          new Paragraph({
            indent: { left: cm(0.4) },
            spacing: { before: 10, after: 10 },
            children: [run(line, { size: 26 })]
          })
        );
      });

      sec1Children.push(...buildEssayWorkArea(cleaned));
      qCounter++;
    });
  }

  // 6. Kết thúc đề
  sec1Children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 0 },
      children: [run('------Hết------', { bold: true, size: 26 })]
    })
  );

  // =========================================================================
  // SECTION 2: HƯỚNG DẪN CHẤM (1 TRANG)
  // =========================================================================
  const sec2Children: (Paragraph | Table)[] = [];

  sec2Children.push(
    new Table({
      width: { size: usableW, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            buildLeftSchoolCell(headerInfo.donVi || 'UBND PHƯỜNG HẢI CHÂU', headerInfo.tenTruong || 'TRƯỜNG TRUNG HỌC CƠ SỞ LÊ HỒNG PHONG', leftW),
            new TableCell({
              width: { size: rightW, type: WidthType.DXA },
              borders: NO_BORDERS,
              verticalAlign: VerticalAlign.TOP,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [run(`HƯỚNG DẪN CHẤM ${(headerInfo.tenKyThi || 'KIỂM TRA CUỐI KÌ I NĂM HỌC 2026–2027').toUpperCase()}`, { bold: true, size: 26 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [run(`MÔN: TIN HỌC – LỚP ${gradeNum} (ĐỀ ${examCodeLabel})`, { bold: true, size: 26 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0 },
                  children: [run('(Hướng dẫn chấm gồm có 01 trang)', { italics: true, size: 26 })]
                })
              ]
            })
          ]
        })
      ]
    })
  );

  const hdcCol0 = cm(3.5);
  const hdcCol1 = cm(11.7);
  const hdcCol2 = cm(1.8);
  const hdcRows: TableRow[] = [];

  // Hàng 0: Tiêu đề
  hdcRows.push(
    new TableRow({
      children: [
        new TableCell({
          width: { size: hdcCol0, type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_COMPACT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Phần', { bold: true, size: 23 })] })]
        }),
        new TableCell({
          width: { size: hdcCol1, type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_COMPACT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Đáp án / Hướng dẫn chấm', { bold: true, size: 23 })] })]
        }),
        new TableCell({
          width: { size: hdcCol2, type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_COMPACT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Điểm', { bold: true, size: 23 })] })]
        })
      ]
    })
  );

  // Hàng 1: Trắc nghiệm 1 đáp án (Nested Table 2 x N)
  if (mcQuestions.length > 0) {
    const innerMcW = cm(11.3);
    const cellW = Math.floor(innerMcW / mcQuestions.length);
    const mcNested = new Table({
      width: { size: innerMcW, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: mcQuestions.map(
            (_, i) =>
              new TableCell({
                width: { size: cellW, type: WidthType.DXA },
                borders: ALL_BORDERS,
                margins: CELL_MARGINS_TIGHT,
                verticalAlign: VerticalAlign.CENTER,
                children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${i + 1}`, { bold: true, size: 21 })] })]
              })
          )
        }),
        new TableRow({
          children: mcQuestions.map(q => {
            const correctOpt = q.options?.find(o => o.isCorrect);
            const ans = correctOpt?.id || q.answer || '-';
            return new TableCell({
              width: { size: cellW, type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(String(ans), { bold: true, size: 21 })] })]
            });
          })
        })
      ]
    });

    hdcRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: hdcCol0, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run('CÂU HỎI TRẮC NGHIỆM 1 ĐÁP ÁN:', { bold: true, size: 21 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(mcTotalPts)} điểm`, { italics: true, size: 21 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`(mỗi câu đúng ${formatDiemVN(mcPtEach)} đ)`, { italics: true, size: 20 })] })
            ]
          }),
          new TableCell({
            width: { size: hdcCol1, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [mcNested]
          }),
          new TableCell({
            width: { size: hdcCol2, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(mcTotalPts)}đ`, { bold: true, size: 22 })] })]
          })
        ]
      })
    );
  }

  // Hàng 2: Trắc nghiệm Đúng - Sai (Nested Table (N+1) x 5)
  if (tfQuestions.length > 0) {
    const innerTfW = cm(11.3);
    const tfColW = Math.floor(innerTfW / 5);
    const tfNestedRows: TableRow[] = [
      new TableRow({
        children: ['Câu hỏi', 'Ý a', 'Ý b', 'Ý c', 'Ý d'].map(
          lbl =>
            new TableCell({
              width: { size: tfColW, type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(lbl, { bold: true, size: 21 })] })]
            })
        )
      }),
      ...tfQuestions.map((q, i) => {
        const opts = q.options || [];
        return new TableRow({
          children: [
            new TableCell({
              width: { size: tfColW, type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`Câu ${tfStartNum + i}`, { bold: true, size: 21 })] })]
            }),
            ...[0, 1, 2, 3].map(idx => {
              const opt = opts[idx];
              const label = opt ? (opt.isCorrect ? 'Đúng' : 'Sai') : '-';
              return new TableCell({
                width: { size: tfColW, type: WidthType.DXA },
                borders: ALL_BORDERS,
                margins: CELL_MARGINS_TIGHT,
                verticalAlign: VerticalAlign.CENTER,
                children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(label, { size: 21 })] })]
              });
            })
          ]
        });
      })
    ];

    hdcRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: hdcCol0, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run('CÂU HỎI TRẮC NGHIỆM ĐÚNG - SAI:', { bold: true, size: 21 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(tfTotalPts)} điểm`, { italics: true, size: 21 })] }),
              ...(headerInfo.tfScoringMode === 'progressive'
                ? [
                    new Paragraph({ alignment: AlignmentType.CENTER, children: [run('(Đúng 1 ý: 0,1đ; 2 ý: 0,25đ;', { italics: true, size: 19 })] }),
                    new Paragraph({ alignment: AlignmentType.CENTER, children: [run('3 ý: 0,5đ; 4 ý: 1,0đ)', { italics: true, size: 19 })] })
                  ]
                : [
                    new Paragraph({ alignment: AlignmentType.CENTER, children: [run('(mỗi ý đúng 0,25 đ)', { italics: true, size: 20 })] })
                  ])
            ]
          }),
          new TableCell({
            width: { size: hdcCol1, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Table({
                width: { size: innerTfW, type: WidthType.DXA },
                layout: TableLayoutType.FIXED,
                rows: tfNestedRows
              })
            ]
          }),
          new TableCell({
            width: { size: hdcCol2, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(tfTotalPts)}đ`, { bold: true, size: 22 })] })]
          })
        ]
      })
    );
  }

  // Hàng 2b: Trắc nghiệm Trả lời ngắn (nếu có)
  if (saQuestions.length > 0) {
    const innerSaW = cm(11.3);
    const saNestedRows: TableRow[] = [
      new TableRow({
        children: [
          new TableCell({
            width: { size: cm(2.5), type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_TIGHT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Câu hỏi', { bold: true, size: 21 })] })]
          }),
          new TableCell({
            width: { size: innerSaW - cm(2.5), type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_TIGHT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Đáp án ngắn', { bold: true, size: 21 })] })]
          })
        ]
      }),
      ...saQuestions.map((q, i) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: cm(2.5), type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`Câu ${saStartNum + i}`, { bold: true, size: 21 })] })]
            }),
            new TableCell({
              width: { size: innerSaW - cm(2.5), type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ children: [run(String(q.answer || '-'), { size: 21 })] })]
            })
          ]
        })
      )
    ];

    hdcRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: hdcCol0, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run('TRẢ LỜI NGẮN:', { bold: true, size: 21 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(saTotalPts)} điểm`, { italics: true, size: 21 })] })
            ]
          }),
          new TableCell({
            width: { size: hdcCol1, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Table({
                width: { size: innerSaW, type: WidthType.DXA },
                layout: TableLayoutType.FIXED,
                rows: saNestedRows
              })
            ]
          }),
          new TableCell({
            width: { size: hdcCol2, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(saTotalPts)}đ`, { bold: true, size: 22 })] })]
          })
        ]
      })
    );
  }

  // Hàng 3: Tự luận (Nested Table N x 2: 9.5cm | 1.9cm)
  if (essayQuestions.length > 0) {
    const essayCellChildren: (Paragraph | Table)[] = [];
    const essayPointsParas: Paragraph[] = [];

    essayQuestions.forEach((q, i) => {
      const qNum = essayStartNum + i;
      const pts = q.points ?? 1.0;
      essayCellChildren.push(
        new Paragraph({
          spacing: { before: i === 0 ? 0 : 60, after: 30 },
          children: [run(`Câu ${qNum} (${formatDiemVN(pts)} điểm):`, { bold: true, size: 21 })]
        })
      );
      const rawAns = (q.answer || '').replace(/^HƯỚNG DẪN CHẤM:?\s*/i, '').trim();
      const parts = parseParts(rawAns);
      const nestedRows =
        parts.length > 0
          ? parts.map(p => {
              const ptMatch = p.content.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\b/i);
              const ptStr = ptMatch ? `${ptMatch[1].replace('.', ',')}đ` : '';
              return new TableRow({
                children: [
                  new TableCell({
                    width: { size: cm(9.5), type: WidthType.DXA },
                    borders: ALL_BORDERS,
                    margins: CELL_MARGINS_TIGHT,
                    children: [new Paragraph({ children: [run(`${p.label ? p.label + ' ' : ''}${p.content}`, { size: 21 })] })]
                  }),
                  new TableCell({
                    width: { size: cm(1.9), type: WidthType.DXA },
                    borders: ALL_BORDERS,
                    margins: CELL_MARGINS_TIGHT,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(ptStr, { bold: true, size: 21 })] })]
                  })
                ]
              });
            })
          : [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: cm(9.5), type: WidthType.DXA },
                    borders: ALL_BORDERS,
                    margins: CELL_MARGINS_TIGHT,
                    children: [new Paragraph({ children: [run(rawAns || 'Theo đáp án chuẩn.', { size: 21 })] })]
                  }),
                  new TableCell({
                    width: { size: cm(1.9), type: WidthType.DXA },
                    borders: ALL_BORDERS,
                    margins: CELL_MARGINS_TIGHT,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(pts)}đ`, { bold: true, size: 21 })] })]
                  })
                ]
              })
            ];

      essayCellChildren.push(
        new Table({
          width: { size: cm(11.4), type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          rows: nestedRows
        })
      );
      essayPointsParas.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 40 },
          children: [run(`Câu ${qNum}: ${formatDiemVN(pts)}đ`, { bold: true, size: 21 })]
        })
      );
    });

    hdcRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: hdcCol0, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run('TỰ LUẬN:', { bold: true, size: 21 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(essayTotalPts)} điểm`, { italics: true, size: 21 })] })
            ]
          }),
          new TableCell({
            width: { size: hdcCol1, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            children: essayCellChildren
          }),
          new TableCell({
            width: { size: hdcCol2, type: WidthType.DXA },
            borders: ALL_BORDERS,
            margins: CELL_MARGINS_COMPACT,
            verticalAlign: VerticalAlign.CENTER,
            children: essayPointsParas
          })
        ]
      })
    );
  }

  // Hàng 4: Tổng kết
  const totalCmds = mcQuestions.length + tfQuestions.length * 4 + saQuestions.length + essayQuestions.length;
  const saSummaryPart = saQuestions.length > 0 ? `, ${saQuestions.length} câu Trả lời ngắn` : '';
  hdcRows.push(
    new TableRow({
      children: [
        new TableCell({
          columnSpan: 2,
          width: { size: hdcCol0 + hdcCol1, type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_COMPACT,
          verticalAlign: VerticalAlign.CENTER,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                run(
                  `Tổng số câu: ${questions.length} câu / ${totalCmds} lệnh hỏi (${mcQuestions.length} câu TN 1 đáp án, ${tfQuestions.length} câu Đúng-Sai / ${tfQuestions.length * 4} ý${saSummaryPart}, ${essayQuestions.length} câu Tự luận)`,
                  { bold: true, size: 21 }
                )
              ]
            })
          ]
        }),
        new TableCell({
          width: { size: hdcCol2, type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_COMPACT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${formatDiemVN(grandExamPts || 10)}đ`, { bold: true, size: 22 })] })]
        })
      ]
    })
  );

  sec2Children.push(
    new Paragraph({ spacing: { before: 60, after: 40 }, children: [] }),
    new Table({
      width: { size: hdcCol0 + hdcCol1 + hdcCol2, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: hdcRows
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 40 },
      children: [run('------Hết------', { bold: true, size: 23 })]
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 0 },
      children: [run('Học sinh có thể trình bày theo cách khác, hợp lí, chính xác thì cho điểm tối đa.', { italics: true, size: 23 })]
    })
  );

  return new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: cm(21.0), height: cm(29.7), orientation: PageOrientation.PORTRAIT },
            margin: { top: cm(1.0), bottom: cm(1.0), left: cm(1.7), right: cm(1.7) }
          }
        },
        children: sec1Children
      },
      {
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: { width: cm(21.0), height: cm(29.7), orientation: PageOrientation.PORTRAIT },
            margin: { top: cm(1.0), bottom: cm(1.0), left: cm(1.7), right: cm(1.7) }
          }
        },
        children: sec2Children
      }
    ]
  });
};

/**
 * PHẦN B: Tạo Document (.docx) Ma trận (16 cột) & Bản đặc tả (13 cột) chuẩn CV 7991
 * Khổ A4 ngang (29.7 x 21.0 cm), lề 2.0 cm bốn cạnh, Times New Roman 10-11pt, KHÔNG tô màu nền, KHÔNG lặp tiêu đề
 */
export const buildMatrixAndSpecDocxDocument = (data: MatrixData, examName: string): Document => {
  const usableW = cm(25.7); // 29.7 - 4.0 cm
  const mcPt = data.newPointsConfig?.mcPoint ?? 0.25;
  const tfPt = data.newPointsConfig?.tfPoint ?? 0.25;
  const essayPtDefault = data.newPointsConfig?.essayPoint ?? data.pointsConfig?.pointsTL ?? 1.0;

  const getCell = (rIdx: number, part: 'mc' | 'tf' | 'essay', lvl: 'B' | 'H' | 'VD') => {
    const nf = data.newFormatRows?.[rIdx];
    if (nf && nf[part] && nf[part][lvl]) return nf[part][lvl];
    return { count: 0, competency: '' };
  };
  const getCellPt = (cell: any, fallback: number) =>
    cell?.points !== undefined && !isNaN(cell.points) ? cell.points : fallback;

  // Nhóm các dòng theo Chủ đề/Chương để gộp dọc cột 1
  const rows = data.matrix.rows || [];
  const topicSpans: number[] = new Array(rows.length).fill(0);
  for (let i = 0; i < rows.length; ) {
    const t = String(rows[i][1] || '').trim();
    let j = i + 1;
    while (j < rows.length && String(rows[j][1] || '').trim() === t) j++;
    topicSpans[i] = j - i;
    i = j;
  }

  // Độ rộng 16 cột của Bảng 1 (Ma trận) — Tổng = 25.7 cm (vừa khít A4 ngang lề 2.0cm)
  const mCols = [
    cm(0.9),  // 0: TT
    cm(3.6),  // 1: Chủ đề/Chương
    cm(4.6),  // 2: Nội dung/đơn vị kiến thức
    cm(1.2), cm(1.2), cm(1.2), // 3-5: MC B/H/VD
    cm(1.2), cm(1.2), cm(1.2), // 6-8: TF B/H/VD
    cm(1.2), cm(1.2), cm(1.2), // 9-11: Essay B/H/VD
    cm(1.2), cm(1.2), cm(1.2), // 12-14: Tổng B/H/VD
    cm(2.2)   // 15: Tỷ lệ % điểm
  ];

  const hdrCell = (text: string, w: number, opts?: { colSpan?: number; vMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType]; italics?: boolean }) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      columnSpan: opts?.colSpan,
      verticalMerge: opts?.vMerge,
      borders: ALL_BORDERS,
      margins: CELL_MARGINS_TIGHT,
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [run(text, { bold: true, italics: opts?.italics, size: 20 })]
        })
      ]
    });

  // 4 hàng tiêu đề Bảng 1 (không bật tableHeader để không lặp tiêu đề khi sang trang)
  const mHeaderRows: TableRow[] = [
    new TableRow({
      children: [
        hdrCell('TT', mCols[0], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Chủ đề/Chương', mCols[1], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Nội dung/đơn vị kiến thức', mCols[2], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Mức độ đánh giá', mCols.slice(3, 12).reduce((a, b) => a + b, 0), { colSpan: 9 }),
        hdrCell('Tổng', mCols.slice(12, 15).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.RESTART }),
        hdrCell('Tỷ lệ % điểm', mCols[15], { vMerge: VerticalMergeType.RESTART })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', mCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('TNKQ', mCols.slice(3, 9).reduce((a, b) => a + b, 0), { colSpan: 6 }),
        hdrCell('Tự luận', mCols.slice(9, 12).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.RESTART }),
        hdrCell('', mCols.slice(12, 15).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[15], { vMerge: VerticalMergeType.CONTINUE })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', mCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('Nhiều lựa chọn', mCols.slice(3, 6).reduce((a, b) => a + b, 0), { colSpan: 3, italics: true }),
        hdrCell('"Đúng – Sai"', mCols.slice(6, 9).reduce((a, b) => a + b, 0), { colSpan: 3, italics: true }),
        hdrCell('', mCols.slice(9, 12).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols.slice(12, 15).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[15], { vMerge: VerticalMergeType.CONTINUE })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', mCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', mCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        ...['Biết', 'Hiểu', 'Vận dụng', 'Biết', 'Hiểu', 'Vận dụng', 'Biết', 'Hiểu', 'Vận dụng', 'Biết', 'Hiểu', 'Vận dụng'].map((l, idx) =>
          hdrCell(l, mCols[3 + idx])
        ),
        hdrCell('', mCols[15], { vMerge: VerticalMergeType.CONTINUE })
      ]
    })
  ];

  const tot = { mc: { B: 0, H: 0, VD: 0 }, tf: { B: 0, H: 0, VD: 0 }, essay: { B: 0, H: 0, VD: 0 } };
  let ptMC = 0, ptTF = 0, ptEssay = 0, ptB = 0, ptH = 0, ptVD = 0;

  // Tiền tính tổng điểm toàn đề để tính tỷ lệ % chính xác kể cả khi tổng điểm != 10
  const preRowPts: number[] = rows.map((_, rIdx) => {
    const rEssayPt = data.pointsConfig?.rowEssayPoints?.[rIdx] ?? essayPtDefault;
    const cMcB = getCell(rIdx, 'mc', 'B'), cMcH = getCell(rIdx, 'mc', 'H'), cMcVD = getCell(rIdx, 'mc', 'VD');
    const cTfB = getCell(rIdx, 'tf', 'B'), cTfH = getCell(rIdx, 'tf', 'H'), cTfVD = getCell(rIdx, 'tf', 'VD');
    const cEsB = getCell(rIdx, 'essay', 'B'), cEsH = getCell(rIdx, 'essay', 'H'), cEsVD = getCell(rIdx, 'essay', 'VD');
    return (
      cMcB.count * getCellPt(cMcB, mcPt) + cMcH.count * getCellPt(cMcH, mcPt) + cMcVD.count * getCellPt(cMcVD, mcPt) +
      cTfB.count * getCellPt(cTfB, tfPt) + cTfH.count * getCellPt(cTfH, tfPt) + cTfVD.count * getCellPt(cTfVD, tfPt) +
      cEsB.count * getCellPt(cEsB, rEssayPt) + cEsH.count * getCellPt(cEsH, rEssayPt) + cEsVD.count * getCellPt(cEsVD, rEssayPt)
    );
  });
  const safeGrandPts = preRowPts.reduce((a, b) => a + b, 0) || 10;
  const pctOfGrand = (pts: number) => (pts / safeGrandPts) * 100;

  const mDataRows: TableRow[] = rows.map((r, rIdx) => {
    const rEssayPt = data.pointsConfig?.rowEssayPoints?.[rIdx] ?? essayPtDefault;
    const cMcB = getCell(rIdx, 'mc', 'B'), cMcH = getCell(rIdx, 'mc', 'H'), cMcVD = getCell(rIdx, 'mc', 'VD');
    const cTfB = getCell(rIdx, 'tf', 'B'), cTfH = getCell(rIdx, 'tf', 'H'), cTfVD = getCell(rIdx, 'tf', 'VD');
    const cEsB = getCell(rIdx, 'essay', 'B'), cEsH = getCell(rIdx, 'essay', 'H'), cEsVD = getCell(rIdx, 'essay', 'VD');

    tot.mc.B += cMcB.count; tot.mc.H += cMcH.count; tot.mc.VD += cMcVD.count;
    tot.tf.B += cTfB.count; tot.tf.H += cTfH.count; tot.tf.VD += cTfVD.count;
    tot.essay.B += cEsB.count; tot.essay.H += cEsH.count; tot.essay.VD += cEsVD.count;

    const rPtB = cMcB.count * getCellPt(cMcB, mcPt) + cTfB.count * getCellPt(cTfB, tfPt) + cEsB.count * getCellPt(cEsB, rEssayPt);
    const rPtH = cMcH.count * getCellPt(cMcH, mcPt) + cTfH.count * getCellPt(cTfH, tfPt) + cEsH.count * getCellPt(cEsH, rEssayPt);
    const rPtVD = cMcVD.count * getCellPt(cMcVD, mcPt) + cTfVD.count * getCellPt(cTfVD, tfPt) + cEsVD.count * getCellPt(cEsVD, rEssayPt);
    const rPts = rPtB + rPtH + rPtVD;

    ptB += rPtB; ptH += rPtH; ptVD += rPtVD;
    ptMC += cMcB.count * getCellPt(cMcB, mcPt) + cMcH.count * getCellPt(cMcH, mcPt) + cMcVD.count * getCellPt(cMcVD, mcPt);
    ptTF += cTfB.count * getCellPt(cTfB, tfPt) + cTfH.count * getCellPt(cTfH, tfPt) + cTfVD.count * getCellPt(cTfVD, tfPt);
    ptEssay += cEsB.count * getCellPt(cEsB, rEssayPt) + cEsH.count * getCellPt(cEsH, rEssayPt) + cEsVD.count * getCellPt(cEsVD, rEssayPt);

    const sumB = cMcB.count + cTfB.count + cEsB.count;
    const sumH = cMcH.count + cTfH.count + cEsH.count;
    const sumVD = cMcVD.count + cTfVD.count + cEsVD.count;
    const pctStr = rPts > 0 ? `${formatDiemVN(pctOfGrand(rPts))}%` : '';

    const numCell = (val: number, colIdx: number) =>
      new TableCell({
        width: { size: mCols[colIdx], type: WidthType.DXA },
        borders: ALL_BORDERS,
        margins: CELL_MARGINS_TIGHT,
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(val > 0 ? String(val) : '', { size: 20 })] })]
      });

    return new TableRow({
      children: [
        new TableCell({
          width: { size: mCols[0], type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_TIGHT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(String(rIdx + 1), { size: 20 })] })]
        }),
        new TableCell({
          width: { size: mCols[1], type: WidthType.DXA },
          verticalMerge: topicSpans[rIdx] > 0 ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_TIGHT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ children: [run(topicSpans[rIdx] > 0 ? String(r[1] || '') : '', { bold: true, size: 20 })] })]
        }),
        new TableCell({
          width: { size: mCols[2], type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_TIGHT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ children: [run(String(r[3] || r[2] || ''), { size: 20 })] })]
        }),
        numCell(cMcB.count, 3), numCell(cMcH.count, 4), numCell(cMcVD.count, 5),
        numCell(cTfB.count, 6), numCell(cTfH.count, 7), numCell(cTfVD.count, 8),
        numCell(cEsB.count, 9), numCell(cEsH.count, 10), numCell(cEsVD.count, 11),
        numCell(sumB, 12), numCell(sumH, 13), numCell(sumVD, 14),
        new TableCell({
          width: { size: mCols[15], type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_TIGHT,
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(pctStr, { bold: true, size: 20 })] })]
        })
      ]
    });
  });

  const totB = tot.mc.B + tot.tf.B + tot.essay.B;
  const totH = tot.mc.H + tot.tf.H + tot.essay.H;
  const totVD = tot.mc.VD + tot.tf.VD + tot.essay.VD;
  const grandPts = ptB + ptH + ptVD;

  const summaryCell = (text: string, w: number, colSpan?: number) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      columnSpan: colSpan,
      borders: ALL_BORDERS,
      margins: CELL_MARGINS_TIGHT,
      verticalAlign: VerticalAlign.CENTER,
      children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(text, { bold: true, size: 20 })] })]
    });

  const left3W = mCols[0] + mCols[1] + mCols[2];
  const mSummaryRows: TableRow[] = [
    new TableRow({
      children: [
        summaryCell('Tổng số câu/lệnh hỏi', left3W, 3),
        summaryCell(String(tot.mc.B || ''), mCols[3]), summaryCell(String(tot.mc.H || ''), mCols[4]), summaryCell(String(tot.mc.VD || ''), mCols[5]),
        summaryCell(String(tot.tf.B || ''), mCols[6]), summaryCell(String(tot.tf.H || ''), mCols[7]), summaryCell(String(tot.tf.VD || ''), mCols[8]),
        summaryCell(String(tot.essay.B || ''), mCols[9]), summaryCell(String(tot.essay.H || ''), mCols[10]), summaryCell(String(tot.essay.VD || ''), mCols[11]),
        summaryCell(String(totB), mCols[12]), summaryCell(String(totH), mCols[13]), summaryCell(String(totVD), mCols[14]),
        summaryCell(String(totB + totH + totVD), mCols[15])
      ]
    }),
    new TableRow({
      children: [
        summaryCell('Tổng số điểm', left3W, 3),
        summaryCell(formatDiemVN(ptMC), mCols[3] + mCols[4] + mCols[5], 3),
        summaryCell(formatDiemVN(ptTF), mCols[6] + mCols[7] + mCols[8], 3),
        summaryCell(formatDiemVN(ptEssay), mCols[9] + mCols[10] + mCols[11], 3),
        summaryCell(formatDiemVN(ptB), mCols[12]), summaryCell(formatDiemVN(ptH), mCols[13]), summaryCell(formatDiemVN(ptVD), mCols[14]),
        summaryCell(formatDiemVN(grandPts), mCols[15])
      ]
    }),
    new TableRow({
      children: [
        summaryCell('Tỉ lệ %', left3W, 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptMC))}%`, mCols[3] + mCols[4] + mCols[5], 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptTF))}%`, mCols[6] + mCols[7] + mCols[8], 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptEssay))}%`, mCols[9] + mCols[10] + mCols[11], 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptB))}%`, mCols[12]), summaryCell(`${formatDiemVN(pctOfGrand(ptH))}%`, mCols[13]), summaryCell(`${formatDiemVN(pctOfGrand(ptVD))}%`, mCols[14]),
        summaryCell('100%', mCols[15])
      ]
    })
  ];

  // =========================================================================
  // BẢNG 2: BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ (13 CỘT)
  // =========================================================================
  const sCols = [
    cm(0.9),  // 0: TT
    cm(2.8),  // 1: Chủ đề/Chương
    cm(3.2),  // 2: Nội dung/đơn vị kiến thức
    cm(8.0),  // 3: Yêu cầu cần đạt
    cm(1.2), cm(1.2), cm(1.2), // 4-6: MC B/H/VD
    cm(1.2), cm(1.2), cm(1.2), // 7-9: TF B/H/VD
    cm(1.2), cm(1.2), cm(1.2)  // 10-12: Essay B/H/VD
  ];

  const sHeaderRows: TableRow[] = [
    new TableRow({
      children: [
        hdrCell('TT', sCols[0], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Chủ đề/Chương', sCols[1], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Nội dung/đơn vị kiến thức', sCols[2], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Yêu cầu cần đạt', sCols[3], { vMerge: VerticalMergeType.RESTART }),
        hdrCell('Số câu hỏi ở các mức độ đánh giá', sCols.slice(4, 13).reduce((a, b) => a + b, 0), { colSpan: 9 })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', sCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[3], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('TNKQ', sCols.slice(4, 10).reduce((a, b) => a + b, 0), { colSpan: 6 }),
        hdrCell('Tự luận', sCols.slice(10, 13).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.RESTART })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', sCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[3], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('Nhiều lựa chọn', sCols.slice(4, 7).reduce((a, b) => a + b, 0), { colSpan: 3, italics: true }),
        hdrCell('"Đúng – Sai"', sCols.slice(7, 10).reduce((a, b) => a + b, 0), { colSpan: 3, italics: true }),
        hdrCell('', sCols.slice(10, 13).reduce((a, b) => a + b, 0), { colSpan: 3, vMerge: VerticalMergeType.CONTINUE })
      ]
    }),
    new TableRow({
      children: [
        hdrCell('', sCols[0], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[1], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[2], { vMerge: VerticalMergeType.CONTINUE }),
        hdrCell('', sCols[3], { vMerge: VerticalMergeType.CONTINUE }),
        ...['Biết', 'Hiểu', 'Vận dụng', 'Biết', 'Hiểu', 'Vận dụng', 'Biết', 'Hiểu', 'Vận dụng'].map((l, idx) =>
          hdrCell(l, sCols[4 + idx])
        )
      ]
    })
  ];

  const sDataRows: TableRow[] = [];
  rows.forEach((r, rIdx) => {
    const specRow = data.specifications?.rows?.[rIdx];
    const reqHtml = String(specRow?.[3] || '');
    const sections = parseYccdSections(reqHtml);
    const defaultNL = getDefaultCompetencyForTopic(String(r[1] || ''), String(r[2] || ''));

    const levelDefs: { key: 'B' | 'H' | 'VD'; code: string; label: string }[] = [
      { key: 'B', code: 'NB', label: '- Biết:' },
      { key: 'H', code: 'TH', label: '- Hiểu:' },
      { key: 'VD', code: 'VD', label: '- Vận dụng:' }
    ];

    const activeLevels = levelDefs.filter(ld => {
      const c1 = getCell(rIdx, 'mc', ld.key).count;
      const c2 = getCell(rIdx, 'tf', ld.key).count;
      const c3 = getCell(rIdx, 'essay', ld.key).count;
      return c1 + c2 + c3 > 0;
    });
    const levelsToRender = activeLevels.length > 0 ? activeLevels : [levelDefs[0]];

    levelsToRender.forEach((ld, lIdx) => {
      const isFirst = lIdx === 0;
      const isFirstTopicRow = isFirst && topicSpans[rIdx] > 0;
      const customCriteria: string[] = [
        ...(getCell(rIdx, 'mc', ld.key).criteria || []),
        ...(getCell(rIdx, 'tf', ld.key).criteria || []),
        ...(getCell(rIdx, 'essay', ld.key).criteria || [])
      ].map(s => String(s || '').trim()).filter(Boolean);

      const sectionItems = sections
        .filter(sec => {
          const code = getLevelCodeFromTitle(sec.levelTitle);
          return code === ld.code || (ld.code === 'VD' && code === 'VDC');
        })
        .flatMap(sec => sec.items.filter(it => !it.unchecked).map(it => it.text.trim()))
        .filter(Boolean);

      const matchedItems = customCriteria.length > 0
        ? Array.from(new Set(customCriteria))
        : sectionItems;

      const reqParas: Paragraph[] = [
        new Paragraph({ spacing: { before: 10, after: 10 }, children: [run(ld.label, { bold: true, size: 20 })] }),
        ...(matchedItems.length > 0
          ? matchedItems.map(
              txt =>
                new Paragraph({
                  spacing: { before: 10, after: 10 },
                  children: [run(`– ${txt.replace(/^[\s+\-–—]+/, '')}`, { size: 20 })]
                })
            )
          : [new Paragraph({ children: [run(`– Nắm vững nội dung ${String(r[3] || r[2] || '')}.`, { size: 20 })] })])
      ];

      const specCountCell = (part: 'mc' | 'tf' | 'essay', lvl: 'B' | 'H' | 'VD', colIdx: number) => {
        const cell = getCell(rIdx, part, lvl);
        const show = lvl === ld.key && cell.count > 0;
        const nl = cell.competency || defaultNL;
        return new TableCell({
          width: { size: sCols[colIdx], type: WidthType.DXA },
          borders: ALL_BORDERS,
          margins: CELL_MARGINS_TIGHT,
          verticalAlign: VerticalAlign.CENTER,
          children: show
            ? [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`(${cell.count})`, { bold: true, size: 20 })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`(${nl})`, { size: 19 })] })
              ]
            : [new Paragraph({ children: [run('', { size: 20 })] })]
        });
      };

      sDataRows.push(
        new TableRow({
          children: [
            new TableCell({
              width: { size: sCols[0], type: WidthType.DXA },
              verticalMerge: isFirst ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(isFirst ? String(rIdx + 1) : '', { size: 20 })] })]
            }),
            new TableCell({
              width: { size: sCols[1], type: WidthType.DXA },
              verticalMerge: isFirstTopicRow ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ children: [run(isFirstTopicRow ? String(r[1] || '') : '', { bold: true, size: 20 })] })]
            }),
            new TableCell({
              width: { size: sCols[2], type: WidthType.DXA },
              verticalMerge: isFirst ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ children: [run(isFirst ? String(r[3] || r[2] || '') : '', { size: 20 })] })]
            }),
            new TableCell({
              width: { size: sCols[3], type: WidthType.DXA },
              borders: ALL_BORDERS,
              margins: CELL_MARGINS_TIGHT,
              verticalAlign: VerticalAlign.TOP,
              children: reqParas
            }),
            specCountCell('mc', 'B', 4), specCountCell('mc', 'H', 5), specCountCell('mc', 'VD', 6),
            specCountCell('tf', 'B', 7), specCountCell('tf', 'H', 8), specCountCell('tf', 'VD', 9),
            specCountCell('essay', 'B', 10), specCountCell('essay', 'H', 11), specCountCell('essay', 'VD', 12)
          ]
        })
      );
    });
  });

  const sLeft4W = sCols[0] + sCols[1] + sCols[2] + sCols[3];
  const sSummaryRows: TableRow[] = [
    new TableRow({
      children: [
        summaryCell('Tổng số câu', sLeft4W, 4),
        summaryCell(String(tot.mc.B || ''), sCols[4]), summaryCell(String(tot.mc.H || ''), sCols[5]), summaryCell(String(tot.mc.VD || ''), sCols[6]),
        summaryCell(String(tot.tf.B || ''), sCols[7]), summaryCell(String(tot.tf.H || ''), sCols[8]), summaryCell(String(tot.tf.VD || ''), sCols[9]),
        summaryCell(String(tot.essay.B || ''), sCols[10]), summaryCell(String(tot.essay.H || ''), sCols[11]), summaryCell(String(tot.essay.VD || ''), sCols[12])
      ]
    }),
    new TableRow({
      children: [
        summaryCell('Tổng số điểm', sLeft4W, 4),
        summaryCell(formatDiemVN(ptMC), sCols[4] + sCols[5] + sCols[6], 3),
        summaryCell(formatDiemVN(ptTF), sCols[7] + sCols[8] + sCols[9], 3),
        summaryCell(formatDiemVN(ptEssay), sCols[10] + sCols[11] + sCols[12], 3)
      ]
    }),
    new TableRow({
      children: [
        summaryCell('Tỉ lệ %', sLeft4W, 4),
        summaryCell(`${formatDiemVN(pctOfGrand(ptMC))}%`, sCols[4] + sCols[5] + sCols[6], 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptTF))}%`, sCols[7] + sCols[8] + sCols[9], 3),
        summaryCell(`${formatDiemVN(pctOfGrand(ptEssay))}%`, sCols[10] + sCols[11] + sCols[12], 3)
      ]
    })
  ];

  const upperExam = (examName || 'CUỐI KÌ I').toUpperCase();
  const noteText = `* Ghi chú quy ước số câu – lệnh hỏi: Nhiều lựa chọn (${tot.mc.B + tot.mc.H + tot.mc.VD} câu × ${formatDiemVN(mcPt)}đ = ${formatDiemVN(ptMC)}đ); Đúng – Sai (${tot.tf.B + tot.tf.H + tot.tf.VD} lệnh hỏi × ${formatDiemVN(tfPt)}đ = ${formatDiemVN(ptTF)}đ); Tự luận (${tot.essay.B + tot.essay.H + tot.essay.VD} câu = ${formatDiemVN(ptEssay)}đ). Tổng: ${formatDiemVN(grandPts)} điểm.`;

  return new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: cm(29.7), height: cm(21.0), orientation: PageOrientation.LANDSCAPE },
            margin: { top: cm(2.0), bottom: cm(2.0), left: cm(2.0), right: cm(2.0) }
          }
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 100 },
            children: [run(`1. MA TRẬN ĐỀ KIỂM TRA ĐỊNH KÌ (${upperExam})`, { bold: true, size: 24 })]
          }),
          new Table({
            width: { size: usableW, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            rows: [...mHeaderRows, ...mDataRows, ...mSummaryRows]
          }),
          new Paragraph({
            spacing: { before: 80, after: 180 },
            children: [run(noteText, { italics: true, size: 20 })]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            pageBreakBefore: true,
            spacing: { before: 0, after: 100 },
            children: [run(`2. BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ (${upperExam})`, { bold: true, size: 24 })]
          }),
          new Table({
            width: { size: usableW, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            rows: [...sHeaderRows, ...sDataRows, ...sSummaryRows]
          })
        ]
      }
    ]
  });
};

const triggerBlobDownload = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * Tải xuống tệp .docx Đề kiểm tra + Hướng dẫn chấm (A4 đứng, 2 Section)
 */
export const downloadExamAndKeyDocx = async (
  questions: ExerciseQuestion[],
  headerInfo: ExamDocxHeaderInfo,
  baseFileName: string
): Promise<void> => {
  const doc = buildExamAndKeyDocxDocument(questions, headerInfo);
  const blob = await Packer.toBlob(doc);
  const cleanName = baseFileName.replace(/\.(docx|doc)$/i, '');
  triggerBlobDownload(blob, `${cleanName}.docx`);
};

/**
 * Tải xuống tệp .docx Ma trận + Bản đặc tả (A4 ngang, chuẩn CV 7991)
 */
export const downloadMatrixAndSpecDocx = async (
  data: MatrixData,
  examName: string,
  baseFileName?: string
): Promise<void> => {
  const doc = buildMatrixAndSpecDocxDocument(data, examName);
  const blob = await Packer.toBlob(doc);
  const cleanName = (baseFileName || `MaTran_DacTa_${examName.replace(/\s+/g, '_')}`).replace(/\.(docx|doc)$/i, '');
  triggerBlobDownload(blob, `${cleanName}.docx`);
};
