import { DatabaseConfig, ExerciseQuestion, SavedExamDossier } from '../../types';
import { getAllUsers, saveAllUsers, getCurrentUser, canApproveExam, SUPER_ADMIN_EMAIL } from '../authService';
import { getSavedExams, saveAllExams } from '../examApprovalService';
import { loadQuestionBank, saveQuestionBank, computeQuestionContentHash } from '../storage/questionBankStorage';
import { createSafetySnapshot } from '../backup/questionBankBackup';
import { saveMatrixFileSystemSafe, idbGet } from '../storage/indexedDbStorage';

const DB_CONFIG_KEY = 'matrandethi_db_config';
const ACTIVE_CLOUD_OWNER_KEY = 'matrandethi_active_cloud_owner';

const ENV_SUPABASE_URL = (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_URL) || '';
const ENV_SUPABASE_KEY = (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_ANON_KEY) || '';

export const SUPABASE_SETUP_SQL = `-- Dán vào Supabase Dashboard -> SQL Editor -> Run
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher',
  department TEXT,
  school TEXT,
  avatar_url TEXT,
  provider TEXT DEFAULT 'local',
  status TEXT DEFAULT 'active',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.questions (
  id TEXT PRIMARY KEY,
  owner_email TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  grade TEXT,
  lesson TEXT,
  category TEXT,
  question_type TEXT,
  level TEXT,
  criteria TEXT,
  content_hash TEXT,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_questions_owner_grade ON public.questions (owner_email, grade, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.matrices (
  owner_email TEXT PRIMARY KEY,
  file_system JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.exams (
  id TEXT PRIMARY KEY,
  owner_email TEXT NOT NULL,
  title TEXT NOT NULL,
  grade TEXT,
  status TEXT DEFAULT 'draft',
  header_info JSONB,
  matrix_data JSONB,
  questions JSONB,
  variants JSONB,
  created_by TEXT,
  creator_role TEXT,
  submitted_at TIMESTAMPTZ,
  submission_notes TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  reviewer_notes TEXT,
  ai_review_score NUMERIC,
  ai_review_summary TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exams_owner ON public.exams (owner_email, updated_at DESC);

ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.matrices DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams DISABLE ROW LEVEL SECURITY;`;

export const DEFAULT_DB_CONFIG: DatabaseConfig = {
  provider: ENV_SUPABASE_URL && ENV_SUPABASE_KEY ? 'supabase' : 'local',
  endpointUrl: ENV_SUPABASE_URL,
  apiKey: ENV_SUPABASE_KEY,
  enableAutoSync: !!(ENV_SUPABASE_URL && ENV_SUPABASE_KEY),
  syncStatus: 'idle'
};

export const getDatabaseConfig = (): DatabaseConfig => {
  if (typeof window === 'undefined') return DEFAULT_DB_CONFIG;
  try {
    const raw = localStorage.getItem(DB_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_DB_CONFIG,
        ...parsed,
        endpointUrl: parsed.endpointUrl || ENV_SUPABASE_URL,
        apiKey: parsed.apiKey || ENV_SUPABASE_KEY
      };
    }
  } catch (e) {
    console.warn('[dbService] Lỗi đọc cấu hình DB:', e);
  }
  return DEFAULT_DB_CONFIG;
};

export const saveDatabaseConfig = (updates: Partial<DatabaseConfig>): DatabaseConfig => {
  const current = getDatabaseConfig();
  const merged: DatabaseConfig = { ...current, ...updates };
  if (typeof window !== 'undefined') {
    localStorage.setItem(DB_CONFIG_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent('cloud_sync_status_changed', { detail: merged }));
  }
  return merged;
};

/**
 * Thống kê nhanh dữ liệu Ngân hàng Câu hỏi, Ngân hàng Đề thi & Ma trận trên máy
 */
