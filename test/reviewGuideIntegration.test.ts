import { describe, it, expect } from 'vitest';
import { 
  detectExamPeriodFromContext, 
  detectGradeFromMatrixOrFolder, 
  getReviewGuideDefaultData, 
  generateReviewGuideHtml, 
  copyReviewGuidePlainText 
} from '../services/reviewGuideService';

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

  it('generates HTML table formatted according to Le Hong Phong template', () => {
    const guide9GK1 = getReviewGuideDefaultData('9', 'giua-khi-1');
    const html = generateReviewGuideHtml(guide9GK1);

    expect(html).toContain('TRƯỜNG THCS LÊ HỒNG PHONG');
    expect(html).toContain('HƯỚNG DẪN ÔN TẬP GIỮA KÌ I');
    expect(html).toContain('border: 1.5pt solid black');
    expect(html).toContain('Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG');
    expect(html).toContain('bom.so/gk1lop9');
    expect(html).toContain('------HẾT------');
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
});
