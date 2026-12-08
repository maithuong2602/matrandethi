import React from 'react';
import { ShieldCheck } from 'lucide-react';
import type { OmrExam } from '../../services/omr/omrV32';

interface OmrLockConfirmModalProps {
  open: boolean;
  exam: OmrExam | null;
  locking: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const OmrLockConfirmModal: React.FC<OmrLockConfirmModalProps> = ({
  open,
  exam,
  locking,
  onCancel,
  onConfirm,
}) => {
  if (!open || !exam) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-800 shadow-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              Xác nhận Chốt &amp; Khóa đợt chấm OMR?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Đợt chấm: <strong>{exam.title}</strong> ({exam.sheets.length} phiếu bài làm)
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 space-y-1.5 leading-relaxed">
          <div className="font-black">Lưu ý quan trọng (Thông tư 89/2026 &amp; CV 8709):</div>
          <div>• Sau khi chốt khóa, toàn bộ đợt chấm sẽ chuyển sang chế độ <strong>Chỉ đọc (Read-only)</strong>.</div>
          <div>• <strong>Không thể</strong> quét thêm phiếu, quét lại, xóa phiếu, sửa đáp án hay sửa điểm được nữa.</div>
          <div>• Hệ thống sẽ tự sinh <strong>mã băm xác thực SHA-256</strong> cho từng bài làm và toàn bộ đợt chấm để phục vụ thanh tra/phúc khảo.</div>
          <div>• Cô vẫn có thể bấm <strong>Trả bài</strong> cho học sinh và <strong>Xuất gói hậu kiểm (ZIP)</strong> bất kỳ lúc nào.</div>
        </div>

        <div className="flex justify-end gap-2 flex-wrap">
          <button
            type="button"
            disabled={locking}
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            Hủy, kiểm tra lại
          </button>
          <button
            type="button"
            disabled={locking}
            onClick={onConfirm}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{locking ? 'Đang tạo SHA-256 & Khóa...' : 'Xác nhận Chốt & Khóa ngay'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default OmrLockConfirmModal;
