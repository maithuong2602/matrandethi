import React from 'react';

export interface FeatureCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  to: string;
}

export interface Question {
  id: string;
  content: string;
  subject: string;
  level: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
}

export interface MatrixItem {
  topic: string;
  easy: number;
  medium: number;
  hard: number;
  expert: number;
}

// Canonical Curriculum Attachment for Question Bank Schema v2
export interface QuestionCurriculumAttachment {
  requirementId?: string; // Canonical CTGDPT 2018 ID (e.g. "TH7-C-004"), only present when verified or auto_resolved
  mappingStatus: 'verified' | 'auto_resolved' | 'needs_review' | 'unmapped';
  mappingMethod: 'exact_criterion' | 'lesson_level_unique' | 'single_requirement_lesson' | 'semantic_suggestion' | 'manual' | 'none';
  candidateRequirementIds?: string[];
  confidence?: number;
  sourceLessonId?: string;
  sourceCriterionCode?: string;
  notes?: string;
}

// Phân tầng Cơ sở dữ liệu Câu hỏi (3-Tier Database Hierarchy)
export type BankScope = 'personal' | 'pending' | 'shared';

// Types for Exercise Creator & Exam Generator
export interface ExerciseQuestion {
  id: string;
  category: 'mc' | 'essay';
  level: string; // NB, TH, VD, VDC
  criteria: string;
  content: string;
  grade?: string; // Khối lớp (e.g. '6', '7', '8', '9')
  lesson?: string; // Tên bài học (e.g. 'Bài 1: Lược sử công cụ tính toán')
  image?: string; // Base64 string for image
  // Question Format Type (MoET 2025 Standard)
  questionType?: 'multiple-choice' | 'multiple-answer' | 'true-false' | 'short-answer' | 'essay';
  // Multiple Choice / True-False specific
  mcType?: 'multiple-choice' | 'multiple-answer' | 'fill-blank';
  options?: { id: string; text: string; isCorrect: boolean }[];
  answer?: string; // Stores "A", "B" etc for MC, or text for fill-blank/essay/short-answer
  // Essay specific
  essayType?: string;
  originalNumber?: string; // for bulk tracking
  points?: number; // Score weighting
  // Schema v2: Canonical curriculum attachment (Backward-compatible optional)
  curriculum?: QuestionCurriculumAttachment;
  // Hierarchical Database & Inheritance Metadata (Zero-Bloat & Conflict-Free)
  bankScope?: BankScope; // 'shared' (Ngân hàng chung đã duyệt) | 'pending' (Chờ duyệt) | 'personal' (Kho cá nhân)
  ownerEmail?: string;
  ownerName?: string;
  approvedBy?: string;
  approvedAt?: string;
  parentId?: string; // ID câu hỏi gốc nếu kế thừa (Copy-on-Write)
  version?: number; // Phiên bản kế thừa (1, 2, ...)
  contentHash?: string; // Mã băm chống trùng lặp dữ liệu
  updatedAt?: string; // Dấu thời gian phục vụ đồng bộ chống xung đột
}

// Phân loại chi tiết hình thức câu hỏi (Đa dạng hóa câu hỏi tạo đề theo chuẩn GDPT 2018)
export type QuestionSubtype = 'single-choice' | 'multiple-answer' | 'true-false' | 'short-answer' | 'essay';

export const getQuestionSubtype = (q: any): QuestionSubtype => {
  if (!q) return 'single-choice';
  if (q.category === 'essay' || q.questionType === 'essay') return 'essay';
  if (q.questionType === 'true-false' || q.mcType === 'true-false') return 'true-false';
  if (q.questionType === 'short-answer' || q.questionType === 'fill-blank' || q.mcType === 'fill-blank') return 'short-answer';
  
  if (q.questionType === 'multiple-answer' || q.mcType === 'multiple-answer') return 'multiple-answer';
  if (Array.isArray(q.options)) {
    const correctCount = q.options.filter((o: any) => o.isCorrect === true).length;
    if (correctCount > 1) return 'multiple-answer';
  }
  if (typeof q.answer === 'string' && /^[A-D]\s*,\s*[A-D]/i.test(q.answer.trim())) {
    return 'multiple-answer';
  }

  return 'single-choice';
};

export const getQuestionSubtypeLabel = (subtype: QuestionSubtype): string => {
  switch (subtype) {
    case 'single-choice': return 'Trắc nghiệm 1 đáp án';
    case 'multiple-answer': return 'Trắc nghiệm Đúng - Sai (Nhiều đáp án)';
    case 'true-false': return 'Trắc nghiệm Đúng - Sai (Tình huống)';
    case 'short-answer': return 'Trả lời ngắn';
    case 'essay': return 'Tự luận';
  }
};

