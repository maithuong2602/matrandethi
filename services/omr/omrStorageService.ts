import type { OmrExam } from './omrV32';
import { getCurrentUser } from '../authService';
import { getDatabaseConfig } from '../database/dbService';
import {
  computeExamIntegrityHash,
  computeSheetIntegrityHash,
  sha256Bytes,
} from './omrComplianceBrowser';
import { readOmrEvidenceBytes } from './omrEvidenceService';

export interface OmrRosterStudent {
  systemId: string;
  sbd8: string;
  studentCode: string;
  name: string;
  groupName?: string;
}

export interface OmrRoster {
  id: string;
  ownerEmail: string;
  className: string;
  classCode?: string;
  students: OmrRosterStudent[];
  updatedAt: number;
}

const LOCAL_EXAMS_PREFIX = 'exammaster_omr_exams_v1_';
const LOCAL_ROSTERS_PREFIX = 'exammaster_omr_rosters_v1_';

function getOwnerEmail(): string {
  const user = getCurrentUser();
  return (user?.email || user?.name || 'local_teacher@exammaster.local').trim().toLowerCase();
}

function getLocalExamsKey(): string {
  return `${LOCAL_EXAMS_PREFIX}${getOwnerEmail()}`;
}

function getLocalRostersKey(): string {
  return `${LOCAL_ROSTERS_PREFIX}${getOwnerEmail()}`;
}

/**
 * Tước bỏ toàn bộ previewDataUrl base64 khỏi JSON trước khi lưu LocalStorage/Supabase JSONB
 */
export function stripBase64FromOmrExam(exam: OmrExam): OmrExam {
  return {
    ...exam,
    sheets: (exam.sheets || []).map((sh) => {
      const cleaned = { ...sh } as Record<string, any>;
      if (typeof cleaned.previewDataUrl === 'string' && cleaned.previewDataUrl.startsWith('data:')) {
        delete cleaned.previewDataUrl;
      }
      if (cleaned.originalDataUrl) {
        delete cleaned.originalDataUrl;
      }
      return cleaned as typeof sh;
    }),
  };
}