export const getStorageStats = () => {
  const questionsRes = loadQuestionBank();
  const questions = questionsRes.data || [];
  const exams = getSavedExams() || [];

  let matrixCount = 0;
  if (typeof window !== 'undefined') {
    try {
      const rawFs = localStorage.getItem('matrixFileSystem');
      if (rawFs) {
        const parsedFs = JSON.parse(rawFs);
        if (Array.isArray(parsedFs?.children)) {
          matrixCount = parsedFs.children.filter((c: any) => c.type === 'folder').length;
        }
      }
    } catch {
      // ignore
    }
  }

  const questionsByGrade: Record<string, number> = { '6': 0, '7': 0, '8': 0, '9': 0 };
  let sharedQuestionCount = 0;
  let pendingQuestionCount = 0;
  let personalQuestionCount = 0;

  questions.forEach(q => {
    if (q.grade && questionsByGrade[q.grade] !== undefined) {
      questionsByGrade[q.grade]++;
    }
    const scope = q.bankScope || 'shared';
    if (scope === 'shared') sharedQuestionCount++;
    else if (scope === 'pending') pendingQuestionCount++;
    else personalQuestionCount++;
  });

  const approvedExamCount = exams.filter(e => e.status === 'approved').length;
  const pendingExamCount = exams.filter(e => e.status === 'pending_review').length;

  return {
    questionCount: questions.length,
    sharedQuestionCount,
    pendingQuestionCount,
    personalQuestionCount,
    questionsByGrade,
    examCount: exams.length,
    approvedExamCount,
    pendingExamCount,
    matrixCount
  };
};

/**
 * Kiểm tra kết nối đến máy chủ Cơ sở dữ liệu đám mây (Supabase / REST API)
 */