// Multi-code Exam Variant Structure
export interface ExamVariant {
  code: string;
  questions: any[];
  answerKey: {
    number: number;
    answer: string;
    points: number;
    type: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay';
    details?: string;
  }[];
}

// AI Exam Review Result
export interface ExamReviewResult {
  overallScore: number; // 0-100
  verdict: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  questionAnalyses: {
    questionIndex: number;
    status: 'good' | 'warning' | 'error';
    comment: string;
  }[];
}

export interface CurriculumData {
  lessonData: Record<string, string[]>;
  criteriaData: Record<string, Record<string, Record<string, string[]>>>;
}

// --- MATRIX SYSTEM TYPES ---

export type CompetencyCode = 'NLa' | 'NLb' | 'NLc' | 'NLd' | 'NLe';

export interface NewMatrixFormatCell {
  count: number;
  competency?: string; // e.g., 'NLa', 'NLc'
  points?: number;     // Điểm số tùy chỉnh cho mỗi câu/lệnh hỏi trong ô này
  criteria?: string[]; // Danh sách tiêu chí YCCĐ được giáo viên chọn linh hoạt cho ô này
}

export interface NewMatrixFormatRowConfig {
  mc: { B: NewMatrixFormatCell; H: NewMatrixFormatCell; VD: NewMatrixFormatCell };    // Nhiều lựa chọn
  tf: { B: NewMatrixFormatCell; H: NewMatrixFormatCell; VD: NewMatrixFormatCell };    // "Đúng - Sai"
  sa: { B: NewMatrixFormatCell; H: NewMatrixFormatCell; VD: NewMatrixFormatCell };    // Trả lời ngắn
  essay: { B: NewMatrixFormatCell; H: NewMatrixFormatCell; VD: NewMatrixFormatCell }; // Tự luận
  // Tùy chọn lưu số câu (n) và mã năng lực (NL) gắn trên từng dòng YCCĐ riêng biệt trong Bảng đặc tả
  subRowCells?: Record<string, NewMatrixFormatCell>;
}

export interface MatrixLevelCount {
  TN: number;
  TL: number;
}

export interface AvailableCounts {
  NB: MatrixLevelCount;
  TH: MatrixLevelCount;
  VD: MatrixLevelCount;
  VDC: MatrixLevelCount;
}

export interface MatrixData {
    matrix: { 
        // [0:STT, 1:Topic, 2:Sub, 3:Label, 4:Count,
        //  5:NB_TN, 6:NB_TL, 7:TH_TN, 8:TH_TL, 9:VD_TN, 10:VD_TL, 11:VDC_TN, 12:VDC_TL,
        //  13:Percent, 14:HasExamined, 15:Note]
        rows: string[][] 
    };
    specifications: { 
        // [0:STT, 1:Main, 2:Sub, 3:Req, 4:NB, 5:TH, 6:VD, 7:VDC]
        rows: string[][] 
    };
    availableCounts: AvailableCounts[];
    normalizedPercentages: Record<string, number>;
    subTopicPercentages: Record<string, number>;
    pointsConfig?: {
        pointsTNKQ?: number;
        pointsTL?: number;
        rowEssayPoints?: Record<number, number>; // Custom points per matrix row for essay questions
    };
    // Cấu trúc Ma trận mới (Nhiều lựa chọn, Đúng - Sai, Trả lời ngắn, Tự luận + Năng lực NLa-NLe)
    matrixFormat?: 'classic' | 'new_4part';
    newFormatRows?: Record<number, NewMatrixFormatRowConfig>;
    newPointsConfig?: {
        mcPoint?: number;    // Điểm mỗi câu Nhiều lựa chọn (mặc định 0.25)
        tfPoint?: number;    // Điểm mỗi lệnh hỏi Đúng - Sai (mặc định 0.25)
        saPoint?: number;    // Điểm mỗi câu Trả lời ngắn (mặc định 0.25)
        essayPoint?: number; // Điểm mỗi câu Tự luận (mặc định 1.0)
        useShortAnswer?: boolean; // Tùy chọn bật/tắt phần Trả lời ngắn / Điền khuyết theo đặc thù môn học (mặc định true)
    };
    customNote?: string; // Ghi chú phân bổ tỷ lệ tùy chỉnh dưới bảng Ma trận
}

