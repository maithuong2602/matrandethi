import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildOmrAnswerKeysCsv,
  buildOmrAuditLogCsv,
  buildOmrAuditZipBlob,
  buildOmrChecksumTxt,
  buildOmrResultsCsv,
  computeExamIntegrityHash,
  computeSheetIntegrityHash,
  sha256Text,
} from '../services/omr/omrComplianceBrowser';
import {
  lockOmrExam,
  saveOmrExam,
  stripBase64FromOmrExam,
} from '../services/omr/omrStorageService';
import {
  buildUniversalAiExamPrompt,
  parseOmrExamFromCsvText,
} from '../services/omr/omrTemplateAndPromptService';
import { createEmptyPaper, DEFAULT_SCORING_CONFIG, type OmrExam } from '../services/omr/omrV32';

function makeSampleExam(): OmrExam {
  const now = Date.now();
  return {
    id: `omr_test_${now}`,
    teacherId: 'teacher@test.local',
    teacherName: 'Cô Mai Thương',
    title: 'Kiểm tra CK1 Tin học 8',
    subject: 'Tin học 8',
    examDate: '2026-12-08',
    templateVersion: 'v32.0',
    scoring: { ...DEFAULT_SCORING_CONFIG },
    papers: [createEmptyPaper('0801'), createEmptyPaper('101')],
    sheets: [
      {
        id: 'sheet_01',
        fileName: 'scan_01.pdf',
        pageNumber: 1,
        sbd: '00001234',
        examCode: '101',
        examLabel: 'Mã 101',
        studentName: 'Nguyễn Văn An',
        studentCode: 'HS001',
        systemId: '202600001234',
        className: '8/1',
        part1Answers: { 1: 'A', 2: 'B' },
        part2Answers: { 13: { a: 'D', b: 'S', c: 'D', d: 'S' } },
        part1Graded: [],
        part2Graded: [],
        part1CorrectCount: 2,
        part1Score: 0.5,
        part2CorrectItemCount: 4,
        part2Score: 1.0,
        essayScore: 2.0,
        totalScore: 3.5,
        ambiguousFlags: [],
        isReleased: false,
        scannedAt: now,
        gradedAt: now,
        isManuallyEdited: true,
        auditLog: [
          {
            id: 'log_1',
            field: 'part1',
            questionLabel: 'Câu 1',
            beforeValue: '',
            afterValue: 'A',
            editedAt: now,
            editedBy: 'Cô Mai Thương',
            reason: 'Học sinh tô mờ',
          },
        ],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

describe('OMR Browser Compliance & Lock Service', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('computes 64-char SHA-256 hashes for sheets and exam', async () => {
    const exam = makeSampleExam();
    const h = await sha256Text('hello-omr');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    const shHash = await computeSheetIntegrityHash(exam.sheets[0]);
    expect(shHash).toMatch(/^[0-9a-f]{64}$/);
    const exHash = await computeExamIntegrityHash(exam, Date.now());
    expect(exHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('generates UTF-8 BOM CSVs and audit ZIP containing all 5 compliance artifacts', async () => {
    const exam = makeSampleExam();
    const resCsv = await buildOmrResultsCsv(exam);
    const auditCsv = buildOmrAuditLogCsv(exam);
    const keysCsv = buildOmrAnswerKeysCsv(exam);
    const checksumTxt = await buildOmrChecksumTxt(exam, Date.now());

    expect(resCsv.startsWith('\uFEFF')).toBe(true);
    expect(auditCsv.startsWith('\uFEFF')).toBe(true);
    expect(keysCsv.startsWith('\uFEFF')).toBe(true);
    expect(resCsv).toContain('Nguyễn Văn An');
    expect(auditCsv).toContain('Học sinh tô mờ');
    expect(checksumTxt).toContain('SHA-256 TỔNG ĐỢT CHẤM');

    const fakeJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const { blob, fileName } = await buildOmrAuditZipBlob(exam, async () => fakeJpg);
    expect(fileName).toMatch(/\.zip$/);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // PKZIP magic header: 0x50 0x4B 0x03 0x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const zipText = new TextDecoder('latin1').decode(bytes);
    expect(zipText).toContain('ket-qua-omr.csv');
    expect(zipText).toContain('nhat-ky-sua-tay.csv');
    expect(zipText).toContain('dap-an-cac-ma-de.csv');
    expect(zipText).toContain('checksum.txt');
    expect(zipText).toContain('anh-phieu-goc/');
    expect(zipText).toContain('anh-da-cham/');
  });

  it('strips base64 previews and enforces Read-only lock with SHA-256', async () => {
    const exam = makeSampleExam();
    (exam.sheets[0] as any).previewDataUrl = 'data:image/jpeg;base64,/9j/4AAQ';
    const stripped = stripBase64FromOmrExam(exam);
    expect((stripped.sheets[0] as any).previewDataUrl).toBeUndefined();

    await saveOmrExam(exam);
    const locked = await lockOmrExam(exam);
    expect(locked.isLocked).toBe(true);
    expect(locked.examIntegrityHash).toMatch(/^[0-9a-f]{64}$/);
    expect(locked.sheets[0].integrityHash).toMatch(/^[0-9a-f]{64}$/);

    await expect(saveOmrExam({ ...locked, title: 'Sửa lậu' })).rejects.toThrow(/Read-only/);
  });

  it('builds universal AI prompt and parses CSV output including P3 Short Answer / Fill-in-the-blank', () => {
    const prompt = buildUniversalAiExamPrompt({
      subject: 'Toán',
      grade: '9',
      examCode: '0901',
      includeShortAnswer: true,
      includeEssay: true,
    });
    expect(prompt).toContain('Phan,So_Cau,Noi_Dung_Cau_Hoi');
    expect(prompt).toContain('Điền khuyết / Trả lời ngắn');
    expect(prompt).toContain('0901');

    const aiOutput = [
      '```csv',
      'Phan,So_Cau,Noi_Dung_Cau_Hoi,Phuong_An_A_hoac_Ya,Phuong_An_B_hoac_Yb,Phuong_An_C_hoac_Yc,Phuong_An_D_hoac_Yd,Dap_An_Dung,Diem,Ma_De,Mon_Hoc',
      'P1,1,"Căn bậc hai số học của 9 là?",-3,3,9,81,B,0.25,0901,Toán 9',
      'P2,13,"Cho hàm số y = 2x + 1",Đồ thị đi qua (0;1),Hệ số góc bằng 1,Hàm số đồng biến,Cắt trục hoành tại (1;0),D-S-D-S,1.0,0901,Toán 9',
      'P3,17,"Điền số thích hợp: Nghiệm của phương trình 2x - 10 = 0 là ____.",,,,,5,0.5,0901,Toán 9',
      'TL,18,"Giải hệ phương trình bậc nhất hai ẩn.",,,,,"x=2, y=3",2.0,0901,Toán 9',
      '```',
    ].join('\n');

    const parsed = parseOmrExamFromCsvText(aiOutput, '0901');
    expect(parsed.examCode).toBe('0901');
    expect(parsed.subject).toBe('Toán 9');
    expect(parsed.stats.part1QuestionsFound).toBe(1);
    expect(parsed.stats.part1AnswersFound).toBe(1);
    expect(parsed.paper.part1[0].correctAnswer).toBe('B');
    expect(parsed.stats.part2QuestionsFound).toBe(1);
    expect(parsed.stats.part2AnswersFound).toBe(4);
    expect(parsed.stats.part3ShortAnswerFound).toBe(1);
    expect(parsed.paper.part3ShortAnswer?.[0].correctAnswer).toBe('5');
    expect(parsed.paper.essayPrompt).toContain('Giải hệ phương trình');
  });
});