export const testDatabaseConnection = async (
  endpointUrl: string, 
  apiKey: string
): Promise<{ success: boolean; message: string; latencyMs?: number }> => {
  const start = Date.now();
  if (!endpointUrl || !endpointUrl.trim()) {
    return { success: false, message: 'URL máy chủ cơ sở dữ liệu đang để trống.' };
  }

  const cleanUrl = endpointUrl.trim().replace(/\/+$/, '');

  try {
    const targetUrl = cleanUrl.includes('/rest/v1') ? cleanUrl : `${cleanUrl}/rest/v1/`;
    const headers: Record<string, string> = {
      'apikey': apiKey.trim(),
      'Authorization': `Bearer ${apiKey.trim()}`
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    const latencyMs = Date.now() - start;

    if (response.ok || response.status === 200 || response.status === 404) {
      return {
        success: true,
        message: `Kết nối Cơ sở dữ liệu thành công! Máy chủ phản hồi sau ${latencyMs}ms.`,
        latencyMs
      };
    } else {
      return {
        success: false,
        message: `Máy chủ trả về mã lỗi HTTP ${response.status}: ${response.statusText}`
      };
    }
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    if (errMsg.includes('aborted')) {
      return { success: false, message: 'Hết thời gian chờ phản hồi từ máy chủ (Timeout sau 6 giây).' };
    }
    return { success: false, message: `Lỗi kết nối cơ sở dữ liệu: ${errMsg}` };
  }
};

/**
 * Đồng bộ hóa toàn bộ dữ liệu (Người dùng, Đề thi, Câu hỏi) lên Cơ sở dữ liệu đám mây
 */
export const syncAllDataToCloud = async (): Promise<{
  success: boolean;
  message: string;
  counts: { questions: number; exams: number; users: number };
}> => {
  const config = getDatabaseConfig();
  const questionsRes = loadQuestionBank();
  const questions = questionsRes.data || [];
  const exams = getSavedExams() || [];
  const users = getAllUsers() || [];

  const counts = {
    questions: questions.length,
    exams: exams.length,
    users: users.length
  };

  if (config.provider === 'local') {
    saveDatabaseConfig({
      lastSyncAt: new Date().toISOString(),
      syncStatus: 'synced'
    });
    return {
      success: true,
      message: `Đã lưu trữ an toàn toàn bộ dữ liệu nội bộ (${counts.questions} câu hỏi, ${counts.exams} đề thi, ${counts.users} tài khoản).`,
      counts
    };
  }

  if (config.provider === 'supabase' && config.endpointUrl && config.apiKey) {
    try {
      saveDatabaseConfig({ syncStatus: 'syncing' });
      const cleanUrl = config.endpointUrl.trim().replace(/\/+$/, '');
      const currentUser = getCurrentUser();
      const ownerEmail = (currentUser?.email || currentUser?.id || 'local@teacher.vn').toLowerCase();
      const headers = {
        'apikey': config.apiKey.trim(),
        'Authorization': `Bearer ${config.apiKey.trim()}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      };

      // 1. Đồng bộ Users
      if (users.length > 0) {
        await fetch(`${cleanUrl}/rest/v1/users`, {
          method: 'POST',
          headers,
          body: JSON.stringify(users.map(u => ({
            id: u.id,
            email: (u.email || `${u.id}@school.edu.vn`).toLowerCase(),
            name: u.name,
            role: u.role,
            department: u.department,
            school: u.school,
            avatar_url: u.avatar,
            provider: u.provider || 'local',
            status: u.status || 'active',
            updated_at: new Date().toISOString()
          })))
        });
      }

      // 2. Đồng bộ Ngân hàng Câu hỏi (theo lô 100 câu tránh tràn payload)
      const qRows = questions.map(q => ({
        id: q.id,
        owner_email: (q.authorEmail || ownerEmail).toLowerCase(),
        is_shared: q.bankScope === 'shared',
        grade: q.grade || null,
        lesson: q.lesson || null,
        category: q.category || 'mc',
        question_type: q.questionType || 'single-choice',
        level: q.level || 'NB',
        criteria: q.criteria || null,
        content_hash: computeQuestionContentHash(q),
        payload: q,
        updated_at: new Date().toISOString()
      }));
      for (let i = 0; i < qRows.length; i += 100) {
        await fetch(`${cleanUrl}/rest/v1/questions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(qRows.slice(i, i + 100))
        });
      }

      // 3. Đồng bộ Cây Ma trận & Bản đặc tả riêng của tài khoản đang đăng nhập
      let matrixFs: any = null;
      try {
        matrixFs = await idbGet<any>('matrixFileSystem');
      } catch {
        // ignore
      }
      if (!matrixFs && typeof window !== 'undefined') {
        const rawFs = localStorage.getItem('matrixFileSystem');
        if (rawFs) matrixFs = JSON.parse(rawFs);
      }
      if (matrixFs && Array.isArray(matrixFs.children)) {
        await fetch(`${cleanUrl}/rest/v1/matrices`, {
          method: 'POST',
          headers,
          body: JSON.stringify([
            {
              owner_email: ownerEmail,
              file_system: matrixFs,
              updated_at: new Date().toISOString()
            }
          ])
        });
      }

      // 4. Đồng bộ Ngân hàng Đề thi
      if (exams.length > 0) {
        await fetch(`${cleanUrl}/rest/v1/exams`, {
          method: 'POST',
          headers,
          body: JSON.stringify(exams.map(e => ({
            id: e.id,
            owner_email: ownerEmail,
            title: e.title,
            grade: e.grade,
            status: e.status,
            header_info: e.headerInfo,
            matrix_data: e.matrixData,
            questions: e.questions,
            variants: e.variants,
            created_by: e.createdBy,
            creator_role: e.creatorRole,
            submitted_at: e.submittedAt,
            submission_notes: e.submissionNotes,
            reviewed_by: e.reviewedBy,
            reviewed_at: e.reviewedAt,
            reviewer_notes: e.reviewerNotes,
            ai_review_score: e.aiReviewScore,
            ai_review_summary: e.aiReviewSummary,
            updated_at: new Date().toISOString()
          })))
        });
      }

      const now = new Date().toISOString();
      if (typeof window !== 'undefined') {
        localStorage.setItem(ACTIVE_CLOUD_OWNER_KEY, ownerEmail);
      }
      saveDatabaseConfig({
        lastSyncAt: now,
        syncStatus: 'synced'
      });

      return {
        success: true,
        message: `Đồng bộ đám mây thành công (${counts.questions} câu hỏi, ${counts.exams} đề thi, cây Ma trận của ${ownerEmail})!`,
        counts
      };
    } catch (err: any) {
      saveDatabaseConfig({ syncStatus: 'error', errorMessage: err.message });
      return {
        success: false,
        message: `Lỗi đồng bộ đám mây: ${err.message}`,
        counts
      };
    }
  }

  return {
    success: true,
    message: 'Đã lưu trữ dữ liệu hoàn tất.',
    counts
  };
};

/**
 * Tải toàn bộ Ma trận, Đề thi và Câu hỏi từ Supabase của đúng tài khoản đang đăng nhập
 * (Bảo đảm mở trên trình duyệt / máy tính nào cũng thấy đúng bài của người đó, cô lập 100% giữa các giáo viên)
 */