// --- IMPORTED MATRIX JSON TYPES ---
export interface ImportedMatrixDetail {
    thongTinChung: {
        stt: string;
        chuong: string;
        noiDung: string;
        bai: string; // Lesson Name to match
        soTiet: number;
        daThi: boolean;
        soTietDaThi?: number;
    };
    yeuCauCanDat: string;
    tracNghiem: { NB: number; TH: number; VD: number; VDC: number };
    tuLuan: { NB: number; TH: number; VD: number; VDC: number };
    tiLeDiem: number;
    chiTiet4Phan?: {
        nhieuLuaChon: { B: number; H: number; VD: number; NL?: string };
        dungSai: { B: number; H: number; VD: number; NL?: string };
        traLoiNgan: { B: number; H: number; VD: number; NL?: string };
        tuLuan: { B: number; H: number; VD: number; NL?: string };
    };
    viTriCauHoi?: {
        NB_TN: string;
        NB_TL: string;
        TH_TN: string;
        TH_TL: string;
        VD_TN: string;
        VD_TL: string;
        VDC_TN: string;
        VDC_TL: string;
    };
}

export interface ImportedMatrixData {
    thongTinChung: { tenDe: string; ngayTao: string; matrixFormat?: 'classic' | 'new_4part'; useShortAnswer?: boolean };
    chiTiet: ImportedMatrixDetail[];
}

export interface MatrixRow {
    [key: number]: string | number;
    length: number;
}

export interface FileContent {
  info: {
    grade: string;
    lesson: string;
  };
  questions: ExerciseQuestion[];
}

export interface FileSystemItem {
    name: string;
    type: 'folder' | 'file';
    children?: FileSystemItem[]; // Only for folders
    content?: any; // Only for files (JSON content) - can be FileContent
    matrixData?: MatrixData; // Only for folder (Grade/Root folders)
}

export interface DraggedItemInfo {
    name: string;
    type: 'folder' | 'file';
    sourcePath: string[];
}

export interface ToastState {
    message: string;
    type: 'success' | 'error';
    visible: boolean;
}

// ==========================================
// ROLE-BASED ACCESS CONTROL (RBAC) TYPES
// ==========================================
export type UserRole = 'admin' | 'reviewer' | 'teacher';

export interface UserProfile {
  id: string;
  name: string;
  role: UserRole;
  canApprove?: boolean; // Quyền duyệt đề/câu hỏi vào Ngân hàng dùng chung do Admin cấp
  department?: string;
  school?: string;
  email?: string;
  avatar?: string;
  provider?: 'google' | 'local';
  createdAt?: string;
  lastLoginAt?: string;
  status?: 'active' | 'blocked';
}

// ==========================================
// EXAM APPROVAL WORKFLOW (DUYỆT ĐỀ) TYPES
// ==========================================
export type ExamApprovalStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';

export interface ExamAuditEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: 'created' | 'submitted' | 'approved' | 'rejected' | 'updated';
  comment?: string;
  previousStatus?: ExamApprovalStatus;
  newStatus?: ExamApprovalStatus;
}

export interface SavedExamDossier {
  id: string;
  title: string;
  grade: string;
  status: ExamApprovalStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  creatorRole: UserRole;
  submittedAt?: string;
  submissionNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewerNotes?: string;
  aiReviewScore?: number;
  aiReviewSummary?: string;
  auditLog: ExamAuditEntry[];
  questions: any[];
  variants?: ExamVariant[];
  matrixData?: any;
  headerInfo: any;
  teacherName?: string;
}

// ==========================================
// FAIL-SAFE API & GENERATOR CONFIG TYPES
// ==========================================
export interface ApiKeyItem {
  id: string;
  key: string;
  label?: string;
  status: 'active' | 'rate_limited' | 'invalid' | 'unknown';
  lastUsed?: string;
  errorCount?: number;
}

export interface ApiSystemConfig {
  keys: ApiKeyItem[];
  activeKeyIndex: number;
  selectedModel: string;
  enableOfflineFallback: boolean;
  enableMultiKeyRotation: boolean;
}

// ==========================================
// DATABASE & CLOUD SYNC CONFIG TYPES
// ==========================================
export type DatabaseProvider = 'local' | 'supabase' | 'rest_api';

export interface DatabaseConfig {
  provider: DatabaseProvider;
  endpointUrl?: string;
  apiKey?: string; // anon/public key for Supabase or Bearer token
  enableAutoSync: boolean;
  lastSyncAt?: string;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  errorMessage?: string;
}