function getSupabaseHeaders(): { baseUrl: string; headers: Record<string, string> } | null {
  const cfg = getDatabaseConfig();
  if (cfg.provider !== 'supabase' || !cfg.endpointUrl || !cfg.apiKey) return null;
  return {
    baseUrl: cfg.endpointUrl.replace(/\/+$/, ''),
    headers: {
      apikey: cfg.apiKey,
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
  };
}

function loadLocalExams(): OmrExam[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLocalExamsKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalExams(exams: OmrExam[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getLocalExamsKey(), JSON.stringify(exams.map(stripBase64FromOmrExam)));
  } catch (err) {
    console.warn('[omrStorageService] Không thể lưu localStorage omr_exams:', err);
  }
}

export async function listOmrExams(): Promise<OmrExam[]> {
  const local = loadLocalExams();
  const sb = getSupabaseHeaders();
  if (!sb) {
    return local.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  try {
    const owner = encodeURIComponent(getOwnerEmail());
    const res = await fetch(
      `${sb.baseUrl}/rest/v1/omr_exams?owner_email=eq.${owner}&order=updated_at.desc`,
      { method: 'GET', headers: sb.headers }
    );
    if (!res.ok) {
      return local.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    const rows = (await res.json()) as Array<{ payload?: OmrExam }>;
    const remoteExams = rows.map((r) => r.payload).filter((p): p is OmrExam => Boolean(p && p.id));
    // Hợp nhất ưu tiên bản có updatedAt mới hơn
    const mergedMap = new Map<string, OmrExam>();
    for (const ex of local) mergedMap.set(ex.id, ex);
    for (const ex of remoteExams) {
      const prev = mergedMap.get(ex.id);
      if (!prev || (ex.updatedAt || 0) >= (prev.updatedAt || 0)) {
        mergedMap.set(ex.id, ex);
      }
    }
    const merged = Array.from(mergedMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    saveLocalExams(merged);
    return merged;
  } catch {
    return local.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
}

export async function saveOmrExam(exam: OmrExam): Promise<OmrExam> {
  const existingList = loadLocalExams();
  const existing = existingList.find((e) => e.id === exam.id);
  if (existing?.isLocked) {
    throw new Error('Đợt chấm đã Chốt & Khóa (Read-only), không thể chỉnh sửa.');
  }

  const now = Date.now();
  const user = getCurrentUser();
  const sanitized = stripBase64FromOmrExam({
    ...exam,
    teacherId: exam.teacherId || getOwnerEmail(),
    teacherName: exam.teacherName || user?.name || getOwnerEmail(),
    updatedAt: now,
  });

  const nextList = [sanitized, ...existingList.filter((e) => e.id !== sanitized.id)];
  saveLocalExams(nextList);

  const sb = getSupabaseHeaders();
  if (sb) {
    try {
      await fetch(`${sb.baseUrl}/rest/v1/omr_exams`, {
        method: 'POST',
        headers: sb.headers,
        body: JSON.stringify({
          id: sanitized.id,
          owner_email: getOwnerEmail(),
          title: sanitized.title,
          subject: sanitized.subject || 'Tin học',
          exam_date: sanitized.examDate || null,
          is_locked: Boolean(sanitized.isLocked),
          locked_at: sanitized.lockedAt ? new Date(sanitized.lockedAt).toISOString() : null,
          locked_by: sanitized.lockedBy || null,
          exam_integrity_hash: sanitized.examIntegrityHash || null,
          payload: sanitized,
          updated_at: new Date(now).toISOString(),
        }),
      });
    } catch (err) {
      console.warn('[omrStorageService] Đồng bộ Supabase omr_exams thất bại (đã lưu local):', err);
    }
  }

  return sanitized;
}

export async function deleteOmrExam(examId: string): Promise<void> {
  const existingList = loadLocalExams();
  const existing = existingList.find((e) => e.id === examId);
  if (existing?.isLocked) {
    throw new Error('Đợt chấm đã Chốt & Khóa (Read-only), không thể xóa.');
  }
  saveLocalExams(existingList.filter((e) => e.id !== examId));

  const sb = getSupabaseHeaders();
  if (sb) {
    try {
      const owner = encodeURIComponent(getOwnerEmail());
      const id = encodeURIComponent(examId);
      await fetch(`${sb.baseUrl}/rest/v1/omr_exams?id=eq.${id}&owner_email=eq.${owner}`, {
        method: 'DELETE',
        headers: sb.headers,
      });
    } catch {
      // ignore network error
    }
  }
}

/**
 * Chốt & Khóa đợt chấm (Read-only) + Sinh SHA-256 toàn vẹn từng bài làm & toàn đợt chấm
 */
export async function lockOmrExam(exam: OmrExam): Promise<OmrExam> {
  if (exam.isLocked) return exam;
  const user = getCurrentUser();
  const lockedAt = Date.now();
  const lockedBy = user?.email || user?.name || getOwnerEmail();

  const hashedSheets = await Promise.all(
    (exam.sheets || []).map(async (sh) => {
      let origSha = sh.originalImageSha256;
      if (!origSha) {
        const origBytes = await readOmrEvidenceBytes(exam.id, sh.id, 'orig');
        if (origBytes && origBytes.length > 0) {
          origSha = await sha256Bytes(origBytes);
        }
      }
      const integrityHash = await computeSheetIntegrityHash(sh, origSha);
      return {
        ...sh,
        originalImageSha256: origSha,
        integrityHash,
      };
    })
  );

  const preLocked: OmrExam = stripBase64FromOmrExam({
    ...exam,
    sheets: hashedSheets,
    isLocked: true,
    lockedAt,
    lockedBy,
    updatedAt: lockedAt,
  });

  const examIntegrityHash = await computeExamIntegrityHash(preLocked, lockedAt);
  const lockedExam: OmrExam = {
    ...preLocked,
    examIntegrityHash,
  };

  // Lưu bản khóa trực tiếp (vì existing chưa khóa)
  const existingList = loadLocalExams();
  saveLocalExams([lockedExam, ...existingList.filter((e) => e.id !== lockedExam.id)]);

  const sb = getSupabaseHeaders();
  if (sb) {
    try {
      await fetch(`${sb.baseUrl}/rest/v1/omr_exams`, {
        method: 'POST',
        headers: sb.headers,
        body: JSON.stringify({
          id: lockedExam.id,
          owner_email: getOwnerEmail(),
          title: lockedExam.title,
          subject: lockedExam.subject || 'Tin học',
          exam_date: lockedExam.examDate || null,
          is_locked: true,
          locked_at: new Date(lockedAt).toISOString(),
          locked_by: lockedBy,
          exam_integrity_hash: examIntegrityHash,
          payload: lockedExam,
          updated_at: new Date(lockedAt).toISOString(),
        }),
      });
    } catch (err) {
      console.warn('[omrStorageService] Không thể đồng bộ khóa lên Supabase:', err);
    }
  }

  return lockedExam;
}

// ============================================================================
// CRUD DANH SÁCH LỚP (OMR ROSTERS) PHỤC VỤ KHỚP SBD & CHIA ĐỀ THEO NHÓM
// ============================================================================

function loadLocalRosters(): OmrRoster[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLocalRostersKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRosters(rosters: OmrRoster[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getLocalRostersKey(), JSON.stringify(rosters));
  } catch (err) {
    console.warn('[omrStorageService] Không thể lưu localStorage omr_rosters:', err);
  }
}

export async function listOmrRosters(): Promise<OmrRoster[]> {
  const local = loadLocalRosters();
  const sb = getSupabaseHeaders();
  if (!sb) return local.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  try {
    const owner = encodeURIComponent(getOwnerEmail());
    const res = await fetch(
      `${sb.baseUrl}/rest/v1/omr_rosters?owner_email=eq.${owner}&order=updated_at.desc`,
      { method: 'GET', headers: sb.headers }
    );
    if (!res.ok) return local;
    const rows = (await res.json()) as Array<{
      id: string;
      owner_email: string;
      class_name: string;
      class_code?: string;
      students: OmrRosterStudent[];
      updated_at: string;
    }>;
    const remote: OmrRoster[] = rows.map((r) => ({
      id: r.id,
      ownerEmail: r.owner_email,
      className: r.class_name,
      classCode: r.class_code,
      students: Array.isArray(r.students) ? r.students : [],
      updatedAt: r.updated_at ? new Date(r.updated_at).getTime() : Date.now(),
    }));
    const map = new Map<string, OmrRoster>();
    for (const r of local) map.set(r.id, r);
    for (const r of remote) {
      const prev = map.get(r.id);
      if (!prev || r.updatedAt >= prev.updatedAt) map.set(r.id, r);
    }
    const merged = Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    saveLocalRosters(merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveOmrRoster(roster: Omit<OmrRoster, 'ownerEmail' | 'updatedAt'>): Promise<OmrRoster> {
  const now = Date.now();
  const full: OmrRoster = {
    ...roster,
    ownerEmail: getOwnerEmail(),
    updatedAt: now,
  };
  const existing = loadLocalRosters();
  saveLocalRosters([full, ...existing.filter((r) => r.id !== full.id)]);

  const sb = getSupabaseHeaders();
  if (sb) {
    try {
      await fetch(`${sb.baseUrl}/rest/v1/omr_rosters`, {
        method: 'POST',
        headers: sb.headers,
        body: JSON.stringify({
          id: full.id,
          owner_email: full.ownerEmail,
          class_name: full.className,
          class_code: full.classCode || null,
          students: full.students,
          updated_at: new Date(now).toISOString(),
        }),
      });
    } catch {
      // ignore offline
    }
  }
  return full;
}

export async function deleteOmrRoster(rosterId: string): Promise<void> {
  const existing = loadLocalRosters();
  saveLocalRosters(existing.filter((r) => r.id !== rosterId));
  const sb = getSupabaseHeaders();
  if (sb) {
    try {
      const owner = encodeURIComponent(getOwnerEmail());
      const id = encodeURIComponent(rosterId);
      await fetch(`${sb.baseUrl}/rest/v1/omr_rosters?id=eq.${id}&owner_email=eq.${owner}`, {
        method: 'DELETE',
        headers: sb.headers,
      });
    } catch {
      // ignore
    }
  }
}
