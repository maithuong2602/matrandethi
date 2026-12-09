import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileJson,
  Upload,
  Sparkles,
  BookOpen,
  Copy,
  Check,
  Download,
  X,
  CheckSquare,
  Square,
  Trash2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import {
  buildMultiSubjectCurriculumJsonPrompt,
  deleteImportedCurriculumBook,
  downloadSampleCurriculumJson,
  listImportedCurriculumBooks,
  parseAndValidateCurriculumJson,
  saveImportedCurriculumBook,
  type CurriculumBookJson,
  type CurriculumParseSummary,
} from '../services/curriculumJsonService';

interface CurriculumJsonImportModalProps {
  open: boolean;
  onClose: () => void;
  onCreateMatrixFromBook: (params: {
    book: CurriculumBookJson;
    selectedLessonIds: string[];
    folderName: string;
    useShortAnswer: boolean;
  }) => void;
}

const SUBJECT_PRESETS = [
  'Tin học',
  'Toán',
  'Khoa học tự nhiên',
  'Tiếng Anh',
  'Ngữ văn',
  'Lịch sử và Địa lí',
  'Giáo dục công dân',
  'Công nghệ',
];

export const CurriculumJsonImportModal: React.FC<CurriculumJsonImportModalProps> = ({
  open,
  onClose,
  onCreateMatrixFromBook,
}) => {
  const [subTab, setSubTab] = useState<'IMPORT' | 'PROMPT' | 'LIBRARY'>('IMPORT');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import state
  const [rawJsonText, setRawJsonText] = useState<string>('');
  const [parseSummary, setParseSummary] = useState<CurriculumParseSummary | null>(null);
  const [parseError, setParseError] = useState<string>('');
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [folderName, setFolderName] = useState<string>('');
  const [useShortAnswer, setUseShortAnswer] = useState<boolean>(false);

  // Prompt state
  const [promptSubject, setPromptSubject] = useState<string>('Toán');
  const [promptGrade, setPromptGrade] = useState<string>('8');
  const [promptScope, setPromptScope] = useState<string>('Học kì I (từ Chương 1 đến Chương 3)');
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  // Library state
  const [savedBooks, setSavedBooks] = useState<CurriculumBookJson[]>([]);

  useEffect(() => {
    if (open) {
      setSavedBooks(listImportedCurriculumBooks());
    }
  }, [open]);

  const generatedPrompt = useMemo(
    () =>
      buildMultiSubjectCurriculumJsonPrompt({
        subject: promptSubject,
        grade: promptGrade,
        chapterScope: promptScope,
      }),
    [promptSubject, promptGrade, promptScope]
  );

  if (!open) return null;

  const applyParsedSummary = (summary: CurriculumParseSummary) => {
    setParseSummary(summary);
    setParseError('');
    const allIds = summary.book.topics.flatMap((t) => t.lessons.map((l) => l.lessonId));
    setSelectedLessonIds(allIds);
    const subj = summary.book.bookMeta.subject || 'Môn học';
    const gr = summary.book.bookMeta.grade || '8';
    setFolderName(`Ma trận ${subj} ${gr} (Chuẩn YCCĐ JSON)`);
    setUseShortAnswer(!/tin\s*h[oọ]c/i.test(subj));
  };

  const handleAnalyzeRawText = (text: string) => {
    setRawJsonText(text);
    setParseError('');
    if (!text.trim()) {
      setParseSummary(null);
      return;
    }
    try {
      const summary = parseAndValidateCurriculumJson(text);
      applyParsedSummary(summary);
    } catch (e: any) {
      setParseSummary(null);
      setParseError(e?.message || 'Lỗi phân tích JSON.');
    }
  };

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const text = await files[0].text();
      handleAnalyzeRawText(text);
    } catch (e: any) {
      setParseError('Không thể đọc tệp JSON: ' + (e?.message || 'Không rõ'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleLesson = (id: string) => {
    setSelectedLessonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmCreateMatrix = () => {
    if (!parseSummary) return;
    if (selectedLessonIds.length === 0) {
      setParseError('Vui lòng chọn ít nhất 1 bài học để đưa vào Ma trận.');
      return;
    }
    const saved = saveImportedCurriculumBook(parseSummary.book);
    setSavedBooks(listImportedCurriculumBooks());
    onCreateMatrixFromBook({
      book: saved,
      selectedLessonIds,
      folderName: folderName.trim() || `Ma trận ${saved.bookMeta.subject} ${saved.bookMeta.grade}`,
      useShortAnswer,
    });
    onClose();
  };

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

  const handleOpenSavedBook = (book: CurriculumBookJson) => {
    const summary = parseAndValidateCurriculumJson(JSON.stringify(book));
    applyParsedSummary(summary);
    setSubTab('IMPORT');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileJson className="w-5 h-5 text-indigo-600" />
              <span>Nạp JSON Yêu cầu cần đạt (SGK) &amp; Tạo Ma trận CV 7991</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chuẩn 3 mức độ <strong>Biết (NB) – Hiểu (TH) – Vận dụng (VD)</strong> (đã bỏ VDC) • Dùng cho mọi môn học.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Sub-tabs */}
        <div className="px-5 pt-2 border-b border-slate-200 flex items-center gap-2 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setSubTab('IMPORT')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'IMPORT'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>1. Upload / Dán JSON YCCĐ</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('PROMPT')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'PROMPT'
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>2. Sinh Prompt cho mọi AI (Đa môn)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('LIBRARY')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'LIBRARY'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>3. Kho SGK JSON đã nạp ({savedBooks.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {subTab === 'IMPORT' && (
            <div className="space-y-4">
              {/* Upload bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200">
                <div className="text-xs text-indigo-950">
                  <strong>Chọn tệp .json</strong> từ máy hoặc dán trực tiếp khối JSON do ChatGPT/Gemini/Claude tạo ra.
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json,text/plain"
                    onChange={(e) => handleFileChange(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Chọn file .json</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('PROMPT')}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-violet-50 text-violet-700 border border-violet-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Lấy Prompt tạo JSON</span>
                  </button>
                </div>
              </div>

              {/* Paste JSON textarea */}
              <div>
                <textarea
                  rows={5}
                  value={rawJsonText}
                  onChange={(e) => handleAnalyzeRawText(e.target.value)}
                  placeholder='Dán nguyên văn khối JSON từ AI vào đây (hệ thống tự gỡ dấu ```json ... ``` và tự phân loại vào đúng 3 mức NB / TH / VD)...'
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-xs font-mono leading-relaxed focus:bg-white focus:border-indigo-500 outline-none"
                />
                {parseError && (
                  <div className="mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{parseError}</span>
                  </div>
                )}
              </div>

              {/* Preview Parsed Book */}
              {parseSummary && (
                <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {parseSummary.book.bookMeta.subject} — Lớp {parseSummary.book.bookMeta.grade}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 font-semibold">
                          {parseSummary.stats.topicCount} chương/chủ đề • {parseSummary.stats.lessonCount} bài
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">
                          Biết (NB): {parseSummary.stats.nbCount} YCCĐ
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold">
                          Hiểu (TH): {parseSummary.stats.thCount} YCCĐ
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold">
                          Vận dụng (VD): {parseSummary.stats.vdCount} YCCĐ
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedLessonIds(
                            parseSummary.book.topics.flatMap((t) => t.lessons.map((l) => l.lessonId))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedLessonIds([])}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>

                  {parseSummary.warnings.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-0.5">
                      {parseSummary.warnings.slice(0, 4).map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}

                  {/* Lesson checklist */}
                  <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                    {parseSummary.book.topics.map((topic) => (
                      <div key={topic.topicId} className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-1.5">
                        <div className="text-xs font-bold text-indigo-800">{topic.topicTitle}</div>
                        {topic.lessons.map((lesson) => {
                          const checked = selectedLessonIds.includes(lesson.lessonId);
                          return (
                            <button
                              key={lesson.lessonId}
                              type="button"
                              onClick={() => toggleLesson(lesson.lessonId)}
                              className="w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-xs cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {checked ? (
                                  <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span className="font-medium text-slate-800 truncate">{lesson.lessonTitle}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0 text-[11px] font-mono">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                                  NB:{lesson.criteriaByLevel.NB.length}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                                  TH:{lesson.criteriaByLevel.TH.length}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                                  VD:{lesson.criteriaByLevel.VD.length}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  {/* Matrix Creation Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 items-center">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Tên bộ Ma trận mới sẽ tạo
                      </label>
                      <input
                        type="text"
                        value={folderName}
                        onChange={(e) => setFolderName(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold"
                      />
                    </div>
                    <div className="pt-4">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useShortAnswer}
                          onChange={(e) => setUseShortAnswer(e.target.checked)}
                          className="w-4 h-4 rounded accent-indigo-600"
                        />
                        <span>Bật cột Trả lời ngắn / Điền khuyết (cho môn Toán, KHTN, Anh...)</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmCreateMatrix}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
                    >
                      <span>Lưu YCCĐ chuẩn &amp; Tạo Ma trận ({selectedLessonIds.length} bài)</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {subTab === 'PROMPT' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Môn học</label>
                  <input
                    list="curriculum-subject-list"
                    value={promptSubject}
                    onChange={(e) => setPromptSubject(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold"
                  />
                  <datalist id="curriculum-subject-list">
                    {SUBJECT_PRESETS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Khối lớp</label>
                  <select
                    value={promptGrade}
                    onChange={(e) => setPromptGrade(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold"
                  >
                    {['6', '7', '8', '9', '10', '11', '12'].map((g) => (
                      <option key={g} value={g}>
                        Lớp {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Phạm vi chương / chủ đề / unit</label>
                  <input
                    type="text"
                    value={promptScope}
                    onChange={(e) => setPromptScope(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-violet-800">
                  Copy Prompt bên dưới gửi ChatGPT / Gemini / Claude kèm PDF/Word SGK, rồi dán JSON kết quả vào Tab 1:
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadSampleCurriculumJson(promptSubject, promptGrade)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải file .json mẫu</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedPrompt ? 'Đã copy Prompt!' : 'Copy Prompt AI'}</span>
                  </button>
                </div>
              </div>

              <textarea
                readOnly
                rows={12}
                value={generatedPrompt}
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono leading-relaxed text-slate-700"
              />
            </div>
          )}

          {subTab === 'LIBRARY' && (
            <div className="space-y-3">
              {savedBooks.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
                  Chưa có bộ SGK JSON nào được nạp. Hãy sang Tab 1 để tải tệp <code>.json</code> hoặc Tab 2 để lấy Prompt tạo từ AI.
                </div>
              ) : (
                savedBooks.map((book) => {
                  const lessonCount = book.topics.reduce((s, t) => s + t.lessons.length, 0);
                  return (
                    <div
                      key={book.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {book.bookMeta.subject} — Lớp {book.bookMeta.grade}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {book.topics.length} chương/chủ đề • {lessonCount} bài học (chuẩn 3 mức NB/TH/VD)
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenSavedBook(book)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer"
                        >
                          Tạo Ma trận từ bộ này
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (book.id) {
                              deleteImportedCurriculumBook(book.id);
                              setSavedBooks(listImportedCurriculumBooks());
                            }
                          }}
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center cursor-pointer"
                          title="Xóa bộ SGK JSON này"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CurriculumJsonImportModal;
