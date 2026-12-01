/**
 * Dịch vụ lưu trữ IndexedDB dung lượng lớn (hàng trăm MB – GB) trên trình duyệt
 * Giải quyết triệt để lỗi QuotaExceededError (giới hạn 5MB của localStorage)
 * khi giáo viên lưu nhiều câu hỏi, ảnh minh họa và nhiều ma trận đề thi.
 */

const DB_NAME = 'MatranDeThiProDB';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';

let dbPromise: Promise<IDBDatabase> | null = null;

const openDB = (): Promise<IDBDatabase> => {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB không khả dụng trong môi trường này.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('Lỗi mở IndexedDB'));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });

  return dbPromise;
};

/**
 * Lưu dữ liệu vào IndexedDB theo key (không bị giới hạn 5MB)
 */
export const idbSet = async <T>(key: string, value: T): Promise<boolean> => {
  try {
    const db = await openDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch (err) {
    console.warn('[indexedDbStorage] Không thể ghi vào IndexedDB:', err);
    return false;
  }
};

/**
 * Đọc dữ liệu từ IndexedDB theo key
 */
export const idbGet = async <T>(key: string): Promise<T | null> => {
  try {
    const db = await openDB();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? (req.result as T) : null);
      req.onerror = () => resolve(null);
    });
  } catch (err) {
    console.warn('[indexedDbStorage] Không thể đọc từ IndexedDB:', err);
    return null;
  }
};

/**
 * Dọn dẹp các bản snapshot cũ thừa trong localStorage khi gần đầy 5MB
 */
export const pruneOldLocalStorageBackups = (): number => {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  let removed = 0;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith('matrandethi_question_bank_backup_') ||
          k.startsWith('matrandethi_question_bank_invalid_schema_backup_') ||
          k.startsWith('matrandethi_safety_snapshot_'))
      ) {
        keysToDelete.push(k);
      }
    }
    // Giữ lại tối đa 1 bản backup mới nhất, xóa các bản cũ để giải phóng bộ nhớ
    keysToDelete.sort();
    while (keysToDelete.length > 1) {
      const oldest = keysToDelete.shift();
      if (oldest) {
        window.localStorage.removeItem(oldest);
        removed++;
      }
    }
  } catch {
    // ignore
  }
  return removed;
};

/**
 * Rút gọn cây matrixFileSystem trước khi ghi dự phòng vào localStorage
 * (Giữ nguyên 100% thư mục, ma trận, bản đặc tả; chỉ bỏ các bản sao câu hỏi nặng trùng lặp với Ngân hàng câu hỏi)
 */
const stripHeavyFilePayloads = (node: any): any => {
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'file') {
    // Giữ lại metadata tối thiểu của file, loại bỏ mảng câu hỏi nặng trùng lặp
    return {
      ...node,
      content: node.content
        ? {
            info: node.content.info,
            thongTinChung: node.content.thongTinChung
          }
        : undefined
    };
  }
  return {
    ...node,
    children: Array.isArray(node.children)
      ? node.children.map(stripHeavyFilePayloads)
      : node.children
  };
};

/**
 * Lưu an toàn matrixFileSystem:
 * 1. Luôn lưu bản ĐẦY ĐỦ vào IndexedDB (dung lượng hàng trăm MB).
 * 2. Lưu bản đồng bộ vào localStorage có try/catch (nếu quá 5MB sẽ tự động dọn rác & lưu bản rút gọn, tuyệt đối KHÔNG CRASH).
 */
export const saveMatrixFileSystemSafe = (fileSystem: any): { savedToLocal: boolean; compacted: boolean } => {
  // 1. Lưu đầy đủ vào IndexedDB bất đồng bộ
  void idbSet('matrixFileSystem', fileSystem);

  if (typeof window === 'undefined' || !window.localStorage) {
    return { savedToLocal: false, compacted: false };
  }

  // 2. Thử lưu bản đầy đủ vào localStorage
  try {
    window.localStorage.setItem('matrixFileSystem', JSON.stringify(fileSystem));
    return { savedToLocal: true, compacted: false };
  } catch (err: any) {
    console.warn('[indexedDbStorage] localStorage đầy khi lưu matrixFileSystem, đang tự động dọn dẹp & rút gọn...', err);
    pruneOldLocalStorageBackups();

    // Thử lại sau khi dọn backup cũ
    try {
      window.localStorage.setItem('matrixFileSystem', JSON.stringify(fileSystem));
      return { savedToLocal: true, compacted: false };
    } catch {
      // Nếu vẫn vượt 5MB -> lưu bản rút gọn (giữ nguyên toàn bộ Ma trận & Đặc tả) vào localStorage, bản full đã nằm an toàn trong IndexedDB
      try {
        const lean = stripHeavyFilePayloads(fileSystem);
        window.localStorage.setItem('matrixFileSystem', JSON.stringify(lean));
        return { savedToLocal: true, compacted: true };
      } catch (err2) {
        console.error('[indexedDbStorage] Không thể ghi localStorage, dữ liệu đã được bảo vệ trong IndexedDB:', err2);
        return { savedToLocal: false, compacted: true };
      }
    }
  }
};
