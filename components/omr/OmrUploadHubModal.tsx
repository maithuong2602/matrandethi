import React, { useMemo, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Sparkles,
  Download,
  Copy,
  Check,
  X,
  FileText,
  ArrowRight,
} from 'lucide-react';
import {
  buildUniversalAiExamPrompt,
  downloadOmrExamTemplateCsv,
  downloadOmrExamTemplateXlsx,
  parseOmrExamFromCsvText,
} from '../../services/omr/omrTemplateAndPromptService';
import type { ParsedExamResult } from '../../services/omr/omrExamParser';

interface OmrUploadHubModalProps {
  open: boolean;
  parsing: boolean;
  defaultSubject?: string;
  defaultExamCode?: string;
  onClose: () => void;
  onPickFile: () => void;
  onImportParsedResult: (parsed: ParsedExamResult) => void;
}

const COMMON_SUBJECTS = [
  'Tin học',
  'Toán',
  'Khoa học tự nhiên',
  'Tiếng Anh',
  'Lịch sử và Địa lí',
  'Ngữ văn',
  'Giáo dục công dân',
  'Công nghệ',
];

export const OmrUploadHubModal: React.FC<OmrUploadHubModalProps> = ({
  open,
  parsing,
  defaultSubject = 'Tin học',
  defaultExamCode = '0801',
  onClose,
  onPickFile,
  onImportParsedResult,
}) => {
  const [subTab, setSubTab] = useState<'UPLOAD' | 'TEMPLATE' | 'AI_PROMPT'>('UPLOAD');
  const [subject, setSubject] = useState<string>(defaultSubject || 'Tin học');
  const [grade, setGrade] = useState<string>('8');
  const [examCode, setExamCode] = useState<string>(defaultExamCode || '0801');
  const [includeShortAnswer, setIncludeShortAnswer] = useState<boolean>(true);
  const [includeEssay, setIncludeEssay] = useState<boolean>(true);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [aiCsvInput, setAiCsvInput] = useState<string>('');
  const [aiParseError, setAiParseError] = useState<string>('');

  const generatedPrompt = useMemo(
    () =>
      buildUniversalAiExamPrompt({
        subject,
        grade,
        examCode,
        includeShortAnswer,
        includeEssay,
      }),
    [subject, grade, examCode, includeShortAnswer, includeEssay]
  );

  if (!open) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = generatedPrompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    }
  };

  const handleImportFromAiCsv = () => {
    setAiParseError('');
    if (!aiCsvInput.trim()) {
      setAiParseError('Vui lòng dán khối CSV do AI trả về vào ô phía trên.');
      return;
    }
    try {
      const parsed = parseOmrExamFromCsvText(aiCsvInput, examCode || defaultExamCode);
      const totalFound =
        (parsed.stats.part1QuestionsFound || 0) +
        (parsed.stats.part2QuestionsFound || 0) +
        (parsed.stats.part3ShortAnswerFound || 0) +
        (parsed.paper.essayPrompt ? 1 : 0);
      if (totalFound === 0) {
        setAiParseError(
          'Chưa nhận diện được câu hỏi nào. Hãy kiểm tra dòng đầu tiên phải là tiêu đề cột chuẩn (Phan,So_Cau,Noi_Dung_Cau_Hoi,...).'
        );
        return;
      }
      onImportParsedResult(parsed);
      setAiCsvInput('');
      onClose();
    } catch (e: any) {
      setAiParseError('Lỗi đọc CSV từ AI: ' + (e?.message || 'Định dạng không hợp lệ'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-600" />
              <span>Upload Đề &amp; Công cụ Chuẩn hóa Đa môn</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hỗ trợ đủ 4 dạng: Nhiều lựa chọn (P1), Đúng–Sai (P2), Điền khuyết / Trả lời ngắn (P3), Tự luận (TL).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Sub-Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setSubTab('UPLOAD')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'UPLOAD'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>1. Tải tệp đề lên</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('TEMPLATE')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'TEMPLATE'
                ? 'border-indigo-600 text-indigo-700 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>2. Tải file Excel / CSV mẫu</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('AI_PROMPT')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'AI_PROMPT'
                ? 'border-violet-600 text-violet-700 dark:text-violet-400'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>3. Sinh Prompt cho mọi AI</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {subTab === 'UPLOAD' && (
            <div className="space-y-4">
              <div className="p-6 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Chọn tệp đề kiểm tra từ máy tính
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Chấp nhận: <strong>Excel (.xlsx, .xls)</strong>, <strong>CSV (.csv)</strong>,{' '}
                    <strong>Word (.docx)</strong> hoặc <strong>Văn bản (.txt)</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => {
                      onClose();
                      onPickFile();
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{parsing ? 'Đang phân tích...' : 'Chọn tệp từ máy tính'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('TEMPLATE')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                    <span>Xem &amp; tải file mẫu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('AI_PROMPT')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Dùng AI chuyển đổi đề</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 mb-1">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Excel / CSV chuẩn (Khuyên dùng)
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Nhận diện chính xác <strong>100%</strong> cả 4 phần (P1 Nhiều lựa chọn, P2 Đúng–Sai, P3 Điền khuyết, TL Tự luận) cho mọi môn học, không lo lỗi định dạng Word.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 mb-1">
                    <FileText className="w-4 h-4 text-indigo-600" /> Word (.docx) / Text (.txt)
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Tự tách câu dẫn, phương án A/B/C/D, mệnh đề a/b/c/d, câu điền khuyết và bảng Hướng dẫn chấm ngay trên trình duyệt.
                  </p>
                </div>
              </div>
            </div>
          )}

          {subTab === 'TEMPLATE' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-indigo-950 dark:text-indigo-200">
                  <div className="font-black text-sm">Tải tệp mẫu chuẩn 11 cột (Kèm Sheet Hướng dẫn)</div>
                  <p className="mt-0.5 text-indigo-800 dark:text-indigo-300">
                    Điền câu hỏi vào Sheet <code>De_Thi_Mau</code> rồi quay lại Tab 1 tải lên — hệ thống đọc chuẩn tuyệt đối.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadOmrExamTemplateXlsx(subject)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải Excel mẫu (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadOmrExamTemplateCsv(subject)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải CSV mẫu (.csv)</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-700">Mã cột Phan</th>
                      <th className="px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-700">Dạng câu hỏi</th>
                      <th className="px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-700">Quy ước cột Dap_An_Dung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                    <tr>
                      <td className="px-3 py-2 font-mono font-bold text-indigo-700">P1</td>
                      <td className="px-3 py-2">Trắc nghiệm 1 đáp án (Câu 1..12)</td>
                      <td className="px-3 py-2">1 chữ cái: <code>A</code>, <code>B</code>, <code>C</code> hoặc <code>D</code></td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono font-bold text-emerald-700">P2</td>
                      <td className="px-3 py-2">Trắc nghiệm Đúng – Sai (4 ý a,b,c,d)</td>
                      <td className="px-3 py-2">4 chữ cái nối dấu gạch ngang: <code>D-S-D-S</code> hoặc <code>Đ-S-Đ-S</code></td>
                    </tr>
                    <tr className="bg-amber-50/50 dark:bg-amber-950/20">
                      <td className="px-3 py-2 font-mono font-bold text-amber-700">P3</td>
                      <td className="px-3 py-2 font-semibold">Điền khuyết / Trả lời ngắn (Đa môn)</td>
                      <td className="px-3 py-2">Đáp án ngắn gọn; nhiều đáp án đúng cách nhau bằng <code>;</code> (VD: <code>12,5; 12.5</code>)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono font-bold text-slate-700">TL</td>
                      <td className="px-3 py-2">Tự luận</td>
                      <td className="px-3 py-2">Tóm tắt Hướng dẫn chấm + nhập điểm vào cột <code>Diem</code></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'AI_PROMPT' && (
            <div className="space-y-4">
              {/* Cấu hình nhanh Prompt */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Môn học
                  </label>
                  <input
                    list="omr-common-subjects"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    placeholder="VD: Toán, Tin học, Tiếng Anh..."
                  />
                  <datalist id="omr-common-subjects">
                    {COMMON_SUBJECTS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Khối lớp
                  </label>
                  <select
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {['6', '7', '8', '9', '10', '11', '12'].map((g) => (
                      <option key={g} value={g}>
                        Khối {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Mã đề gốc (4 số)
                  </label>
                  <input
                    type="text"
                    value={examCode}
                    onChange={(e) => setExamCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold"
                    placeholder="0801"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeShortAnswer}
                    onChange={(e) => setIncludeShortAnswer(e.target.checked)}
                    className="w-4 h-4 rounded accent-violet-600"
                  />
                  <span>Có dạng Điền khuyết / Trả lời ngắn (P3)</span>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeEssay}
                    onChange={(e) => setIncludeEssay(e.target.checked)}
                    className="w-4 h-4 rounded accent-violet-600"
                  />
                  <span>Có Tự luận (TL)</span>
                </label>
              </div>

              {/* Bước 1: Copy Prompt */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-violet-700 dark:text-violet-300">
                    Bước 1: Copy Prompt này dán vào bất kỳ AI nào (ChatGPT, Gemini, Claude, Copilot...) kèm đề gốc
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPrompt ? 'Đã copy Prompt!' : 'Copy Prompt AI'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={6}
                  value={generatedPrompt}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-[11px] font-mono leading-relaxed text-slate-700 dark:text-slate-300"
                />
              </div>

              {/* Bước 2: Dán kết quả CSV từ AI */}
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="block text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                  Bước 2: Dán khối CSV mà AI vừa xuất ra vào đây để nạp trực tiếp vào hệ thống
                </label>
                <textarea
                  rows={5}
                  value={aiCsvInput}
                  onChange={(e) => {
                    setAiCsvInput(e.target.value);
                    setAiParseError('');
                  }}
                  placeholder="Dán nguyên văn khối CSV do ChatGPT / Gemini / Claude trả về (có thể giữ nguyên dấu ```csv ... ```)..."
                  className="w-full p-3 rounded-xl bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-800 text-xs font-mono leading-relaxed"
                />
                {aiParseError && (
                  <p className="text-xs text-rose-600 font-semibold">{aiParseError}</p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleImportFromAiCsv}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <span>Nạp đề từ kết quả AI ngay</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OmrUploadHubModal;