export const pullUserDataFromCloud = async (
  explicitEmail?: string
): Promise<{ success: boolean; message: string; pulled: { questions: number; exams: number; hasMatrix: boolean } }> => {
  const config = getDatabaseConfig();
  if (config.provider !== 'supabase' || !config.endpointUrl || !config.apiKey) {
    return {
      success: false,
      message: 'Chưa kết nối Supabase.',
      pulled: { questions: 0, exams: 0, hasMatrix: false }
    };
  }

  const currentUser = getCurrentUser();
  const ownerEmail = (explicitEmail || currentUser?.email || currentUser?.id || '').trim().toLowerCase();
  if (!ownerEmail) {
    return {
      success: false,
      message: 'Chưa xác định tài khoản đăng nhập.',
      pulled: { questions: 0, exams: 0, hasMatrix: false }
    };
  }

  const cleanUrl = config.endpointUrl.trim().replace(/\/+$/, '');
  const headers = {
    'apikey': config.apiKey.trim(),
    'Authorization': `Bearer ${config.apiKey.trim()}`
  };

  try {
    saveDatabaseConfig({ syncStatus: 'syncing' });
    const prevOwner = typeof window !== 'undefined' ? localStorage.getItem(ACTIVE_CLOUD_OWNER_KEY) : null;
    const isSwitchingAccount = !!prevOwner && prevOwner !== ownerEmail;
    const encEmail = encodeURIComponent(ownerEmail);

    // 1. Tải Cây Ma trận riêng của giáo viên này
    let hasMatrix = false;
    const matRes = await fetch(`${cleanUrl}/rest/v1/matrices?owner_email=eq.${encEmail}&select=file_system`, { headers });
    if (matRes.ok) {
      const matRows = await matRes.json();
      if (Array.isArray(matRows) && matRows.length > 0 && matRows[0]?.file_system) {
        saveMatrixFileSystemSafe(matRows[0].file_system);
        hasMatrix = true;
      } else if (isSwitchingAccount) {
        // Đổi sang tài khoản mới chưa có ma trận trên mây -> làm trống ma trận của tài khoản cũ để cô lập dữ liệu
        saveMatrixFileSystemSafe({ name: 'Thư mục gốc', type: 'folder', children: [] });
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('matrix_filesystem_updated'));
      }
    }

    // 2. Tải Ngân hàng Câu hỏi của giáo viên này (+ kho dùng chung is_shared = true)
    let pulledQCount = 0;
    const qRes = await fetch(`${cleanUrl}/rest/v1/questions?or=(owner_email.eq.${encEmail},is_shared.eq.true)&select=payload`, { headers });
    if (qRes.ok) {
      const qRows = await qRes.json();
      if (Array.isArray(qRows)) {
        const cloudQs: ExerciseQuestion[] = qRows.map((r: any) => r.payload).filter(Boolean);
        pulledQCount = cloudQs.length;
        if (isSwitchingAccount) {
          saveQuestionBank(cloudQs, { force: true });
        } else if (cloudQs.length > 0) {
          const localQs = loadQuestionBank().data || [];
          const map = new Map<string, ExerciseQuestion>();
          localQs.forEach(q => map.set(q.id, q));
          cloudQs.forEach(q => map.set(q.id, q));
          saveQuestionBank(Array.from(map.values()), { force: true });
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('question_bank_updated'));
        }
      }
    }

    // 3. Tải Ngân hàng Đề thi của giáo viên này
    let pulledExamCount = 0;
    const exRes = await fetch(`${cleanUrl}/rest/v1/exams?owner_email=eq.${encEmail}&select=*`, { headers });
    if (exRes.ok) {
      const exRows = await exRes.json();
      if (Array.isArray(exRows)) {
        const cloudExams: SavedExamDossier[] = exRows.map((r: any) => ({
          id: r.id,
          title: r.title,
          grade: r.grade,
          status: r.status || 'draft',
          headerInfo: r.header_info,
          matrixData: r.matrix_data,
          questions: r.questions || [],
          variants: r.variants || [],
          createdBy: r.created_by,
          creatorRole: r.creator_role,
          createdAt: r.updated_at || new Date().toISOString(),
          updatedAt: r.updated_at || new Date().toISOString(),
          submittedAt: r.submitted_at,
          submissionNotes: r.submission_notes,
          reviewedBy: r.reviewed_by,
          reviewedAt: r.reviewed_at,
          reviewerNotes: r.reviewer_notes,
          aiReviewScore: r.ai_review_score,
          aiReviewSummary: r.ai_review_summary
        }));
        pulledExamCount = cloudExams.length;
        if (isSwitchingAccount) {
          saveAllExams(cloudExams);
        } else if (cloudExams.length > 0) {
          const localExams = getSavedExams() || [];
          const map = new Map<string, SavedExamDossier>();
          localExams.forEach(e => map.set(e.id, e));
          cloudExams.forEach(e => map.set(e.id, e));
          saveAllExams(Array.from(map.values()));
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('exam_bank_updated'));
        }
      }
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem(ACTIVE_CLOUD_OWNER_KEY, ownerEmail);
    }
    const now = new Date().toISOString();
    saveDatabaseConfig({ lastSyncAt: now, syncStatus: 'synced' });

    return {
      success: true,
      message: `Đã tải dữ liệu của ${ownerEmail}: ${pulledQCount} câu hỏi, ${pulledExamCount} đề thi${hasMatrix ? ', đầy đủ Ma trận' : ''}.`,
      pulled: { questions: pulledQCount, exams: pulledExamCount, hasMatrix }
    };
  } catch (err: any) {
    saveDatabaseConfig({ syncStatus: 'error', errorMessage: err.message });
    return {
      success: false,
      message: `Lỗi tải dữ liệu từ đám mây: ${err.message}`,
      pulled: { questions: 0, exams: 0, hasMatrix: false }
    };
  }
};

