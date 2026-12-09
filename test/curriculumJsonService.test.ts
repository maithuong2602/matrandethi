import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildMatrixDataFromCurriculumBook,
  buildMultiSubjectCurriculumJsonPrompt,
  listImportedCurriculumBooks,
  parseAndValidateCurriculumJson,
  saveImportedCurriculumBook,
} from '../services/curriculumJsonService';
import { loadCustomCriteriaStore } from '../services/criteriaService';

describe('Curriculum JSON Service (3-level CV 7991 NB/TH/VD)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses JSON with code fences, merges legacy VDC into VD, and syncs custom criteria store', () => {
    const raw = [
      '```json',
      JSON.stringify({
        schemaVersion: '2.1',
        bookMeta: {
          subject: 'Toán',
          grade: '8',
        },
        units: [
          {
            unitId: 'U1',
            unitTitle: 'Chương 1: Đa thức',
            defaultCompetency: 'TD1',
            lessons: [
              {
                lessonId: 'T8_B01',
                lessonNumber: '1',
                lessonTitle: 'Bài 1: Đơn thức',
                criteriaByLevel: {
                  NB: ['1.1 Nhận biết được đơn thức và đơn thức thu gọn.'],
                  TH: ['2.1 Xác định được hệ số, phần biến và bậc của đơn thức.'],
                  VD: ['3.1 Thực hiện được phép cộng, trừ hai đơn thức đồng dạng.'],
                  VDC: ['4.1 Giải quyết bài toán thực tiễn tổng hợp.'],
                },
              },
              {
                lessonId: 'T8_B02',
                lessonNumber: '2',
                lessonTitle: 'Bài 2: Đa thức',
                criteriaByLevel: {
                  NB: ['1.1 Nhận biết được đa thức và hạng tử của đa thức.'],
                  TH: [],
                  VD: [],
                },
              },
            ],
          },
        ],
      }),
      '```',
    ].join('\n');

    const summary = parseAndValidateCurriculumJson(raw);
    expect(summary.stats.topicCount).toBe(1);
    expect(summary.stats.lessonCount).toBe(2);
    expect(summary.stats.nbCount).toBe(2);
    expect(summary.stats.thCount).toBe(1);
    expect(summary.stats.vdCount).toBe(2); // 1 VD + 1 merged VDC
    expect(summary.stats.mergedVdcCount).toBe(1);

    const saved = saveImportedCurriculumBook(summary.book);
    expect(listImportedCurriculumBooks().length).toBe(1);

    const store = loadCustomCriteriaStore();
    expect(store['8']['Bài 1: Đơn thức'].NB).toHaveLength(1);
    expect(store['8']['Bài 1: Đơn thức'].VD).toHaveLength(2);

    const matrix = buildMatrixDataFromCurriculumBook(saved);
    expect(matrix.matrixFormat).toBe('new_4part');
    expect(matrix.useShortAnswer).toBe(true); // Non-IT subject enables Short Answer
    expect(matrix.matrix.rows).toHaveLength(2);
    // Bài 2 chỉ có NB -> TH và VD = 0
    expect(matrix.newFormatRows?.[1].mc.B.count).toBe(1);
    expect(matrix.newFormatRows?.[1].mc.H.count).toBe(0);
    expect(matrix.newFormatRows?.[1].sa.VD.count).toBe(0);
  });

  it('builds universal auto-detect 3-level CV 7991 prompt without VDC or hardcoded subject', () => {
    const autoPrompt = buildMultiSubjectCurriculumJsonPrompt();
    expect(autoPrompt).toContain('TỰ ĐỘNG NHẬN DIỆN');
    expect(autoPrompt).toContain('KHÔNG hỏi lại');
    expect(autoPrompt).toContain('KHÔNG tạo trường `VDC`');
    expect(autoPrompt).toContain('"units"');
    expect(autoPrompt).not.toContain('Toán Lớp 8');
    expect(autoPrompt).not.toContain('"series"');
    expect(autoPrompt).not.toContain('"VDC"');

    const specificPrompt = buildMultiSubjectCurriculumJsonPrompt({
      subject: 'Khoa học tự nhiên',
      grade: '7',
      chapterScope: 'Chương 1 đến Chương 4',
    });
    expect(specificPrompt).toContain('Khoa học tự nhiên');
    expect(specificPrompt).toContain('Lớp 7');
  });
});
