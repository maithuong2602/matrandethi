import { getCurrentUser } from '../authService';
import { getDatabaseConfig } from '../database/dbService';
import { idbGet, idbSet } from '../storage/indexedDbStorage';
import { sanitizeArchiveSegment, sha256Bytes } from './omrComplianceBrowser';

const BUCKET_NAME = 'omr-evidence';

function getOwnerSegment(): string {
  const user = getCurrentUser();
  const raw = (user?.email || user?.name || 'local_teacher').trim().toLowerCase();
  return sanitizeArchiveSegment(raw, 'local_teacher');
}

function makeIdbKey(examId: string, sheetId: string, kind: 'orig' | 'graded'): string {
  return `omr_evidence:${getOwnerSegment()}:${examId}:${sheetId}:${kind}`;
}

function makeStoragePath(examId: string, sheetId: string, kind: 'orig' | 'graded'): string {
  return `${getOwnerSegment()}/${sanitizeArchiveSegment(examId, 'exam')}/${sanitizeArchiveSegment(sheetId, 'sheet')}_${kind}.jpg`;
}

export function dataUrlToJpegBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function bytesToDataUrl(bytes: Uint8Array, mime = 'image/jpeg'): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function uploadToSupabaseStorage(
  storagePath: string,
  bytes: Uint8Array,
  upsert: boolean
): Promise<boolean> {
  const cfg = getDatabaseConfig();
  if (cfg.provider !== 'supabase' || !cfg.endpointUrl || !cfg.apiKey) return false;
  try {
    const baseUrl = cfg.endpointUrl.replace(/\/+$/, '');
    const url = `${baseUrl}/storage/v1/object/${BUCKET_NAME}/${storagePath}`;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: cfg.apiKey,
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'image/jpeg',
        'x-upsert': upsert ? 'true' : 'false',
      },
      body: new Blob([copy.buffer], { type: 'image/jpeg' }),
    });
    return res.ok;
  } catch (err) {
    console.warn('[omrEvidenceService] Không thể upload lên Supabase Storage (fallback IndexedDB):', err);
    return false;
  }
}

async function downloadFromSupabaseStorage(storagePath: string): Promise<Uint8Array | null> {
  const cfg = getDatabaseConfig();
  if (cfg.provider !== 'supabase' || !cfg.endpointUrl || !cfg.apiKey) return null;
  try {
    const baseUrl = cfg.endpointUrl.replace(/\/+$/, '');
    const url = `${baseUrl}/storage/v1/object/${BUCKET_NAME}/${storagePath}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: cfg.apiKey,
        Authorization: `Bearer ${cfg.apiKey}`,
      },
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

/**
 * Lưu 2 ảnh đối chứng (_orig.jpg bất biến, _graded.jpg cập nhật khi chưa khóa)
 * - Tính SHA-256 ảnh gốc bằng Web Crypto API
 * - Lưu IndexedDB (hoạt động offline 100%) + đồng bộ Supabase Storage nếu có cấu hình
 */
export async function saveOmrEvidencePair(params: {
  examId: string;
  sheetId: string;
  originalDataUrl?: string | null;
  gradedDataUrl?: string | null;
  isExamLocked?: boolean;
}): Promise<{
  originalImageSha256?: string;
  originalSaved: boolean;
  gradedSaved: boolean;
}> {
  const { examId, sheetId, originalDataUrl, gradedDataUrl, isExamLocked } = params;
  if (isExamLocked) {
    throw new Error('Đợt chấm đã Chốt & Khóa (Read-only), không thể ghi đè ảnh đối chứng.');
  }

  let originalImageSha256: string | undefined;
  let originalSaved = false;
  let gradedSaved = false;

  if (originalDataUrl && originalDataUrl.startsWith('data:image/')) {
    const origKey = makeIdbKey(examId, sheetId, 'orig');
    const existingOrig = await idbGet<Uint8Array>(origKey);
    if (existingOrig && existingOrig.length > 0) {
      // Khóa bất biến ảnh phiếu gốc: không bao giờ ghi đè nếu đã tồn tại
      originalImageSha256 = await sha256Bytes(existingOrig);
      originalSaved = true;
    } else {
      const origBytes = dataUrlToJpegBytes(originalDataUrl);
      originalImageSha256 = await sha256Bytes(origBytes);
      await idbSet(origKey, origBytes);
      originalSaved = true;
      // Upload lên Supabase Storage với upsert: false (chặn ghi đè ảnh gốc)
      await uploadToSupabaseStorage(makeStoragePath(examId, sheetId, 'orig'), origBytes, false);
    }
  }

  if (gradedDataUrl && gradedDataUrl.startsWith('data:image/')) {
    const gradedKey = makeIdbKey(examId, sheetId, 'graded');
    const gradedBytes = dataUrlToJpegBytes(gradedDataUrl);
    await idbSet(gradedKey, gradedBytes);
    gradedSaved = true;
    // Cho phép cập nhật ảnh đã chấm khi chưa khóa
    await uploadToSupabaseStorage(makeStoragePath(examId, sheetId, 'graded'), gradedBytes, true);
  }

  return { originalImageSha256, originalSaved, gradedSaved };
}

/**
 * Đọc bytes ảnh đối chứng (ưu tiên IndexedDB nhanh, fallback tải từ Supabase Storage)
 */
export async function readOmrEvidenceBytes(
  examId: string,
  sheetId: string,
  kind: 'orig' | 'graded'
): Promise<Uint8Array | null> {
  const key = makeIdbKey(examId, sheetId, kind);
  const localBytes = await idbGet<Uint8Array>(key);
  if (localBytes && localBytes.length > 0) {
    return localBytes;
  }
  const remoteBytes = await downloadFromSupabaseStorage(makeStoragePath(examId, sheetId, kind));
  if (remoteBytes && remoteBytes.length > 0) {
    await idbSet(key, remoteBytes);
    return remoteBytes;
  }
  return null;
}

/**
 * Đọc ảnh đối chứng dưới dạng Data URL để hiển thị trên trình duyệt
 */
export async function readOmrEvidenceDataUrl(
  examId: string,
  sheetId: string,
  kind: 'orig' | 'graded'
): Promise<string | null> {
  const bytes = await readOmrEvidenceBytes(examId, sheetId, kind);
  if (!bytes || bytes.length === 0) return null;
  return bytesToDataUrl(bytes, 'image/jpeg');
}