let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Lên lịch tự động đồng bộ nền (debounce 2 giây) khi giáo viên sửa Ma trận / Câu hỏi / Đề thi
 */
export const scheduleAutoCloudSync = (): void => {
  const config = getDatabaseConfig();
  if (config.provider !== 'supabase' || !config.endpointUrl || !config.apiKey || !config.enableAutoSync) {
    return;
  }
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    void syncAllDataToCloud();
  }, 2000);
};

/**
 * Xuất gói dữ liệu sao lưu toàn diện dạng JSON (Full Database Export)
 */
export const exportFullDatabaseJson = (): string => {
  const questionsRes = loadQuestionBank();
  const exams = getSavedExams();
  const users = getAllUsers();
  const dbConfig = getDatabaseConfig();

  let matrixFileSystem = null;
  if (typeof window !== 'undefined') {
    try {
      const rawFs = localStorage.getItem('matrixFileSystem');
      if (rawFs) matrixFileSystem = JSON.parse(rawFs);
    } catch {
      // ignore
    }
  }

  const backupPackage = {
    app: 'ExamMaster Pro',
    version: '2025.1.0',
    exportedAt: new Date().toISOString(),
    database: {
      users,
      exams,
      questions: questionsRes.data || [],
      matrixFileSystem,
      config: dbConfig
    }
  };

  return JSON.stringify(backupPackage, null, 2);
};

/**
 * Nhập / Khôi phục gói dữ liệu sao lưu toàn diện (hỗ trợ cả Full Backup, Kho Đề Thi, hoặc Ngân Hàng Câu Hỏi)
 */
