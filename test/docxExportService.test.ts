import { describe, it, expect } from 'vitest';
import { Packer } from 'docx';
import { buildExamAndKeyDocxDocument, buildMatrixAndSpecDocxDocument } from '../services/docxExportService';
import { ExerciseQuestion, MatrixData } from '../types';

describe('CV 7991 OOXML .docx Export Service', () => {
  it('builds a valid Portrait 2-Section .docx for Exam + Grading Key', async () => {
    const sampleQuestions: ExerciseQuestion[] = [
      {
        id: 'mc1',
        category: 'mc',
        questionType: 'single-choice',
        level: 'NB',
        grade: '8',
        lesson: 'Bài 1: Lược sử công cụ tính toán',
        content: 'Công cụ tính toán cổ có các hạt trượt trên thanh là gì?',
        options: [
          { id: 'A', text: 'Máy Pascaline', isCorrect: false },
          { id: 'B', text: 'Bàn tính', isCorrect: true },
          { id: 'C', text: 'Máy điện tử', isCorrect: false },
          { id: 'D', text: 'Máy Babbage', isCorrect: false }
        ],
        answer: 'B',
        points: 0.25
      },
      {
        id: 'tf1',
        category: 'mc',
        questionType: 'true-false',
        level: 'TH',
        grade: '8',
        lesson: 'Bài 2: Thông tin trong môi trường số',
        content: 'Lan tìm tài liệu học tập trên Internet.',
        options: [
          { id: 'a', text: 'Thông tin số dễ sao chép.', isCorrect: true },
          { id: 'b', text: 'Mọi thông tin trên mạng đều đúng.', isCorrect: false },
          { id: 'c', text: 'Cần kiểm chứng nguồn tin.', isCorrect: true },
          { id: 'd', text: 'Không cần tôn trọng bản quyền.', isCorrect: false }
        ],
        answer: 'a-Đ, b-S, c-Đ, d-S',
        points: 1.0
      },
      {
        id: 'es1',
        category: 'essay',
        questionType: 'essay',
        level: 'VD',
        grade: '8',
        lesson: 'Bài 12: Từ thuật toán đến chương trình',
        content: 'Vẽ sơ đồ khối thuật toán kiểm tra số chẵn lẻ.',
        answer: 'a) Xác định Input/Output (0,5 điểm).\nb) Vẽ đúng sơ đồ khối (0,5 điểm).',
        points: 1.0
      }
    ];

    const doc = buildExamAndKeyDocxDocument(sampleQuestions, {
      donVi: 'UBND PHƯỜNG HẢI CHÂU',
      tenTruong: 'TRƯỜNG TRUNG HỌC CƠ SỞ LÊ HỒNG PHONG',
      tenKyThi: 'KIỂM TRA CUỐI KÌ I - NĂM HỌC: 2026 – 2027',
      monHoc: 'TIN HỌC – LỚP 8',
      thoiGian: '45 phút',
      maDe: 'A'
    });

    const buffer = await Packer.toBuffer(doc);
    expect(buffer.byteLength).toBeGreaterThan(2000);
    // DOCX files are ZIP archives starting with PK (0x50, 0x4B)
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });

  it('builds a valid Landscape .docx for Matrix (16 cols) + Specification (13 cols)', async () => {
    const mockMatrix: MatrixData = {
      matrixFormat: 'new_4part',
      matrix: {
        rows: [
          ['1', 'Chủ đề A. Máy tính và cộng đồng', '1. Lược sử', 'Bài 1: Lược sử công cụ tính toán', '2', '2', '', '1', '', '', '', '', '', '10%', '0', '']
        ]
      },
      specifications: {
        rows: [
          ['1', 'Chủ đề A. Máy tính và cộng đồng', '1. Lược sử', '<strong>Nhận biết:</strong><div>Trình bày được sơ lược lịch sử máy tính.</div>', '2', '1', '', '']
        ]
      },
      availableCounts: [],
      normalizedPercentages: {},
      subTopicPercentages: {},
      newFormatRows: {
        0: {
          mc: { B: { count: 2, competency: 'NLa' }, H: { count: 1, competency: 'NLa' }, VD: { count: 0, competency: 'NLa' } },
          tf: { B: { count: 2, competency: 'NLa' }, H: { count: 2, competency: 'NLa' }, VD: { count: 0, competency: 'NLa' } },
          sa: { B: { count: 0, competency: 'NLa' }, H: { count: 0, competency: 'NLa' }, VD: { count: 0, competency: 'NLa' } },
          essay: { B: { count: 0, competency: 'NLa' }, H: { count: 0, competency: 'NLa' }, VD: { count: 1, competency: 'NLc' } }
        }
      }
    };

    const doc = buildMatrixAndSpecDocxDocument(mockMatrix, 'LỚP 8 - CUỐI KÌ I');
    const buffer = await Packer.toBuffer(doc);
    expect(buffer.byteLength).toBeGreaterThan(2000);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });
});
