import React, { useState, useEffect } from 'react';
import { 
  X, Download, Printer, Copy, Check, RefreshCw, Plus, Trash2, 
  BookOpen, Edit3, Eye, School, Calendar, Link2, Sparkles, AlertCircle 
} from 'lucide-react';
import { 
  ReviewGuideData, 
  ExamPeriodType, 
  getReviewGuideDefaultData, 
  buildReviewGuideFromMatrixOrExam,
  normalizeNfc,
  generateReviewGuideHtml, 
  exportReviewGuideToWord, 
  printReviewGuide, 
  copyReviewGuidePlainText 
} from '../services/reviewGuideService';

interface ReviewGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialGrade?: '6' | '7' | '8' | '9';
  initialPeriod?: ExamPeriodType;
  matrixName?: string;
  matrixData?: any;
  examQuestions?: any[];
}

export const ReviewGuideModal: React.FC<ReviewGuideModalProps> = ({
  isOpen,
  onClose,
  initialGrade = '9',
  initialPeriod = 'giua-khi-1',
  matrixName,
  matrixData,
  examQuestions
}) => {
  const safeInitialGrade: '6' | '7' | '8' | '9' = (['6', '7', '8', '9'].includes(initialGrade as string) ? initialGrade : '9') as '6' | '7' | '8' | '9';
  const safeInitialPeriod: ExamPeriodType = initialPeriod || 'giua-khi-1';

  const [selectedGrade, setSelectedGrade] = useState<'6' | '7' | '8' | '9'>(safeInitialGrade);
  const [selectedPeriod, setSelectedPeriod] = useState<ExamPeriodType>(safeInitialPeriod);
  const hasMatrixOrExamContext = !!(matrixData || (Array.isArray(examQuestions) && examQuestions.length > 0));
  const [filterByMatrix, setFilterByMatrix] = useState<boolean>(hasMatrixOrExamContext);

  const computeGuideData = (g: '6' | '7' | '8' | '9', p: ExamPeriodType, useFilter: boolean): ReviewGuideData => {
    if (useFilter && (matrixData || (Array.isArray(examQuestions) && examQuestions.length > 0))) {
      return buildReviewGuideFromMatrixOrExam({
        grade: g,
        period: p,
        matrixData,
        examQuestions,
        matrixName
      });
    }
    return getReviewGuideDefaultData(g, p);
  };

  const [guideData, setGuideData] = useState<ReviewGuideData>(() => 
    computeGuideData(safeInitialGrade, safeInitialPeriod, hasMatrixOrExamContext)
  );
  const [activeTab, setActiveTab] = useState<'preview' | 'edit'>('preview');
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Cập nhật dữ liệu khi thay đổi khối hoặc kỳ thi hoặc chế độ lọc
  useEffect(() => {
    setGuideData(computeGuideData(selectedGrade, selectedPeriod, filterByMatrix));
  }, [selectedGrade, selectedPeriod, filterByMatrix]);

  // Cập nhật khi mở modal với props mới
  useEffect(() => {
    if (isOpen) {
      const g = (['6', '7', '8', '9'].includes(initialGrade as string) ? initialGrade : '9') as '6' | '7' | '8' | '9';
      const p = initialPeriod || 'giua-khi-1';
      const hasCtx = !!(matrixData || (Array.isArray(examQuestions) && examQuestions.length > 0));
      setSelectedGrade(g);
      setSelectedPeriod(p);
      setFilterByMatrix(hasCtx);
      setGuideData(computeGuideData(g, p, hasCtx));
    }
  }, [isOpen, initialGrade, initialPeriod, matrixData, examQuestions]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleCopyText = () => {
    const text = copyReviewGuidePlainText(guideData);
    navigator.clipboard.writeText(text);
    setCopied(true);
    showToast('Đã sao chép nội dung văn bản ôn tập (sẵn sàng dán vào Zalo/Facebook)!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportWord = () => {
    exportReviewGuideToWord(guideData);
    showToast('Đã xuất file Word (.doc) chuẩn phong cách Lê Hồng Phong thành công!');
  };

  const handlePrint = () => {
    printReviewGuide(guideData);
  };

  const handleResetDefault = () => {
    if (window.confirm('Khôi phục lại nội dung hướng dẫn ôn tập chuẩn ban đầu cho kỳ thi này?')) {
      setGuideData(getReviewGuideDefaultData(selectedGrade, selectedPeriod));
      showToast('Đã khôi phục nội dung chuẩn ban đầu!');
    }
  };

  // Các thao tác chỉnh sửa dữ liệu
  const handleUpdateHeader = (field: keyof ReviewGuideData, value: any) => {
    setGuideData(prev => ({ ...prev, [field]: value }));
  };

  const handleUpdateNote = (field: keyof ReviewGuideData['notes'], value: string) => {
    setGuideData(prev => ({
      ...prev,
      notes: { ...prev.notes, [field]: value }
    }));
  };

  const handleUpdateTopicTitle = (topicIndex: number, newTitle: string) => {
    setGuideData(prev => {
      const newTopics = [...prev.topics];
      newTopics[topicIndex].topicTitle = newTitle;
      return { ...prev, topics: newTopics };
    });
  };

  const handleUpdateLessonTitle = (topicIndex: number, lessonIndex: number, newTitle: string) => {
    setGuideData(prev => {
      const newTopics = [...prev.topics];
      newTopics[topicIndex].lessons[lessonIndex].lessonTitle = newTitle;
      return { ...prev, topics: newTopics };
    });
  };

  const handleUpdateCriterion = (topicIndex: number, lessonIndex: number, critIndex: number, newValue: string) => {
    setGuideData(prev => {
      const newTopics = [...prev.topics];
      newTopics[topicIndex].lessons[lessonIndex].criteria[critIndex] = newValue;
      return { ...prev, topics: newTopics };
    });
  };

  const handleAddCriterion = (topicIndex: number, lessonIndex: number) => {
    setGuideData(prev => {
      const newTopics = [...prev.topics];
      newTopics[topicIndex].lessons[lessonIndex].criteria.push('+ Yêu cầu cần đạt mới...');
      return { ...prev, topics: newTopics };
    });
  };

  const handleRemoveCriterion = (topicIndex: number, lessonIndex: number, critIndex: number) => {
    setGuideData(prev => {
      const newTopics = [...prev.topics];
      newTopics[topicIndex].lessons[lessonIndex].criteria.splice(critIndex, 1);
      return { ...prev, topics: newTopics };
    });
  };

  const handleAddTopic = () => {
    setGuideData(prev => ({
      ...prev,
      topics: [
        ...prev.topics,
        {
          id: `custom-topic-${Date.now()}`,
          topicTitle: `Chủ đề mới: TÊN CHỦ ĐỀ`,
          lessons: [
            {
              id: `custom-lesson-${Date.now()}`,
              lessonTitle: '- Bài mới: Tên bài học',
              criteria: ['+ Nhận biết được...']
            }
          ]
        }
      ]
    }));
  };

  const handleRemoveTopic = (topicIndex: number) => {
    if (window.confirm('Bạn có chắc muốn xóa chủ đề này khỏi hướng dẫn ôn tập?')) {
      setGuideData(prev => {
        const newTopics = [...prev.topics];
        newTopics.splice(topicIndex, 1);
        return { ...prev, topics: newTopics };
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl flex flex-col max-h-[94vh] overflow-hidden border border-gray-200">
        
        {/* MODAL HEADER */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/80 flex items-center justify-center text-white shadow-inner">
              <BookOpen size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold flex flex-wrap items-center gap-2">
                Xuất Hướng Dẫn Ôn Tập Định Kỳ (Khối 6 – 9)
                <span className="text-xs bg-indigo-500/30 text-indigo-200 px-2.5 py-0.5 rounded-full font-medium border border-indigo-400/30">
                  Chuẩn GDPT 2018
                </span>
                {matrixName && (
                  <span className="text-xs bg-emerald-500/25 text-emerald-300 px-2.5 py-0.5 rounded-full font-bold border border-emerald-400/30 flex items-center gap-1">
                    <Check size={12} className="text-emerald-400" /> Đồng bộ Ma trận: {matrixName}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-300">
                Thiết kế theo chuẩn mẫu biểu thực chiến trường THCS Lê Hồng Phong • Bảng viền đen, chuẩn A4 không vỡ trang
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* CONTROLS BAR: CHỌN KHỐI & KỲ THI */}
        <div className="bg-slate-50 border-b border-gray-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          
          {/* Chọn Khối Lớp */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">Khối Lớp:</span>
            <div className="inline-flex bg-gray-200/80 p-0.5 rounded-xl">
              {(['6', '7', '8', '9'] as const).map(g => (
                <button
                  key={g}
                  onClick={() => setSelectedGrade(g)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    selectedGrade === g 
                      ? 'bg-primary text-white shadow-xs' 
                      : 'text-gray-600 hover:text-gray-900 hover:bg-white/50'
                  }`}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
          </div>

          {/* Chọn Kỳ Thi */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">Kỳ Kiểm Tra:</span>
            <div className="inline-flex bg-gray-200/80 p-0.5 rounded-xl">
              {[
                { id: 'giua-khi-1', label: 'Giữa kì I' },
                { id: 'cuoi-khi-1', label: 'Cuối kì I' },
                { id: 'giua-khi-2', label: 'Giữa kì II' },
                { id: 'cuoi-khi-2', label: 'Cuối kì II' }
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => setSelectedPeriod(item.id as ExamPeriodType)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedPeriod === item.id 
                      ? 'bg-indigo-600 text-white shadow-xs' 
                      : 'text-gray-600 hover:text-gray-900 hover:bg-white/50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chuyển chế độ Xem trước / Chỉnh sửa */}
          <div className="flex items-center gap-2">
            <div className="inline-flex bg-gray-200/80 p-0.5 rounded-xl">
              <button
                onClick={() => setActiveTab('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'preview' 
                    ? 'bg-white text-gray-900 shadow-xs' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Eye size={14} /> Xem trước A4
              </button>
              <button
                onClick={() => setActiveTab('edit')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'edit' 
                    ? 'bg-white text-indigo-700 shadow-xs' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Edit3 size={14} /> Tùy chỉnh nội dung
              </button>
            </div>

            <button
              onClick={handleResetDefault}
              title="Khôi phục lại nội dung chuẩn ban đầu"
              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* TOAST MESSAGE */}
        {toastMessage && (
          <div className="bg-emerald-600 text-white text-xs font-semibold px-4 py-2 text-center animate-fade-in flex items-center justify-center gap-2">
            <Check size={16} /> {toastMessage}
          </div>
        )}

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
          {activeTab === 'preview' ? (
            /* ========================================================= */
            /* TAB 1: XEM TRƯỚC WYSIWYG CHUẨN A4                         */
            /* ========================================================= */
            <div className="max-w-[760px] mx-auto bg-white p-8 md:p-12 shadow-lg border border-gray-300 rounded-lg min-h-[900px] text-black font-serif">
              
              {/* Header 2 cột */}
              <div className="flex justify-between items-start mb-6 text-center">
                <div className="w-[45%]">
                  <div className="text-[12pt] uppercase tracking-wide">
                    {guideData.subDepartment}
                  </div>
                  <div className="text-[13pt] font-bold uppercase underline mt-0.5">
                    {guideData.schoolName}
                  </div>
                </div>
                <div className="w-[55%]">
                  <div className="text-[14pt] font-bold uppercase">
                    {guideData.examTitle}
                  </div>
                  <div className="text-[12.5pt] mt-0.5">
                    {guideData.schoolYear}
                  </div>
                  <div className="text-[13pt] font-bold uppercase mt-0.5">
                    {guideData.subject}
                  </div>
                </div>
              </div>

              {/* Bảng khung nội dung ôn tập viền thanh mảnh chuyên nghiệp */}
              <div className="border border-slate-700 divide-y divide-slate-400 text-[12.5pt] leading-relaxed bg-white">
                {guideData.topics.map((topic, tIdx) => (
                  <div key={topic.id || tIdx} className="p-3.5">
                    <div className="font-bold uppercase text-[12.5pt] mb-1.5 text-slate-900">
                      {normalizeNfc(topic.topicTitle)}
                    </div>
                    {topic.lessons.map((lesson, lIdx) => (
                      <div key={lesson.id || lIdx} className="mb-2 last:mb-0">
                        {lesson.lessonTitle && (
                          <div className="font-bold mt-1.5 mb-1 text-slate-900">
                            {normalizeNfc(lesson.lessonTitle)}
                          </div>
                        )}
                        <div className="space-y-1">
                          {lesson.criteria.map((crit, cIdx) => (
                            <div key={cIdx} className="pl-3.5 text-justify leading-normal text-slate-800">
                              {normalizeNfc(crit)}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

                {/* Phần Vận dụng – Bài tập Tự luận thực hành ở nhà */}
                {guideData.practiceExercises && guideData.practiceExercises.length > 0 && (
                  <div className="p-3.5 bg-white">
                    <div className="font-bold uppercase text-[12.5pt] mb-2 text-slate-900">
                      PHẦN VẬN DỤNG – BÀI TẬP TỰ LUẬN THỰC HÀNH Ở NHÀ
                    </div>
                    <div className="space-y-3">
                      {guideData.practiceExercises.map((ex, eIdx) => (
                        <div key={ex.id || eIdx} className="text-slate-800">
                          <div className="font-bold text-slate-900 mb-1">
                            {normalizeNfc(ex.title)}
                          </div>
                          <div className="text-justify leading-normal mb-1.5">
                            {normalizeNfc(ex.stem)}
                          </div>
                          <div className="space-y-1 pl-3.5">
                            {ex.subQuestions.map((sq, sIdx) => (
                              <div key={sIdx} className="text-justify leading-normal">
                                {normalizeNfc(sq)}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hàng Lưu ý */}
                <div className="p-3.5 bg-white">
                  <div className="font-bold underline mb-1.5 text-slate-900">Lưu ý:</div>
                  <div className="space-y-1 pl-3 text-slate-800 leading-normal">
                    <div>
                      - Thực hiện lại các câu hỏi <strong>Củng cố</strong> trong bài học của bài: {normalizeNfc(guideData.notes.cungCoLessons)}.
                    </div>

                    <div>
                      - Thực hiện lại các câu hỏi <strong>Luyện tập</strong> của bài: {normalizeNfc(guideData.notes.luyenTapLessons)}.
                    </div>

                    <div>
                      - {normalizeNfc(guideData.notes.sbtNote)}
                    </div>

                    <div className="mt-1.5 text-[12pt]">
                      Link ôn tập trắc nghiệm:{' '}
                      <span className="text-blue-700 underline font-semibold cursor-pointer">
                        {guideData.notes.quizLink}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Chân trang kết thúc */}
              <div className="text-center font-bold text-[12pt] tracking-widest mt-5 text-slate-900">
                --- HẾT ---
              </div>
            </div>
          ) : (
            /* ========================================================= */
            /* TAB 2: BIỂU MẪU TÙY CHỈNH NỘI DUNG                       */
            /* ========================================================= */
            <div className="max-w-4xl mx-auto space-y-6">
              
              {/* Card 1: Thông tin đầu trang */}
              <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
                <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2 border-b border-gray-100 pb-2">
                  <School size={16} className="text-indigo-600" />
                  Thông tin Đơn vị & Kỳ kiểm tra
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Cơ quan chủ quản / Phường / Quận:</label>
                    <input
                      type="text"
                      value={guideData.subDepartment}
                      onChange={e => handleUpdateHeader('subDepartment', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-indigo-500 focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Tên trường THCS:</label>
                    <input
                      type="text"
                      value={guideData.schoolName}
                      onChange={e => handleUpdateHeader('schoolName', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-indigo-500 focus:outline-hidden font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Tiêu đề đợt ôn tập:</label>
                    <input
                      type="text"
                      value={guideData.examTitle}
                      onChange={e => handleUpdateHeader('examTitle', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-indigo-500 focus:outline-hidden font-bold uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Năm học:</label>
                    <input
                      type="text"
                      value={guideData.schoolYear}
                      onChange={e => handleUpdateHeader('schoolYear', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-indigo-500 focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Danh sách Chủ đề, Bài học & YCCD */}
              <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                  <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                    <BookOpen size={16} className="text-indigo-600" />
                    Chủ đề & Yêu cầu cần đạt ôn tập (Khối {selectedGrade})
                  </h3>
                  <button
                    onClick={handleAddTopic}
                    className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                  >
                    <Plus size={14} /> Thêm chủ đề mới
                  </button>
                </div>

                <div className="space-y-4">
                  {guideData.topics.map((topic, tIdx) => (
                    <div key={topic.id || tIdx} className="border border-gray-200 rounded-xl p-4 bg-slate-50 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={topic.topicTitle}
                          onChange={e => handleUpdateTopicTitle(tIdx, e.target.value)}
                          className="font-bold text-xs uppercase px-2.5 py-1.5 bg-white border border-gray-300 rounded-md w-full focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        />
                        <button
                          onClick={() => handleRemoveTopic(tIdx)}
                          className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
                          title="Xóa chủ đề này"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      {topic.lessons.map((lesson, lIdx) => (
                        <div key={lesson.id || lIdx} className="bg-white p-3 rounded-lg border border-gray-200/80 space-y-2">
                          <input
                            type="text"
                            value={lesson.lessonTitle}
                            placeholder="Tên bài học (ví dụ: - Bài 1: Tên bài...)"
                            onChange={e => handleUpdateLessonTitle(tIdx, lIdx, e.target.value)}
                            className="font-semibold text-xs px-2 py-1 bg-slate-50 border border-gray-200 rounded w-full focus:outline-hidden"
                          />
                          
                          <div className="space-y-1.5 pl-2">
                            {lesson.criteria.map((crit, cIdx) => (
                              <div key={cIdx} className="flex items-start gap-2">
                                <textarea
                                  rows={2}
                                  value={crit}
                                  onChange={e => handleUpdateCriterion(tIdx, lIdx, cIdx, e.target.value)}
                                  className="text-xs p-1.5 border border-gray-200 rounded w-full focus:outline-hidden focus:border-indigo-500"
                                />
                                <button
                                  onClick={() => handleRemoveCriterion(tIdx, lIdx, cIdx)}
                                  className="text-gray-400 hover:text-red-600 p-1 transition-colors"
                                  title="Xóa ý này"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                            <button
                              onClick={() => handleAddCriterion(tIdx, lIdx)}
                              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 pt-1"
                            >
                              <Plus size={12} /> Thêm YCCD cho bài này
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 3: Phần Lưu ý & Link trắc nghiệm */}
              <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-3">
                <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2 border-b border-gray-100 pb-2">
                  <Link2 size={16} className="text-indigo-600" />
                  Mục Lưu ý & Link bài tập online cho học sinh
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Các bài học ôn lại câu hỏi <strong>Củng cố</strong>:
                    </label>
                    <input
                      type="text"
                      value={guideData.notes.cungCoLessons}
                      onChange={e => handleUpdateNote('cungCoLessons', e.target.value)}
                      placeholder="VD: 1, 2, 3, 17"
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Các bài học ôn lại câu hỏi <strong>Luyện tập</strong>:
                    </label>
                    <input
                      type="text"
                      value={guideData.notes.luyenTapLessons}
                      onChange={e => handleUpdateNote('luyenTapLessons', e.target.value)}
                      placeholder="VD: 1, 2, 3, 17"
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Ghi chú Sách bài tập:
                    </label>
                    <input
                      type="text"
                      value={guideData.notes.sbtNote}
                      onChange={e => handleUpdateNote('sbtNote', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Link ôn tập trắc nghiệm (EduTeam / Google Forms / bom.so):
                    </label>
                    <input
                      type="text"
                      value={guideData.notes.quizLink}
                      onChange={e => handleUpdateNote('quizLink', e.target.value)}
                      placeholder="VD: bom.so/gk1lop9"
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-hidden text-purple-700 font-semibold"
                    />
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* MODAL FOOTER VỚI CÁC NÚT XUẤT */}
        <div className="bg-white border-t border-gray-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
          <div className="text-xs text-gray-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Định dạng tương thích 100% Microsoft Word (.doc) và in ấn A4 chuẩn
          </div>

          <div className="flex items-center gap-2.5">
            {/* Nút Sao chép Zalo */}
            <button
              onClick={handleCopyText}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
              {copied ? 'Đã sao chép!' : 'Sao chép gửi Zalo'}
            </button>

            {/* Nút In ấn / Lưu PDF */}
            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-indigo-200"
            >
              <Printer size={15} /> In / Lưu PDF
            </button>

            {/* Nút Xuất Word */}
            <button
              onClick={handleExportWord}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all"
            >
              <Download size={16} /> Xuất File Word (.doc)
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