export const importFullDatabaseJson = (
  jsonString: string,
  mode: 'merge' | 'replace' = 'merge'
): {
  success: boolean;
  message: string;
  counts?: { questions: number; exams: number };
} => {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      return { success: false, message: 'Tệp JSON không hợp lệ.' };
    }

    const currentQuestions = loadQuestionBank().data || [];
    const currentExams = getSavedExams() || [];

    // Tạo Safety Snapshot trước khi nhập
    createSafetySnapshot(currentQuestions, 'IMPORT_FULL_DATABASE');

    let incomingQuestions: ExerciseQuestion[] = [];
    let incomingExams: SavedExamDossier[] = [];
    let incomingMatrixFs: any = null;

    if (parsed.database && typeof parsed.database === 'object') {
      // Định dạng Full Backup
      if (Array.isArray(parsed.database.questions)) incomingQuestions = parsed.database.questions;
      if (Array.isArray(parsed.database.exams)) incomingExams = parsed.database.exams;
      if (parsed.database.matrixFileSystem) incomingMatrixFs = parsed.database.matrixFileSystem;
      if (Array.isArray(parsed.database.users) && mode === 'replace') {
        saveAllUsers(parsed.database.users);
      }
    } else if (Array.isArray(parsed.exams)) {
      // Định dạng Kho Đề Thi
      incomingExams = parsed.exams;
      if (Array.isArray(parsed.questions)) incomingQuestions = parsed.questions;
    } else if (Array.isArray(parsed.questions)) {
      // Định dạng Ngân hàng câu hỏi hoặc bài học lẻ
      const defaultGrade = parsed.info?.grade || '';
      const defaultLesson = parsed.info?.lesson || '';
      incomingQuestions = parsed.questions.map((q: any) => ({
        ...q,
        grade: q.grade || defaultGrade,
        lesson: q.lesson || defaultLesson
      }));
    } else {
      return {
        success: false,
        message: 'Tệp JSON không chứa dữ liệu Ngân hàng câu hỏi hoặc Ngân hàng đề thi hợp lệ.'
      };
    }

    // Xử lý lưu câu hỏi theo cơ chế Chống xung đột & Chống phình dữ liệu (Record-Level Upsert + ContentHash Deduplication)
    let finalQuestions = currentQuestions;
    let deduplicatedCount = 0;
    const currentUser = getCurrentUser();
    const userCanApprove = canApproveExam(currentUser);

    if (incomingQuestions.length > 0) {
      if (mode === 'replace' && userCanApprove) {
        finalQuestions = incomingQuestions.map(q => ({
          ...q,
          contentHash: q.contentHash || computeQuestionContentHash(q)
        }));
      } else {
        const existingById = new Map<string, ExerciseQuestion>();
        const existingByHash = new Map<string, string>(); // hash -> id

        currentQuestions.forEach(q => {
          const h = q.contentHash || computeQuestionContentHash(q);
          existingById.set(q.id, { ...q, contentHash: h });
          existingByHash.set(h, q.id);
        });

        incomingQuestions.forEach(q => {
          if (!q || !q.id || !q.content) return;
          const qHash = q.contentHash || computeQuestionContentHash(q);
          const existingSameId = existingById.get(q.id);
          const existingSameHashId = existingByHash.get(qHash);

          if (existingSameId) {
            // Bảo vệ câu hỏi thuộc Ngân hàng chuẩn dùng chung (shared): GV thường không được ghi đè trái phép
            const isProtectedShared = (existingSameId.bankScope || 'shared') === 'shared' && !userCanApprove;
            if (!isProtectedShared) {
              const incomingTime = q.updatedAt ? new Date(q.updatedAt).getTime() : Date.now();
              const existingTime = existingSameId.updatedAt ? new Date(existingSameId.updatedAt).getTime() : 0;
              if (incomingTime >= existingTime) {
                existingById.set(q.id, { ...existingSameId, ...q, contentHash: qHash });
                existingByHash.set(qHash, q.id);
              }
            }
          } else if (existingSameHashId) {
            // Đã tồn tại câu hỏi giống hệt nội dung -> Chống phình dữ liệu (không tạo bản ghi trùng)
            deduplicatedCount++;
            const target = existingById.get(existingSameHashId);
            if (target && target.bankScope !== 'shared' && q.bankScope === 'shared' && userCanApprove) {
              existingById.set(existingSameHashId, { ...target, bankScope: 'shared', approvedBy: q.approvedBy || currentUser.email });
            }
          } else {
            // Câu hỏi hoàn toàn mới: Nếu người nhập không có quyền duyệt thì mặc định vào 'personal' hoặc 'pending'
            const safeScope = userCanApprove
              ? (q.bankScope || 'shared')
              : (q.bankScope === 'pending' ? 'pending' : 'personal');
            existingById.set(q.id, {
              ...q,
              bankScope: safeScope,
              ownerEmail: q.ownerEmail || currentUser.email,
              ownerName: q.ownerName || currentUser.name,
              contentHash: qHash,
              updatedAt: q.updatedAt || new Date().toISOString()
            });
            existingByHash.set(qHash, q.id);
          }
        });

        finalQuestions = Array.from(existingById.values());
      }
      saveQuestionBank(finalQuestions, { force: true });
    }

    // Xử lý lưu đề thi
    let finalExams = currentExams;
    if (incomingExams.length > 0) {
      if (mode === 'replace') {
        finalExams = incomingExams;
      } else {
        const examMap = new Map<string, SavedExamDossier>();
        currentExams.forEach(e => examMap.set(e.id, e));
        incomingExams.forEach(e => {
          if (e && e.id && e.title) {
            examMap.set(e.id, e);
          }
        });
        finalExams = Array.from(examMap.values());
      }
      saveAllExams(finalExams);
    }

    // Xử lý lưu Ma trận nếu có
    if (incomingMatrixFs && typeof window !== 'undefined') {
      localStorage.setItem('matrixFileSystem', JSON.stringify(incomingMatrixFs));
      window.dispatchEvent(new Event('matrix_filesystem_updated'));
    }

    return {
      success: true,
      message: `Đã nạp thành công! Ngân hàng hiện có ${finalQuestions.length} câu hỏi và ${finalExams.length} đề thi.`,
      counts: {
        questions: finalQuestions.length,
        exams: finalExams.length
      }
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Lỗi đọc tệp sao lưu JSON: ' + (err?.message || String(err))
    };
  }
};
