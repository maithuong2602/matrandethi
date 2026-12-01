-- ============================================================================
-- SUPABASE SQL SCHEMA CHO EXAMMASTER PRO (MULTI-TENANT ISOLATION)
-- Hướng dẫn: Vào Supabase Dashboard -> SQL Editor -> New query -> Dán & Run
-- ============================================================================

-- 1. Bảng Tài khoản Giáo viên / Quản trị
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

-- 2. Bảng Ngân hàng Câu hỏi (Cô lập theo owner_email, hỗ trợ chia sẻ is_shared)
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
CREATE INDEX IF NOT EXISTS idx_questions_shared ON public.questions (is_shared) WHERE is_shared = TRUE;

-- 3. Bảng Cây Ma trận & Bản đặc tả (Mỗi giáo viên sở hữu cây thư mục riêng)
CREATE TABLE IF NOT EXISTS public.matrices (
  owner_email TEXT PRIMARY KEY,
  file_system JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Bảng Đề thi & Hồ sơ Khảo thí (Cô lập theo owner_email)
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

-- Bật quyền truy cập qua Supabase REST API (Anon Key)
ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.matrices DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams DISABLE ROW LEVEL SECURITY;
