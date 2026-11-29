import { describe, it, expect } from 'vitest';
import { 
  detectExamPeriodFromContext, 
  detectGradeFromMatrixOrFolder, 
  getReviewGuideDefaultData, 
  buildReviewGuideFromMatrixOrExam,
  buildReviewGuideFileName,
  generateReviewGuideHtml, 
  copyReviewGuidePlainText 
} from '../services/reviewGuideService';
import { buildDefaultFileName } from '../pages/ExamGenerator';

describe('Review Guide Integration Tests', () => {
  it('correctly detects Grade from matrix names and folder names', () => {
    expect(detectGradeFromMatrixOrFolder('Ma trận Tin học Lớp 6 - Giữa kì I')).toBe('6');
    expect(detectGradeFromMatrixOrFolder('Kế hoạch kiểm tra Tin 7 HK2')).toBe('7');
    expect(detectGradeFromMatrixOrFolder('Khoi 8 - Cuối kì 1')).toBe('8');
    expect(detectGradeFromMatrixOrFolder('Ma trận Đề kiểm tra Lớp 9')).toBe('9');
    expect(detectGradeFromMatrixOrFolder('Chưa rõ lớp')).toBe('9'); // Default
  });

  it('correctly detects Exam Period from matrix and exam titles', () => {
    expect(detectExamPeriodFromContext('ĐỀ KIỂM TRA GIỮA KÌ I', 'Ma trận Tin học 9')).toBe('giua-khi-1');
    expect(detectExamPeriodFromContext('ĐỀ KIỂM TRA CUỐI KÌ I', 'Ma trận Tin học 8')).toBe('cuoi-khi-1');
    expect(detectExamPeriodFromContext('HỌC KÌ 1', 'CK1 Lớp 7')).toBe('cuoi-khi-1');
    expect(detectExamPeriodFromContext('GIỮA HỌC KÌ 2', 'GK2 Lớp 6')).toBe('giua-khi-2');
    expect(detectExamPeriodFromContext('ĐỀ KIỂM TRA CUỐI HỌC KỲ II', 'CK2 Lớp 9')).toBe('cuoi-khi-2');
  });

  it('retrieves default review guide dataset for all 4 grades and 4 exam periods', () => {
    const grades = ['6', '7', '8', '9'] as const;
    const periods = ['giua-khi-1', 'cuoi-khi-1', 'giua-khi-2', 'cuoi-khi-2'] as const;

    grades.forEach(g => {
      periods.forEach(p => {
        const guide = getReviewGuideDefaultData(g, p);
        expect(guide).toBeDefined();
        expect(guide.grade).toBe(g);
        expect(guide.topics.length).toBeGreaterThan(0);
        expect(guide.schoolName).toBeDefined();
        expect(guide.notes).toBeDefined();
        expect(guide.notes.cungCoLessons).toBeDefined();
      });
    });
  });

  it('generates professional HTML table with refined borders and no background shading', () => {
    const guide9GK1 = getReviewGuideDefaultData('9', 'giua-khi-1');
    const html = generateReviewGuideHtml(guide9GK1);

    expect(html).toContain('TRƯỜNG THCS LÊ HỒNG PHONG');
    expect(html).toContain('HƯỚNG DẪN ÔN TẬP GIỮA KÌ I');
    expect(html).toContain('border: 0.75pt solid #334155');
    expect(html).not.toContain('background-color: #fafafa');
    expect(html).toContain('Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG');
    expect(html).toContain('bom.so/gk1lop9');
    expect(html).toContain('--- HẾT ---');
  });

  it('dynamically builds Review Guide strictly matching lessons in Matrix and Exam', () => {
    const mockMatrixData = {
      chiTiet: [
        {
          thongTinChung: { stt: '1', chuong: 'Chủ đề 1: Máy tính và cộng đồng', noiDung: 'Lịch sử', bai: 'Bài 1: Lược sử công cụ tính toán', soTiet: 2, daThi: false },
          yeuCauCanDat: '<div>+ Trình bày được sơ lược lịch sử phát triển máy tính.</div>',
          tracNghiem: { NB: 2, TH: 1, VD: 0, VDC: 0 },
          tuLuan: { NB: 0, TH: 0, VD: 0, VDC: 0 }
        },
        {
          thongTinChung: { stt: '2', chuong: 'Chủ đề 4: Ứng dụng tin học', noiDung: 'Trực quan hóa', bai: 'Bài 7: Trực quan hóa dữ liệu', soTiet: 2, daThi: false },
          yeuCauCanDat: '<div>+ Tạo được biểu đồ phù hợp với dữ liệu.</div>',
          tracNghiem: { NB: 1, TH: 1, VD: 0, VDC: 0 },
          tuLuan: { NB: 0, TH: 0, VD: 1, VDC: 0 }
        }
      ]
    };

    const guide = buildReviewGuideFromMatrixOrExam({
      grade: '8',
      period: 'cuoi-khi-1',
      matrixData: mockMatrixData
    });

    const allTitles = guide.topics.flatMap(t => t.lessons.map(l => l.lessonTitle)).join(' | ');
    expect(allTitles).toContain('Bài 1');
    expect(allTitles).toContain('Bài 7');
    expect(allTitles).not.toContain('Bài 8a-11a');
    expect(guide.notes.cungCoLessons).toBe('1, 7');
    expect(guide.notes.luyenTapLessons).toBe('1, 7');
  });

  it('copies plain text formatted for Zalo sharing', () => {
    const guide6GK1 = getReviewGuideDefaultData('6', 'giua-khi-1');
    const text = copyReviewGuidePlainText(guide6GK1);

    expect(text).toContain('HƯỚNG DẪN ÔN TẬP GIỮA KÌ I');
    expect(text).toContain('Môn: TIN HỌC 6');
    expect(text).toContain('Lưu ý:');
    expect(text).toContain('Thực hiện lại các câu hỏi Củng cố');
    expect(text).toContain('------HẾT------');
  });

  it('formats filenames matching user convention for Review Guide and Exam', () => {
    const guide8 = getReviewGuideDefaultData('8', 'giua-khi-1');
    expect(buildReviewGuideFileName(guide8)).toBe('HƯỚNG DẪN ÔN TẬP GK1-TIN 8-2627');

    const guide7Math = { ...getReviewGuideDefaultData('7', 'giua-khi-1'), subject: 'Môn: TOÁN 7' };
    expect(buildReviewGuideFileName(guide7Math)).toBe('HƯỚNG DẪN ÔN TẬP GK1-TOÁN 7-2627');

    const examName = buildDefaultFileName(
      [{ grade: '8', lesson: 'Bài 1' }],
      { tenKyThi: 'KIỂM TRA GIỮA KÌ I NĂM HỌC 2026-2027', monHoc: 'TIN HỌC 8' },
      'Mai Thương'
    );
    expect(examName).toBe('GK1 TIN 8-26-27-THUONG');
  });
});
