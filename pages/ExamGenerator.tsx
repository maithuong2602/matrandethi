import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Upload, FileText, Settings, Play, Check, X, Printer, Download, RefreshCw,
    Layers, FileJson, Grid3X3, ChevronDown, AlertCircle, Sparkles,
    Wand2, ShieldCheck, CheckCircle2, AlertTriangle, FileSpreadsheet,
    Shuffle, Copy, Loader2, FolderCheck, FileBox, Search, Database, Trash2, PlusCircle, BookOpen, ScanLine
} from 'lucide-react';
import type { OmrPaperConfig, Part1Choice, Part2Choice } from '../services/omr/omrV32';
import { ReviewGuideModal } from '../components/ReviewGuideModal';
import { detectExamPeriodFromContext, ExamPeriodType } from '../services/reviewGuideService';
import { downloadExamAndKeyDocx } from '../services/docxExportService';
import { ExerciseQuestion, ImportedMatrixData, ExamVariant, ExamReviewResult, SavedExamDossier, QuestionSubtype, getQuestionSubtype, getQuestionSubtypeLabel } from '../types';
import {
    generateExamWordHtml,
    generateHsktExamWordHtml,
    cleanQuestionContentForWord,
    buildHsktExamQuestions,
    getDefaultHsktQuestionIds,
    generateAzotaKeyHtml,
    generateExamVariants,
    generateMultiCodeAnswerKeyMatrixHtml,
    generateFullDossierHtml,
    extractHtmlParts,
    parseParts
} from '../utils';
import { reviewExamWithAI, autoFillMissingQuestions, autoFixExamWithAI, parseStructuredTextQuestions } from '../services/geminiService';
import {
    buildSimilarQuestionPrompt,
    buildBulkSimilarExamPrompt,
    parseAndMapBulkSimilarQuestions,
    generateSimilarQuestionDirectAI,
    formatQuestionOptionsAndAnswer,
    formatCognitiveLevel
} from '../services/similarPromptService';
import { splitLegacyTrueFalseQuestions, autoTagQuestion } from './QuestionManager';
import { CURRICULUM } from '../data/curriculum';
import { CANONICAL_REQUIREMENTS, KNTT_LESSON_MAPPINGS } from '../data/curriculum/index';
import { loadQuestionBank, saveQuestionBank } from '../services/storage/questionBankStorage';
import { generateOfflineQuestions } from '../services/offlineQuestionGenerator';
import {
    filterQuestionsByActiveCriteria,
    purgeInvalidQuestionsAndResync,
    getQuestionTypeKey,
    getCanonicalCriterionKeyForQuestion,
    detectGradeFromLessonOrContext,
    normalizeLessonString,
    extractLessonNumber,
    resolveCanonicalLessonName,
    areCriteriaSemanticallySame,
    normalizeCriterionText,
    getLessonsForSubTopic,
    normalizeQuestionContentKey
} from '../services/criteriaService';
import {
    getSavedExams,
    saveExamDossier,
    deleteExamDossier,
    duplicateExamDossier,
    exportExamBankJson,
    importExamBankJson,
    subscribeExamChange,
    submitExamForReview,
    approveExam
} from '../services/examApprovalService';
import { getCurrentUser, canApproveExam } from '../services/authService';
import {
    getSavedSimilarExams,
    saveSimilarExamDossier,
    deleteSimilarExamDossier,
    duplicateSimilarExamDossier,
    exportSimilarExamBankJson,
    importSimilarExamBankJson,
    subscribeSimilarExamChange
} from '../services/similarExamService';
import { ExamUploadModal } from '../components/ExamUploadModal';
import { ParsedExamResult } from '../services/examUploadParserService';

export const detectGradeFromContext = (questions?: any[], headerInfo?: any, importedMatrix?: any): string => {
    // 1. Ma trận được chọn (importedMatrix) luôn có độ ưu tiên cao nhất khi tạo/cấu hình đề từ Ma trận
    if (importedMatrix) {
        // 1.1. Từ trường thông tin cấu hình rõ khối/lớp trong thongTinChung
        const explicitGrade = importedMatrix.thongTinChung?.lop || importedMatrix.thongTinChung?.khoi || importedMatrix.thongTinChung?.grade;
        if (explicitGrade && ['6', '7', '8', '9', '10', '11', '12'].includes(String(explicitGrade))) {
            return String(explicitGrade);
        }

        // 1.2. Từ tên đề / tên ma trận (ví dụ: "Lớp 8 - Cuối kì I", "Khối 8", "Tin học 8"...)
        const matrixName = importedMatrix.thongTinChung?.tenDe || '';
        const matrixMatch = matrixName.match(/L[ớo]p\s*(\d+)|Kh[ốo]i\s*(\d+)|Tin\s*(\d+)|\b(6|7|8|9|10|11|12)\b/i);
        if (matrixMatch) {
            const g = matrixMatch[1] || matrixMatch[2] || matrixMatch[3] || matrixMatch[4];
            if (g && ['6', '7', '8', '9', '10', '11', '12'].includes(g)) return g;
        }

        // 1.3. Từ các đơn vị kiến thức / bài học trong chi tiết ma trận (chiTiet)
        if (Array.isArray(importedMatrix.chiTiet) && importedMatrix.chiTiet.length > 0) {
            const votes: Record<string, number> = { '6': 0, '7': 0, '8': 0, '9': 0 };
            for (const row of importedMatrix.chiTiet) {
                const bai = String(row.thongTinChung?.bai || '').trim();
                const noiDung = String(row.thongTinChung?.noiDung || '').trim();
                const chuong = String(row.thongTinChung?.chuong || '').trim();
                const g = detectGradeFromLessonOrContext(bai || noiDung, `${chuong} ${noiDung} ${bai}`);
                if (g && votes[g] !== undefined) {
                    votes[g]++;
                }
            }
            let bestG = '';
            let maxVotes = 0;
            for (const [g, count] of Object.entries(votes)) {
                if (count > maxVotes) {
                    maxVotes = count;
                    bestG = g;
                }
            }
            if (bestG && maxVotes > 0) return bestG;
        }
    }

    // 2. Từ thông tin header (Môn học / Tên kỳ thi)
    if (headerInfo?.monHoc) {
        const m = headerInfo.monHoc.match(/L[ỚO]P\s*(\d+)|KH[ỐO]I\s*(\d+)|\b(6|7|8|9|10|11|12)\b/i);
        const g = m ? (m[1] || m[2] || m[3]) : null;
        if (g && ['6', '7', '8', '9', '10', '11', '12'].includes(g)) return g;
    }
    if (headerInfo?.tenKyThi) {
        const m = headerInfo.tenKyThi.match(/L[ỚO]P\s*(\d+)|KH[ỐO]I\s*(\d+)|\b(6|7|8|9|10|11|12)\b/i);
        const g = m ? (m[1] || m[2] || m[3]) : null;
        if (g && ['6', '7', '8', '9', '10', '11', '12'].includes(g)) return g;
    }

    // 3. Từ danh sách câu hỏi đã được chọn trong đề (questions) - dùng biểu quyết đa số
    if (Array.isArray(questions) && questions.length > 0) {
        const votes: Record<string, number> = {};
        for (const q of questions) {
            let g = q.grade ? String(q.grade) : '';
            if (!g && q.lesson) {
                for (const [gradeKey, lessons] of Object.entries(CURRICULUM.criteriaData)) {
                    if (lessons[q.lesson]) {
                        g = gradeKey;
                        break;
                    }
                }
            }
            if (g && ['6', '7', '8', '9', '10', '11', '12'].includes(g)) {
                votes[g] = (votes[g] || 0) + 1;
            }
        }
        let bestG = '';
        let maxVotes = 0;
        for (const [g, count] of Object.entries(votes)) {
            if (count > maxVotes) {
                maxVotes = count;
                bestG = g;
            }
        }
        if (bestG) return bestG;
    }

    return '7';
};

export const buildDefaultFileName = (
    questions: any[],
    headerInfo: any,
    teacherName?: string,
    importedMatrix?: any
): string => {
    const grade = detectGradeFromContext(questions, headerInfo, importedMatrix);
    const examTitle = (headerInfo?.tenKyThi || importedMatrix?.thongTinChung?.tenDe || '').toUpperCase();

    let examCode = 'GK1';
    if (examTitle.includes('CUỐI KÌ 1') || examTitle.includes('CUỐI KÌ I') || examTitle.includes('CK1') || examTitle.includes('CK 1') || examTitle.includes('HỌC KÌ 1') || examTitle.includes('HỌC KÌ I')) {
        examCode = 'CK1';
    } else if (examTitle.includes('GIỮA KÌ 2') || examTitle.includes('GIỮA KÌ II') || examTitle.includes('GK2') || examTitle.includes('GK 2')) {
        examCode = 'GK2';
    } else if (examTitle.includes('CUỐI KÌ 2') || examTitle.includes('CUỐI KÌ II') || examTitle.includes('CK2') || examTitle.includes('CK 2') || examTitle.includes('HỌC KÌ 2') || examTitle.includes('HỌC KÌ II')) {
        examCode = 'CK2';
    } else if (examTitle.includes('GIỮA KÌ 1') || examTitle.includes('GIỮA KÌ I') || examTitle.includes('GK1') || examTitle.includes('GK 1')) {
        examCode = 'GK1';
    }

    let yearCode = '';
    const yearMatch = examTitle.match(/(\d{4})\s*[\-–]\s*(\d{4})/);
    if (yearMatch) {
        yearCode = `${yearMatch[1].slice(-2)}-${yearMatch[2].slice(-2)}`;
    } else {
        const now = new Date();
        const y = now.getFullYear();
        const startY = now.getMonth() >= 8 ? y : y - 1;
        yearCode = `${String(startY).slice(-2)}-${String(startY + 1).slice(-2)}`;
    }

    const rawTeacher = (teacherName || '').trim();
    let teacher = '';
    if (rawTeacher) {
        const lastToken = rawTeacher.split(/\s+/).pop() || '';
        teacher = lastToken
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toUpperCase()
            .replace(/[^A-Z0-9_]/g, '');
    }
    return teacher ? `${examCode} TIN ${grade}-${yearCode}-${teacher}` : `${examCode} TIN ${grade}-${yearCode}`;
};

interface BankQuestion extends ExerciseQuestion {
    lesson: string;
    points?: number;
    uniqueId?: number;
}

const ExamGenerator: React.FC = () => {
    const navigate = useNavigate();
    const [step, setStep] = useState<'upload' | 'config' | 'review'>('config');
    const [bank, setBank] = useState<BankQuestion[]>([]);
    const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all');
    const [generatedTest, setGeneratedTest] = useState<BankQuestion[]>([]);

    // Config Modes
    const [configMode, setConfigMode] = useState<'manual' | 'matrix'>('matrix');
    const [manualConfig, setManualConfig] = useState<Record<string, Record<string, number>>>({});
    const [importedMatrix, setImportedMatrix] = useState<ImportedMatrixData | null>(null);

    // Multi-Code Variants State
    const [variantCount, setVariantCount] = useState<number>(4);
    const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
    const [activeVariantCode, setActiveVariantCode] = useState<string>('101');
    const [variants, setVariants] = useState<ExamVariant[]>([]);

    // Review Sub-Tab: Đề Chính Thức vs Đề & Biểu mẫu chấm HSKT riêng
    const [reviewTab, setReviewTab] = useState<'regular' | 'hskt'>('regular');
    const [hsktTest, setHsktTest] = useState<BankQuestion[]>([]);
    const [hsktSelectedIds, setHsktSelectedIds] = useState<string[]>([]);
    const [hsktPointMap, setHsktPointMap] = useState<Record<string, number>>({});

    // AI Review State
    const [isReviewing, setIsReviewing] = useState<boolean>(false);
    const [isAutoFixing, setIsAutoFixing] = useState<boolean>(false);
    const [reviewResult, setReviewResult] = useState<ExamReviewResult | null>(null);
    const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);

    // Smart Auto-Fill State
    const [missingRequirements, setMissingRequirements] = useState<{ lesson: string; level: string; count: number; questionType?: string; criteriaText?: string }[]>([]);
    const [isAutoFilling, setIsAutoFilling] = useState<boolean>(false);
    const [autoFillProgress, setAutoFillProgress] = useState<string>('');

    // UI States
    const [showExportModal, setShowExportModal] = useState<boolean>(false);
    const [isReviewGuideOpen, setIsReviewGuideOpen] = useState<boolean>(false);
    const [reviewGuideGrade, setReviewGuideGrade] = useState<'6' | '7' | '8' | '9'>('9');
    const [reviewGuidePeriod, setReviewGuidePeriod] = useState<ExamPeriodType>('giua-khi-1');
    const [reviewGuideMatrixName, setReviewGuideMatrixName] = useState<string>('');
    const [reviewGuideMatrixData, setReviewGuideMatrixData] = useState<ImportedMatrixData | null>(null);

    const handleOpenReviewGuide = (targetMatrix?: ImportedMatrixData | null) => {
        const mat = targetMatrix || importedMatrix;
        const g = detectGradeFromContext(generatedTest, headerInfo, mat);
        const validGrade = (['6', '7', '8', '9'].includes(g) ? g : '9') as '6' | '7' | '8' | '9';
        const p = detectExamPeriodFromContext(headerInfo.tenKyThi, mat?.thongTinChung?.tenDe);
        setReviewGuideGrade(validGrade);
        setReviewGuidePeriod(p);
        setReviewGuideMatrixName(mat?.thongTinChung?.tenDe || '');
        setReviewGuideMatrixData(mat || null);
        setIsReviewGuideOpen(true);
    };
    const [exportType, setExportType] = useState<'current' | 'all' | 'hskt_both' | 'hskt_exam' | 'hskt_grading' | 'key_matrix' | 'full_dossier' | 'azota_current' | 'azota_all'>('current');
    const [isSwapMenuOpen, setIsSwapMenuOpen] = useState<boolean>(false);
    const swapMenuRef = useRef<HTMLDivElement>(null);
    const [toastMsg, setToastMsg] = useState<string | null>(null);

    // Exam Bank (Ngân hàng Đề thi Gốc) State
    const [currentDossierId, setCurrentDossierId] = useState<string | null>(null);
    const [allSavedExams, setAllSavedExams] = useState<SavedExamDossier[]>(getSavedExams());
    const [showDossierRepoModal, setShowDossierRepoModal] = useState<boolean>(false);
    const [examGradeFilter, setExamGradeFilter] = useState<string>('all');
    const [examSearchQuery, setExamSearchQuery] = useState<string>('');

    // Similar Exam Bank (Kho Đề Thi Tương Tự Riêng Biệt - AI Generated) State
    const [currentSimilarDossierId, setCurrentSimilarDossierId] = useState<string | null>(null);
    const [allSavedSimilarExams, setAllSavedSimilarExams] = useState<SavedExamDossier[]>(getSavedSimilarExams());
    const [showSimilarRepoModal, setShowSimilarRepoModal] = useState<boolean>(false);
    const [similarGradeFilter, setSimilarGradeFilter] = useState<string>('all');
    const [similarSearchQuery, setSimilarSearchQuery] = useState<string>('');
    const [showUploadModal, setShowUploadModal] = useState<boolean>(false);

    // Similar Question Modal (Single)
    const [similarModalQuestion, setSimilarModalQuestion] = useState<{ q: BankQuestion; index: number } | null>(null);
    const [similarContextInput, setSimilarContextInput] = useState<string>('');
    const [similarGeneratedPrompt, setSimilarGeneratedPrompt] = useState<string>('');
    const [similarPastedText, setSimilarPastedText] = useState<string>('');
    const [isGeneratingSimilarAI, setIsGeneratingSimilarAI] = useState<boolean>(false);
    const [copiedSimilarPrompt, setCopiedSimilarPrompt] = useState<boolean>(false);

    // Bulk Similar Exam Modal
    const [isBulkSimilarModalOpen, setIsBulkSimilarModalOpen] = useState<boolean>(false);
    const [bulkSimilarScope, setBulkSimilarScope] = useState<'all' | 'NB' | 'TH' | 'VD' | 'VDC' | 'mc' | 'essay'>('all');
    const [bulkSimilarContextInput, setBulkSimilarContextInput] = useState<string>('');
    const [bulkSimilarGeneratedPrompt, setBulkSimilarGeneratedPrompt] = useState<string>('');
    const [bulkSimilarPastedText, setBulkSimilarPastedText] = useState<string>('');
    const [isGeneratingBulkSimilarAI, setIsGeneratingBulkSimilarAI] = useState<boolean>(false);
    const [copiedBulkPrompt, setCopiedBulkPrompt] = useState<boolean>(false);

    const showNotice = (msg: string) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 3500);
    };

    const normalizeLevel = (lvl: string) => {
        if (!lvl) return 'NB';
        const s = lvl.trim().toUpperCase();
        if (s === 'NB' || s === 'NHẬN BIẾT' || s.startsWith('NHẬN')) return 'NB';
        if (s === 'TH' || s === 'THÔNG HIỂU' || s.startsWith('THÔNG')) return 'TH';
        if (s === 'VDC' || s === 'VẬN DỤNG CAO') return 'VDC';
        if (s === 'VD' || s === 'VẬN DỤNG') return 'VD';
        return s;
    };

    // Tự động nạp Ngân hàng Câu hỏi có sẵn trên máy ngay khi mở trang
    const loadInternalQuestionBank = (gradeFilter = selectedGradeFilter, moveToConfig = false) => {
        const res = loadQuestionBank();
        if (res.data && res.data.length > 0) {
            const tagged = splitLegacyTrueFalseQuestions(res.data.map(autoTagQuestion));
            const filteredByGrade = gradeFilter === 'all'
                ? tagged
                : tagged.filter(q => String(q.grade) === gradeFilter);
            const { valid: filtered } = filterQuestionsByActiveCriteria(
                filteredByGrade,
                gradeFilter === 'all' ? undefined : gradeFilter
            );

            const normalized: BankQuestion[] = filtered.map(q => ({
                ...q,
                level: normalizeLevel(q.level),
                lesson: q.lesson || 'Bài chung',
                uniqueId: Math.random()
            }));

            setBank(normalized);
            if (gradeFilter !== 'all') {
                setHeaderInfo(prev => ({ ...prev, monHoc: `MÔN: TIN HỌC – LỚP ${gradeFilter}` }));
            } else if (normalized.length > 0) {
                const detectedG = detectGradeFromContext(normalized, headerInfo);
                setHeaderInfo(prev => ({ ...prev, monHoc: `MÔN: TIN HỌC – LỚP ${detectedG}` }));
            }

            if (moveToConfig) {
                if (normalized.length === 0) {
                    showNotice(`Chưa có câu hỏi nào thuộc Khối ${gradeFilter} trong Ngân hàng.`);
                } else {
                    setStep('config');
                }
            }
        }
    };

    const handlePurgeInvalidQuestions = () => {
        const report = purgeInvalidQuestionsAndResync(
            undefined,
            selectedGradeFilter === 'all' ? undefined : selectedGradeFilter
        );
        loadInternalQuestionBank(selectedGradeFilter, false);

        if (report.removedCount > 0 || report.matrixRemovedCount > 0) {
            const detailStr = report.removedDetails.length > 0 ? ` (${report.removedDetails.join('; ')})` : '';
            showNotice(
                `Đã xóa ${report.removedCount} câu hỏi không có YCCĐ tương ứng${detailStr} và thống kê lại kho câu hỏi!`
            );
        } else {
            showNotice('Đã kiểm tra: Tất cả câu hỏi trong kho đều khớp hợp lệ với Yêu cầu cần đạt và đã thống kê lại!');
        }
    };

    useEffect(() => {
        loadInternalQuestionBank('all', false);
        const unsubExam = subscribeExamChange(() => setAllSavedExams(getSavedExams()));
        const unsubSimilar = subscribeSimilarExamChange(() => setAllSavedSimilarExams(getSavedSimilarExams()));
        return () => {
            unsubExam();
            unsubSimilar();
        };
    }, []);

    // Danh sách Ma trận đã lưu sẵn trên máy (từ mục Xây Dựng Ma Trận)
    const savedLocalMatrices = useMemo(() => {
        const list: { name: string; data: ImportedMatrixData }[] = [];
        try {
            const raw = localStorage.getItem('matrixFileSystem');
            if (!raw) return list;
            const fs = JSON.parse(raw);

            const collectFoldersWithMatrix = (node: any) => {
                if (!node) return;
                if (node.type === 'folder' && node.matrixData?.matrix?.rows && node.matrixData.matrix.rows.length > 0) {
                    const mRows = node.matrixData.matrix.rows;
                    const sRows = node.matrixData.specifications?.rows || [];
                    const newRows = node.matrixData.newFormatRows || {};
                    const gradeMatch = String(node.name || '').match(/L[ớo]p\s*(\d+)|Kh[ốo]i\s*(\d+)|\b([6-9])\b/i);
                    const lopDetected = gradeMatch ? (gradeMatch[1] || gradeMatch[2] || gradeMatch[3]) : undefined;
                    const converted: ImportedMatrixData = {
                        thongTinChung: {
                            tenDe: node.name,
                            ngayTao: new Date().toISOString(),
                            matrixFormat: node.matrixData.matrixFormat || 'classic',
                            useShortAnswer: node.matrixData.newPointsConfig?.useShortAnswer !== false,
                            lop: lopDetected,
                            khoi: lopDetected
                        },
                        chiTiet: mRows.map((row: any[], idx: number) => ({
                            thongTinChung: {
                                stt: row[0],
                                chuong: row[1],
                                noiDung: row[2],
                                bai: row[3] || row[2],
                                soTiet: parseFloat(row[4]) || 0,
                                daThi: row[14] === '1' || (parseFloat(row[14]) || 0) > 0 || row[14] === true,
                                soTietDaThi: parseFloat(row[14]) || 0
                            },
                            yeuCauCanDat: sRows[idx] ? sRows[idx][4] : '',
                            tracNghiem: {
                                NB: parseInt(row[5]) || 0,
                                TH: parseInt(row[7]) || 0,
                                VD: parseInt(row[9]) || 0,
                                VDC: parseInt(row[11]) || 0
                            },
                            tuLuan: {
                                NB: parseInt(row[6]) || 0,
                                TH: parseInt(row[8]) || 0,
                                VD: parseInt(row[10]) || 0,
                                VDC: parseInt(row[12]) || 0
                            },
                            chiTiet4Phan: newRows[idx] ? {
                                nhieuLuaChon: newRows[idx].mc,
                                dungSai: newRows[idx].tf,
                                traLoiNgan: newRows[idx].sa,
                                tuLuan: newRows[idx].essay
                            } : undefined,
                            tiLeDiem: parseFloat(row[13]) || 0
                        }))
                    };
                    list.push({ name: node.name, data: converted });
                }
                if (Array.isArray(node.children)) {
                    node.children.forEach((c: any) => collectFoldersWithMatrix(c));
                }
            };

            if (Array.isArray(fs?.children)) {
                fs.children.forEach((c: any) => collectFoldersWithMatrix(c));
            } else if (fs) {
                collectFoldersWithMatrix(fs);
            }
        } catch {
            // ignore
        }
        return list;
    }, [step, configMode]);

    const [headerInfo, setHeaderInfo] = useState({
        donVi: 'UBND PHƯỜNG HẢI CHÂU',
        tenTruong: 'LÊ HỒNG PHONG',
        tenKyThi: 'KIỂM TRA GIỮA KÌ I - NĂM HỌC 2026–2027',
        monHoc: 'MÔN: TIN HỌC – LỚP 7',
        thoiGian: '45 phút (không kể thời gian giao đề)',
        maDe: '101'
    });
    const [teacherName, setTeacherName] = useState<string>(() => {
        try { return localStorage.getItem('teacherName') || ''; } catch { return ''; }
    });
    const [customFileName, setCustomFileName] = useState<string>('');
    const [isFileNameManuallyEdited, setIsFileNameManuallyEdited] = useState<boolean>(false);

    useEffect(() => {
        try { localStorage.setItem('teacherName', teacherName); } catch { }
    }, [teacherName]);

    useEffect(() => {
        if (!isFileNameManuallyEdited) {
            const autoName = buildDefaultFileName(generatedTest, headerInfo, teacherName, importedMatrix);
            setCustomFileName(autoName);
        }
    }, [generatedTest, headerInfo, teacherName, importedMatrix, isFileNameManuallyEdited]);

    // --- EXAM BANK (NGÂN HÀNG ĐỀ THI) HANDLERS ---
    const handleSaveToExamBank = (customQuestions?: BankQuestion[]) => {
        const questionsToSave = customQuestions || generatedTest;
        if (!questionsToSave || questionsToSave.length === 0) {
            showNotice('Chưa có câu hỏi nào trong đề thi để lưu.');
            return;
        }
        const gradeVal = detectGradeFromContext(questionsToSave, headerInfo, importedMatrix);
        const titleVal = (customFileName || buildDefaultFileName(questionsToSave, headerInfo, teacherName, importedMatrix)).trim();

        // Bảo đảm variants lưu kèm bám theo đúng danh sách câu hỏi và đáp án đang lưu
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const isMatchingVariants = variants && variants.length > 0 &&
            variants[0]?.questions?.length === questionsToSave.length &&
            variants[0]?.questions[0]?.content === questionsToSave[0]?.content;

        const variantsToSave = isMatchingVariants
            ? variants
            : generateExamVariants(questionsToSave, availableCodes, shuffleOptions);

        const saved = saveExamDossier({
            id: currentDossierId || undefined,
            title: titleVal,
            grade: gradeVal,
            status: 'approved',
            questions: questionsToSave,
            variants: variantsToSave,
            matrixData: importedMatrix,
            headerInfo: headerInfo,
            teacherName: teacherName || 'Giáo viên',
            aiReviewScore: reviewResult?.overallScore,
            aiReviewSummary: reviewResult?.verdict
        });

        setCurrentDossierId(saved.id);
        setCurrentSimilarDossierId(null);
        setGeneratedTest(questionsToSave);
        setVariants(variantsToSave);
        showNotice(`Đã lưu đề "${saved.title}" vào Ngân hàng Đề thi!`);
    };

    const handleSaveAsNewExam = (customQuestions?: BankQuestion[]) => {
        const questionsToSave = customQuestions || generatedTest;
        if (!questionsToSave || questionsToSave.length === 0) return;
        const gradeVal = detectGradeFromContext(questionsToSave, headerInfo, importedMatrix);
        const titleVal = (customFileName || buildDefaultFileName(questionsToSave, headerInfo, teacherName, importedMatrix)).trim();

        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const isMatchingVariants = variants && variants.length > 0 &&
            variants[0]?.questions?.length === questionsToSave.length &&
            variants[0]?.questions[0]?.content === questionsToSave[0]?.content;

        const variantsToSave = isMatchingVariants
            ? variants
            : generateExamVariants(questionsToSave, availableCodes, shuffleOptions);

        const saved = saveExamDossier({
            id: undefined,
            title: `${titleVal} (Bản mới)`,
            grade: gradeVal,
            status: 'approved',
            questions: questionsToSave,
            variants: variantsToSave,
            matrixData: importedMatrix,
            headerInfo: headerInfo,
            teacherName: teacherName || 'Giáo viên'
        });

        setCurrentDossierId(saved.id);
        setCurrentSimilarDossierId(null);
        setCustomFileName(saved.title);
        setIsFileNameManuallyEdited(true);
        setGeneratedTest(questionsToSave);
        setVariants(variantsToSave);
        showNotice(`Đã lưu bản đề mới "${saved.title}" vào Ngân hàng Đề thi!`);
    };

    const normalizeExamQuestionPoints = (qs: BankQuestion[]): BankQuestion[] => {
        if (!Array.isArray(qs)) return [];
        const mcCount = qs.filter(q => q.category !== 'essay').length;
        return qs.map(q => {
            if (q.category === 'essay') {
                return { ...q, points: q.points || 1.0 };
            }
            if (mcCount === 28 && (q.points === 1.0 || q.points === 0.5)) {
                return { ...q, points: 0.25 };
            }
            return { ...q, points: q.points || 0.25 };
        });
    };

    const handleLoadDossier = (dossier: SavedExamDossier) => {
        setCurrentDossierId(dossier.id);
        setCurrentSimilarDossierId(null);
        if (dossier.teacherName) setTeacherName(dossier.teacherName);
        if (dossier.headerInfo) setHeaderInfo(dossier.headerInfo);
        if (dossier.title) {
            setCustomFileName(dossier.title);
            setIsFileNameManuallyEdited(true);
        }
        if (dossier.matrixData) setImportedMatrix(dossier.matrixData);
        if (Array.isArray(dossier.questions) && dossier.questions.length > 0) {
            const normalizedQs = normalizeExamQuestionPoints(dossier.questions);
            setGeneratedTest(normalizedQs);

            // BẢO ĐẢM VARIANTS BÁM ĐÚNG VÀO ĐỀ ĐƯỢC MỞ
            const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
            const isMatchingDossierVariants = Array.isArray(dossier.variants) &&
                dossier.variants.length > 0 &&
                dossier.variants[0]?.questions?.length === normalizedQs.length &&
                dossier.variants[0]?.questions[0]?.content === normalizedQs[0]?.content;

            const syncedVariants = isMatchingDossierVariants
                ? dossier.variants!
                : generateExamVariants(normalizedQs, availableCodes, shuffleOptions);

            setVariants(syncedVariants);
            setActiveVariantCode(syncedVariants[0]?.code || '101');
            setReviewTab('regular');
            setHsktSelectedIds(getDefaultHsktQuestionIds(normalizedQs, dossier.headerInfo || headerInfo));
            setStep('review');
            showNotice(`Đã mở đề thi "${dossier.title}"`);
        } else {
            showNotice('Đề thi này chưa có danh sách câu hỏi.');
        }
        setShowDossierRepoModal(false);
    };

    const handleQuickWordDownloadFromBank = (dossier: SavedExamDossier, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!dossier.questions || dossier.questions.length === 0) {
            showNotice('Đề thi này chưa có câu hỏi để tải Word.');
            return;
        }
        const vHeader = { ...(dossier.headerInfo || headerInfo), maDe: '101' };
        const html = generateExamWordHtml(dossier.questions, vHeader);
        const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${dossier.title || 'De_Thi'}.doc`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleDuplicateDossier = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const cloned = duplicateExamDossier(id);
        if (cloned) {
            showNotice(`Đã nhân bản thành "${cloned.title}"`);
        }
    };

    const handleDeleteDossier = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (window.confirm('Bạn có chắc muốn xóa đề thi này khỏi Ngân hàng Đề thi?')) {
            deleteExamDossier(id);
            if (currentDossierId === id) {
                setCurrentDossierId(null);
            }
            showNotice('Đã xóa đề thi khỏi Ngân hàng.');
        }
    };

    const handleExportExamBank = (singleId?: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const jsonStr = exportExamBankJson(singleId);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateStr = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = singleId ? `DeThi_${singleId}.json` : `NganHang_DeThi_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotice('Đã xuất tệp Ngân hàng Đề thi (.json) thành công!');
    };

    const handleImportExamBankFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const content = ev.target?.result as string;
            if (!content) return;
            const res = importExamBankJson(content);
            if (res.success) {
                showNotice(`Đã nhập Ngân hàng Đề thi (Thêm mới: ${res.addedCount}, Cập nhật: ${res.updatedCount})!`);
            } else {
                alert(res.error || 'Lỗi nhập tệp Ngân hàng Đề thi.');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    // --- SIMILAR EXAM BANK (KHO ĐỀ THI TƯƠNG TỰ RIÊNG BIỆT) HANDLERS ---
    const handleSaveToSimilarBank = (customQuestions?: BankQuestion[]) => {
        const questionsToSave = customQuestions || generatedTest;
        if (!questionsToSave || questionsToSave.length === 0) {
            showNotice('Chưa có câu hỏi nào trong đề thi để lưu.');
            return;
        }
        const gradeVal = detectGradeFromContext(questionsToSave, headerInfo, importedMatrix);
        let titleVal = (customFileName || buildDefaultFileName(questionsToSave, headerInfo, teacherName, importedMatrix)).trim();
        if (!titleVal.toLowerCase().includes('tương tự') && !titleVal.toLowerCase().includes('biến thể')) {
            titleVal = `${titleVal} (Đề tương tự)`;
        }

        // Bảo đảm variants lưu kèm bám theo đúng danh sách câu hỏi và đáp án của đề tương tự
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const isMatchingVariants = variants && variants.length > 0 &&
            variants[0]?.questions?.length === questionsToSave.length &&
            variants[0]?.questions[0]?.content === questionsToSave[0]?.content;

        const variantsToSave = isMatchingVariants
            ? variants
            : generateExamVariants(questionsToSave, availableCodes, shuffleOptions);

        const saved = saveSimilarExamDossier({
            id: currentSimilarDossierId || undefined,
            title: titleVal,
            grade: gradeVal,
            status: 'approved',
            questions: questionsToSave,
            variants: variantsToSave,
            matrixData: importedMatrix,
            headerInfo: headerInfo,
            teacherName: teacherName || 'Giáo viên',
            aiReviewScore: reviewResult?.overallScore,
            aiReviewSummary: reviewResult?.verdict
        });

        setCurrentSimilarDossierId(saved.id);
        setCurrentDossierId(null);
        setCustomFileName(saved.title);
        setIsFileNameManuallyEdited(true);
        setGeneratedTest(questionsToSave);
        setVariants(variantsToSave);
        showNotice(`Đã lưu thành công vào Kho Đề Tương Tự riêng biệt (không lẫn vào Đề Gốc)!`);
    };

    const handleLoadSimilarDossier = (dossier: SavedExamDossier) => {
        setCurrentSimilarDossierId(dossier.id);
        setCurrentDossierId(null);
        if (dossier.teacherName) setTeacherName(dossier.teacherName);
        if (dossier.headerInfo) setHeaderInfo(dossier.headerInfo);
        if (dossier.title) {
            setCustomFileName(dossier.title);
            setIsFileNameManuallyEdited(true);
        }
        if (dossier.matrixData) setImportedMatrix(dossier.matrixData);
        if (Array.isArray(dossier.questions) && dossier.questions.length > 0) {
            const normalizedQs = normalizeExamQuestionPoints(dossier.questions);
            setGeneratedTest(normalizedQs);

            // BẢO ĐẢM VARIANTS BÁM CHÍNH XÁC THEO ĐỀ TƯƠNG TỰ VỪA MỞ
            const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
            const isMatchingDossierVariants = Array.isArray(dossier.variants) &&
                dossier.variants.length > 0 &&
                dossier.variants[0]?.questions?.length === normalizedQs.length &&
                dossier.variants[0]?.questions[0]?.content === normalizedQs[0]?.content;

            const syncedVariants = isMatchingDossierVariants
                ? dossier.variants!
                : generateExamVariants(normalizedQs, availableCodes, shuffleOptions);

            setVariants(syncedVariants);
            setActiveVariantCode(syncedVariants[0]?.code || '101');
            setReviewTab('regular');
            setHsktSelectedIds(getDefaultHsktQuestionIds(normalizedQs, dossier.headerInfo || headerInfo));
            setStep('review');
            showNotice(`Đã mở đề tương tự "${dossier.title}" từ Kho riêng!`);
        } else {
            showNotice('Đề thi này chưa có danh sách câu hỏi.');
        }
        setShowSimilarRepoModal(false);
    };

    const handleDeleteSimilarDossier = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (window.confirm('Bạn có chắc muốn xóa đề thi này khỏi Kho Đề Tương Tự?')) {
            deleteSimilarExamDossier(id);
            if (currentSimilarDossierId === id) {
                setCurrentSimilarDossierId(null);
            }
            showNotice('Đã xóa đề thi khỏi Kho Đề Tương Tự.');
        }
    };

    const handleDuplicateSimilarDossier = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const cloned = duplicateSimilarExamDossier(id);
        if (cloned) {
            showNotice(`Đã nhân bản đề tương tự thành "${cloned.title}"`);
        }
    };

    const handleExportSimilarBank = (singleId?: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const jsonStr = exportSimilarExamBankJson(singleId);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateStr = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = singleId ? `DeTuongTu_${singleId}.json` : `Kho_DeThi_TuongTu_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotice('Đã xuất Kho Đề Tương Tự (.json) thành công!');
    };

    const handleImportSimilarBankFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const content = ev.target?.result as string;
            if (!content) return;
            const res = importSimilarExamBankJson(content);
            if (res.success) {
                showNotice(`Đã nhập Kho Đề Tương Tự (Thêm mới: ${res.addedCount}, Cập nhật: ${res.updatedCount})!`);
            } else {
                alert(res.error || 'Lỗi nhập tệp Kho Đề Tương Tự.');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    // --- UPLOAD & RECOVER EXAM HANDLERS ---
    const handleLoadUploadedExam = (parsed: ParsedExamResult) => {
        const normalizedQs = normalizeExamQuestionPoints(parsed.questions as BankQuestion[]);
        setGeneratedTest(normalizedQs);
        if (parsed.headerInfo) {
            setHeaderInfo(prev => ({
                ...prev,
                ...parsed.headerInfo,
                tenKyThi: parsed.title || parsed.headerInfo.tenKyThi || prev.tenKyThi
            }));
        }
        if (parsed.title) {
            setCustomFileName(parsed.title);
            setIsFileNameManuallyEdited(true);
        }
        if (parsed.matrixData) {
            setImportedMatrix(parsed.matrixData);
        }
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const newVariants = parsed.variants && parsed.variants.length > 0
            ? parsed.variants
            : generateExamVariants(normalizedQs, availableCodes, shuffleOptions);
        setVariants(newVariants);
        setActiveVariantCode(newVariants[0]?.code || '101');
        setHsktSelectedIds(getDefaultHsktQuestionIds(normalizedQs, parsed.headerInfo || headerInfo));
        setCurrentDossierId(null);
        setCurrentSimilarDossierId(null);
        setReviewTab('regular');
        setStep('review');
        showNotice(`Đã tải lên và mở đề thi "${parsed.title}" (${normalizedQs.length} câu) thành công!`);
    };

    const handleSaveUploadedExamToMainBank = (parsed: ParsedExamResult) => {
        const normalizedQs = normalizeExamQuestionPoints(parsed.questions as BankQuestion[]);
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const variantsToSave = parsed.variants && parsed.variants.length > 0
            ? parsed.variants
            : generateExamVariants(normalizedQs, availableCodes, shuffleOptions);

        const saved = saveExamDossier({
            id: undefined,
            title: parsed.title || 'Đề thi tải lên',
            grade: parsed.grade || '8',
            status: 'approved',
            questions: normalizedQs,
            variants: variantsToSave,
            matrixData: parsed.matrixData || importedMatrix,
            headerInfo: { ...headerInfo, ...parsed.headerInfo, tenKyThi: parsed.title || headerInfo.tenKyThi },
            teacherName: teacherName || 'Giáo viên'
        });

        setCurrentDossierId(saved.id);
        setCurrentSimilarDossierId(null);
        setGeneratedTest(normalizedQs);
        setVariants(variantsToSave);
        setActiveVariantCode(variantsToSave[0]?.code || '101');
        setCustomFileName(saved.title);
        setIsFileNameManuallyEdited(true);
        if (saved.headerInfo) setHeaderInfo(saved.headerInfo);
        setHsktSelectedIds(getDefaultHsktQuestionIds(normalizedQs, saved.headerInfo));
        setReviewTab('regular');
        setStep('review');
        showNotice(`Đã lưu thành công đề "${saved.title}" vào Kho Đề Gốc!`);
    };

    const handleSaveUploadedExamToSimilarBank = (parsed: ParsedExamResult) => {
        const normalizedQs = normalizeExamQuestionPoints(parsed.questions as BankQuestion[]);
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const variantsToSave = parsed.variants && parsed.variants.length > 0
            ? parsed.variants
            : generateExamVariants(normalizedQs, availableCodes, shuffleOptions);

        let titleVal = parsed.title || 'Đề tương tự tải lên';
        if (!titleVal.toLowerCase().includes('tương tự') && !titleVal.toLowerCase().includes('biến thể')) {
            titleVal = `${titleVal} (Đề tương tự)`;
        }

        const saved = saveSimilarExamDossier({
            id: undefined,
            title: titleVal,
            grade: parsed.grade || '8',
            status: 'approved',
            questions: normalizedQs,
            variants: variantsToSave,
            matrixData: parsed.matrixData || importedMatrix,
            headerInfo: { ...headerInfo, ...parsed.headerInfo, tenKyThi: titleVal },
            teacherName: teacherName || 'Giáo viên'
        });

        setCurrentSimilarDossierId(saved.id);
        setCurrentDossierId(null);
        setGeneratedTest(normalizedQs);
        setVariants(variantsToSave);
        setActiveVariantCode(variantsToSave[0]?.code || '101');
        setCustomFileName(saved.title);
        setIsFileNameManuallyEdited(true);
        if (saved.headerInfo) setHeaderInfo(saved.headerInfo);
        setHsktSelectedIds(getDefaultHsktQuestionIds(normalizedQs, saved.headerInfo));
        setReviewTab('regular');
        setStep('review');
        showNotice(`Đã lưu thành công đề "${saved.title}" vào Kho Đề Tương Tự!`);
    };

    const [bulkPoints, setBulkPoints] = useState(0.25);
    const [bulkPointsTL, setBulkPointsTL] = useState(1.0);

    // Re-generate variants when base test, variantCount, or shuffleOptions change
    useEffect(() => {
        if (generatedTest.length > 0) {
            const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
            const newVariants = generateExamVariants(generatedTest, availableCodes, shuffleOptions);
            setVariants(newVariants);
            if (!availableCodes.includes(activeVariantCode)) {
                setActiveVariantCode(availableCodes[0] || '101');
            }
        }
    }, [generatedTest, variantCount, shuffleOptions]);

    // Close swap menu when clicking outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (swapMenuRef.current && !swapMenuRef.current.contains(event.target as Node)) {
                setIsSwapMenuOpen(false);
            }
        }
        if (isSwapMenuOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [isSwapMenuOpen]);

    // Active question bank for current exam context
    const activeBank = useMemo(() => {
        const targetGrade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const byGrade = bank.filter(q => !q.grade || String(q.grade) === targetGrade);
        const criteriaFiltered = filterQuestionsByActiveCriteria(byGrade, targetGrade).valid;
        if (criteriaFiltered.length > 0) return criteriaFiltered;
        if (byGrade.length > 0) return byGrade;
        return bank;
    }, [bank, generatedTest, headerInfo, importedMatrix]);

    // Active questions based on selected variant tab
    const activeQuestions = useMemo(() => {
        if (variants.length === 0) return generatedTest;
        const currentV = variants.find(v => v.code === activeVariantCode);
        return currentV ? currentV.questions : generatedTest;
    }, [variants, activeVariantCode, generatedTest]);

    // Tự động khởi tạo danh sách câu hỏi HSKT khi đề thi thay đổi mà chưa có lựa chọn HSKT
    useEffect(() => {
        if (generatedTest.length > 0) {
            if (hsktTest.length === 0) {
                const built = buildHsktExamQuestions(generatedTest, activeBank, headerInfo, 28);
                setHsktTest(built);
                setHsktSelectedIds(built.map(q => String(q.id)));
            } else {
                const validIds = new Set(hsktTest.map(q => String(q.id)));
                const currentValid = hsktSelectedIds.filter(id => validIds.has(id));
                if (currentValid.length === 0) {
                    setHsktSelectedIds(hsktTest.map(q => String(q.id)));
                }
            }
        }
    }, [generatedTest, activeBank]);

    // Danh sách câu hỏi dành riêng cho Đề HSKT (đã lọc và áp điểm HSKT)
    const activeHsktQuestions = useMemo(() => {
        const baseList = hsktTest.length > 0 ? hsktTest : generatedTest;
        const selectedSet = new Set(hsktSelectedIds.map(String));
        const filtered = hsktSelectedIds.length > 0
            ? baseList.filter(q => selectedSet.has(String(q.id)))
            : baseList;

        return filtered.map(q => ({
            ...q,
            points: hsktPointMap[String(q.id)] ?? (q.category === 'essay' ? (q.points || 1.0) : 0.25)
        }));
    }, [hsktTest, generatedTest, hsktSelectedIds, hsktPointMap]);

    const toggleHsktQuestion = (qId: string) => {
        const strId = String(qId);
        setHsktSelectedIds(prev =>
            prev.includes(strId) ? prev.filter(id => id !== strId) : [...prev, strId]
        );
    };

    const applyHsktPreset = (preset: 'yccd' | 'nb' | 'nb_th' | 'all') => {
        if (preset === 'yccd') {
            const built = buildHsktExamQuestions(activeQuestions, activeBank, headerInfo, 28);
            setHsktTest(built);
            setHsktSelectedIds(built.map(q => String(q.id)));
            const mcCount = built.filter(q => q.category !== 'essay').length;
            showNotice(`Đã chọn ${mcCount} câu trắc nghiệm HSKT (các YCCĐ không giảm tải tự động tăng số lượng câu)!`);
        } else if (preset === 'nb') {
            const nbFromExam = activeQuestions.filter(q => (q.level || 'NB') === 'NB' && q.category !== 'essay');
            const usedIds = new Set(nbFromExam.map(q => String(q.id)));
            const extraNb = activeBank.filter(b => b.category !== 'essay' && (b.level || 'NB') === 'NB' && !usedIds.has(String(b.id)));
            const fullNb = [...nbFromExam, ...extraNb].slice(0, 28);
            setHsktTest(fullNb);
            setHsktSelectedIds(fullNb.map(q => String(q.id)));
            showNotice(`Đã chọn ${fullNb.length} câu mức Nhận biết (NB) cho Đề HSKT!`);
        } else if (preset === 'nb_th') {
            const nbThFromExam = activeQuestions.filter(q => ['NB', 'TH'].includes((q.level || 'NB').toUpperCase()) && q.category !== 'essay');
            const usedIds = new Set(nbThFromExam.map(q => String(q.id)));
            const extraNbTh = activeBank.filter(b => b.category !== 'essay' && ['NB', 'TH'].includes((b.level || 'NB').toUpperCase()) && !usedIds.has(String(b.id)));
            const fullNbTh = [...nbThFromExam, ...extraNbTh].slice(0, 28);
            setHsktTest(fullNbTh);
            setHsktSelectedIds(fullNbTh.map(q => String(q.id)));
            showNotice(`Đã chọn ${fullNbTh.length} câu mức Nhận biết & Thông hiểu cho Đề HSKT!`);
        } else {
            setHsktTest(generatedTest);
            setHsktSelectedIds(generatedTest.map(q => String(q.id)));
            showNotice('Đã chọn toàn bộ câu hỏi vào Đề HSKT!');
        }
    };

    const applyHsktPointsPreset = (mode: 'keep' | 'scale10') => {
        if (mode === 'keep') {
            setHsktPointMap({});
            showNotice('Đã đặt lại điểm gốc (0,25đ/câu TN, 1,0đ/câu TL) cho Đề HSKT.');
            return;
        }
        const selectedSet = new Set(hsktSelectedIds.map(String));
        const hsktQs = generatedTest.filter(q => selectedSet.has(String(q.id)));
        if (hsktQs.length === 0) return;

        const mcQs = hsktQs.filter(q => q.category !== 'essay');
        const essayQs = hsktQs.filter(q => q.category === 'essay');
        const newMap: Record<string, number> = {};

        if (essayQs.length === 0) {
            const ptPerMc = Number((10 / mcQs.length).toFixed(2));
            mcQs.forEach(q => { newMap[String(q.id)] = ptPerMc; });
        } else if (mcQs.length === 0) {
            const ptPerEs = Number((10 / essayQs.length).toFixed(2));
            essayQs.forEach(q => { newMap[String(q.id)] = ptPerEs; });
        } else {
            const targetEssayTotal = Math.min(3.0, essayQs.length * 1.0);
            const targetMcTotal = 10.0 - targetEssayTotal;
            const ptPerMc = Number((targetMcTotal / mcQs.length).toFixed(2));
            const ptPerEs = Number((targetEssayTotal / essayQs.length).toFixed(2));
            mcQs.forEach(q => { newMap[String(q.id)] = ptPerMc; });
            essayQs.forEach(q => { newMap[String(q.id)] = ptPerEs; });
        }
        setHsktPointMap(newMap);
        showNotice('Đã tự động quy đổi thang điểm Đề HSKT về 10,0 điểm!');
    };

    const updateHsktPoint = (qId: string, val: number) => {
        setHsktPointMap(prev => ({
            ...prev,
            [String(qId)]: val
        }));
    };

    const handleDownloadHsktWord = (section: 'both' | 'exam_only' | 'grading_only') => {
        if (activeHsktQuestions.length === 0) {
            alert('Vui lòng chọn ít nhất 1 câu hỏi cho Đề HSKT.');
            return;
        }
        const vHeader = { ...headerInfo, maDe: activeVariantCode };
        const html = generateHsktExamWordHtml(activeHsktQuestions, vHeader, section);
        const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const baseName = (customFileName || buildDefaultFileName(activeQuestions, headerInfo, teacherName, importedMatrix)).trim();
        const suffix = section === 'exam_only' ? 'De_HSKT' : section === 'grading_only' ? 'Bieu_Mau_Cham_HSKT' : 'De_Va_HDC_HSKT';
        a.download = `${suffix}_${baseName}.doc`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // Filtered Saved Exams
    const filteredSavedExams = useMemo(() => {
        return allSavedExams.filter(exam => {
            const matchGrade = examGradeFilter === 'all' || String(exam.grade) === examGradeFilter;
            const q = examSearchQuery.trim().toLowerCase();
            const matchQuery = !q || exam.title.toLowerCase().includes(q) || (exam.headerInfo?.tenKyThi || '').toLowerCase().includes(q);
            return matchGrade && matchQuery;
        });
    }, [allSavedExams, examGradeFilter, examSearchQuery]);

    // Filtered Saved Similar Exams
    const filteredSavedSimilarExams = useMemo(() => {
        return allSavedSimilarExams.filter(exam => {
            const matchGrade = similarGradeFilter === 'all' || String(exam.grade) === similarGradeFilter;
            const q = similarSearchQuery.trim().toLowerCase();
            const matchQuery = !q || exam.title.toLowerCase().includes(q) || (exam.headerInfo?.tenKyThi || '').toLowerCase().includes(q);
            return matchGrade && matchQuery;
        });
    }, [allSavedSimilarExams, similarGradeFilter, similarSearchQuery]);

    // --- STEP 1: UPLOAD OR LOAD QUESTION BANK ---
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const readers = Array.from(files).map((file) => new Promise<any>((resolve) => {
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const target = evt.target as FileReader;
                    if (target?.result) {
                        resolve(JSON.parse(target.result as string));
                    } else {
                        resolve(null);
                    }
                } catch { resolve(null); }
            };
            reader.readAsText(file as Blob);
        }));

        Promise.all(readers).then(results => {
            const newQuestions: BankQuestion[] = [];
            results.forEach(data => {
                if (!data) return;
                const lessonName = data.info?.lesson || data.thongTinChung?.bai || 'Bài chung';
                const gradeName = data.info?.grade || '';
                const qs = data.questions || data.tracNghiem || [];
                if (data.tuLuan) qs.push(...data.tuLuan);

                if (Array.isArray(qs)) {
                    qs.forEach((q: any) => {
                        const rawLevel = q.level || q.mucDo || 'NB';
                        const normalizedQ: BankQuestion = {
                            id: q.id || Math.random().toString(36),
                            category: q.category || (q.loai === 'tu-luan' ? 'essay' : 'mc'),
                            questionType: q.questionType || (q.category === 'essay' ? 'essay' : 'multiple-choice'),
                            level: normalizeLevel(rawLevel),
                            criteria: q.criteria || q.tieuChi || '',
                            content: q.content || q.noiDung || '',
                            options: q.options || q.luaChon || [],
                            answer: q.answer || q.dapAn || '',
                            image: q.image || undefined,
                            grade: q.grade || gradeName,
                            lesson: q.lesson || lessonName,
                            uniqueId: Math.random()
                        };
                        newQuestions.push(normalizedQ);
                    });
                }
            });

            // Merge with existing internal Question Bank so uploaded questions are also saved!
            const { valid: validNewQuestions } = filterQuestionsByActiveCriteria(newQuestions);
            const combined = [...bank, ...validNewQuestions];
            const uniqueMap = new Map();
            combined.forEach(q => {
                const key = (q.content || '').trim().toLowerCase();
                if (!uniqueMap.has(key)) uniqueMap.set(key, q);
            });

            const rawQuestions = Array.from(uniqueMap.values());
            const migrated = filterQuestionsByActiveCriteria(splitLegacyTrueFalseQuestions(rawQuestions as any)).valid;
            setBank(migrated as any);

            // Also persist into primary Question Bank storage
            const stored = loadQuestionBank().data || [];
            const storedMap = new Map();
            stored.forEach(q => storedMap.set((q.content || '').trim().toLowerCase(), q));
            migrated.forEach(q => storedMap.set((q.content || '').trim().toLowerCase(), q));
            saveQuestionBank(Array.from(storedMap.values()), { force: true });

            const detectedG = detectGradeFromContext(migrated, headerInfo);
            setHeaderInfo(prev => ({
                ...prev,
                monHoc: `MÔN: TIN HỌC – LỚP ${detectedG}`
            }));
            if (migrated.length > 0) {
                showNotice(`Đã nạp và đồng bộ ${migrated.length} câu hỏi vào Ngân hàng!`);
                setStep('config');
            }
        });
    };

    // --- STEP 2: CONFIGURATION ---
    const availableStats = useMemo(() => {
        const stats: Record<string, Record<string, number>> = {};
        bank.forEach(q => {
            if (!stats[q.lesson]) stats[q.lesson] = { NB: 0, TH: 0, VD: 0, VDC: 0 };
            const lvl = q.level as 'NB' | 'TH' | 'VD' | 'VDC';
            if (stats[q.lesson][lvl] !== undefined) stats[q.lesson][lvl]++;
        });
        return stats;
    }, [bank]);

    const handleManualConfigChange = (lesson: string, level: string, val: string) => {
        const num = parseInt(val) || 0;
        setManualConfig(prev => ({
            ...prev,
            [lesson]: {
                ...(prev[lesson] || { NB: 0, TH: 0, VD: 0, VDC: 0 }),
                [level]: num
            }
        }));
    };

    const handleAutoDistributeManualConfig = () => {
        const lessons = Object.keys(availableStats).sort();
        if (lessons.length === 0) return;

        const nextConfig: Record<string, Record<string, number>> = {};
        lessons.forEach(l => {
            nextConfig[l] = { NB: 0, TH: 0, VD: 0, VDC: 0 };
        });

        const isFinal = /cuối\s*k[ỳì]|học\s*k[ỳì]\s*(i{1,3}|iv|v|\d+)|hk\s*(i{1,3}|iv|v|\d+)/i.test(
            headerInfo.tenKyThi || importedMatrix?.thongTinChung?.tenDe || ''
        );
        const targetG = detectGradeFromContext([], headerInfo, importedMatrix);
        const gradeCurriculum = CURRICULUM.lessonData[targetG as keyof typeof CURRICULUM.lessonData] || [];
        const isLessonNew = (lessonName: string): boolean => {
            if (importedMatrix?.chiTiet) {
                const row = importedMatrix.chiTiet.find(r => {
                    const b = (r.thongTinChung.bai || '').toLowerCase().trim();
                    const nd = (r.thongTinChung.noiDung || '').toLowerCase().trim();
                    const lNorm = lessonName.toLowerCase().trim();
                    return (b && (lNorm.includes(b) || b.includes(lNorm))) ||
                        (nd && (lNorm.includes(nd) || nd.includes(lNorm)));
                });
                if (row) {
                    const isOld = Boolean(row.thongTinChung.daThi || (row.thongTinChung.soTietDaThi && row.thongTinChung.soTietDaThi > 0));
                    return !isOld;
                }
            }
            if (gradeCurriculum.length > 0) {
                const lNorm = lessonName.toLowerCase().trim();
                const idx = gradeCurriculum.findIndex(c => {
                    const cNorm = c.toLowerCase().trim();
                    return lNorm.includes(cNorm) || cNorm.includes(lNorm);
                });
                if (idx !== -1) {
                    return idx >= Math.floor(gradeCurriculum.length / 2);
                }
            }
            const m = lessonName.match(/bài\s*(\d+)/i);
            if (m) {
                return parseInt(m[1]) >= 4;
            }
            return true;
        };

        // Mục tiêu chuẩn 4 - 3 - 3 (16 Biết : 12 Hiểu : 3 Vận dụng)
        const levelTargets: Record<'NB' | 'TH' | 'VD', number> = {
            NB: 16,
            TH: 12,
            VD: 3
        };

        // Chia đều từng mức độ qua các bài học theo nguyên lý Min-Max
        // Khi Cuối kỳ, mức Vận dụng (VD) BẮT BUỘC ưu tiên chọn các bài mới chưa ra kiểm tra (nếu bài mới có vận dụng)
        (['VD', 'TH', 'NB'] as const).forEach(lvl => {
            let rem = levelTargets[lvl];
            let guard = 0;
            while (rem > 0 && guard < 500) {
                guard++;
                const candidates = lessons.filter(
                    l => (availableStats[l]?.[lvl] || 0) > (nextConfig[l]?.[lvl] || 0)
                );
                if (candidates.length === 0) break;

                candidates.sort((a, b) => {
                    // Ưu tiên bài mới cho mức Vận dụng trong đề Cuối kỳ (nếu bài mới có câu hỏi Vận dụng)
                    if (isFinal && lvl === 'VD') {
                        const newA = isLessonNew(a) ? 1 : 0;
                        const newB = isLessonNew(b) ? 1 : 0;
                        if (newA !== newB) return newB - newA;
                    }

                    const cntLvlA = nextConfig[a][lvl] || 0;
                    const cntLvlB = nextConfig[b][lvl] || 0;
                    if (cntLvlA !== cntLvlB) return cntLvlA - cntLvlB;

                    const totalA = (nextConfig[a].NB || 0) + (nextConfig[a].TH || 0) + (nextConfig[a].VD || 0) + (nextConfig[a].VDC || 0);
                    const totalB = (nextConfig[b].NB || 0) + (nextConfig[b].TH || 0) + (nextConfig[b].VD || 0) + (nextConfig[b].VDC || 0);
                    if (totalA !== totalB) return totalA - totalB;

                    const availA = (availableStats[a]?.[lvl] || 0) - cntLvlA;
                    const availB = (availableStats[b]?.[lvl] || 0) - cntLvlB;
                    return availB - availA;
                });

                const pick = candidates[0];
                nextConfig[pick][lvl] = (nextConfig[pick][lvl] || 0) + 1;
                rem--;
            }
        });

        setManualConfig(nextConfig);
    };

    const applyMatrixData = (data: ImportedMatrixData) => {
        setImportedMatrix(data);
        const detectedG = detectGradeFromContext([], null, data);
        setHeaderInfo(prev => ({
            ...prev,
            tenKyThi: data.thongTinChung?.tenDe || prev.tenKyThi,
            monHoc: `MÔN: TIN HỌC – LỚP ${detectedG}`
        }));
        setSelectedGradeFilter(detectedG);
        loadInternalQuestionBank(detectedG, false);
    };

    const handleMatrixUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target?.result as string);
                if (data.chiTiet && Array.isArray(data.chiTiet)) {
                    applyMatrixData(data);
                } else {
                    alert("File JSON không đúng cấu trúc Ma trận.");
                }
            } catch {
                alert("Lỗi đọc file JSON.");
            }
        };
        reader.readAsText(file);
    };

    // --- LESSON & CRITERIA STRICT MATCHING HELPERS ---
    /**
     * So khớp chính xác bài học (ĐÚNG BÀI 100%)
     * Bảo đảm tuyệt đối không bị nhận nhầm ví dụ Bài 1 với Bài 10, Bài 11, Bài 2...
     */
    const isLessonStrictMatch = (lessonA: string, lessonB: string, grade?: string, depth = 0): boolean => {
        if (!lessonA || !lessonB || depth > 1) return false;
        if (lessonA.trim() === lessonB.trim()) return true;

        const normA = normalizeLessonString(lessonA);
        const normB = normalizeLessonString(lessonB);
        if (normA && normB && normA === normB) return true;

        // 1. Nếu cả 2 đều có số bài học ("Bài 1", "Bài 2", "Bài 10", ...): BẮT BUỘC số bài phải giống nhau
        const numA = extractLessonNumber(lessonA);
        const numB = extractLessonNumber(lessonB);
        if (numA && numB) {
            return numA.toLowerCase() === numB.toLowerCase();
        }

        const effectiveG = grade ? (grade.match(/\d+/)?.[0] || grade).trim() : '8';
        const canA = resolveCanonicalLessonName(effectiveG, lessonA);
        const canB = resolveCanonicalLessonName(effectiveG, lessonB);
        if (canA && canB && normalizeLessonString(canA) === normalizeLessonString(canB)) {
            return true;
        }

        const canNumA = extractLessonNumber(canA);
        const canNumB = extractLessonNumber(canB);
        if (canNumA && canNumB) {
            return canNumA.toLowerCase() === canNumB.toLowerCase();
        }

        // 2. So sánh sau khi loại bỏ tiền tố "Bài X:"
        const cleanA = normA.replace(/^bài\s*\d+[a-z]?\s*[:\.]?\s*/i, '').trim();
        const cleanB = normB.replace(/^bài\s*\d+[a-z]?\s*[:\.]?\s*/i, '').trim();
        if (cleanA && cleanB && cleanA === cleanB) return true;
        if (cleanA.length > 6 && cleanB.length > 6 && (cleanA.includes(cleanB) || cleanB.includes(cleanA))) {
            return true;
        }

        // 3. Nếu một bên là tên đơn vị kiến thức/chủ đề con trong ma trận (chỉ mở rộng ở cấp 0 để ngăn chặn đệ quy vô hạn)
        if (depth === 0) {
            const subLessonsA = getLessonsForSubTopic(effectiveG, lessonA).filter(l => l && normalizeLessonString(l) !== normA);
            const subLessonsB = getLessonsForSubTopic(effectiveG, lessonB).filter(l => l && normalizeLessonString(l) !== normB);
            if (subLessonsA.length > 0) {
                if (subLessonsA.some(l => isLessonStrictMatch(l, lessonB, effectiveG, depth + 1))) return true;
            }
            if (subLessonsB.length > 0) {
                if (subLessonsB.some(l => isLessonStrictMatch(lessonA, l, effectiveG, depth + 1))) return true;
            }
        }

        return false;
    };

    /**
     * So khớp tiêu chí Yêu cầu cần đạt (ĐÚNG TIÊU CHÍ YCCĐ 100%)
     */
    const isCriterionStrictMatch = (b: BankQuestion, q: BankQuestion, grade: string): boolean => {
        // Phải đúng bài học trước tiên - không bao giờ so khớp tiêu chí giữa 2 bài khác nhau
        if (!isLessonStrictMatch(b.lesson, q.lesson, grade)) {
            return false;
        }

        // 1. So khớp theo canonical criterion key chuẩn hóa theo bài học (ví dụ: "2:::1.1", "1:::1.1")
        const keyQ = getCanonicalCriterionKeyForQuestion(q, grade, q.lesson);
        const keyB = getCanonicalCriterionKeyForQuestion(b, grade, b.lesson);
        if (keyQ && keyB && keyQ !== 'general:::default' && keyB !== 'general:::default') {
            if (keyQ === keyB) return true;
        }

        // 2. So khớp theo mã số tiêu chí (ví dụ: "1.1", "2.1")
        const codeQ = (q.criteria || '').match(/\b(\d+\.\d+)\b/)?.[1] || q.curriculum?.requirementId;
        const codeB = (b.criteria || '').match(/\b(\d+\.\d+)\b/)?.[1] || b.curriculum?.requirementId;
        if (codeQ && codeB) {
            return codeQ === codeB;
        }

        // 3. So khớp ngữ nghĩa YCCĐ nếu cả hai có văn bản
        if (q.criteria && b.criteria) {
            if (areCriteriaSemanticallySame(q.criteria, b.criteria)) return true;
            const normQ = normalizeCriterionText(q.criteria);
            const normB = normalizeCriterionText(b.criteria);
            if (normQ && normB && (normQ === normB || normQ.includes(normB) || normB.includes(normQ))) return true;
        }

        // 4. Nếu q không có thông tin tiêu chí thì coi như khớp
        if (!q.criteria && !q.curriculum?.requirementId) {
            return true;
        }

        return false;
    };

    // --- MAIN GENERATION LOGIC ---
    const generateTest = () => {
        const selected: BankQuestion[] = [];
        const missing: { lesson: string; level: string; count: number; questionType?: string; criteriaText?: string }[] = [];
        const usedIds = new Set<string>();

        const matchesPreferredType = (
            q: BankQuestion,
            preferredQuestionType: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay'
        ) => {
            const sub = getQuestionSubtype(q);
            if (preferredQuestionType === 'short-answer') {
                return sub === 'short-answer';
            }
            if (preferredQuestionType === 'true-false') {
                // Dạng Đúng - Sai bao gồm cả Đúng/Sai tình huống và Đúng/Sai nhiều đáp án đúng (hai loại là 1 dạng chung)
                return sub === 'true-false' || sub === 'multiple-answer';
            }
            if (preferredQuestionType === 'multiple-choice') {
                // Nhóm Trắc nghiệm 1 đáp án đúng (4 chọn 1)
                return sub === 'single-choice';
            }
            return sub === 'essay';
        };

        // Chuẩn hóa chuỗi để so khớp tên bài / đơn vị kiến thức chính xác bất kể dấu chấm, hai chấm, gạch ngang
        const normalizeTextKey = (str: string) =>
            (str || '')
                .toLowerCase()
                .replace(/^(chủ đề\s+[a-z0-9]+[\.\:\-]?\s*)/i, '')
                .replace(/^(\d+[\.\)]\s*)/, '')
                .replace(/[:\.\-–—,;()]/g, ' ')
                .replace(/\bthông dụng\b/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();

        const extractLessonCode = (str: string): string | null => {
            const m = (str || '').match(/\bbài\s*(\d+[ab]?)\b/i);
            return m ? m[1].toLowerCase() : null;
        };

        const targetGrade = detectGradeFromContext([], headerInfo, importedMatrix);

        // Lấy câu hỏi từ kho câu hỏi nội bộ cho đúng khối targetGrade
        let currentActiveBank: BankQuestion[] = filterQuestionsByActiveCriteria(
            bank.filter(q => String(q.grade) === targetGrade),
            targetGrade
        ).valid;
        if (currentActiveBank.length === 0) {
            const res = loadQuestionBank();
            if (res.data && res.data.length > 0) {
                const tagged = splitLegacyTrueFalseQuestions(res.data.map(autoTagQuestion));
                const byGrade = tagged.filter(q => String(q.grade) === targetGrade);
                const validByCriteria = filterQuestionsByActiveCriteria(byGrade, targetGrade).valid;
                currentActiveBank = validByCriteria.map(q => ({
                    ...q,
                    level: normalizeLevel(q.level),
                    lesson: q.lesson || 'Bài chung',
                    uniqueId: Math.random()
                }));
            }
            if (currentActiveBank.length === 0) {
                currentActiveBank = activeBank;
            }
        }

        // Xây dựng tập hợp các Bài học (KNTT) tương ứng với một dòng Ma trận (dựa trên cả `bai`, `noiDung` và `chuong`)
        const getMatchedLessonsForRow = (lessonName: string, subTopicName?: string, mainTopicName?: string): {
            lessonTitles: Set<string>;
            lessonCodes: Set<string>;
            reqIds: Set<string>;
        } => {
            const lessonTitles = new Set<string>();
            const lessonCodes = new Set<string>();
            const reqIds = new Set<string>();

            const candidates = [lessonName, subTopicName].filter(Boolean) as string[];
            candidates.forEach(c => {
                lessonTitles.add(normalizeTextKey(c));
                const code = extractLessonCode(c);
                if (code) lessonCodes.add(code);
            });

            const normSub = normalizeTextKey(subTopicName || lessonName);
            const normMain = normalizeTextKey(mainTopicName || '');

            // Tìm trong CANONICAL_REQUIREMENTS các YCCĐ thuộc đơn vị kiến thức (`subTopicName`) này
            CANONICAL_REQUIREMENTS.forEach(req => {
                if (String(req.grade) !== String(targetGrade)) return;
                const reqSubNorm = normalizeTextKey(req.subTopicName);
                if (
                    reqSubNorm &&
                    normSub &&
                    (reqSubNorm.includes(normSub) || normSub.includes(reqSubNorm))
                ) {
                    reqIds.add(req.id);
                }
            });

            // Từ reqIds suy ra các bài học trong KNTT_LESSON_MAPPINGS
            if (reqIds.size > 0) {
                KNTT_LESSON_MAPPINGS.forEach(m => {
                    if (String(m.grade) !== String(targetGrade)) return;
                    if (m.requirementIds.some(id => reqIds.has(id))) {
                        lessonTitles.add(normalizeTextKey(m.lessonTitle));
                        const code = extractLessonCode(m.lessonNumber) || extractLessonCode(m.lessonTitle);
                        if (code) lessonCodes.add(code);
                    }
                });
            }

            // Nếu vẫn chưa ánh xạ được qua subTopic, thử ánh xạ theo Chủ đề lớn (topicName)
            if (reqIds.size === 0 && normMain) {
                const topicReqIds = new Set<string>();
                CANONICAL_REQUIREMENTS.forEach(req => {
                    if (String(req.grade) !== String(targetGrade)) return;
                    const reqTopicNorm = normalizeTextKey(req.topicName);
                    if (reqTopicNorm && (reqTopicNorm.includes(normMain) || normMain.includes(reqTopicNorm))) {
                        topicReqIds.add(req.id);
                    }
                });
                KNTT_LESSON_MAPPINGS.forEach(m => {
                    if (String(m.grade) !== String(targetGrade)) return;
                    if (m.requirementIds.some(id => topicReqIds.has(id))) {
                        lessonTitles.add(normalizeTextKey(m.lessonTitle));
                        const code = extractLessonCode(m.lessonNumber) || extractLessonCode(m.lessonTitle);
                        if (code) lessonCodes.add(code);
                    }
                });
            }

            return { lessonTitles, lessonCodes, reqIds };
        };

        const doesQuestionMatchRow = (
            q: BankQuestion,
            lessonName: string,
            subTopicName?: string,
            mainTopicName?: string
        ): boolean => {
            // Ràng buộc nghiêm ngặt: Tuyệt đối không lấy câu hỏi của khối khác (ví dụ: đề khối 8 không bao giờ lấy câu hỏi khối 7)
            if (q.grade && String(q.grade) !== String(targetGrade)) {
                return false;
            }

            const qLessonRaw = (q.lesson || '').trim();
            if (!qLessonRaw) return false;

            // 1. Khớp bài học chính xác tuyệt đối:
            if (lessonName && isLessonStrictMatch(qLessonRaw, lessonName, targetGrade)) {
                return true;
            }
            if (subTopicName && isLessonStrictMatch(qLessonRaw, subTopicName, targetGrade)) {
                return true;
            }

            // 2. Kiểm tra qua mapping YCCĐ chính thức của chương trình
            const { lessonCodes, reqIds } = getMatchedLessonsForRow(lessonName, subTopicName, mainTopicName);
            if (q.curriculum?.requirementId && reqIds.has(q.curriculum.requirementId)) {
                return true;
            }

            // 3. Khớp mã số bài học (bảo đảm không nhận nhầm Bài 1 với Bài 10, 11, 12)
            const qCode = extractLessonCode(qLessonRaw);
            if (qCode && lessonCodes.has(qCode)) {
                return true;
            }

            return false;
        };

        const isLevelMatch = (qLevel: string, targetLevel: string): boolean => {
            if (qLevel === targetLevel) return true;
            // Trong cấu trúc mới 3 mức độ (Biết, Hiểu, Vận dụng), mức Vận dụng (VD) bao gồm cả Vận dụng cao (VDC)
            if (targetLevel === 'VD' && qLevel === 'VDC') return true;
            if (targetLevel === 'VDC' && qLevel === 'VD') return true;
            return false;
        };

        // Theo dõi các YCCĐ đã được sử dụng bởi từng loại câu hỏi (multiple-choice, true-false, short-answer, essay)
        // để khi lấy câu hỏi cho loại câu hỏi khác sẽ ưu tiên YCCĐ khác, hạn chế tối đa cùng 1 YCCĐ có 2 loại câu hỏi
        const criterionTypesUsed = new Map<string, Set<string>>();
        const criterionCountByType = new Map<string, Map<string, number>>();

        // Theo dõi tần suất các loại câu hỏi đã chọn cho từng mức độ nhận thức (NB, TH, VD)
        // RÀNG BUỘC CỐT LÕI: "Nếu mức độ của loại nào đã ra rồi thì nếu cùng mức độ cần ưu tiên loại câu hỏi khác"
        const levelTypeCounts = new Map<string, Map<QuestionSubtype, number>>();
        const recordPickedLevelType = (lvl: string, sub: QuestionSubtype) => {
            const normalizedLvl = lvl === 'VDC' ? 'VD' : lvl;
            if (!levelTypeCounts.has(normalizedLvl)) {
                levelTypeCounts.set(normalizedLvl, new Map());
            }
            const m = levelTypeCounts.get(normalizedLvl)!;
            m.set(sub, (m.get(sub) || 0) + 1);
        };

        const recordPickedCriterion = (q: BankQuestion, effectiveType: string, effectiveLesson: string) => {
            const cKey = getCanonicalCriterionKeyForQuestion(q, targetGrade, effectiveLesson);
            if (!criterionTypesUsed.has(cKey)) {
                criterionTypesUsed.set(cKey, new Set());
            }
            criterionTypesUsed.get(cKey)!.add(effectiveType);

            if (!criterionCountByType.has(cKey)) {
                criterionCountByType.set(cKey, new Map());
            }
            const typeMap = criterionCountByType.get(cKey)!;
            typeMap.set(effectiveType, (typeMap.get(effectiveType) || 0) + 1);
        };

        const isFinalExam = /cuối\s*k[ỳì]|học\s*k[ỳì]\s*(i{1,3}|iv|v|\d+)|hk\s*(i{1,3}|iv|v|\d+)/i.test(
            headerInfo.tenKyThi || importedMatrix?.thongTinChung?.tenDe || ''
        );
        const gradeCurriculum = CURRICULUM.lessonData[targetGrade as keyof typeof CURRICULUM.lessonData] || [];
        const isQuestionFromNewLesson = (q: BankQuestion): boolean => {
            if (importedMatrix?.chiTiet) {
                const row = importedMatrix.chiTiet.find(r =>
                    doesQuestionMatchRow(q, r.thongTinChung.bai || r.thongTinChung.noiDung, r.thongTinChung.noiDung, r.thongTinChung.chuong)
                );
                if (row) {
                    const isOld = Boolean(row.thongTinChung.daThi || (row.thongTinChung.soTietDaThi && row.thongTinChung.soTietDaThi > 0));
                    return !isOld;
                }
            }
            if (gradeCurriculum.length > 0) {
                const qLessonNorm = (q.lesson || '').toLowerCase();
                const idx = gradeCurriculum.findIndex(c => {
                    const cNorm = c.toLowerCase();
                    return qLessonNorm.includes(cNorm) || cNorm.includes(qLessonNorm);
                });
                if (idx !== -1) {
                    return idx >= Math.floor(gradeCurriculum.length / 2);
                }
            }
            const m = (q.lesson || '').match(/bài\s*(\d+)/i);
            if (m) {
                return parseInt(m[1]) >= 4;
            }
            return true;
        };

        const isCompoundTrueFalse = (q: BankQuestion): boolean => {
            const st = getQuestionSubtype(q);
            if (st !== 'true-false') return false;
            const optsLen = Array.isArray(q.options) ? q.options.length : 0;
            if (optsLen >= 4) return true;
            const text = q.content || '';
            return /\ba\)/i.test(text) && /\bb\)/i.test(text) && /\bc\)/i.test(text) && /\bd\)/i.test(text);
        };

        const findQuestions = (
            lessonName: string,
            level: string,
            category: 'mc' | 'essay',
            count: number,
            preferredQuestionType?: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay',
            subTopicName?: string,
            mainTopicName?: string,
            remainingOtherTypesInLevel: ('multiple-choice' | 'true-false' | 'short-answer' | 'essay')[] = [],
            targetCriteria?: string[],
            cellPoints?: number
        ) => {
            const effectiveLabel = lessonName || subTopicName || mainTopicName || 'Bài chung';
            const targetType: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay' =
                preferredQuestionType || (category === 'essay' ? 'essay' : 'multiple-choice');

            // Chuẩn hóa danh sách YCCĐ mục tiêu của ô ma trận (nếu giáo viên đã chọn cụ thể)
            const normalizedTargetCriteria = (targetCriteria || [])
                .map(c => c.trim().toLowerCase())
                .filter(Boolean);
            const matchesTargetCriteria = (q: BankQuestion): boolean => {
                if (normalizedTargetCriteria.length === 0) return false;
                const qCrit = (q.criterion || '').trim().toLowerCase();
                const qContent = (q.content || '').trim().toLowerCase();
                return normalizedTargetCriteria.some(tc =>
                    (qCrit && (qCrit.includes(tc) || tc.includes(qCrit))) ||
                    (tc.length >= 12 && qContent.includes(tc.slice(0, 24)))
                );
            };

            // Các câu hỏi chưa dùng thuộc đúng bài học / đơn vị kiến thức của dòng ma trận
            const rowPool = currentActiveBank.filter(q => {
                if (usedIds.has(q.id)) return false;
                return doesQuestionMatchRow(q, effectiveLabel, subTopicName, mainTopicName);
            });

            const shuffle = (arr: BankQuestion[]) => [...arr].sort(() => 0.5 - Math.random());

            // Phân tầng ưu tiên (Multi-tier fallback) để đảm bảo luôn lấy đủ số câu theo ma trận khi ngân hàng có câu hỏi:
            // Tier 1: Đúng bài + Đúng mức độ (VD gồm cả VDC) + Đúng loại câu hỏi (multiple-choice / true-false / short-answer / essay)
            // Tier 2: Đúng bài + Đúng mức độ + Cùng nhóm (TNKQ / Tự luận)
            // Tier 3: Đúng bài + Mức độ lân cận trong cùng bài + Đúng loại câu hỏi
            // Tier 4: Đúng bài + Mức độ lân cận trong cùng bài + Cùng nhóm (TNKQ / Tự luận)
            // Tier 5: Cùng Chủ đề lớn (mainTopic) + Đúng mức độ + Cùng nhóm (TNKQ / Tự luận)
            const tier1: BankQuestion[] = [];
            const tier2: BankQuestion[] = [];
            const tier3: BankQuestion[] = [];
            const tier4: BankQuestion[] = [];

            const isStrict4Part = importedMatrix?.thongTinChung?.matrixFormat === 'new_4part' && !!preferredQuestionType;

            rowPool.forEach(q => {
                const lvlOk = isLevelMatch(q.level, level);
                const catOk = q.category === category;
                const typeOk = preferredQuestionType
                    ? matchesPreferredType(q, preferredQuestionType) ||
                    (preferredQuestionType === 'short-answer' && matchesPreferredType(q, 'true-false'))
                    : catOk;

                if (lvlOk && typeOk) {
                    tier1.push(q);
                } else if (!isStrict4Part && lvlOk && catOk) {
                    tier2.push(q);
                } else if (typeOk) {
                    tier3.push(q);
                } else if (!isStrict4Part && catOk) {
                    tier4.push(q);
                }
            });

            const tiers: BankQuestion[][] = [
                shuffle(tier1),
                shuffle(tier2),
                shuffle(tier3),
                shuffle(tier4)
            ];

            // Không tìm ngoài bài học: bảo đảm 100% câu hỏi thuộc đúng bài học của dòng ma trận

            // Xác định tập YCCĐ khả dụng cho từng loại câu hỏi khác còn chờ lấy trong cùng (bài, mức độ)
            // để tránh chiếm mất YCCĐ duy nhất của loại câu hỏi khác
            const otherTypeAvailableCKeys = new Map<string, Set<string>>();
            remainingOtherTypesInLevel.forEach(otherType => {
                const cKeySet = new Set<string>();
                rowPool.forEach(q => {
                    if (!isLevelMatch(q.level, level)) return;
                    const matchesOther =
                        matchesPreferredType(q, otherType) ||
                        (otherType === 'short-answer' && matchesPreferredType(q, 'true-false'));
                    if (matchesOther) {
                        const ck = getCanonicalCriterionKeyForQuestion(q, targetGrade, effectiveLabel);
                        const usedBy = criterionTypesUsed.get(ck);
                        const usedByThirdType = usedBy
                            ? Array.from(usedBy).some(t => t !== otherType)
                            : false;
                        if (!usedByThirdType) {
                            cKeySet.add(ck);
                        }
                    }
                });
                otherTypeAvailableCKeys.set(otherType, cKeySet);
            });

            // Trong ma trận 4 phần CV 7991, ô Đúng-Sai có thể nhập theo số lệnh hỏi (bội của 4, vd: 4 ý = 1 câu 4 ý).
            // Nếu kho câu hỏi lưu câu Đúng-Sai dạng chùm 4 ý a,b,c,d, tự động quy đổi số câu cần bốc để không bốc gấp 4 lần.
            const hasCompoundTFInPool =
                preferredQuestionType === 'true-false' &&
                (tier1.some(isCompoundTrueFalse) || tier3.some(isCompoundTrueFalse));
            const effectiveCount =
                isStrict4Part && hasCompoundTFInPool && count >= 4 && count % 4 === 0
                    ? count / 4
                    : count;

            const picked: BankQuestion[] = [];

            for (const tierList of tiers) {
                const remainingInTier = [...tierList];
                while (picked.length < effectiveCount && remainingInTier.length > 0) {
                    // Đếm số lượng YCCĐ hoàn toàn chưa được bất kỳ loại câu hỏi nào sử dụng trong remainingInTier
                    const unusedCKeysInTier = new Set<string>();
                    remainingInTier.forEach(cand => {
                        const ck = getCanonicalCriterionKeyForQuestion(cand, targetGrade, effectiveLabel);
                        const uSet = criterionTypesUsed.get(ck);
                        if (!uSet || uSet.size === 0) {
                            unusedCKeysInTier.add(ck);
                        }
                    });

                    // Kiểm tra xem loại câu hỏi hiện tại (targetType) đã có sẵn ít nhất 1 YCCĐ riêng (chưa đụng loại khác) chưa
                    const hasCleanSameTypeOption = remainingInTier.some(cand => {
                        const ck = getCanonicalCriterionKeyForQuestion(cand, targetGrade, effectiveLabel);
                        const uSet = criterionTypesUsed.get(ck);
                        return uSet && uSet.has(targetType) && uSet.size === 1;
                    });

                    // Nếu số YCCĐ chưa dùng còn lại <= số loại câu hỏi khác đang chờ phía sau, cần giữ lại YCCĐ chưa dùng cho các loại câu hỏi đó
                    const shouldPreserveUnusedForOtherTypes =
                        hasCleanSameTypeOption &&
                        remainingOtherTypesInLevel.length > 0 &&
                        unusedCKeysInTier.size <= remainingOtherTypesInLevel.length;

                    remainingInTier.sort((a, b) => {
                        // -1. ƯU TIÊN TUYỆT ĐỐI: Câu hỏi khớp đúng YCCĐ được giáo viên gắn trực tiếp vào ô ma trận
                        if (normalizedTargetCriteria.length > 0) {
                            const critA = matchesTargetCriteria(a) ? 0 : 1;
                            const critB = matchesTargetCriteria(b) ? 0 : 1;
                            if (critA !== critB) return critA - critB;
                        }

                        // 0. Nếu là short-answer, ưu tiên câu exact short-answer trước câu fallback true-false
                        if (preferredQuestionType === 'short-answer') {
                            const aExact = matchesPreferredType(a, 'short-answer') ? 0 : 1;
                            const bExact = matchesPreferredType(b, 'short-answer') ? 0 : 1;
                            if (aExact !== bExact) return aExact - bExact;
                        }

                        // 0.0. ĐỀ CUỐI KỲ: BẮT BUỘC ƯU TIÊN CHỌN BÀI MỚI CHƯA RA KIỂM TRA CHO MỨC VẬN DỤNG (VD/VDC)
                        // "khi cuối kỳ, phần vận dụng cần ưu tiên chọn bài mới chưa ra (nếu bài mới đó có vận dụng)"
                        if (isFinalExam && (level === 'VD' || level === 'VDC')) {
                            const newA = isQuestionFromNewLesson(a) ? 1 : 0;
                            const newB = isQuestionFromNewLesson(b) ? 1 : 0;
                            if (newA !== newB) return newB - newA;
                        }

                        // 0.1. RÀNG BUỘC ĐA DẠNG LOẠI CÂU HỎI THEO MỨC ĐỘ:
                        // "Nếu mức độ của loại nào đã ra rồi thì nếu cùng mức độ cần ưu tiên loại câu hỏi khác"
                        const normLvl = level === 'VDC' ? 'VD' : level;
                        const subA = getQuestionSubtype(a);
                        const subB = getQuestionSubtype(b);
                        const countPickedA = levelTypeCounts.get(normLvl)?.get(subA) || 0;
                        const countPickedB = levelTypeCounts.get(normLvl)?.get(subB) || 0;
                        if (countPickedA !== countPickedB) {
                            return countPickedA - countPickedB; // Ưu tiên loại câu hỏi đã ra ít hơn hoặc chưa ra ở mức độ này
                        }

                        const ckA = getCanonicalCriterionKeyForQuestion(a, targetGrade, effectiveLabel);
                        const ckB = getCanonicalCriterionKeyForQuestion(b, targetGrade, effectiveLabel);

                        const usedA = criterionTypesUsed.get(ckA) || new Set<string>();
                        const usedB = criterionTypesUsed.get(ckB) || new Set<string>();

                        // 1. ƯU TIÊN SỐ 1: Số lượng loại câu hỏi KHÁC đã lấy YCCĐ này càng ít càng tốt (0 là tốt nhất: chưa bị loại câu hỏi khác lấy)
                        const otherCountA = Array.from(usedA).filter(t => t !== targetType).length;
                        const otherCountB = Array.from(usedB).filter(t => t !== targetType).length;
                        if (otherCountA !== otherCountB) {
                            return otherCountA - otherCountB;
                        }

                        // 2. ƯU TIÊN SỐ 2: Không lấy vào YCCĐ duy nhất mà một loại câu hỏi khác đang chờ phía sau bắt buộc phải dùng
                        let criticalForOtherA = 0;
                        let criticalForOtherB = 0;
                        otherTypeAvailableCKeys.forEach(cSet => {
                            if (cSet.size <= 1) {
                                if (cSet.has(ckA)) criticalForOtherA++;
                                if (cSet.has(ckB)) criticalForOtherB++;
                            }
                        });
                        if (criticalForOtherA !== criticalForOtherB) {
                            return criticalForOtherA - criticalForOtherB;
                        }

                        // 3. ƯU TIÊN SỐ 3: Nếu cần để dành YCCĐ mới cho các loại câu hỏi khác trong cùng bài/mức độ,
                        // ưu tiên gom câu tiếp theo của cùng loại câu hỏi hiện tại vào YCCĐ mà chính loại này đã mở
                        const usedBySameA = usedA.has(targetType) ? 1 : 0;
                        const usedBySameB = usedB.has(targetType) ? 1 : 0;
                        if (shouldPreserveUnusedForOtherTypes && usedBySameA !== usedBySameB) {
                            return usedBySameB - usedBySameA;
                        }

                        // 4. ƯU TIÊN SỐ 4: Tránh lấy vào YCCĐ mà loại câu hỏi khác có ít lựa chọn hơn
                        let sharedWithOtherA = 0;
                        let sharedWithOtherB = 0;
                        otherTypeAvailableCKeys.forEach(cSet => {
                            if (cSet.has(ckA)) sharedWithOtherA++;
                            if (cSet.has(ckB)) sharedWithOtherB++;
                        });
                        if (sharedWithOtherA !== sharedWithOtherB) {
                            return sharedWithOtherA - sharedWithOtherB;
                        }

                        // 5. ƯU TIÊN SỐ 5: Khi không còn loại câu hỏi khác cần giữ chỗ, ưu tiên trải đều qua các YCCĐ còn trống trong cùng loại câu hỏi
                        const sameCntA = criterionCountByType.get(ckA)?.get(targetType) || 0;
                        const sameCntB = criterionCountByType.get(ckB)?.get(targetType) || 0;
                        if (sameCntA !== sameCntB) {
                            return sameCntA - sameCntB;
                        }

                        return 0;
                    });

                    const chosen = remainingInTier.shift()!;
                    picked.push(chosen);
                    usedIds.add(chosen.id);
                    recordPickedLevelType(level, getQuestionSubtype(chosen));
                    recordPickedCriterion(chosen, targetType, effectiveLabel);
                }
                if (picked.length >= effectiveCount) break;
            }

            if (picked.length < effectiveCount) {
                const diff = effectiveCount - picked.length;
                missing.push({
                    lesson: effectiveLabel,
                    level,
                    count: diff,
                    questionType: preferredQuestionType === 'short-answer'
                        ? 'true-false'
                        : (preferredQuestionType || (category === 'essay' ? 'essay' : 'multiple-choice'))
                });
            }

            return picked.map(q => {
                const compoundTF = isCompoundTrueFalse(q);
                let resolvedPoints: number;
                if (typeof cellPoints === 'number' && cellPoints > 0) {
                    resolvedPoints = compoundTF && cellPoints <= 0.5
                        ? Number((cellPoints * 4).toFixed(2))
                        : cellPoints;
                } else if (category === 'essay') {
                    resolvedPoints = 1.0;
                } else if (compoundTF) {
                    resolvedPoints = 1.0;
                } else {
                    resolvedPoints = 0.25;
                }
                return {
                    ...q,
                    level: level === 'VD' && q.level === 'VDC' ? 'VD' : q.level,
                    points: resolvedPoints,
                    uniqueId: Math.random()
                };
            });
        };

        // Helper sắp xếp thứ tự lấy các loại câu hỏi trong cùng 1 bài/mức độ:
        // Loại câu hỏi nào có ít YCCĐ khả dụng trong ngân hàng hơn sẽ được ưu tiên chọn YCCĐ trước,
        // giúp các loại câu hỏi có nhiều YCCĐ tự động né sang YCCĐ khác.
        type RowLevelTask = {
            level: string;
            category: 'mc' | 'essay';
            count: number;
            preferredType: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay';
            partOrder: number;
            targetCriteria?: string[];
            cellPoints?: number;
        };

        const executeRowLevelTasks = (
            tasks: RowLevelTask[],
            lessonName: string,
            subTopicName: string | undefined,
            mainTopicName: string | undefined,
            rowIdx: number
        ) => {
            const activeTasks = tasks.filter(t => t.count > 0);
            if (activeTasks.length === 0) return;

            const effectiveLabel = lessonName || subTopicName || mainTopicName || 'Bài chung';
            const rowPool = currentActiveBank.filter(q => {
                if (usedIds.has(q.id)) return false;
                return doesQuestionMatchRow(q, effectiveLabel, subTopicName, mainTopicName);
            });

            const countAvailableDistinctCriteria = (task: RowLevelTask): number => {
                const cKeys = new Set<string>();
                rowPool.forEach(q => {
                    if (!isLevelMatch(q.level, task.level)) return;
                    const typeOk =
                        matchesPreferredType(q, task.preferredType) ||
                        (task.preferredType === 'short-answer' && matchesPreferredType(q, 'true-false'));
                    if (typeOk) {
                        cKeys.add(getCanonicalCriterionKeyForQuestion(q, targetGrade, effectiveLabel));
                    }
                });
                return cKeys.size;
            };

            const sortedTasks = [...activeTasks].sort((a, b) => {
                const availA = countAvailableDistinctCriteria(a);
                const availB = countAvailableDistinctCriteria(b);
                if (availA !== availB) return availA - availB;
                if (a.count !== b.count) return a.count - b.count;
                return a.partOrder - b.partOrder;
            });

            sortedTasks.forEach((task, idx) => {
                const remainingOtherTypes = sortedTasks
                    .slice(idx + 1)
                    .map(t => t.preferredType)
                    .filter(t => t !== task.preferredType);

                const pickedQs = findQuestions(
                    lessonName,
                    task.level,
                    task.category,
                    task.count,
                    task.preferredType,
                    subTopicName,
                    mainTopicName,
                    remainingOtherTypes,
                    task.targetCriteria,
                    task.cellPoints
                );
                selected.push(
                    ...pickedQs.map(q => ({
                        ...q,
                        _partOrder: task.partOrder,
                        _rowIdx: rowIdx
                    }))
                );
            });
        };

        if (configMode === 'manual') {
            Object.keys(manualConfig).forEach(lesson => {
                const counts = manualConfig[lesson];
                if (!counts) return;
                ['NB', 'TH', 'VD', 'VDC'].forEach(lvl => {
                    const count = counts[lvl];
                    if (count > 0) {
                        let picks = findQuestions(lesson, lvl, 'mc', count);
                        if (picks.length < count) {
                            const essayPicks = findQuestions(lesson, lvl, 'essay', count - picks.length);
                            picks = [...picks, ...essayPicks];
                        }
                        selected.push(...picks);
                    }
                });
            });
        } else {
            if (!importedMatrix) {
                alert("Vui lòng chọn hoặc tải lên Ma trận đề thi.");
                return;
            }
            const useSA = importedMatrix.thongTinChung?.useShortAnswer !== false;
            const extractCnt = (val: any): number => (typeof val === 'number' ? val : (val?.count || 0));
            const extractCriteria = (val: any): string[] | undefined =>
                val && typeof val === 'object' && Array.isArray(val.criteria) && val.criteria.length > 0
                    ? val.criteria.filter(Boolean)
                    : undefined;
            const extractPts = (val: any): number | undefined =>
                val && typeof val === 'object' && typeof val.points === 'number' && val.points > 0
                    ? val.points
                    : undefined;

            importedMatrix.chiTiet.forEach((row, rowIdx) => {
                const lessonName = row.thongTinChung.bai || row.thongTinChung.noiDung;
                const subTopicName = row.thongTinChung.noiDung;
                const mainTopicName = row.thongTinChung.chuong;

                const tagPicked = (qs: any[], partOrder: number) =>
                    qs.map(q => ({ ...q, _partOrder: partOrder, _rowIdx: rowIdx }));

                const p4 = row.chiTiet4Phan;
                const p4Sum = p4
                    ? extractCnt(p4.nhieuLuaChon?.B) + extractCnt(p4.nhieuLuaChon?.H) + extractCnt(p4.nhieuLuaChon?.VD) +
                    extractCnt(p4.dungSai?.B) + extractCnt(p4.dungSai?.H) + extractCnt(p4.dungSai?.VD) +
                    extractCnt(p4.traLoiNgan?.B) + extractCnt(p4.traLoiNgan?.H) + extractCnt(p4.traLoiNgan?.VD) +
                    extractCnt(p4.tuLuan?.B) + extractCnt(p4.tuLuan?.H) + extractCnt(p4.tuLuan?.VD)
                    : 0;

                if (importedMatrix.thongTinChung?.matrixFormat === 'new_4part' && p4 && p4Sum > 0) {
                    const mcB = extractCnt(p4.nhieuLuaChon?.B);
                    const mcH = extractCnt(p4.nhieuLuaChon?.H);
                    const mcVD = extractCnt(p4.nhieuLuaChon?.VD);

                    const rawSaB = extractCnt(p4.traLoiNgan?.B);
                    const rawSaH = extractCnt(p4.traLoiNgan?.H);
                    const rawSaVD = extractCnt(p4.traLoiNgan?.VD);

                    // Nếu môn học không có điền khuyết (useSA === false), tự động đẩy toàn bộ số lượng Điền khuyết sang câu hỏi Đúng/Sai
                    const tfB = extractCnt(p4.dungSai?.B) + (useSA ? 0 : rawSaB);
                    const tfH = extractCnt(p4.dungSai?.H) + (useSA ? 0 : rawSaH);
                    const tfVD = extractCnt(p4.dungSai?.VD) + (useSA ? 0 : rawSaVD);

                    const saB = useSA ? rawSaB : 0;
                    const saH = useSA ? rawSaH : 0;
                    const saVD = useSA ? rawSaVD : 0;

                    const esB = extractCnt(p4.tuLuan?.B);
                    const esH = extractCnt(p4.tuLuan?.H);
                    const esVD = extractCnt(p4.tuLuan?.VD);

                    // Thực thi theo từng mức độ (NB, TH, VD), tự động ưu tiên phân tách YCCĐ giữa các loại câu hỏi
                    executeRowLevelTasks(
                        [
                            { level: 'NB', category: 'mc', count: mcB, preferredType: 'multiple-choice', partOrder: 1, targetCriteria: extractCriteria(p4.nhieuLuaChon?.B), cellPoints: extractPts(p4.nhieuLuaChon?.B) },
                            { level: 'NB', category: 'mc', count: tfB, preferredType: 'true-false', partOrder: 2, targetCriteria: extractCriteria(p4.dungSai?.B), cellPoints: extractPts(p4.dungSai?.B) },
                            { level: 'NB', category: 'mc', count: saB, preferredType: 'short-answer', partOrder: 3, targetCriteria: extractCriteria(p4.traLoiNgan?.B), cellPoints: extractPts(p4.traLoiNgan?.B) },
                            { level: 'NB', category: 'essay', count: esB, preferredType: 'essay', partOrder: 4, targetCriteria: extractCriteria(p4.tuLuan?.B), cellPoints: extractPts(p4.tuLuan?.B) }
                        ],
                        lessonName,
                        subTopicName,
                        mainTopicName,
                        rowIdx
                    );

                    executeRowLevelTasks(
                        [
                            { level: 'TH', category: 'mc', count: mcH, preferredType: 'multiple-choice', partOrder: 1, targetCriteria: extractCriteria(p4.nhieuLuaChon?.H), cellPoints: extractPts(p4.nhieuLuaChon?.H) },
                            { level: 'TH', category: 'mc', count: tfH, preferredType: 'true-false', partOrder: 2, targetCriteria: extractCriteria(p4.dungSai?.H), cellPoints: extractPts(p4.dungSai?.H) },
                            { level: 'TH', category: 'mc', count: saH, preferredType: 'short-answer', partOrder: 3, targetCriteria: extractCriteria(p4.traLoiNgan?.H), cellPoints: extractPts(p4.traLoiNgan?.H) },
                            { level: 'TH', category: 'essay', count: esH, preferredType: 'essay', partOrder: 4, targetCriteria: extractCriteria(p4.tuLuan?.H), cellPoints: extractPts(p4.tuLuan?.H) }
                        ],
                        lessonName,
                        subTopicName,
                        mainTopicName,
                        rowIdx
                    );

                    executeRowLevelTasks(
                        [
                            { level: 'VD', category: 'mc', count: mcVD, preferredType: 'multiple-choice', partOrder: 1, targetCriteria: extractCriteria(p4.nhieuLuaChon?.VD), cellPoints: extractPts(p4.nhieuLuaChon?.VD) },
                            { level: 'VD', category: 'mc', count: tfVD, preferredType: 'true-false', partOrder: 2, targetCriteria: extractCriteria(p4.dungSai?.VD), cellPoints: extractPts(p4.dungSai?.VD) },
                            { level: 'VD', category: 'mc', count: saVD, preferredType: 'short-answer', partOrder: 3, targetCriteria: extractCriteria(p4.traLoiNgan?.VD), cellPoints: extractPts(p4.traLoiNgan?.VD) },
                            { level: 'VD', category: 'essay', count: esVD, preferredType: 'essay', partOrder: 4, targetCriteria: extractCriteria(p4.tuLuan?.VD), cellPoints: extractPts(p4.tuLuan?.VD) }
                        ],
                        lessonName,
                        subTopicName,
                        mainTopicName,
                        rowIdx
                    );
                } else {
                    const tnCounts = row.tracNghiem;
                    const tlCounts = row.tuLuan;
                    (['NB', 'TH', 'VD', 'VDC'] as const).forEach(lvl => {
                        const tnC = tnCounts?.[lvl] || 0;
                        const tlC = tlCounts?.[lvl] || 0;
                        executeRowLevelTasks(
                            [
                                { level: lvl, category: 'mc', count: tnC, preferredType: 'multiple-choice', partOrder: 1 },
                                { level: lvl, category: 'essay', count: tlC, preferredType: 'essay', partOrder: 4 }
                            ],
                            lessonName,
                            subTopicName,
                            mainTopicName,
                            rowIdx
                        );
                    });
                }
            });
        }

        setMissingRequirements(missing);

        if (selected.length === 0 && missing.length === 0) {
            alert("Vui lòng nhập số lượng câu hỏi cần lấy trước khi tạo đề.");
            return;
        }

        const getPartOrder = (q: any): number => {
            const sub = getQuestionSubtype(q);
            switch (sub) {
                case 'single-choice': return 1;
                case 'multiple-answer': return 2; // Cùng thuộc dạng Đúng - Sai (Phần II)
                case 'true-false': return 2; // Dạng Đúng - Sai (Phần II)
                case 'short-answer': return 3;
                case 'essay': return 4;
            }
        };

        const levelOrder = { NB: 1, TH: 2, VD: 3, VDC: 4 };
        selected.sort((a: any, b: any) => {
            const pa = getPartOrder(a);
            const pb = getPartOrder(b);
            if (pa !== pb) return pa - pb;
            if (pa === 2 && pb === 2) {
                const subA = getQuestionSubtype(a);
                const subB = getQuestionSubtype(b);
                if (subA !== subB) {
                    return subA === 'multiple-answer' ? -1 : 1;
                }
            }
            const la = levelOrder[a.level as keyof typeof levelOrder] || 5;
            const lb = levelOrder[b.level as keyof typeof levelOrder] || 5;
            if (la !== lb) return la - lb;
            if (typeof a._rowIdx === 'number' && typeof b._rowIdx === 'number' && a._rowIdx !== b._rowIdx) {
                return a._rowIdx - b._rowIdx;
            }
            return a.lesson.localeCompare(b.lesson);
        });

        setCurrentDossierId(null);
        setGeneratedTest(selected);
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const newVariants = generateExamVariants(selected, availableCodes, shuffleOptions);
        setVariants(newVariants);
        setActiveVariantCode(availableCodes[0] || '101');
        const builtHskt = buildHsktExamQuestions(selected, currentActiveBank, headerInfo, 28);
        setHsktTest(builtHskt);
        setHsktSelectedIds(builtHskt.map(q => String(q.id)));
        setHsktPointMap({});
        setReviewTab('regular');
        setStep('review');
    };

    // --- SMART AUTO-FILL WITH AI ---
    const handleTriggerAutoFill = async () => {
        if (missingRequirements.length === 0) return;
        setIsAutoFilling(true);
        setAutoFillProgress('Đang khởi tạo câu hỏi bù đắp theo chuẩn GDPT 2018...');

        try {
            const gradeNum = headerInfo.monHoc.match(/\d+/)?.[0] || '6';
            const autoQuestions = await autoFillMissingQuestions(
                missingRequirements,
                gradeNum,
                (completed, total, msg) => {
                    setAutoFillProgress(`(${completed}/${total}) ${msg}`);
                }
            );

            if (autoQuestions.length > 0) {
                setBank(prev => [...prev, ...autoQuestions]);
                setGeneratedTest(prev => [...prev, ...autoQuestions]);
                setMissingRequirements([]);
                // Save newly generated questions back into Question Bank storage
                const currentStored = loadQuestionBank().data || [];
                saveQuestionBank([...currentStored, ...autoQuestions], { force: true });
                showNotice(`Đã bù đắp thành công ${autoQuestions.length} câu hỏi vào đề thi và lưu vào Ngân hàng!`);
            } else {
                alert("Không thể sinh câu hỏi tự động.");
            }
        } catch (error) {
            alert("Lỗi khi bù đắp tự động: " + (error as Error).message);
        } finally {
            setIsAutoFilling(false);
            setAutoFillProgress('');
        }
    };

    // --- AI REVIEWER HANDLER ---
    const handleRunAIReview = async () => {
        if (generatedTest.length === 0) return;
        setIsReviewing(true);
        try {
            const gradeNum = headerInfo.monHoc.match(/\d+/)?.[0] || '8';
            const result = await reviewExamWithAI(generatedTest, `Khối ${gradeNum}`, headerInfo.tenKyThi);
            setReviewResult(result);
            setIsReviewModalOpen(true);
        } catch (error) {
            alert("Lỗi khi thẩm định bằng AI: " + (error as Error).message);
        } finally {
            setIsReviewing(false);
        }
    };

    // --- AI AUTO-FIX HANDLER (SỬA TỰ ĐỘNG THEO GỢI Ý HOÀN THIỆN) ---
    const handleAutoFixExam = async () => {
        if (!reviewResult || generatedTest.length === 0) return;
        setIsAutoFixing(true);
        try {
            const gradeNum = headerInfo.monHoc.match(/\d+/)?.[0] || '8';
            const res = await autoFixExamWithAI(
                generatedTest,
                reviewResult,
                `Khối ${gradeNum}`,
                headerInfo.tenKyThi,
                bank
            );
            setGeneratedTest(res.fixedQuestions);
            setReviewResult(res.updatedReview);
            showNotice(`Đã tự động sửa thành công ${res.fixedQuestions.length} câu hỏi theo toàn bộ gợi ý hoàn thiện!`);
        } catch (error: any) {
            alert("Lỗi khi tự động sửa đề thi: " + (error?.message || String(error)));
        } finally {
            setIsAutoFixing(false);
        }
    };

    const isFinalExamExamGen = useMemo(() => {
        return /cuối\s*k[ỳì]|học\s*k[ỳì]\s*(i{1,3}|iv|v|\d+)|hk\s*(i{1,3}|iv|v|\d+)/i.test(
            headerInfo.tenKyThi || importedMatrix?.thongTinChung?.tenDe || ''
        );
    }, [headerInfo.tenKyThi, importedMatrix?.thongTinChung?.tenDe]);

    const isQuestionFromNewLessonHelper = (q: BankQuestion, targetG: string): boolean => {
        if (importedMatrix?.chiTiet) {
            const row = importedMatrix.chiTiet.find(r => {
                const b = (r.thongTinChung.bai || '').toLowerCase().trim();
                const nd = (r.thongTinChung.noiDung || '').toLowerCase().trim();
                const ch = (r.thongTinChung.chuong || '').toLowerCase().trim();
                const qL = (q.lesson || '').toLowerCase().trim();
                return (b && (qL.includes(b) || b.includes(qL))) ||
                    (nd && (qL.includes(nd) || nd.includes(qL))) ||
                    (ch && (qL.includes(ch) || ch.includes(qL)));
            });
            if (row) {
                const isOld = Boolean(row.thongTinChung.daThi || (row.thongTinChung.soTietDaThi && row.thongTinChung.soTietDaThi > 0));
                return !isOld;
            }
        }
        const gradeCurriculum = CURRICULUM.lessonData[targetG as keyof typeof CURRICULUM.lessonData] || [];
        if (gradeCurriculum.length > 0) {
            const qLessonNorm = (q.lesson || '').toLowerCase();
            const idx = gradeCurriculum.findIndex(c => {
                const cNorm = c.toLowerCase();
                return qLessonNorm.includes(cNorm) || cNorm.includes(qLessonNorm);
            });
            if (idx !== -1) {
                return idx >= Math.floor(gradeCurriculum.length / 2);
            }
        }
        const m = (q.lesson || '').match(/bài\s*(\d+)/i);
        if (m) {
            return parseInt(m[1]) >= 4;
        }
        return true;
    };

    // --- STEP 3: REVIEW & EXPORT ---


    const triggerBulkSwap = (targetLevel?: string) => {
        setIsSwapMenuOpen(false);
        setTimeout(() => handleBulkSwap(targetLevel), 50);
    };

    const handleBulkSwap = (targetLevel?: string) => {
        const label = targetLevel ? `các câu mức ${targetLevel}` : 'toàn bộ đề thi';
        if (!window.confirm(`Bạn có chắc muốn đổi ${label}?`)) return;

        const newTest = [...generatedTest];
        const usedIds = new Set<string>();
        const usedContents = new Set<string>();

        // Giữ lại ID và Content của những câu KHÔNG bị đổi trong đợt này
        newTest.forEach(q => {
            if (targetLevel && q.level !== targetLevel) {
                usedIds.add(q.id);
                const cKey = normalizeQuestionContentKey(q.content || (q as any).text || '');
                if (cKey) usedContents.add(cKey);
            }
        });

        let swappedCount = 0;
        const targetG = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const candidatePool = activeBank.length > 0 ? activeBank : bank;
        const isGradeMatch = (b: BankQuestion) => !b.grade || String(b.grade) === targetG;

        newTest.forEach((q, index) => {
            if (targetLevel && q.level !== targetLevel) return;

            const qType = getQuestionTypeKey(q);
            const isTypeMatch = (b: BankQuestion) => b.category === q.category && getQuestionTypeKey(b) === qType;
            const isLevelMatch = (b: BankQuestion) => {
                if (b.level === q.level) return true;
                if (q.level === 'VD' && b.level === 'VDC') return true;
                return false;
            };

            // NGUYÊN TẮC: CHỈ ĐỔI NHỮNG CÂU CHƯA CÓ TRONG ĐỀ HIỆN TẠI, ĐÚNG BÀI, ĐÚNG TIÊU CHÍ YCCĐ
            const candidates = candidatePool.filter(b => {
                if (usedIds.has(b.id) || b.id === q.id) return false;
                const bContentKey = normalizeQuestionContentKey(b.content || (b as any).text || '');
                if (bContentKey && usedContents.has(bContentKey)) return false;
                if (!isGradeMatch(b) || !isTypeMatch(b) || !isLevelMatch(b)) return false;
                if (!isLessonStrictMatch(b.lesson, q.lesson, targetG)) return false;
                if (!isCriterionStrictMatch(b, q, targetG)) return false;
                return true;
            });

            let replacement: BankQuestion | null = null;
            if (candidates.length > 0) {
                if (isFinalExamExamGen && (q.level === 'VD' || q.level === 'VDC')) {
                    candidates.sort((candA, candB) => {
                        const newA = isQuestionFromNewLessonHelper(candA, targetG) ? 1 : 0;
                        const newB = isQuestionFromNewLessonHelper(candB, targetG) ? 1 : 0;
                        return newB - newA;
                    });
                }
                replacement = candidates[Math.floor(Math.random() * candidates.length)];
            } else {
                // Tự động sinh câu mới chuẩn GDPT 2018 ĐÚNG BÀI + ĐÚNG TIÊU CHÍ YCCĐ + CHƯA CÓ TRONG ĐỀ HIỆN TẠI
                const generatedOffline = generateOfflineQuestions(
                    targetG,
                    q.lesson,
                    q.level,
                    q.criteria || q.lesson,
                    1,
                    qType,
                    Array.from(usedContents)
                );
                if (generatedOffline && generatedOffline.length > 0) {
                    const newOffQ = generatedOffline[0];
                    replacement = {
                        ...newOffQ,
                        id: `bulkswap_${Date.now()}_${Math.random().toString(36).substr(2, 7)}_${index}`,
                        criteria: q.criteria,
                        lesson: q.lesson,
                        level: q.level,
                        category: q.category,
                        questionType: q.questionType,
                        mcType: q.mcType,
                        points: q.points
                    };
                }
            }

            if (replacement) {
                newTest[index] = {
                    ...replacement,
                    criteria: q.criteria || replacement.criteria,
                    lesson: q.lesson,
                    level: q.level,
                    points: q.points,
                    _partOrder: (q as any)._partOrder,
                    _rowIdx: (q as any)._rowIdx,
                    uniqueId: Math.random()
                } as any;
                usedIds.add(replacement.id);
                const repKey = normalizeQuestionContentKey(replacement.content || (replacement as any).text || '');
                if (repKey) usedContents.add(repKey);
                swappedCount++;
            } else {
                usedIds.add(q.id);
                const qKey = normalizeQuestionContentKey(q.content || (q as any).text || '');
                if (qKey) usedContents.add(qKey);
            }
        });

        setGeneratedTest(newTest);

        // Đồng bộ ngay các mã đề variants
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const newVariants = generateExamVariants(newTest, availableCodes, shuffleOptions);
        setVariants(newVariants);

        if (swappedCount === 0) {
            alert("Không tìm thấy câu hỏi thay thế nào khác trong ngân hàng.");
        } else {
            showNotice(`Đã đổi thành công ${swappedCount} câu hỏi mới (chưa có trong đề, đúng bài, đúng tiêu chí YCCĐ).`);
        }
    };

    const swapQuestion = (q: BankQuestion, targetIndex?: number) => {
        const targetG = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const qType = getQuestionTypeKey(q);

        // Tập ID của các câu hỏi khác đang có trong đề hiện tại
        const existingOtherTestIds = new Set(
            generatedTest
                .filter((item, idx) => targetIndex !== undefined ? idx !== targetIndex : (item.uniqueId ? item.uniqueId !== q.uniqueId : item.id !== q.id))
                .map(item => item.id)
        );

        // Tập nội dung chuẩn hóa của TẤT CẢ các câu hỏi trong đề hiện tại (bao gồm cả chính câu q đang muốn đổi)
        // để bảo đảm câu thay thế KHÔNG TRÙNG với bất kỳ câu nào khác trong đề VÀ KHÔNG TRÙNG với chính câu đang đổi
        const currentTestContents = new Set(
            generatedTest.map(item => normalizeQuestionContentKey(item.content || (item as any).text || ''))
        );

        // Nguồn tìm kiếm câu hỏi: ưu tiên activeBank, sau đó tới bank
        const candidatePool = activeBank.length > 0 ? activeBank : bank;

        const isGradeMatch = (b: BankQuestion) => !b.grade || String(b.grade) === targetG;
        const isTypeMatch = (b: BankQuestion) => b.category === q.category && getQuestionTypeKey(b) === qType;
        const isLevelMatch = (b: BankQuestion) => {
            if (b.level === q.level) return true;
            if (q.level === 'VD' && b.level === 'VDC') return true;
            return false;
        };

        // NGUYÊN TẮC BẮT BUỘC: CHỈ ĐỔI NHỮNG CÂU CHƯA CÓ TRONG ĐỀ HIỆN TẠI, ĐÚNG BÀI VÀ ĐÚNG TIÊU CHÍ YCCĐ
        const candidates = candidatePool.filter(b => {
            if (existingOtherTestIds.has(b.id) || b.id === q.id) return false;
            const bContentKey = normalizeQuestionContentKey(b.content || (b as any).text || '');
            if (bContentKey && currentTestContents.has(bContentKey)) return false;
            if (!isGradeMatch(b) || !isTypeMatch(b) || !isLevelMatch(b)) return false;
            if (!isLessonStrictMatch(b.lesson, q.lesson, targetG)) return false;
            if (!isCriterionStrictMatch(b, q, targetG)) return false;
            return true;
        });

        let replacement: BankQuestion | null = null;

        if (candidates.length > 0) {
            if (isFinalExamExamGen && (q.level === 'VD' || q.level === 'VDC')) {
                candidates.sort((candA, candB) => {
                    const newA = isQuestionFromNewLessonHelper(candA, targetG) ? 1 : 0;
                    const newB = isQuestionFromNewLessonHelper(candB, targetG) ? 1 : 0;
                    return newB - newA;
                });
            }
            replacement = candidates[Math.floor(Math.random() * candidates.length)];
        } else {
            // Khi trong ngân hàng không còn câu hỏi nào khác khớp ĐÚNG BÀI, ĐÚNG YCCĐ và CHƯA CÓ TRONG ĐỀ:
            // Tự động sinh ngay 1 câu hỏi mới chuẩn sư phạm GDPT 2018 ĐÚNG BÀI VÀ ĐÚNG YCCĐ đó, loại trừ mọi nội dung đã có trong đề!
            const generatedOffline = generateOfflineQuestions(
                targetG,
                q.lesson,
                q.level,
                q.criteria || q.lesson,
                1,
                qType,
                Array.from(currentTestContents)
            );
            if (generatedOffline && generatedOffline.length > 0) {
                const newOffQ = generatedOffline[0];
                replacement = {
                    ...newOffQ,
                    id: `swap_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`,
                    criteria: q.criteria, // Giữ trọn vẹn tiêu chí YCCĐ ban đầu
                    lesson: q.lesson,     // Giữ trọn vẹn bài học ban đầu
                    level: q.level,
                    category: q.category,
                    questionType: q.questionType,
                    mcType: q.mcType,
                    points: q.points
                };
                setBank(prev => [...prev, replacement!]);
                const stored = loadQuestionBank().data || [];
                saveQuestionBank([...stored, replacement!], { force: true });
            }
        }

        if (replacement) {
            const newQ = {
                ...replacement,
                criteria: q.criteria || replacement.criteria,
                lesson: q.lesson,
                level: q.level,
                points: q.points,
                _partOrder: (q as any)._partOrder,
                _rowIdx: (q as any)._rowIdx,
                uniqueId: Math.random()
            } as any;

            const actualIdx = generatedTest.findIndex(item => (q.uniqueId && item.uniqueId === q.uniqueId) || item.id === q.id);
            const resolvedIdx = actualIdx !== -1 ? actualIdx : targetIndex;
            const updatedTest = generatedTest.map((item, idx) => {
                if (resolvedIdx !== undefined && idx === resolvedIdx) return newQ;
                return item;
            });
            setGeneratedTest(updatedTest);

            // Đồng bộ ngay variants
            const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
            const newVariants = generateExamVariants(updatedTest, availableCodes, shuffleOptions);
            setVariants(newVariants);

            showNotice(`Đã đổi câu hỏi mới (Chưa có trong đề - Đúng ${q.lesson} - Tiêu chí ${q.criteria || 'chuẩn'})`);
        } else {
            alert(`Không tìm thấy hoặc không thể tạo câu hỏi thay thế đúng bài "${q.lesson}" và tiêu chí "${q.criteria}".`);
        }
    };

    const applyBulkPoints = () => {
        setGeneratedTest(prev => prev.map(q => q.category !== 'essay' ? { ...q, points: bulkPoints } : q));
    };

    const applyBulkPointsTL = () => {
        setGeneratedTest(prev => prev.map(q => q.category === 'essay' ? { ...q, points: bulkPointsTL } : q));
    };

    const updatePoint = (uniqueId: number | undefined, val: number) => {
        if (!uniqueId) return;
        setGeneratedTest(prev => prev.map(q => q.uniqueId === uniqueId ? { ...q, points: val } : q));
    };

    // --- SIMILAR QUESTION HANDLERS ---
    const handleOpenSimilarQuestionModal = (q: BankQuestion, index: number) => {
        const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const prompt = buildSimilarQuestionPrompt(q, index, '', grade);
        setSimilarModalQuestion({ q, index });
        setSimilarContextInput('');
        setSimilarGeneratedPrompt(prompt);
        setSimilarPastedText('');
        setCopiedSimilarPrompt(false);
    };

    const handleContextInputChange = (ctx: string) => {
        setSimilarContextInput(ctx);
        if (similarModalQuestion) {
            const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
            const prompt = buildSimilarQuestionPrompt(similarModalQuestion.q, similarModalQuestion.index, ctx, grade);
            setSimilarGeneratedPrompt(prompt);
        }
    };

    const handleCopySimilarPrompt = () => {
        if (!similarGeneratedPrompt) return;
        navigator.clipboard.writeText(similarGeneratedPrompt);
        setCopiedSimilarPrompt(true);
        showNotice('Đã sao chép Prompt câu hỏi tương tự vào bộ nhớ tạm!');
        setTimeout(() => setCopiedSimilarPrompt(false), 2500);
    };

    const handleGenerateSingleSimilarAI = async () => {
        if (!similarModalQuestion) return;
        setIsGeneratingSimilarAI(true);
        try {
            const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
            const generatedQ = await generateSimilarQuestionDirectAI(
                similarModalQuestion.q,
                similarModalQuestion.index,
                similarContextInput,
                grade
            );
            const critPart = similarModalQuestion.q.criteria ? ` - ${similarModalQuestion.q.criteria}` : '';
            const formatted = `Câu ${similarModalQuestion.index + 1} [${generatedQ.level || 'NB'}${critPart}] [${getQuestionSubtypeLabel(getQuestionSubtype(generatedQ))}] (${similarModalQuestion.q.lesson}):\n${generatedQ.content}\n${formatQuestionOptionsAndAnswer(generatedQ)}`;
            setSimilarPastedText(formatted);
            showNotice('AI đã tạo thành công câu hỏi tương tự!');
        } catch (err: any) {
            alert('Lỗi tạo câu hỏi bằng AI: ' + (err?.message || err));
        } finally {
            setIsGeneratingSimilarAI(false);
        }
    };

    const handleApplySingleSimilar = () => {
        if (!similarModalQuestion) return;
        if (!similarPastedText.trim()) {
            alert('Vui lòng dán câu hỏi từ AI vào ô kết quả trước khi áp dụng.');
            return;
        }

        const parsedList = parseStructuredTextQuestions(similarPastedText);
        if (parsedList.length === 0) {
            alert('Không thể nhận diện nội dung câu hỏi từ văn bản đã dán. Vui lòng kiểm tra lại cấu trúc.');
            return;
        }

        const parsedQ = parsedList[0];
        const oldQ = similarModalQuestion.q;
        const targetIdx = similarModalQuestion.index;

        const mergedQ: BankQuestion = {
            ...oldQ,
            content: cleanQuestionContentForWord(parsedQ.content || oldQ.content),
            options: parsedQ.options && parsedQ.options.length > 0 ? parsedQ.options : oldQ.options,
            answer: parsedQ.answer || oldQ.answer,
            level: parsedQ.level || oldQ.level,
            criteria: parsedQ.criteria || oldQ.criteria,
            lesson: parsedQ.lesson || oldQ.lesson,
            category: parsedQ.category || oldQ.category,
            questionType: parsedQ.questionType || oldQ.questionType,
            mcType: parsedQ.mcType || oldQ.mcType,
            points: oldQ.points, // Giữ nguyên 100% thang điểm
            uniqueId: Math.random() // Unique ID mới
        };

        const actualIdx = generatedTest.findIndex(item => (oldQ.uniqueId && item.uniqueId === oldQ.uniqueId) || item.id === oldQ.id);
        const resolvedIdx = actualIdx !== -1 ? actualIdx : targetIdx;

        const next = [...generatedTest];
        next[resolvedIdx] = mergedQ;
        setGeneratedTest(next);

        // Đồng bộ ngay lập tức variants
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const newVariants = generateExamVariants(next, availableCodes, shuffleOptions);
        setVariants(newVariants);

        showNotice(`Đã thay thế câu hỏi tương tự vào Câu ${resolvedIdx + 1} thành công (giữ nguyên vị trí và điểm)!`);
        setSimilarModalQuestion(null);
    };

    // --- BULK SIMILAR EXAM HANDLERS ---
    const handleOpenBulkSimilarModal = () => {
        const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const prompt = buildBulkSimilarExamPrompt(generatedTest, '', bulkSimilarScope, grade);
        setBulkSimilarContextInput('');
        setBulkSimilarGeneratedPrompt(prompt);
        setBulkSimilarPastedText('');
        setCopiedBulkPrompt(false);
        setIsBulkSimilarModalOpen(true);
    };

    const handleBulkScopeChange = (newScope: 'all' | 'NB' | 'TH' | 'VD' | 'VDC' | 'mc' | 'essay') => {
        setBulkSimilarScope(newScope);
        const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const prompt = buildBulkSimilarExamPrompt(generatedTest, bulkSimilarContextInput, newScope, grade);
        setBulkSimilarGeneratedPrompt(prompt);
    };

    const handleBulkContextChange = (ctx: string) => {
        setBulkSimilarContextInput(ctx);
        const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
        const prompt = buildBulkSimilarExamPrompt(generatedTest, ctx, bulkSimilarScope, grade);
        setBulkSimilarGeneratedPrompt(prompt);
    };

    const handleCopyBulkPrompt = () => {
        if (!bulkSimilarGeneratedPrompt) return;
        navigator.clipboard.writeText(bulkSimilarGeneratedPrompt);
        setCopiedBulkPrompt(true);
        showNotice('Đã sao chép Prompt Đề thi tương tự vào bộ nhớ tạm!');
        setTimeout(() => setCopiedBulkPrompt(false), 2500);
    };

    const handleApplyBulkSimilar = (): BankQuestion[] | null => {
        if (!bulkSimilarPastedText.trim()) {
            alert('Vui lòng dán nội dung đề thi từ AI vào khung kết quả.');
            return null;
        }

        let targetIndices: number[] | undefined = undefined;
        if (bulkSimilarScope !== 'all') {
            targetIndices = generatedTest
                .map((q, idx) => ({ q, idx }))
                .filter(({ q }) => {
                    if (['NB', 'TH', 'VD', 'VDC'].includes(bulkSimilarScope)) return q.level === bulkSimilarScope;
                    if (bulkSimilarScope === 'mc') return q.category !== 'essay';
                    if (bulkSimilarScope === 'essay') return q.category === 'essay';
                    return true;
                })
                .map(({ idx }) => idx);
        }

        const res = parseAndMapBulkSimilarQuestions(bulkSimilarPastedText, generatedTest, targetIndices);
        if (res.appliedCount === 0) {
            alert('Không thể nhận diện câu hỏi hợp lệ từ văn bản đã dán. Vui lòng kiểm tra lại định dạng câu hỏi.');
            return null;
        }

        const updated = res.updatedQuestions;
        setGeneratedTest(updated);

        // Lập tức đồng bộ variants mới bám theo chính xác câu hỏi và đáp án vừa thay thế
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const newVariants = generateExamVariants(updated, availableCodes, shuffleOptions);
        setVariants(newVariants);
        setActiveVariantCode(availableCodes[0] || '101');

        showNotice(`Đã phân tích và thay thế thành công ${res.appliedCount} câu hỏi vào đúng vị trí trong đề thi!`);
        setIsBulkSimilarModalOpen(false);
        return updated;
    };

    const handleGenerateBulkSimilarAI = async () => {
        setIsGeneratingBulkSimilarAI(true);
        try {
            const grade = detectGradeFromContext(generatedTest, headerInfo, importedMatrix);
            const targetEntries = generatedTest.map((q, idx) => ({ q, idx })).filter(({ q }) => {
                if (bulkSimilarScope === 'all') return true;
                if (['NB', 'TH', 'VD', 'VDC'].includes(bulkSimilarScope)) return q.level === bulkSimilarScope;
                if (bulkSimilarScope === 'mc') return q.category !== 'essay';
                if (bulkSimilarScope === 'essay') return q.category === 'essay';
                return true;
            });

            const updated = [...generatedTest];
            let successCount = 0;
            const previewLines: string[] = [];

            for (let i = 0; i < targetEntries.length; i++) {
                const { q, idx } = targetEntries[i];
                try {
                    const newQ = await generateSimilarQuestionDirectAI(q, idx, bulkSimilarContextInput, grade);
                    updated[idx] = newQ;
                    successCount++;
                    const critPart = q.criteria ? ` - ${q.criteria}` : '';
                    previewLines.push(`Câu ${idx + 1} [${newQ.level || 'NB'}${critPart}] [${getQuestionSubtypeLabel(getQuestionSubtype(newQ))}] (${q.lesson}):\n${newQ.content}\n${formatQuestionOptionsAndAnswer(newQ)}\n`);
                } catch {
                    // Tiếp tục các câu còn lại
                }
            }

            setBulkSimilarPastedText(previewLines.join('\n'));
            setGeneratedTest(updated);
            const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
            const newVariants = generateExamVariants(updated, availableCodes, shuffleOptions);
            setVariants(newVariants);
            showNotice(`Đã tạo tự động bằng AI và thay thế thành công ${successCount}/${targetEntries.length} câu vào đúng vị trí!`);
        } catch (err: any) {
            alert('Lỗi tạo hàng loạt bằng AI: ' + (err?.message || err));
        } finally {
            setIsGeneratingBulkSimilarAI(false);
        }
    };

    // --- EXPORT HANDLERS ---
    const handlePerformExport = () => {
        if (generatedTest.length === 0) return;

        // BẢO ĐẢM 100% VARIANTS PHẢI BÁM THEO ĐÚNG generatedTest HIỆN ĐANG MỞ
        const availableCodes = ['101', '102', '103', '104', '105', '106', '107', '108'].slice(0, variantCount);
        const isOutOfSync = !variants || variants.length === 0 ||
            variants[0]?.questions?.length !== generatedTest.length ||
            variants[0]?.questions.some((q, i) => q.content !== generatedTest[i]?.content || q.id !== generatedTest[i]?.id);

        const effectiveVariants = isOutOfSync
            ? generateExamVariants(generatedTest, availableCodes, shuffleOptions)
            : variants;

        if (isOutOfSync) {
            setVariants(effectiveVariants);
        }

        // Luôn bám sát 100% danh sách câu hỏi đang mở trên giao diện (WYSIWYG)
        const currentActiveQuestions = reviewTab === 'hskt' ? activeHsktQuestions : activeQuestions;

        if (exportType === 'azota_current' || exportType === 'azota_all') {
            const variantsToExport = exportType === 'azota_current'
                ? [{ code: activeVariantCode, questions: currentActiveQuestions }]
                : effectiveVariants;

            variantsToExport.forEach(v => {
                if (!v) return;
                const keyHtml = generateAzotaKeyHtml(v.questions);
                const questionsHtml = v.questions.map((q: any, idx: number) => {
                    const cleanStem = cleanQuestionContentForWord(q.content);
                    let html = `<p><strong>Câu ${idx + 1}:</strong> ${cleanStem}</p>`;
                    const sub = getQuestionSubtype(q);
                    if (q.category !== 'essay' && q.options) {
                        q.options.forEach((opt: any, i: number) => {
                            const isTf = sub === 'true-false';
                            const letter = opt.id || (isTf ? String.fromCharCode(97 + i) : String.fromCharCode(65 + i));
                            const suffix = isTf ? ')' : '.';
                            html += `<p>${opt.isCorrect ? '*' : ''}${letter}${suffix} ${opt.text}</p>`;
                        });
                    }
                    return html;
                }).join('');

                const fullHtml = `<html><body>${questionsHtml}<br/><br/>${keyHtml}</body></html>`;
                const blob = new Blob([fullHtml], { type: 'application/msword' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Made${v.code}_azota.doc`;
                a.click();
            });
        } else if (exportType === 'key_matrix') {
            const html = generateMultiCodeAnswerKeyMatrixHtml(effectiveVariants, headerInfo);
            const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
            a.download = `Bang_Dap_An_${baseName}.doc`;
            a.click();
        } else if (exportType === 'full_dossier') {
            const html = generateFullDossierHtml(null, effectiveVariants, headerInfo);
            const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
            a.download = `Ho_So_${baseName}.doc`;
            a.click();
        } else if (exportType === 'all') {
            let combinedStyles = '';
            const allHtmlBodies = effectiveVariants.map((v, idx) => {
                const vHeader = { ...headerInfo, maDe: v.code };
                const parts = extractHtmlParts(generateExamWordHtml(v.questions, vHeader));
                if (idx === 0) combinedStyles += parts.style;

                let out = parts.body;
                if (idx > 0) {
                    out = `<br clear=all style='mso-special-character:line-break;page-break-before:always'>` + out;
                }
                return out;
            }).join('');

            const finalAllHtml = `
                <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
                <head>
                    <meta charset="utf-8">
                    <title>Bộ Đề ${effectiveVariants.length} Mã - ${headerInfo.monHoc}</title>
                    <style>${combinedStyles}</style>
                    <xml>
                        <w:WordDocument>
                            <w:View>Print</w:View>
                            <w:Zoom>100</w:Zoom>
                            <w:DoNotOptimizeForBrowser/>
                        </w:WordDocument>
                    </xml>
                </head>
                <body>
                    ${allHtmlBodies}
                </body>
                </html>
            `;

            const blob = new Blob(['\ufeff', finalAllHtml], { type: 'application/msword' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
            a.download = `Bo_De_${baseName}.doc`;
            a.click();
        } else if (exportType === 'hskt_both' || exportType === 'hskt_exam' || exportType === 'hskt_grading') {
            const section = exportType === 'hskt_exam' ? 'exam_only' : exportType === 'hskt_grading' ? 'grading_only' : 'both';
            handleDownloadHsktWord(section);
        } else {
            const vHeader = { ...headerInfo, maDe: activeVariantCode, isHsktExam: reviewTab === 'hskt' };
            const html = generateExamWordHtml(currentActiveQuestions, vHeader);
            const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
            a.download = `${baseName}.doc`;
            a.click();
        }

        setShowExportModal(false);
    };

    const totalRegularMcPts = activeQuestions.filter(q => q.category !== 'essay').reduce((s, q) => s + (q.points || 0.25), 0);
    const totalRegularEsPts = activeQuestions.filter(q => q.category === 'essay').reduce((s, q) => s + (q.points || 1.0), 0);
    const totalHsktMcPts = activeHsktQuestions.filter(q => q.category !== 'essay').reduce((s, q) => s + (q.points || 0.25), 0);
    const totalHsktEsPts = activeHsktQuestions.filter(q => q.category === 'essay').reduce((s, q) => s + (q.points || 1.0), 0);

    return (
        <div className="max-w-7xl mx-auto pb-20">
            {/* TOP HEADER WITH CLEAN 2-STEP NAVIGATION & SAVED EXAM BANK */}
            <header className="mb-5 flex flex-wrap items-center justify-between gap-4 bg-white px-5 py-4 rounded-2xl border border-gray-200 shadow-xs">
                <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 flex items-center gap-2.5">
                        <Layers className="text-primary" size={24} /> Tạo Đề Thi & Đề HSKT
                    </h1>
                    <p className="text-gray-500 text-xs mt-0.5">
                        Tự động ra đề theo Ma trận chuẩn 7991, tách riêng Đề & Biểu mẫu chấm dành cho Học sinh khuyết tật (HSKT).
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-gray-200 text-xs">
                        <button
                            type="button"
                            onClick={() => setStep('config')}
                            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-all ${step === 'config' || step === 'upload' ? 'bg-white text-primary font-bold shadow-2xs' : 'text-gray-600 hover:text-gray-900'}`}
                        >
                            <Settings size={14} /> 1. Cấu hình & Chọn Ma trận
                        </button>
                        <button
                            type="button"
                            onClick={() => generatedTest.length > 0 && setStep('review')}
                            disabled={generatedTest.length === 0}
                            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-all ${step === 'review' ? 'bg-white text-primary font-bold shadow-2xs' : 'text-gray-600 hover:text-gray-900'}`}
                        >
                            <FileText size={14} /> 2. Xem Đề, HSKT & Xuất File ({generatedTest.length})
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => setShowDossierRepoModal(true)}
                        className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-primary border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                        <FileBox size={15} />
                        Kho Đề Gốc ({allSavedExams.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowSimilarRepoModal(true)}
                        className="px-3.5 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                        title="Mở Kho lưu trữ Đề thi tương tự riêng biệt (không lẫn đề gốc)"
                    >
                        <Sparkles size={15} className="text-purple-600" />
                        Kho Đề Tương Tự ({allSavedSimilarExams.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowUploadModal(true)}
                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                        title="Tải lên đề thi đã xuất (.doc, .json, text) để khôi phục vào ExamMaster Pro"
                    >
                        <Upload size={15} />
                        Tải Lên Đề Thi (.doc / .json)
                    </button>
                </div>
            </header>

            {/* STEP 1: STREAMLINED CONFIGURATION & QUESTION SOURCE */}
            {(step === 'config' || step === 'upload') && (
                <div className="space-y-5">
                    {/* Upload / Restore Exam Banner */}
                    <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-white border border-indigo-200/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                                <Upload size={20} />
                            </div>
                            <div>
                                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                                    Đã có đề thi xuất ra Word (.doc) hoặc tệp .json từ trước?
                                    <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full">Khôi phục nhanh</span>
                                </h4>
                                <p className="text-[11px] text-slate-500">
                                    Quên chưa lưu vào Kho Pro? Tải tệp lên để hệ thống tự động bóc tách câu hỏi, bảng đáp án và đưa vào biên tập ngay!
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowUploadModal(true)}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                        >
                            <Upload size={14} /> Tải Lên Đề Thi Đã Có
                        </button>
                    </div>

                    {/* Compact Question Source & Grade Bar */}
                    <div className="bg-white rounded-2xl shadow-xs p-4 sm:p-5 border border-gray-200 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                            <span className="px-3 py-1.5 bg-blue-50 text-primary rounded-xl text-xs font-bold flex items-center gap-1.5 border border-blue-100">
                                <Database size={14} /> Ngân hàng trên máy: <strong>{bank.length} câu</strong> ({Object.keys(availableStats).length} bài)
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                                {[
                                    { id: 'all', label: 'Tất cả khối' },
                                    { id: '6', label: 'Khối 6' },
                                    { id: '7', label: 'Khối 7' },
                                    { id: '8', label: 'Khối 8' },
                                    { id: '9', label: 'Khối 9' },
                                ].map(g => (
                                    <button
                                        key={g.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedGradeFilter(g.id);
                                            loadInternalQuestionBank(g.id, false);
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${selectedGradeFilter === g.id
                                            ? 'bg-primary text-white border-primary'
                                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                                            }`}
                                    >
                                        {g.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={handlePurgeInvalidQuestions}
                                className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                title="Kiểm tra toàn bộ câu hỏi: Nếu bài học không có YCCĐ ở mức độ đó (ví dụ không có Nhận biết) hoặc YCCĐ đã xóa thì tự động xóa câu hỏi và thống kê lại"
                            >
                                <ShieldCheck size={14} className="text-amber-600" /> Kiểm tra & Lọc câu sai YCCĐ
                            </button>
                            <input
                                type="file"
                                id="jsonUpload"
                                className="hidden"
                                accept=".json"
                                multiple
                                onChange={handleFileUpload}
                            />
                            <button
                                type="button"
                                onClick={() => document.getElementById('jsonUpload')?.click()}
                                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Upload size={14} className="text-primary" /> Nạp thêm câu hỏi (.json)
                            </button>
                        </div>
                    </div>

                    {/* Main Configuration Card */}
                    <div className="bg-white rounded-2xl shadow-xs p-5 sm:p-6 border border-gray-200">
                        <div className="flex flex-wrap justify-between items-center mb-5 gap-4 border-b pb-4">
                            <div>
                                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <Settings size={20} className="text-primary" /> Chọn Phương Thức Ra Đề
                                </h2>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Chọn ma trận đã lưu trên máy để tự động lấy đủ số câu chuẩn 7,0đ TN + 3,0đ TL, hoặc tự chọn số câu theo bài.
                                </p>
                            </div>

                            <div className="flex bg-gray-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setConfigMode('matrix')}
                                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${configMode === 'matrix' ? 'bg-white text-primary shadow-2xs' : 'text-gray-500 hover:text-gray-700'}`}
                                >
                                    <FileJson size={15} /> Theo Ma Trận Đề
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfigMode('manual')}
                                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${configMode === 'manual' ? 'bg-white text-primary shadow-2xs' : 'text-gray-500 hover:text-gray-700'}`}
                                >
                                    <Grid3X3 size={15} /> Chọn Số Câu Theo Bài
                                </button>
                            </div>
                        </div>

                        {/* Mode 1: Manual Table */}
                        {configMode === 'manual' && (
                            <div className="mb-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                    <p className="text-xs text-gray-500">
                                        Nhập số câu cho từng bài hoặc bấm nút tự động chia đều theo tỉ lệ chuẩn 4:3:3 (không dồn quá nhiều câu vào 1 mức độ).
                                    </p>
                                    <button
                                        type="button"
                                        onClick={handleAutoDistributeManualConfig}
                                        className="px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold hover:bg-indigo-100 flex items-center gap-1.5 transition-all cursor-pointer"
                                    >
                                        <Sparkles size={13} /> Phân bổ đều tự động (4:3:3)
                                    </button>
                                </div>
                                <div className="overflow-x-auto border rounded-xl max-h-[420px] overflow-y-auto">
                                    <table className="w-full border-collapse">
                                        <thead className="sticky top-0 z-10">
                                            <tr className="bg-gray-50 text-gray-700 text-xs">
                                                <th className="p-3 border text-left min-w-[200px]">Bài học / Chủ đề</th>
                                                <th className="p-3 border w-28 bg-green-50 text-green-800 font-bold">Nhận biết</th>
                                                <th className="p-3 border w-28 bg-blue-50 text-blue-800 font-bold">Thông hiểu</th>
                                                <th className="p-3 border w-28 bg-yellow-50 text-yellow-800 font-bold">Vận dụng</th>
                                                <th className="p-3 border w-28 bg-red-50 text-red-800 font-bold">Vận dụng cao</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {Object.keys(availableStats).sort().map(lesson => {
                                                const stats = availableStats[lesson];
                                                return (
                                                    <tr key={lesson} className="hover:bg-gray-50">
                                                        <td className="p-2.5 border font-medium text-gray-800 text-xs sm:text-sm">{lesson}</td>
                                                        {['NB', 'TH', 'VD', 'VDC'].map(lvl => (
                                                            <td key={lvl} className="p-2 border text-center">
                                                                <div className="flex flex-col items-center">
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        max={stats[lvl]}
                                                                        value={manualConfig[lesson]?.[lvl] || ''}
                                                                        placeholder="0"
                                                                        className={`w-14 p-1 text-center border rounded-lg focus:ring-2 focus:ring-primary outline-none text-xs ${stats[lvl] === 0 ? 'bg-gray-100 text-gray-400' : 'bg-white font-bold text-gray-800'}`}
                                                                        disabled={stats[lvl] === 0}
                                                                        onChange={(e) => handleManualConfigChange(lesson, lvl, e.target.value)}
                                                                    />
                                                                    <span className="text-[10px] text-gray-400 mt-0.5">Kho: {stats[lvl]}</span>
                                                                </div>
                                                            </td>
                                                        ))}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Mode 2: Matrix Selection */}
                        {configMode === 'matrix' && (
                            <div className="space-y-4 mb-5">
                                {savedLocalMatrices.length > 0 && (
                                    <div className="p-4 bg-blue-50/40 border border-blue-200 rounded-2xl">
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                            <h3 className="text-xs sm:text-sm font-bold text-gray-900 flex items-center gap-1.5">
                                                <Database size={15} className="text-primary" /> Chọn Ma trận đã lưu trên máy:
                                            </h3>
                                            <label className="text-xs font-bold text-primary hover:underline cursor-pointer flex items-center gap-1">
                                                <Upload size={13} /> Tải file Ma trận (.json) từ máy
                                                <input type="file" className="hidden" accept=".json" onChange={handleMatrixUpload} />
                                            </label>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                            {savedLocalMatrices.map((m, idx) => {
                                                const isSelected = importedMatrix?.thongTinChung?.tenDe === m.name;
                                                return (
                                                    <div
                                                        key={idx}
                                                        onClick={() => applyMatrixData(m.data)}
                                                        className={`p-3 border rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between ${isSelected
                                                                ? 'bg-blue-50 border-primary ring-2 ring-primary/20'
                                                                : 'bg-white hover:bg-gray-50 border-gray-200 hover:border-primary/50'
                                                            }`}
                                                    >
                                                        <div className="font-bold text-xs sm:text-sm text-gray-900 flex items-center justify-between gap-1">
                                                            <span className="truncate">{m.name}</span>
                                                            {isSelected && <CheckCircle2 size={15} className="text-primary shrink-0" />}
                                                        </div>
                                                        <div className="flex items-center justify-between mt-2.5 pt-1.5 border-t border-gray-100">
                                                            <span className="text-[11px] text-gray-500">{m.data.chiTiet.length} đơn vị KT</span>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    applyMatrixData(m.data);
                                                                    handleOpenReviewGuide(m.data);
                                                                }}
                                                                className="text-[11px] font-bold text-purple-700 hover:text-purple-900 flex items-center gap-1 cursor-pointer bg-purple-50 hover:bg-purple-100 px-2 py-0.5 rounded border border-purple-200 transition-colors"
                                                                title="Xem và Xuất Hướng dẫn ôn tập cho ma trận này"
                                                            >
                                                                <BookOpen size={11} /> Ôn tập
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {!importedMatrix ? (
                                    savedLocalMatrices.length === 0 && (
                                        <div className="border-2 border-dashed border-gray-300 rounded-2xl p-6 text-center bg-gray-50">
                                            <FileJson size={36} className="mx-auto text-primary mb-2" />
                                            <h3 className="text-sm font-bold text-gray-800 mb-1">Tải lên file Ma trận (.json)</h3>
                                            <p className="text-xs text-gray-500 mb-3">Sử dụng file JSON xuất từ mục "Xây dựng Ma trận" để tự động lấy câu hỏi.</p>
                                            <label className="px-4 py-2 bg-primary text-white rounded-xl font-bold text-xs hover:bg-primary-dark transition-all cursor-pointer inline-flex items-center gap-1.5">
                                                <Upload size={15} /> Chọn file Ma trận JSON
                                                <input type="file" className="hidden" accept=".json" onChange={handleMatrixUpload} />
                                            </label>
                                        </div>
                                    )
                                ) : (
                                    <div className="border border-emerald-200 bg-emerald-50/20 rounded-2xl p-4">
                                        <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
                                            <h3 className="text-sm font-bold text-emerald-800 flex items-center gap-1.5">
                                                <CheckCircle2 size={18} className="text-emerald-600" /> Đang chọn ma trận: {importedMatrix.thongTinChung.tenDe}
                                            </h3>
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenReviewGuide(importedMatrix)}
                                                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
                                                    title="Xuất bản Hướng dẫn ôn tập A4, Word, Zalo cho Ma trận đang chọn"
                                                >
                                                    <BookOpen size={14} /> Xuất Hướng Dẫn Ôn Tập
                                                </button>
                                                {importedMatrix.thongTinChung.matrixFormat === 'new_4part' && (
                                                    <label className="flex items-center gap-2 px-3 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-800 cursor-pointer select-none">
                                                        <input
                                                            type="checkbox"
                                                            checked={importedMatrix.thongTinChung.useShortAnswer !== false}
                                                            onChange={(e) => {
                                                                const checked = e.target.checked;
                                                                setImportedMatrix(prev => prev ? {
                                                                    ...prev,
                                                                    thongTinChung: {
                                                                        ...prev.thongTinChung,
                                                                        useShortAnswer: checked
                                                                    }
                                                                } : null);
                                                            }}
                                                            className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                                        />
                                                        <span>Dùng phần Trả lời ngắn (Bỏ tích ➔ Đẩy sang Đúng/Sai)</span>
                                                    </label>
                                                )}
                                                <button onClick={() => setImportedMatrix(null)} className="text-xs text-gray-500 hover:text-red-600 font-semibold cursor-pointer">
                                                    Bỏ chọn
                                                </button>
                                            </div>
                                        </div>

                                        <div className="bg-white border rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                                            <table className="w-full text-xs">
                                                <thead className="bg-gray-50 text-gray-700 font-bold sticky top-0">
                                                    <tr>
                                                        <th className="p-2.5 text-left">Nội dung / Bài học</th>
                                                        <th className="p-2.5 text-center">Trắc nghiệm (NB - TH - VD - VDC)</th>
                                                        <th className="p-2.5 text-center">Tự luận (NB - TH - VD - VDC)</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {importedMatrix.chiTiet.map((row, idx) => (
                                                        <tr key={idx} className="border-t hover:bg-gray-50">
                                                            <td className="p-2.5 font-medium text-gray-800">{row.thongTinChung.bai || row.thongTinChung.noiDung}</td>
                                                            <td className="p-2.5 text-center">
                                                                <span className="font-mono bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold">
                                                                    {row.tracNghiem.NB} - {row.tracNghiem.TH} - {row.tracNghiem.VD} - {row.tracNghiem.VDC}
                                                                </span>
                                                            </td>
                                                            <td className="p-2.5 text-center">
                                                                <span className="font-mono bg-orange-50 text-orange-700 px-2 py-0.5 rounded font-bold">
                                                                    {row.tuLuan.NB} - {row.tuLuan.TH} - {row.tuLuan.VD} - {row.tuLuan.VDC}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Compact Footer Bar: Variant Count + Generate Button */}
                        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-gray-100">
                            <div className="flex flex-wrap items-center gap-4">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                                        <Shuffle size={14} className="text-primary" /> Số mã đề:
                                    </span>
                                    <div className="flex gap-1">
                                        {[1, 2, 4, 8].map(count => (
                                            <button
                                                key={count}
                                                type="button"
                                                onClick={() => setVariantCount(count)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${variantCount === count
                                                    ? 'bg-primary text-white border-primary'
                                                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                                                    }`}
                                            >
                                                {count} mã
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <label className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={shuffleOptions}
                                        onChange={(e) => setShuffleOptions(e.target.checked)}
                                        className="w-4 h-4 text-primary accent-primary rounded cursor-pointer"
                                    />
                                    <span>Đảo đáp án A, B, C, D</span>
                                </label>
                            </div>

                            <button
                                type="button"
                                onClick={generateTest}
                                disabled={configMode === 'matrix' && !importedMatrix}
                                className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-700 shadow-md shadow-emerald-200 flex items-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
                            >
                                <Play size={17} /> Tạo Đề Chính Thức & Đề HSKT
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* STEP 2: UNIFIED REVIEW, HSKT SEPARATION & EXPORT */}
            {step === 'review' && (
                <div className="space-y-5">
                    {/* Warning & Auto-fill Banner if missing questions */}
                    {missingRequirements.length > 0 && (
                        <div className="bg-amber-50 border border-amber-300 p-4 rounded-2xl flex flex-wrap justify-between items-center gap-4">
                            <div className="flex items-start gap-3">
                                <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={20} />
                                <div>
                                    <p className="font-bold text-amber-900 text-xs sm:text-sm">
                                        Ngân hàng hiện thiếu {missingRequirements.reduce((sum, item) => sum + item.count, 0)} câu hỏi theo cấu hình!
                                    </p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {missingRequirements.map((req, i) => (
                                            <span key={i} className="text-[11px] bg-white px-2 py-0.5 rounded-lg text-amber-900 border border-amber-200">
                                                <strong>{req.lesson}</strong> ({req.level} - {req.questionType === 'essay' ? 'TL' : 'TN'}): thiếu <strong className="text-red-600">{req.count}</strong>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                            <button
                                onClick={handleTriggerAutoFill}
                                disabled={isAutoFilling}
                                className="px-4 py-2 bg-amber-600 text-white font-bold rounded-xl hover:bg-amber-700 flex items-center gap-2 text-xs disabled:opacity-50 cursor-pointer"
                            >
                                {isAutoFilling ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                                Tự động bù câu thiếu
                            </button>
                        </div>
                    )}

                    {isAutoFilling && (
                        <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl flex items-center gap-3 text-xs text-blue-800">
                            <Loader2 size={16} className="animate-spin text-primary" />
                            <span>{autoFillProgress}</span>
                        </div>
                    )}

                    {/* UNIFIED CONTROL PANEL (GỌN GÀNG, TÁCH BIỆT ĐỀ CHÍNH THỨC & ĐỀ HSKT) */}
                    <div className="bg-white rounded-2xl shadow-xs border border-gray-200 relative z-30">
                        {/* Row 1: Exam Name + Mode Switcher (Đề Chính Thức vs Đề & Biểu mẫu chấm HSKT) + Quick Save/Export */}
                        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 rounded-t-2xl">
                            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                                <button
                                    type="button"
                                    onClick={() => setStep('config')}
                                    className="px-3 py-1.5 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold cursor-pointer"
                                >
                                    ← Cấu hình
                                </button>
                                <div className="flex items-center gap-1.5 flex-1 max-w-sm">
                                    <input
                                        type="text"
                                        value={customFileName}
                                        onChange={(e) => {
                                            setCustomFileName(e.target.value);
                                            setIsFileNameManuallyEdited(true);
                                        }}
                                        placeholder={buildDefaultFileName(activeQuestions, headerInfo, teacherName, importedMatrix)}
                                        className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-900 focus:border-primary outline-none"
                                        title="Tên đề thi lưu trữ & tên file Word"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleSaveToExamBank}
                                        className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-primary border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                                        title="Lưu đề thi này vào Kho Đề Gốc"
                                    >
                                        <FolderCheck size={14} /> {currentDossierId ? 'Cập nhật Kho Gốc' : 'Lưu Kho Đề Gốc'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveToSimilarBank}
                                        className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                                        title="Lưu đề thi này vào Kho Đề Tương Tự riêng biệt (không lẫn đề gốc)"
                                    >
                                        <Sparkles size={14} className="text-purple-600" /> {currentSimilarDossierId ? 'Cập nhật Kho Đề Tương Tự' : 'Lưu Kho Đề Tương Tự'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowUploadModal(true)}
                                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                                        title="Tải lên đề thi đã xuất (.doc, .json, text)"
                                    >
                                        <Upload size={14} /> Tải Lên Đề Khác
                                    </button>
                                </div>
                            </div>

                            {/* Tab Switcher: ĐỀ CHÍNH THỨC vs ĐỀ & BIỂU MẪU CHẤM HSKT */}
                            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                <button
                                    type="button"
                                    onClick={() => setReviewTab('regular')}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${reviewTab === 'regular'
                                            ? 'bg-white text-indigo-700 shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                >
                                    <FileText size={14} />
                                    Đề Chính Thức ({activeQuestions.length} câu • {(totalRegularMcPts + totalRegularEsPts).toFixed(1).replace('.', ',')}đ)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setReviewTab('hskt')}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${reviewTab === 'hskt'
                                            ? 'bg-rose-600 text-white shadow-sm'
                                            : 'text-rose-700 hover:bg-rose-50'
                                        }`}
                                >
                                    <ShieldCheck size={14} />
                                    Đề & Biểu Mẫu Chấm HSKT Riêng ({activeHsktQuestions.length} câu • {(totalHsktMcPts + totalHsktEsPts).toFixed(1).replace('.', ',')}đ)
                                </button>
                            </div>
                        </div>

                        {/* Row 2: Context Toolbar depending on Regular vs HSKT tab */}
                        {reviewTab === 'regular' ? (
                            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl">
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        <span className="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-lg font-medium">
                                            1 đáp án: <strong>{activeQuestions.filter(q => getQuestionSubtype(q) === 'single-choice').length}</strong>
                                        </span>
                                        {activeQuestions.filter(q => ['true-false', 'multiple-answer'].includes(getQuestionSubtype(q))).length > 0 && (
                                            <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-medium">
                                                Đúng - Sai: <strong>{activeQuestions.filter(q => ['true-false', 'multiple-answer'].includes(getQuestionSubtype(q))).length}</strong>
                                            </span>
                                        )}
                                        {activeQuestions.filter(q => getQuestionSubtype(q) === 'short-answer').length > 0 && (
                                            <span className="bg-cyan-50 text-cyan-800 border border-cyan-200 px-2.5 py-1 rounded-lg font-medium">
                                                Trả lời ngắn: <strong>{activeQuestions.filter(q => getQuestionSubtype(q) === 'short-answer').length}</strong>
                                            </span>
                                        )}
                                        {activeQuestions.filter(q => getQuestionSubtype(q) === 'essay').length > 0 && (
                                            <span className="bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-1 rounded-lg font-medium">
                                                Tự luận: <strong>{activeQuestions.filter(q => getQuestionSubtype(q) === 'essay').length}</strong>
                                            </span>
                                        )}
                                        <span className="bg-gray-100 text-gray-700 px-2.5 py-1 rounded-lg font-bold">
                                            Tổng: {activeQuestions.length} câu ({(totalRegularMcPts + totalRegularEsPts).toFixed(1).replace('.', ',')}đ)
                                        </span>
                                    </div>

                                    {variants.length > 1 && (
                                        <div className="flex items-center gap-1">
                                            {variants.map(v => (
                                                <button
                                                    key={v.code}
                                                    type="button"
                                                    onClick={() => setActiveVariantCode(v.code)}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${activeVariantCode === v.code
                                                        ? 'bg-primary text-white'
                                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                                        }`}
                                                >
                                                    Mã {v.code}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {/* Bulk Swap Menu */}
                                    <div className="relative z-50" ref={swapMenuRef}>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsSwapMenuOpen(!isSwapMenuOpen); }}
                                            className="px-3 py-1.5 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1 font-semibold text-xs border border-slate-200 cursor-pointer shadow-sm"
                                        >
                                            <RefreshCw size={13} /> Đổi câu hỏi <ChevronDown size={12} className={`transition-transform duration-200 ${isSwapMenuOpen ? 'rotate-180' : ''}`} />
                                        </button>
                                        {isSwapMenuOpen && (
                                            <div className="absolute left-0 top-full mt-1.5 w-52 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 py-1.5 text-xs">
                                                <button onClick={() => triggerBulkSwap()} className="w-full text-left px-3.5 py-2 hover:bg-gray-100 flex items-center gap-2 font-bold text-gray-800 transition-colors cursor-pointer">
                                                    <RefreshCw size={13} className="text-primary shrink-0" /> Đổi toàn bộ đề
                                                </button>
                                                <div className="border-t border-gray-100 my-1"></div>
                                                <button onClick={() => triggerBulkSwap('NB')} className="w-full text-left px-3.5 py-1.5 hover:bg-green-50 text-green-700 font-semibold flex items-center gap-2 transition-colors cursor-pointer">
                                                    <span className="w-2 h-2 rounded-full bg-green-500 shrink-0"></span> Mức Nhận biết
                                                </button>
                                                <button onClick={() => triggerBulkSwap('TH')} className="w-full text-left px-3.5 py-1.5 hover:bg-blue-50 text-blue-700 font-semibold flex items-center gap-2 transition-colors cursor-pointer">
                                                    <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span> Mức Thông hiểu
                                                </button>
                                                <button onClick={() => triggerBulkSwap('VD')} className="w-full text-left px-3.5 py-1.5 hover:bg-amber-50 text-amber-700 font-semibold flex items-center gap-2 transition-colors cursor-pointer">
                                                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span> Mức Vận dụng
                                                </button>
                                                <button onClick={() => triggerBulkSwap('VDC')} className="w-full text-left px-3.5 py-1.5 hover:bg-rose-50 text-rose-700 font-semibold flex items-center gap-2 transition-colors cursor-pointer">
                                                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span> Mức Vận dụng cao
                                                </button>
                                                <div className="border-t border-gray-100 my-1"></div>
                                                <button
                                                    onClick={() => {
                                                        setIsSwapMenuOpen(false);
                                                        handleOpenBulkSimilarModal();
                                                    }}
                                                    className="w-full text-left px-3.5 py-2 hover:bg-purple-50 text-purple-700 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                                >
                                                    <Sparkles size={13} className="shrink-0 text-purple-600" /> Tạo đề tương tự (Prompt AI)
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleOpenBulkSimilarModal}
                                        className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                                        title="Sinh Prompt AI để tạo đề tương tự hàng loạt (giữ nguyên vị trí 100%)"
                                    >
                                        <Sparkles size={13} className="text-indigo-500" /> Tạo Đề Tương Tự
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const gradeMatch = (headerInfo.monHoc || '').match(/\d+/);
                                            const gradeNum = gradeMatch ? parseInt(gradeMatch[0], 10) : 8;
                                            const safeGrade = gradeNum >= 6 && gradeNum <= 9 ? gradeNum : 8;
                                            const isVariantB = /B|2$/i.test(String(activeVariantCode || headerInfo.maDe || ''));
                                            const examCode = `0${safeGrade}${isVariantB ? '02' : '01'}`;

                                            const mcList = activeQuestions.filter(q => getQuestionSubtype(q) === 'single-choice').slice(0, 12);
                                            const tfList = activeQuestions.filter(q => {
                                                const st = getQuestionSubtype(q);
                                                return st === 'true-false' || st === 'multiple-answer';
                                            }).slice(0, 4);
                                            const essayList = activeQuestions.filter(q => getQuestionSubtype(q) === 'essay');

                                            const part1 = Array.from({ length: 12 }, (_, idx) => {
                                                const q = mcList[idx];
                                                const opts = q?.options || [];
                                                const corrIdx = opts.findIndex(o => o.isCorrect);
                                                const letters: Part1Choice[] = ['A', 'B', 'C', 'D'];
                                                const corrLetter: Part1Choice = corrIdx >= 0 && corrIdx < 4
                                                    ? letters[corrIdx]
                                                    : ((['A', 'B', 'C', 'D'].includes(String(q?.answer || '').toUpperCase())
                                                        ? String(q?.answer).toUpperCase()
                                                        : '') as Part1Choice);
                                                return {
                                                    number: idx + 1,
                                                    prompt: q ? cleanQuestionContentForWord(q.content || '') : '',
                                                    options: {
                                                        A: opts[0]?.text || '',
                                                        B: opts[1]?.text || '',
                                                        C: opts[2]?.text || '',
                                                        D: opts[3]?.text || '',
                                                    },
                                                    correctAnswer: corrLetter,
                                                };
                                            });

                                            const part2 = [13, 14, 15, 16].map((num, idx) => {
                                                const q = tfList[idx];
                                                const opts = q?.options || [];
                                                const keys: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];
                                                return {
                                                    number: num,
                                                    prompt: q ? cleanQuestionContentForWord(q.content || '') : '',
                                                    items: keys.map((k, kIdx) => {
                                                        const o = opts[kIdx];
                                                        const ans: Part2Choice = o ? (o.isCorrect ? 'D' : 'S') : '';
                                                        return {
                                                            key: k,
                                                            prompt: o?.text || '',
                                                            correctAnswer: ans,
                                                        };
                                                    }),
                                                };
                                            });

                                            const essayPrompt = essayList
                                                .map((q, i) => `Câu ${17 + i} (${q.points ?? 1}đ): ${cleanQuestionContentForWord(q.content || '')}`)
                                                .join('\n\n');

                                            const importPaper: OmrPaperConfig = {
                                                examCode,
                                                label: `Khối ${safeGrade} - Đề ${isVariantB ? 'B' : 'A'}`,
                                                grade: safeGrade,
                                                variant: isVariantB ? 'B' : 'A',
                                                essayPrompt,
                                                part1,
                                                part2,
                                            };

                                            navigate('/omr', {
                                                state: {
                                                    importPaper,
                                                    importTitle: `${headerInfo.tenKyThi || 'Kiểm tra định kỳ'} — ${headerInfo.monHoc || `Tin học ${safeGrade}`}`,
                                                    importSubject: headerInfo.monHoc || `Tin học ${safeGrade}`,
                                                },
                                            });
                                        }}
                                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                                        title="Đẩy trực tiếp đề này sang Module Chấm phiếu OMR thành Đề gốc 4 số"
                                    >
                                        <ScanLine size={13} /> Chấm OMR từ đề này
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleRunAIReview}
                                        disabled={isReviewing}
                                        className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                    >
                                        {isReviewing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} className="text-indigo-500" />}
                                        AI Kiểm Tra
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const currentActiveQuestions = reviewTab === 'hskt' ? activeHsktQuestions : activeQuestions;
                                            const vHeader = { ...headerInfo, maDe: activeVariantCode, isHsktExam: reviewTab === 'hskt' };
                                            const html = generateExamWordHtml(currentActiveQuestions, vHeader);
                                            const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
                                            const url = URL.createObjectURL(blob);
                                            const a = document.createElement('a');
                                            a.href = url;
                                            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
                                            a.download = `${baseName}.doc`;
                                            a.click();
                                        }}
                                        className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                        <Download size={13} className="text-slate-500" /> Xuất .doc
                                    </button>

                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const currentActiveQuestions = reviewTab === 'hskt' ? activeHsktQuestions : activeQuestions;
                                            const baseName = (customFileName || buildDefaultFileName(currentActiveQuestions, headerInfo, teacherName, importedMatrix)).trim();
                                            await downloadExamAndKeyDocx(
                                                currentActiveQuestions,
                                                { ...headerInfo, maDe: activeVariantCode, isHsktExam: reviewTab === 'hskt' },
                                                baseName
                                            );
                                            showNotice(`Đã xuất tệp ${baseName}.docx chuẩn OOXML (A4 Đứng, 2 Section)!`);
                                        }}
                                        className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                        title="Xuất file Word .docx gốc chuẩn Công văn 7991 (Đề 3 trang + HDC 1 trang, Times New Roman 13pt)"
                                    >
                                        <FileText size={13} /> Xuất .docx (CV 7991)
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setShowExportModal(true)}
                                        className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                        <Printer size={13} className="text-slate-500" /> Xuất khác
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => handleOpenReviewGuide()}
                                        className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                        title="Xuất Hướng dẫn ôn tập A4, Word, Zalo theo Ma trận đang chọn"
                                    >
                                        <BookOpen size={13} /> Ôn tập
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* HSKT DEDICATED TOOLBAR */
                            <div className="p-4 bg-rose-50/40 space-y-3 rounded-b-2xl">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-bold text-rose-900 bg-rose-100/80 border border-rose-200 px-3 py-1 rounded-lg">
                                            Đề HSKT: <strong>{activeHsktQuestions.filter(q => q.category !== 'essay').length} câu TN</strong> ({totalHsktMcPts.toFixed(1).replace('.', ',')}đ)
                                            {' + '}
                                            <strong>{activeHsktQuestions.filter(q => q.category === 'essay').length} câu TL</strong> ({totalHsktEsPts.toFixed(1).replace('.', ',')}đ)
                                            {' = '}
                                            <strong className="text-rose-700">{(totalHsktMcPts + totalHsktEsPts).toFixed(1).replace('.', ',')} điểm</strong>
                                        </span>

                                        <div className="flex flex-wrap items-center gap-1">
                                            <span className="text-[11px] font-bold text-gray-600 mr-1">Chọn nhanh:</span>
                                            <button
                                                type="button"
                                                onClick={() => applyHsktPreset('yccd')}
                                                className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold cursor-pointer"
                                            >
                                                Theo YCCĐ HSKT
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyHsktPreset('nb')}
                                                className="px-2.5 py-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer"
                                            >
                                                Chỉ câu Nhận biết (NB)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyHsktPreset('nb_th')}
                                                className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold cursor-pointer"
                                            >
                                                Câu NB + Thông hiểu
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyHsktPointsPreset('scale10')}
                                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold cursor-pointer"
                                                title="Tự động chia đều điểm các câu trong đề HSKT để tổng điểm bằng 10,0 điểm"
                                            >
                                                Quy đổi thang 10,0đ
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyHsktPointsPreset('keep')}
                                                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-600 border border-gray-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                                            >
                                                Giữ điểm gốc
                                            </button>
                                        </div>
                                    </div>

                                    {/* 3 Dedicated HSKT Export Buttons */}
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadHsktWord('exam_only')}
                                            className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                                        >
                                            <Download size={13} /> Tải Đề HSKT Riêng (.doc)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadHsktWord('grading_only')}
                                            className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-300 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                                        >
                                            <FileSpreadsheet size={13} /> Tải Biểu Mẫu Chấm HSKT Riêng (.doc)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadHsktWord('both')}
                                            className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                                        >
                                            <Printer size={14} /> Tải Cả Đề & Biểu Mẫu Chấm HSKT (.doc)
                                        </button>
                                    </div>
                                </div>

                                {/* Interactive Pill Selector to include/exclude questions for HSKT */}
                                <div className="bg-white p-3 rounded-xl border border-rose-200/80">
                                    <div className="text-[11px] font-bold text-gray-600 mb-2">
                                        Bấm vào số thứ tự câu hỏi bên dưới để Thêm / Bớt câu hỏi trong Đề HSKT (màu đỏ = có trong Đề HSKT):
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(reviewTab === 'hskt' && hsktTest.length > 0 ? hsktTest : activeQuestions).map((q, idx) => {
                                            const isSelected = hsktSelectedIds.includes(String(q.id));
                                            return (
                                                <button
                                                    key={q.id || idx}
                                                    type="button"
                                                    onClick={() => toggleHsktQuestion(String(q.id))}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center gap-1 ${isSelected
                                                            ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                                                            : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
                                                        }`}
                                                    title={`Câu ${idx + 1} (${q.level} - ${q.category === 'essay' ? 'Tự luận' : getQuestionSubtypeLabel(getQuestionSubtype(q))}): ${q.content?.slice(0, 60)}...`}
                                                >
                                                    <span>Câu {idx + 1}</span>
                                                    <span className={`text-[10px] px-1 rounded ${isSelected ? 'bg-rose-700 text-rose-100' : 'bg-gray-200 text-gray-600'}`}>
                                                        {q.level}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Official Exam Paper Preview Header */}
                    <div className="bg-white rounded-2xl shadow-xs border border-gray-200 p-6 sm:p-8 space-y-6 font-serif">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border border-dotted border-gray-400 p-4 rounded text-center">
                            <div className="flex flex-col items-center justify-start space-y-1 md:border-r md:border-dotted md:border-gray-400 pr-2">
                                <span className="text-sm font-semibold uppercase text-gray-800">{headerInfo.donVi}</span>
                                <span className="text-sm font-bold uppercase text-gray-900">TRƯỜNG TRUNG HỌC CƠ SỞ</span>
                                <div className="flex flex-col items-center">
                                    <span className="text-base font-extrabold uppercase text-gray-950">
                                        {headerInfo.tenTruong.replace(/^(TRƯỜNG\s+)?(TRUNG\s+HỌC\s+CƠ\s+SỞ\s+|THCS\s+)/i, '') || 'LÊ HỒNG PHONG'}
                                    </span>
                                    <div className="w-[90px] h-[1px] bg-black mt-1"></div>
                                </div>
                                <span className={`text-xs font-bold mt-2 px-3 py-0.5 rounded border ${reviewTab === 'hskt'
                                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                                        : 'bg-gray-100 text-gray-700 border-gray-300'
                                    }`}>
                                    {reviewTab === 'hskt' ? 'ĐỀ DÀNH CHO HSKT' : 'ĐỀ CHÍNH THỨC'}
                                </span>
                            </div>
                            <div className="flex flex-col items-center justify-start space-y-1 pl-2">
                                <span className="text-sm font-bold uppercase text-gray-950">{headerInfo.tenKyThi}</span>
                                <span className="text-sm font-extrabold uppercase text-gray-900">{headerInfo.monHoc}</span>
                                <span className="text-xs italic text-gray-600">Thời gian: {headerInfo.thoiGian}</span>
                                <span className="text-xs italic text-gray-500">
                                    (Đề có {Math.max(1, Math.ceil((reviewTab === 'hskt' ? activeHsktQuestions.length : activeQuestions.length) / 8))} trang)
                                </span>
                                <span className="text-xs font-bold text-gray-800 mt-1">
                                    Mã đề: {activeVariantCode || headerInfo.maDe || '101'}{reviewTab === 'hskt' ? ' (HSKT)' : ''}
                                </span>
                            </div>
                        </div>

                    </div>

                    {/* Question List Preview (Regular vs HSKT) */}
                    <div className="space-y-4">
                        {(() => {
                            const list = reviewTab === 'hskt' ? activeHsktQuestions : activeQuestions;
                            const getSectionKey = (sub: QuestionSubtype): 'single-choice' | 'true-false' | 'short-answer' | 'essay' => {
                                if (sub === 'multiple-answer') return 'true-false';
                                return sub;
                            };
                            const sectionOrderList: ('single-choice' | 'true-false' | 'short-answer' | 'essay')[] = ['single-choice', 'true-false', 'short-answer', 'essay'];
                            const presentSections = sectionOrderList.filter(type => list.some(item => getSectionKey(getQuestionSubtype(item)) === type));
                            const romanNumerals = ['I', 'II', 'III', 'IV', 'V'];

                            return list.map((q, idx, arr) => {
                                const qSub = getQuestionSubtype(q);
                                const currentSecKey = getSectionKey(qSub);
                                const prevSub = idx > 0 ? getQuestionSubtype(arr[idx - 1]) : null;
                                const prevSecKey = prevSub ? getSectionKey(prevSub) : null;
                                const isFirstOfSection = idx === 0 || currentSecKey !== prevSecKey;

                                const sectionIndex = presentSections.indexOf(currentSecKey);
                                const roman = romanNumerals[sectionIndex] || String(sectionIndex + 1);
                                const sectionPoints = arr
                                    .filter(item => getSectionKey(getQuestionSubtype(item)) === currentSecKey)
                                    .reduce((sum, item) => sum + (item.points ?? (item.category === 'essay' ? 1.0 : 0.25)), 0);

                                let sectionTitle = '';
                                let sectionDesc = '';
                                switch (currentSecKey) {
                                    case 'single-choice':
                                        sectionTitle = `PHẦN ${roman}. CÂU HỎI TRẮC NGHIỆM 1 ĐÁP ÁN`;
                                        sectionDesc = 'Thí sinh chọn 01 phương án đúng nhất trong các phương án A, B, C, D:';
                                        break;
                                    case 'true-false':
                                        sectionTitle = `PHẦN ${roman}. CÂU HỎI TRẮC NGHIỆM ĐÚNG - SAI`;
                                        sectionDesc = 'Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn Đúng hoặc Sai:';
                                        break;
                                    case 'short-answer':
                                        sectionTitle = `PHẦN ${roman}. CÂU HỎI TRẢ LỜI NGẮN`;
                                        sectionDesc = 'Thí sinh ghi câu trả lời ngắn gọn vào khung trả lời tương ứng:';
                                        break;
                                    case 'essay':
                                        sectionTitle = `PHẦN ${roman}. TỰ LUẬN`;
                                        sectionDesc = 'Thí sinh trình bày bài làm chi tiết vào giấy kiểm tra:';
                                        break;
                                }

                                return (
                                    <React.Fragment key={q.uniqueId || idx}>
                                        {isFirstOfSection && (
                                            <div className={`pt-3 ${idx > 0 ? 'mt-8 border-t-2 border-indigo-100' : ''} mb-2`}>
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-gray-200">
                                                    <h3 className="text-base font-extrabold text-blue-950 uppercase tracking-wide">
                                                        {sectionTitle} ({sectionPoints.toFixed(1).replace('.', ',')} điểm)
                                                    </h3>
                                                    <span className="text-xs text-gray-500 italic">
                                                        {sectionDesc}
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                        <div className="bg-white p-5 rounded-xl shadow-xs border border-gray-200 relative group hover:border-primary/50 transition-all">
                                            <div className="flex justify-between items-start gap-4">
                                                <div className="flex-1">
                                                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                        <span className="font-extrabold text-blue-900 text-sm">Câu {idx + 1}</span>
                                                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${q.level === 'NB' ? 'bg-green-50 border-green-200 text-green-700' : q.level === 'TH' ? 'bg-blue-50 border-blue-200 text-blue-700' : q.level === 'VD' ? 'bg-yellow-50 border-yellow-200 text-yellow-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
                                                            {q.level} {q.criteria ? `- ${q.criteria}` : ''}
                                                        </span>
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${qSub === 'single-choice'
                                                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                                                : qSub === 'multiple-answer'
                                                                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                                                                    : qSub === 'true-false'
                                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                        : qSub === 'short-answer'
                                                                            ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                                                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                                            }`}>
                                                            {getQuestionSubtypeLabel(qSub)}
                                                        </span>
                                                        <span className="text-xs text-gray-400">({q.lesson})</span>
                                                    </div>
                                                    {q.questionType === 'true-false' && q.options && q.options.some((o: any) => ['a', 'b', 'c', 'd'].includes(String(o.id || '').toLowerCase())) ? (
                                                        <div className="space-y-2 text-sm text-gray-800">
                                                            <p className="font-medium whitespace-pre-wrap">
                                                                <strong className="text-indigo-950">
                                                                    Tình huống {arr.slice(0, idx + 1).filter(item => item.questionType === 'true-false').length}:
                                                                </strong>{' '}
                                                                {cleanQuestionContentForWord(
                                                                    (q.content || '')
                                                                        .replace(/^Tình\s*huống\s*\d*\s*[:.]\s*/i, '')
                                                                        .replace(/\s*(?:Câu\s*\d+\s*[.):\-]?\s*)?Xác\s*định\s*tính\s*đúng\s*hoặc\s*sai\s*của\s*các\s*phát\s*biểu\s*sau\s*[:.]?\s*$/i, '')
                                                                        .trim()
                                                                )}
                                                            </p>
                                                            <p className="font-bold text-gray-900">
                                                                Câu {idx + 1}. Xác định tính đúng hoặc sai của các phát biểu sau:
                                                            </p>
                                                        </div>
                                                    ) : (
                                                        <p className="text-gray-800 text-sm font-medium whitespace-pre-wrap">{cleanQuestionContentForWord(q.content)}</p>
                                                    )}

                                                    {q.image && (
                                                        <div className="mt-3">
                                                            <img src={q.image} alt="Question illustration" className="max-h-40 w-auto rounded-lg border border-gray-200" />
                                                        </div>
                                                    )}

                                                    {q.questionType === 'true-false' && (
                                                        q.options && q.options.some((o: any) => ['a', 'b', 'c', 'd'].includes(String(o.id || '').toLowerCase())) ? (
                                                            <div className="mt-3 space-y-1.5">
                                                                {q.options.map((opt: any, i: number) => {
                                                                    const subLabel = opt.id || ['a', 'b', 'c', 'd'][i] || String.fromCharCode(97 + i);
                                                                    return (
                                                                        <div key={i} className="flex items-center justify-between gap-3 text-xs p-2.5 rounded-lg border bg-slate-50 border-slate-200 text-gray-800">
                                                                            <div>
                                                                                <strong className="text-indigo-900">{subLabel})</strong> {opt.text}
                                                                            </div>
                                                                            <span className={`px-2.5 py-0.5 rounded font-extrabold shrink-0 ${opt.isCorrect
                                                                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                                                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                                                                                }`}>
                                                                                {opt.isCorrect ? '✓ ĐÚNG' : '✗ SAI'}
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        ) : (
                                                            <div className="mt-2.5 flex items-center gap-2">
                                                                <span className="text-xs font-semibold text-gray-500">Đáp án chuẩn:</span>
                                                                <span className={`px-3 py-1 rounded text-xs font-extrabold ${q.answer === 'Sai' || q.options?.find(o => o.isCorrect)?.id === 'Sai'
                                                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                                    }`}>
                                                                    {q.answer === 'Sai' || q.options?.find(o => o.isCorrect)?.id === 'Sai' ? '✗ SAI' : '✓ ĐÚNG'}
                                                                </span>
                                                            </div>
                                                        )
                                                    )}

                                                    {q.questionType !== 'true-false' && q.category !== 'essay' && q.options && q.options.length > 0 && (
                                                        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                                                            {q.options.map((opt, i) => (
                                                                <div key={i} className={`text-xs p-2.5 rounded-lg border ${opt.isCorrect ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-gray-50 border-gray-200 text-gray-700'}`}>
                                                                    <strong>{opt.id || String.fromCharCode(65 + i)}.</strong> {opt.text}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {q.questionType === 'short-answer' && (
                                                        <div className="mt-2 text-xs bg-amber-50 p-2 rounded border border-amber-200 text-amber-900">
                                                            <strong>Đáp án ngắn:</strong> {q.answer || 'Chưa có'}
                                                        </div>
                                                    )}

                                                    {q.category === 'essay' && q.answer && (() => {
                                                        const rawAns = (q.answer || '')
                                                            .replace(/^HƯỚNG DẪN CHẤM:?\s*/i, '')
                                                            .replace(/;\s*(?=(?:[a-z]|[0-9]{1,2})\s*[\)\.\-–:])/gi, '\n')
                                                            .replace(/(\s+)(?=[a-z]\s*[-–]\s*\d+(?:[\.,]\d+)?[đd])/gi, '\n');
                                                        const aParts = parseParts(rawAns);
                                                        const qParts = parseParts(q.content || '');
                                                        const getKey = (lbl: string) => {
                                                            const m = lbl.match(/([a-z]|[0-9]{1,2})/i);
                                                            return m ? m[1].toLowerCase() : lbl.replace(/[^a-z0-9]/gi, '').toLowerCase();
                                                        };
                                                        if (aParts.length > 1) {
                                                            return (
                                                                <div className="mt-3 bg-orange-50/40 rounded-lg border border-orange-200 overflow-hidden text-xs">
                                                                    <div className="bg-orange-100/70 px-3 py-1.5 font-bold text-orange-950 border-b border-orange-200 flex items-center justify-between">
                                                                        <span>Bảng Hướng dẫn chấm / Barem ({aParts.length} ý):</span>
                                                                        <span>Tổng: {(q.points ?? 1.0).toFixed(1).replace('.', ',')} điểm</span>
                                                                    </div>
                                                                    <table className="w-full border-collapse">
                                                                        <thead>
                                                                            <tr className="bg-orange-50/80 text-orange-900 border-b border-orange-200">
                                                                                <th className="p-2 border-r border-orange-200 text-left w-[36%]">Ý hỏi</th>
                                                                                <th className="p-2 text-left w-[64%]">Nội dung đáp án & Thang điểm</th>
                                                                            </tr>
                                                                        </thead>
                                                                        <tbody>
                                                                            {aParts.map((ap, pIdx) => {
                                                                                const k = getKey(ap.label);
                                                                                const qp = qParts.find(item => getKey(item.label) === k);
                                                                                let lbl = ap.label.replace(/\s*[-–].*$/, '').trim();
                                                                                if (lbl && !lbl.endsWith(')') && !lbl.endsWith('.')) lbl += ')';
                                                                                return (
                                                                                    <tr key={pIdx} className="border-b border-orange-100 last:border-b-0 bg-white/80">
                                                                                        <td className="p-2 border-r border-orange-200 align-top text-slate-700">
                                                                                            <strong className="text-slate-900">{lbl || `Ý ${pIdx + 1})`}</strong>{' '}
                                                                                            {qp?.content || ''}
                                                                                        </td>
                                                                                        <td className="p-2 align-top text-orange-950 font-medium whitespace-pre-wrap">
                                                                                            {ap.content}
                                                                                        </td>
                                                                                    </tr>
                                                                                );
                                                                            })}
                                                                        </tbody>
                                                                    </table>
                                                                </div>
                                                            );
                                                        }
                                                        return (
                                                            <div className="mt-3 text-xs bg-orange-50/70 p-3 rounded-lg border border-orange-200 text-orange-950 whitespace-pre-wrap">
                                                                <strong className="block mb-1 text-orange-900">Hướng dẫn chấm / Barem:</strong>
                                                                {q.answer}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>

                                                <div className="flex flex-col items-end gap-2 min-w-[130px]">
                                                    <div className="flex items-center gap-1.5 bg-gray-50 px-2 py-1 rounded-lg border border-gray-200">
                                                        <label className="text-xs text-gray-600 font-semibold">Điểm:</label>
                                                        <input
                                                            type="number"
                                                            step="0.25"
                                                            min="0.25"
                                                            max="10.0"
                                                            className="w-14 p-0.5 border border-gray-300 rounded text-center text-xs font-bold bg-white text-indigo-700 outline-none"
                                                            value={q.points ?? (q.category === 'essay' ? 1.0 : 0.25)}
                                                            onChange={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (reviewTab === 'hskt') {
                                                                    updateHsktPoint(String(q.id), isNaN(val) ? 0.25 : val);
                                                                } else {
                                                                    updatePoint(q.uniqueId, isNaN(val) ? 0 : val);
                                                                }
                                                            }}
                                                        />
                                                    </div>
                                                    {reviewTab === 'hskt' ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleHsktQuestion(String(q.id))}
                                                            className="text-xs flex items-center gap-1 text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-semibold transition-colors cursor-pointer"
                                                        >
                                                            <X size={13} /> Loại khỏi đề HSKT
                                                        </button>
                                                    ) : (
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => swapQuestion(q, idx)}
                                                                className="text-xs flex items-center gap-1 text-primary hover:bg-blue-50 px-2 py-1 rounded font-semibold transition-colors cursor-pointer"
                                                            >
                                                                <RefreshCw size={13} /> Đổi câu khác
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenSimilarQuestionModal(q, idx)}
                                                                className="text-xs flex items-center gap-1 text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer shadow-2xs"
                                                                title="Tạo câu hỏi tương tự bằng AI: sinh prompt cho AI khác chỉ đổi ngữ cảnh với nguồn tài liệu cung cấp"
                                                            >
                                                                <Sparkles size={13} className="text-purple-600" /> Tạo câu tương tự
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </React.Fragment>
                                );
                            });
                        })()}
                    </div>

                    {/* SEPARATE HSKT GRADING SHEET PREVIEW WHEN IN HSKT TAB */}
                    {reviewTab === 'hskt' && activeHsktQuestions.length > 0 && (
                        <div className="bg-white rounded-2xl shadow-xs border-2 border-rose-200 p-6 sm:p-8 space-y-4 font-serif mt-6">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 pb-3 font-sans">
                                <div className="flex items-center gap-2">
                                    <span className="px-2.5 py-1 bg-rose-100 text-rose-800 rounded-lg text-xs font-extrabold">
                                        BIỂU MẪU CHẤM RIÊNG CHO HSKT
                                    </span>
                                    <span className="text-xs text-gray-500">
                                        (Tách biệt hoàn toàn với Hướng dẫn chấm của Đề chính thức)
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleDownloadHsktWord('grading_only')}
                                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Download size={14} /> Xuất Biểu Mẫu Chấm HSKT Riêng (.doc)
                                </button>
                            </div>

                            <div className="text-center space-y-1">
                                <div className="text-sm font-bold uppercase text-gray-900">
                                    HƯỚNG DẪN CHẤM {headerInfo.tenKyThi}
                                </div>
                                <div className="text-sm font-extrabold uppercase text-rose-700">
                                    (BIỂU MẪU CHẤM DÀNH CHO HỌC SINH KHUYẾT TẬT)
                                </div>
                                <div className="text-xs font-bold uppercase text-gray-800">{headerInfo.monHoc}</div>
                            </div>

                            <table className="w-full border-collapse border border-black text-xs sm:text-sm">
                                <thead>
                                    <tr className="bg-gray-100 font-bold text-center">
                                        <th className="border border-black p-2 w-1/5">Phần</th>
                                        <th className="border border-black p-2 w-3/5">Đáp án / Hướng dẫn chấm HSKT</th>
                                        <th className="border border-black p-2 w-1/5">Điểm</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {activeHsktQuestions.some(q => q.category !== 'essay') && (
                                        <tr>
                                            <td className="border border-black p-3 text-center font-bold">
                                                Trắc nghiệm:<br />{totalHsktMcPts.toFixed(1).replace('.', ',')} điểm
                                            </td>
                                            <td className="border border-black p-3">
                                                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 text-center">
                                                    {activeHsktQuestions.filter(q => q.category !== 'essay').map((q, i) => {
                                                        let ans = '';
                                                        if (q.questionType === 'true-false') {
                                                            if (Array.isArray(q.options) && q.options.some((o: any) => ['a', 'b', 'c', 'd'].includes(String(o.id || '').toLowerCase()))) {
                                                                ans = q.options.map((o: any, sIdx: number) => `${o.id || ['a', 'b', 'c', 'd'][sIdx]}-${o.isCorrect ? 'Đ' : 'S'}`).join(', ');
                                                            } else {
                                                                ans = q.answer === 'Sai' ? 'S' : 'Đ';
                                                            }
                                                        } else {
                                                            ans = q.options?.filter((o: any) => o.isCorrect).map((o: any) => o.id).join(', ') || q.answer || '';
                                                        }
                                                        return (
                                                            <div key={i} className="border border-gray-400 rounded p-1 bg-gray-50">
                                                                <div className="font-bold text-gray-700 border-b border-gray-300 pb-0.5">Câu {i + 1}</div>
                                                                <div className="font-extrabold text-primary pt-0.5">{ans}</div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                            <td className="border border-black p-3 text-center font-bold">
                                                {totalHsktMcPts.toFixed(1).replace('.', ',')}đ
                                            </td>
                                        </tr>
                                    )}
                                    {activeHsktQuestions.filter(q => q.category === 'essay').map((q, idx) => {
                                        const mcLen = activeHsktQuestions.filter(item => item.category !== 'essay').length;
                                        return (
                                            <tr key={q.id || idx}>
                                                <td className="border border-black p-3 text-center font-bold">
                                                    Tự luận (Câu {mcLen + idx + 1})
                                                </td>
                                                <td className="border border-black p-3 whitespace-pre-wrap">
                                                    <div className="font-bold underline mb-1">{q.content}</div>
                                                    <div>{q.answer}</div>
                                                </td>
                                                <td className="border border-black p-3 text-center font-bold">
                                                    {(q.points || 1.0).toFixed(1).replace('.', ',')}đ
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    <tr className="bg-gray-50 font-bold text-center">
                                        <td colSpan={2} className="border border-black p-2.5">
                                            Tổng cộng Đề HSKT: {activeHsktQuestions.length} câu
                                        </td>
                                        <td className="border border-black p-2.5 text-rose-700">
                                            {(totalHsktMcPts + totalHsktEsPts).toFixed(1).replace('.', ',')}đ
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* AI REVIEW RESULTS MODAL */}
            {isReviewModalOpen && reviewResult && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
                        <div className="p-5 bg-gradient-to-r from-purple-700 to-indigo-700 text-white flex justify-between items-center">
                            <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center font-black text-lg">
                                    {reviewResult.overallScore}
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold flex items-center gap-2">
                                        <ShieldCheck size={20} /> Kết Quả Kiểm Tra Đề Thi (AI)
                                    </h3>
                                </div>
                            </div>
                            <button onClick={() => setIsReviewModalOpen(false)} className="text-white/80 hover:text-white">
                                <X size={22} />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto space-y-5">
                            <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
                                <h4 className="font-bold text-purple-900 text-sm mb-1">Nhận xét tổng quan:</h4>
                                <p className="text-sm text-purple-800">{reviewResult.verdict}</p>
                            </div>

                            {reviewResult.overallScore >= 95 && reviewResult.recommendations.some(r => r.startsWith('✓')) && (
                                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-3 text-emerald-800 text-xs sm:text-sm font-semibold shadow-xs">
                                    <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
                                    <span>Đề thi đã được tự động hoàn thiện và chuẩn hóa xuất sắc theo toàn bộ gợi ý khảo thí!</span>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                                    <h4 className="font-bold text-emerald-900 text-sm mb-2">Điểm mạnh:</h4>
                                    <ul className="text-xs text-emerald-800 space-y-1 list-disc list-inside">
                                        {reviewResult.strengths.map((s, i) => <li key={i}>{s}</li>)}
                                    </ul>
                                </div>
                                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <h4 className="font-bold text-amber-900 text-sm">Gợi ý hoàn thiện:</h4>
                                        <button
                                            onClick={handleAutoFixExam}
                                            disabled={isAutoFixing}
                                            className="px-3 py-1 bg-gradient-to-r from-amber-600 to-indigo-600 hover:from-amber-700 hover:to-indigo-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                                            title="Tự động sửa các lỗi và hoàn thiện đề thi theo gợi ý của AI"
                                        >
                                            {isAutoFixing ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                                            {isAutoFixing ? 'Đang sửa...' : 'Sửa tự động'}
                                        </button>
                                    </div>
                                    <ul className="text-xs text-amber-800 space-y-1 list-disc list-inside">
                                        {reviewResult.recommendations.map((r, i) => (
                                            <li key={i} className={r.startsWith('✓') ? 'text-emerald-700 font-medium' : ''}>
                                                {r}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-gray-50 border-t border-gray-200 flex flex-col sm:flex-row justify-between items-center gap-3">
                            <div className="text-xs text-gray-500 italic">
                                {isAutoFixing ? 'Hệ thống đang tự động tối ưu hóa câu từ và xử lý theo gợi ý...' : 'Bấm "Sửa tự động theo gợi ý" để phần mềm tự động tối ưu hóa toàn bộ đề thi.'}
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleAutoFixExam}
                                    disabled={isAutoFixing}
                                    className="px-5 py-2.5 bg-gradient-to-r from-amber-600 to-indigo-600 hover:from-amber-700 hover:to-indigo-700 text-white font-bold rounded-xl text-sm flex items-center gap-2 shadow-md transition-all disabled:opacity-50 cursor-pointer"
                                >
                                    {isAutoFixing ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
                                    {isAutoFixing ? 'Đang tự động sửa đề...' : 'Sửa tự động theo gợi ý'}
                                </button>
                                <button
                                    onClick={() => setIsReviewModalOpen(false)}
                                    className="px-6 py-2.5 bg-gray-200 text-gray-700 font-bold rounded-xl text-sm hover:bg-gray-300 transition-all cursor-pointer"
                                >
                                    Đóng
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* EXPORT MODAL */}
            {showExportModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh] overflow-hidden">
                        <div className="flex justify-between items-center p-5 border-b shrink-0">
                            <h3 className="text-lg font-bold text-primary flex items-center gap-2">
                                <Download size={20} /> Xuất Đề Thi & Hồ Sơ (Word)
                            </h3>
                            <button onClick={() => setShowExportModal(false)} className="text-gray-400 hover:text-red-500">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="overflow-y-auto p-5 flex-1">
                            <div className="mb-5 space-y-2">
                                <label className="block text-xs font-bold text-gray-500 uppercase mb-2">
                                    Chọn loại tài liệu cần tải về:
                                </label>
                                <div className="grid grid-cols-1 gap-2">
                                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${exportType === 'current' ? 'border-primary bg-blue-50/50 text-primary font-bold' : 'border-gray-200 hover:bg-gray-50'}`}>
                                        <input type="radio" name="exportOption" checked={exportType === 'current'} onChange={() => setExportType('current')} />
                                        <div>
                                            <div className="text-sm">Mã đề đang xem ({activeVariantCode}) + Đáp án</div>
                                            <div className="text-xs text-gray-500 font-normal">Đề thi chính thức kèm bảng đáp án và hướng dẫn chấm</div>
                                        </div>
                                    </label>
                                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${exportType === 'all' ? 'border-primary bg-blue-50/50 text-primary font-bold' : 'border-gray-200 hover:bg-gray-50'}`}>
                                        <input type="radio" name="exportOption" checked={exportType === 'all'} onChange={() => setExportType('all')} />
                                        <div>
                                            <div className="text-sm">Gộp tất cả {variants.length} Mã đề vào 1 file Word</div>
                                            <div className="text-xs text-gray-500 font-normal">Mỗi mã đề tự động ngắt sang trang mới để in ấn nhanh</div>
                                        </div>
                                    </label>
                                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${exportType === 'full_dossier' ? 'border-primary bg-blue-50/50 text-primary font-bold' : 'border-gray-200 hover:bg-gray-50'}`}>
                                        <input type="radio" name="exportOption" checked={exportType === 'full_dossier'} onChange={() => setExportType('full_dossier')} />
                                        <div>
                                            <div className="text-sm">Trọn bộ Hồ sơ Khảo thí đầy đủ</div>
                                            <div className="text-xs text-gray-500 font-normal">Gồm: Đề các mã + Barem chấm + Bảng đáp án đối chiếu</div>
                                        </div>
                                    </label>
                                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${exportType === 'key_matrix' ? 'border-primary bg-blue-50/50 text-primary font-bold' : 'border-gray-200 hover:bg-gray-50'}`}>
                                        <input type="radio" name="exportOption" checked={exportType === 'key_matrix'} onChange={() => setExportType('key_matrix')} />
                                        <div>
                                            <div className="text-sm">Bảng đối chiếu đáp án các mã đề</div>
                                            <div className="text-xs text-gray-500 font-normal">Phục vụ chấm thi nhanh tất cả các mã đề</div>
                                        </div>
                                    </label>
                                    <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${exportType === 'azota_current' ? 'border-orange-500 bg-orange-50/50 text-orange-600 font-bold' : 'border-gray-200 hover:bg-gray-50'}`}>
                                        <input type="radio" name="exportOption" checked={exportType === 'azota_current'} onChange={() => setExportType('azota_current')} />
                                        <div>
                                            <div className="text-sm">Định dạng Azota (Mã đề {activeVariantCode})</div>
                                        </div>
                                    </label>
                                    <div className="pt-2 mt-1 border-t border-dashed border-rose-200">
                                        <div className="text-[11px] font-bold text-rose-700 uppercase mb-1.5">Hồ sơ riêng dành cho Học sinh Khuyết tật (HSKT):</div>
                                        <div className="grid grid-cols-1 gap-1.5">
                                            <label className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${exportType === 'hskt_both' ? 'border-rose-600 bg-rose-50/70 text-rose-800 font-bold' : 'border-gray-200 hover:bg-rose-50/30'}`}>
                                                <input type="radio" name="exportOption" checked={exportType === 'hskt_both'} onChange={() => setExportType('hskt_both')} />
                                                <div>
                                                    <div className="text-sm">Đề HSKT + Biểu mẫu chấm HSKT riêng ({hsktSelectedIds.length} câu - Thang 10đ)</div>
                                                    <div className="text-xs text-gray-500 font-normal">Gồm cả đề thi rút gọn cho HSKT và biểu mẫu chấm điểm riêng</div>
                                                </div>
                                            </label>
                                            <label className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${exportType === 'hskt_exam' ? 'border-rose-600 bg-rose-50/70 text-rose-800 font-bold' : 'border-gray-200 hover:bg-rose-50/30'}`}>
                                                <input type="radio" name="exportOption" checked={exportType === 'hskt_exam'} onChange={() => setExportType('hskt_exam')} />
                                                <div>
                                                    <div className="text-sm">Chỉ xuất Đề thi HSKT riêng</div>
                                                </div>
                                            </label>
                                            <label className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${exportType === 'hskt_grading' ? 'border-rose-600 bg-rose-50/70 text-rose-800 font-bold' : 'border-gray-200 hover:bg-rose-50/30'}`}>
                                                <input type="radio" name="exportOption" checked={exportType === 'hskt_grading'} onChange={() => setExportType('hskt_grading')} />
                                                <div>
                                                    <div className="text-sm">Chỉ xuất Biểu mẫu chấm HSKT riêng</div>
                                                </div>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-3 border-t pt-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Đơn vị chủ quản</label>
                                        <input type="text" className="w-full p-2 border rounded-lg text-xs" value={headerInfo.donVi} onChange={e => setHeaderInfo({ ...headerInfo, donVi: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Tên trường</label>
                                        <input type="text" className="w-full p-2 border rounded-lg text-xs" value={headerInfo.tenTruong} onChange={e => setHeaderInfo({ ...headerInfo, tenTruong: e.target.value })} />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tên kỳ thi</label>
                                    <input type="text" className="w-full p-2 border rounded-lg text-xs" value={headerInfo.tenKyThi} onChange={e => setHeaderInfo({ ...headerInfo, tenKyThi: e.target.value })} />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Môn & Khối lớp</label>
                                        <input type="text" className="w-full p-2 border rounded-lg text-xs" value={headerInfo.monHoc} onChange={e => setHeaderInfo({ ...headerInfo, monHoc: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Thời gian làm bài</label>
                                        <input type="text" className="w-full p-2 border rounded-lg text-xs" value={headerInfo.thoiGian} onChange={e => setHeaderInfo({ ...headerInfo, thoiGian: e.target.value })} />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-primary mb-1">Tên file tải về</label>
                                    <input
                                        type="text"
                                        className="w-full p-2 border border-blue-400 bg-blue-50/30 rounded-lg text-xs font-bold text-gray-800"
                                        value={customFileName}
                                        onChange={e => {
                                            setCustomFileName(e.target.value);
                                            setIsFileNameManuallyEdited(true);
                                        }}
                                    />
                                </div>

                                <div className="p-3.5 bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-xl flex items-center justify-between gap-3 mt-3">
                                    <div>
                                        <div className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                                            <BookOpen size={15} className="text-purple-700" /> Xuất Hướng Dẫn Ôn Tập (A4, Word, Zalo)
                                        </div>
                                        <div className="text-[11px] text-purple-700 mt-0.5">Xuất đề cương ôn tập bám sát đúng Khối và Kì thi của ma trận này</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowExportModal(false);
                                            handleOpenReviewGuide();
                                        }}
                                        className="px-3.5 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold shrink-0 shadow-xs transition-colors cursor-pointer"
                                    >
                                        Mở Ôn Tập
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-gray-50 border-t flex justify-end gap-3 shrink-0">
                            <button onClick={() => setShowExportModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-semibold">
                                Hủy
                            </button>
                            <button onClick={handlePerformExport} className="px-6 py-2 bg-primary text-white rounded-xl font-bold text-xs hover:bg-primary-dark shadow-xs flex items-center gap-2">
                                <Printer size={15} /> Tải File Word
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* EXAM BANK MODAL (KHO ĐỀ THI ĐÃ LƯU) */}
            {showDossierRepoModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-100">
                        <div className="p-5 border-b flex justify-between items-center bg-gray-50/50">
                            <div>
                                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <FileBox className="text-primary" size={22} /> Ngân Hàng Đề Thi Đã Lưu ({allSavedExams.length})
                                </h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Chọn đề thi bất kỳ để mở lại, chỉnh sửa, tải file Word hoặc sao lưu ra tệp .json
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleExportExamBank()}
                                    className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
                                >
                                    <Download size={13} className="text-primary" /> Xuất Kho Đề (.json)
                                </button>
                                <label className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                                    <Upload size={13} className="text-emerald-600" /> Nhập Đề (.json)
                                    <input type="file" accept=".json" onChange={handleImportExamBankFile} className="hidden" />
                                </label>
                                <button onClick={() => setShowDossierRepoModal(false)} className="text-gray-400 hover:text-gray-600 ml-2">
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        {/* Filter by Grade & Search */}
                        <div className="px-5 py-3 border-b bg-white flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: '6', label: 'Khối 6' },
                                    { id: '7', label: 'Khối 7' },
                                    { id: '8', label: 'Khối 8' },
                                    { id: '9', label: 'Khối 9' },
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setExamGradeFilter(tab.id)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${examGradeFilter === tab.id
                                            ? 'bg-primary text-white'
                                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                            }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                            <div className="relative w-full sm:w-64">
                                <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Tìm tên đề thi..."
                                    value={examSearchQuery}
                                    onChange={(e) => setExamSearchQuery(e.target.value)}
                                    className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-xl text-xs outline-none focus:border-primary"
                                />
                            </div>
                        </div>

                        {/* Content List */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-3">
                            {filteredSavedExams.map(dossier => (
                                <div
                                    key={dossier.id}
                                    className="p-4 bg-white border border-gray-200 rounded-xl hover:border-primary/40 transition-all flex flex-wrap items-center justify-between gap-4"
                                >
                                    <div className="flex-1 min-w-[260px]">
                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <span className="text-xs bg-blue-50 text-primary px-2.5 py-0.5 rounded-md font-bold">
                                                Khối {dossier.grade || '7'}
                                            </span>
                                            <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded-md font-semibold">
                                                {dossier.questions?.length || 0} câu hỏi
                                            </span>
                                            {dossier.status === 'approved' ? (
                                                <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md font-bold">
                                                    ✓ Ngân hàng chung (Đã duyệt)
                                                </span>
                                            ) : dossier.status === 'pending_review' ? (
                                                <span className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md font-bold">
                                                    ⏳ Chờ duyệt
                                                </span>
                                            ) : (
                                                <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-semibold">
                                                    Kho cá nhân
                                                </span>
                                            )}
                                            <span className="text-xs text-gray-400">
                                                Lưu ngày: {new Date(dossier.updatedAt || dossier.createdAt).toLocaleDateString('vi-VN')}
                                            </span>
                                        </div>
                                        <h4 className="text-sm font-bold text-gray-900">{dossier.title}</h4>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {dossier.headerInfo?.tenKyThi} • {dossier.headerInfo?.tenTruong}
                                            {dossier.reviewedBy ? ` • Duyệt bởi: ${dossier.reviewedBy}` : ''}
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap">
                                        {dossier.status !== 'approved' && canApproveExam(getCurrentUser()) && (
                                            <button
                                                onClick={() => {
                                                    try {
                                                        approveExam(dossier.id, 'Đã duyệt vào Ngân hàng đề dùng chung');
                                                        setAllSavedExams(getSavedExams());
                                                        showNotice(`Đã phê duyệt đề "${dossier.title}" vào Ngân hàng dùng chung!`);
                                                    } catch (err: any) {
                                                        alert(err.message);
                                                    }
                                                }}
                                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                                                title="Duyệt đề này vào Ngân hàng dùng chung và đồng bộ câu hỏi chuẩn"
                                            >
                                                <CheckCircle2 size={13} /> Duyệt dùng chung
                                            </button>
                                        )}
                                        {dossier.status === 'draft' && !canApproveExam(getCurrentUser()) && (
                                            <button
                                                onClick={() => {
                                                    submitExamForReview(dossier.id, 'Đề xuất đưa vào Ngân hàng đề dùng chung');
                                                    setAllSavedExams(getSavedExams());
                                                    showNotice(`Đã gửi đề "${dossier.title}" chờ Admin/Tổ trưởng duyệt!`);
                                                }}
                                                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                                            >
                                                Gửi duyệt
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleLoadDossier(dossier)}
                                            className="px-3.5 py-1.5 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-dark transition-all"
                                        >
                                            Mở Đề Thi
                                        </button>
                                        <button
                                            onClick={(e) => handleQuickWordDownloadFromBank(dossier, e)}
                                            className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl text-xs font-bold flex items-center gap-1 transition-all"
                                        >
                                            <Download size={13} /> Word
                                        </button>
                                        <button
                                            onClick={(e) => handleDuplicateDossier(dossier.id, e)}
                                            className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                            title="Nhân bản"
                                        >
                                            <Copy size={15} />
                                        </button>
                                        <button
                                            onClick={(e) => handleDeleteDossier(dossier.id, e)}
                                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                            title="Xóa đề thi"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            ))}

                            {filteredSavedExams.length === 0 && (
                                <div className="text-center py-12 text-gray-400 text-sm">
                                    Không có đề thi nào trong mục này.
                                </div>
                            )}
                        </div>

                        <div className="p-4 bg-gray-50 border-t flex justify-end">
                            <button
                                onClick={() => setShowDossierRepoModal(false)}
                                className="px-5 py-2 bg-gray-200 text-gray-700 font-bold rounded-xl text-xs hover:bg-gray-300"
                            >
                                Đóng
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* SIMILAR EXAM BANK MODAL (KHO ĐỀ THI TƯƠNG TỰ RIÊNG BIỆT - AI GENERATED) */}
            {showSimilarRepoModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-purple-100">
                        <div className="p-5 border-b flex justify-between items-center bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white">
                            <div>
                                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <Sparkles className="text-purple-600" size={22} /> Kho Đề Thi Tương Tự (Biến Thể AI) ({allSavedSimilarExams.length})
                                </h3>
                                <p className="text-xs text-purple-700 mt-0.5 font-medium">
                                    Kho lưu trữ độc lập dành riêng cho các đề thi tương tự/song song được tạo từ AI, tách biệt hoàn toàn với Ngân hàng Đề thi Gốc.
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleExportSimilarBank()}
                                    className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Download size={13} className="text-purple-600" /> Xuất Kho Đề (.json)
                                </button>
                                <label className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                                    <Upload size={13} className="text-indigo-600" /> Nhập Đề (.json)
                                    <input type="file" accept=".json" onChange={handleImportSimilarBankFile} className="hidden" />
                                </label>
                                <button onClick={() => setShowSimilarRepoModal(false)} className="text-gray-400 hover:text-gray-600 ml-2 cursor-pointer">
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        {/* Filter by Grade & Search */}
                        <div className="px-5 py-3 border-b bg-white flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: '6', label: 'Khối 6' },
                                    { id: '7', label: 'Khối 7' },
                                    { id: '8', label: 'Khối 8' },
                                    { id: '9', label: 'Khối 9' },
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setSimilarGradeFilter(tab.id)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${similarGradeFilter === tab.id
                                                ? 'bg-purple-600 text-white shadow-2xs'
                                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                            }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                            <div className="relative w-full sm:w-64">
                                <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Tìm tên đề tương tự..."
                                    value={similarSearchQuery}
                                    onChange={(e) => setSimilarSearchQuery(e.target.value)}
                                    className="w-full pl-8 pr-3 py-1.5 border border-purple-200 rounded-xl text-xs outline-none focus:border-purple-600"
                                />
                            </div>
                        </div>

                        {/* Content List */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-3">
                            {filteredSavedSimilarExams.map(dossier => (
                                <div
                                    key={dossier.id}
                                    className="p-4 bg-white border border-purple-100 rounded-xl hover:border-purple-300 hover:shadow-xs transition-all flex flex-wrap items-center justify-between gap-4"
                                >
                                    <div className="flex-1 min-w-[260px]">
                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <span className="text-xs bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-md font-bold border border-purple-200">
                                                Khối {dossier.grade || '7'}
                                            </span>
                                            <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded-md font-semibold">
                                                {dossier.questions?.length || 0} câu hỏi
                                            </span>
                                            <span className="text-[11px] bg-gradient-to-r from-purple-100 to-indigo-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md font-bold">
                                                ✨ Kho Đề Tương Tự
                                            </span>
                                            <span className="text-xs text-gray-400">
                                                Lưu ngày: {new Date(dossier.updatedAt || dossier.createdAt).toLocaleDateString('vi-VN')}
                                            </span>
                                        </div>
                                        <h4 className="text-sm font-bold text-gray-900">{dossier.title}</h4>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {dossier.headerInfo?.tenKyThi} • {dossier.headerInfo?.tenTruong}
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap">
                                        <button
                                            onClick={() => handleLoadSimilarDossier(dossier)}
                                            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                                        >
                                            Mở Đề Này
                                        </button>
                                        <button
                                            onClick={(e) => handleQuickWordDownloadFromBank(dossier, e)}
                                            className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                                        >
                                            <Download size={13} /> Word
                                        </button>
                                        <button
                                            onClick={(e) => handleDuplicateSimilarDossier(dossier.id, e)}
                                            className="p-1.5 text-gray-500 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                                            title="Nhân bản"
                                        >
                                            <Copy size={15} />
                                        </button>
                                        <button
                                            onClick={(e) => handleDeleteSimilarDossier(dossier.id, e)}
                                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                            title="Xóa khỏi kho đề tương tự"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            ))}

                            {filteredSavedSimilarExams.length === 0 && (
                                <div className="text-center py-12 text-gray-400 text-sm">
                                    Chưa có đề thi tương tự nào được lưu trong Kho riêng này.
                                    <div className="text-xs text-gray-500 mt-1">
                                        Sau khi tạo đề tương tự, bấm nút <strong>"Lưu Kho Đề Tương Tự"</strong> trên thanh công cụ để lưu vào đây.
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="p-4 bg-gray-50 border-t flex justify-end">
                            <button
                                onClick={() => setShowSimilarRepoModal(false)}
                                className="px-5 py-2 bg-gray-200 text-gray-700 font-bold rounded-xl text-xs hover:bg-gray-300 cursor-pointer"
                            >
                                Đóng
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* SIMILAR QUESTION MODAL (SINGLE QUESTION) */}
            {similarModalQuestion && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[92vh] overflow-hidden border border-gray-100">
                        {/* Modal Header */}
                        <div className="p-4 sm:p-5 border-b flex justify-between items-center bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white shrink-0">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <Sparkles size={20} className="text-purple-600" />
                                    Tạo Câu Hỏi Tương Tự – Câu {similarModalQuestion.index + 1}
                                </h3>
                                <div className="flex items-center gap-2 mt-1 flex-wrap text-xs">
                                    <span className="font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                        {getQuestionSubtypeLabel(getQuestionSubtype(similarModalQuestion.q))}
                                    </span>
                                    <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded" title={formatCognitiveLevel(similarModalQuestion.q.level)}>
                                        Mức độ nhận thức: {similarModalQuestion.q.level} ({similarModalQuestion.q.level === 'NB' ? 'Nhận biết' : similarModalQuestion.q.level === 'TH' ? 'Thông hiểu' : similarModalQuestion.q.level === 'VD' ? 'Vận dụng' : 'Vận dụng cao'})
                                    </span>
                                    <span className="font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                                        Điểm: {(similarModalQuestion.q.points ?? 0.25).toFixed(2).replace('.', ',')}đ
                                    </span>
                                    <span className="text-gray-500 italic">
                                        ({similarModalQuestion.q.lesson})
                                    </span>
                                </div>
                            </div>
                            <button
                                onClick={() => setSimilarModalQuestion(null)}
                                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Modal Scrollable Body */}
                        <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 text-xs sm:text-sm">
                            {/* 1. Câu hỏi gốc tham chiếu */}
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="font-bold text-slate-800 uppercase tracking-wide text-xs">
                                        📖 Câu hỏi gốc đang chọn:
                                    </span>
                                    <span className="text-[11px] text-slate-500 font-medium">
                                        {similarModalQuestion.q.criteria ? `YCCĐ: ${similarModalQuestion.q.criteria}` : ''}
                                    </span>
                                </div>
                                <div className="text-gray-900 font-medium whitespace-pre-wrap text-xs sm:text-sm">
                                    {similarModalQuestion.q.content}
                                </div>
                                <div className="text-xs text-gray-600 bg-white p-2.5 rounded-lg border border-slate-100 whitespace-pre-wrap font-mono">
                                    {formatQuestionOptionsAndAnswer(similarModalQuestion.q)}
                                </div>
                            </div>

                            {/* 2. Ô nhập nguồn tài liệu / ngữ cảnh mới */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-indigo-950 uppercase tracking-wide">
                                    📥 Nguồn tài liệu / Ngữ cảnh mới (tùy chọn):
                                </label>
                                <textarea
                                    rows={3}
                                    value={similarContextInput}
                                    onChange={(e) => handleContextInputChange(e.target.value)}
                                    placeholder="Dán đoạn văn bản, tài liệu, bài toán thực tế mới hoặc ghi chú yêu cầu... Ví dụ: 'Đổi ngữ cảnh sang phần mềm Scratch vẽ hình tròn và tính chu vi', hoặc dán đoạn bài đọc mới. AI sẽ bám sát nguồn này để chỉ đổi ngữ cảnh mà vẫn giữ nguyên 100% dạng câu, mức độ và YCCĐ."
                                    className="w-full p-3 border border-indigo-200 rounded-xl text-xs sm:text-sm bg-indigo-50/20 focus:bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all"
                                />
                                <div className="text-[11px] text-gray-500 flex items-center gap-1 italic">
                                    <span>💡 Lưu ý: Prompt bên dưới sẽ tự động cập nhật ngay khi bạn nhập nguồn tài liệu mới vào đây.</span>
                                </div>
                            </div>

                            {/* 3. Khung Prompt chuẩn hóa */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <label className="text-xs font-bold text-purple-950 uppercase tracking-wide flex items-center gap-1.5">
                                        <Sparkles size={14} className="text-purple-600" />
                                        Prompt Chuẩn Hóa Sinh Ra (Dành cho AI khác hoặc Gemini):
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleCopySimilarPrompt}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${copiedSimilarPrompt
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'bg-purple-100 text-purple-800 hover:bg-purple-200'
                                                }`}
                                        >
                                            {copiedSimilarPrompt ? <Check size={13} /> : <Copy size={13} />}
                                            {copiedSimilarPrompt ? '✓ Đã chép Prompt!' : '📋 Sao chép Prompt'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleGenerateSingleSimilarAI}
                                            disabled={isGeneratingSimilarAI}
                                            className="px-3 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
                                        >
                                            {isGeneratingSimilarAI ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                                            ⚡ Tạo nhanh bằng AI
                                        </button>
                                    </div>
                                </div>
                                <textarea
                                    readOnly
                                    rows={7}
                                    value={similarGeneratedPrompt}
                                    className="w-full p-3 border border-gray-200 rounded-xl text-[11px] sm:text-xs font-mono bg-gray-50 text-gray-800 outline-none select-all resize-y"
                                />
                            </div>

                            {/* 4. Khung dán kết quả từ AI */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-emerald-950 uppercase tracking-wide">
                                    📝 Kết quả từ AI (Dán câu trả lời từ ChatGPT / Claude / DeepSeek vào đây):
                                </label>
                                <textarea
                                    rows={4}
                                    value={similarPastedText}
                                    onChange={(e) => setSimilarPastedText(e.target.value)}
                                    placeholder="Dán câu hỏi mới do AI tạo ra vào đây (hoặc dùng nút 'Tạo nhanh bằng AI' ở trên)... Hệ thống sẽ tự động bóc tách nội dung, phương án và đáp án chuẩn xác."
                                    className="w-full p-3 border border-emerald-300 bg-emerald-50/20 focus:bg-white focus:border-emerald-500 rounded-xl text-xs sm:text-sm font-mono outline-none transition-all"
                                />
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="p-4 bg-gray-50 border-t flex items-center justify-between gap-3 shrink-0">
                            <span className="text-[11px] text-gray-500">
                                * Thang điểm ({(similarModalQuestion.q.points ?? 0.25).toFixed(2).replace('.', ',')}đ) và vị trí Câu {similarModalQuestion.index + 1} được bảo toàn 100%.
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSimilarModalQuestion(null)}
                                    className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                >
                                    Hủy
                                </button>
                                <button
                                    type="button"
                                    onClick={handleApplySingleSimilar}
                                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                                >
                                    <Check size={14} /> Áp dụng thay thế vào Câu {similarModalQuestion.index + 1}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* BULK SIMILAR EXAM MODAL */}
            {isBulkSimilarModalOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[92vh] overflow-hidden border border-gray-100">
                        {/* Modal Header */}
                        <div className="p-4 sm:p-5 border-b flex justify-between items-center bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white shrink-0">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                                    <Sparkles size={20} className="text-purple-600" />
                                    Tạo Đề Thi Tương Tự Hàng Loạt (Prompt AI & Giữ Nguyên Vị Trí)
                                </h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Sinh Prompt chuẩn sư phạm cho toàn đề thi để gửi cho AI (ChatGPT, Claude, Gemini, DeepSeek...). Khi dán kết quả về, hệ thống tự động phân tích và thay thế từng câu vào đúng vị trí 100% mà không làm đảo lộn cấu trúc ma trận.
                                </p>
                            </div>
                            <button
                                onClick={() => setIsBulkSimilarModalOpen(false)}
                                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Scope Selector */}
                        <div className="px-5 py-2.5 bg-gray-50/80 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                            <span className="font-bold text-gray-700">Phạm vi tạo tương tự:</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                    { id: 'all', label: `Tất cả (${generatedTest.length} câu)` },
                                    { id: 'NB', label: 'Mức Nhận biết' },
                                    { id: 'TH', label: 'Mức Thông hiểu' },
                                    { id: 'VD', label: 'Mức Vận dụng' },
                                    { id: 'VDC', label: 'Mức VDC' },
                                    { id: 'mc', label: 'Chỉ Trắc nghiệm' },
                                    { id: 'essay', label: 'Chỉ Tự luận' }
                                ].map(scope => (
                                    <button
                                        key={scope.id}
                                        type="button"
                                        onClick={() => handleBulkScopeChange(scope.id as any)}
                                        className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${bulkSimilarScope === scope.id
                                                ? 'bg-purple-600 text-white shadow-2xs'
                                                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                                            }`}
                                    >
                                        {scope.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Scrollable Body */}
                        <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 text-xs sm:text-sm">
                            {/* 1. Nguồn tài liệu chung cho toàn đề */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-indigo-950 uppercase tracking-wide">
                                    📥 Nguồn tài liệu / Chủ đề / Ngữ cảnh mới cho toàn bộ đề (tùy chọn):
                                </label>
                                <textarea
                                    rows={3}
                                    value={bulkSimilarContextInput}
                                    onChange={(e) => handleBulkContextChange(e.target.value)}
                                    placeholder="Dán toàn bộ văn bản tài liệu nguồn, bài đọc mới, chủ đề mới hoặc ghi chú yêu cầu đổi ngữ cảnh chung cho đề thi... AI sẽ chỉ đổi ngữ cảnh bám theo nguồn này cho tất cả các câu hỏi."
                                    className="w-full p-3 border border-indigo-200 rounded-xl text-xs sm:text-sm bg-indigo-50/20 focus:bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all"
                                />
                            </div>

                            {/* 2. Khung Prompt Toàn Đề */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <label className="text-xs font-bold text-purple-950 uppercase tracking-wide flex items-center gap-1.5">
                                        <Sparkles size={14} className="text-purple-600" />
                                        Prompt Toàn Đề Chuẩn Hóa Sinh Ra:
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleCopyBulkPrompt}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${copiedBulkPrompt
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'bg-purple-100 text-purple-800 hover:bg-purple-200'
                                                }`}
                                        >
                                            {copiedBulkPrompt ? <Check size={13} /> : <Copy size={13} />}
                                            {copiedBulkPrompt ? '✓ Đã chép Prompt!' : '📋 Sao chép Prompt Toàn Đề'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleGenerateBulkSimilarAI}
                                            disabled={isGeneratingBulkSimilarAI}
                                            className="px-3 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
                                        >
                                            {isGeneratingBulkSimilarAI ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                                            ⚡ Tự động tạo hàng loạt bằng AI
                                        </button>
                                    </div>
                                </div>
                                <textarea
                                    readOnly
                                    rows={8}
                                    value={bulkSimilarGeneratedPrompt}
                                    className="w-full p-3 border border-gray-200 rounded-xl text-[11px] sm:text-xs font-mono bg-gray-50 text-gray-800 outline-none select-all resize-y"
                                />
                            </div>

                            {/* 3. Dán toàn bộ kết quả đề thi */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-emerald-950 uppercase tracking-wide">
                                    📝 Dán toàn bộ kết quả từ AI (ChatGPT, Claude, DeepSeek...) vào đây:
                                </label>
                                <textarea
                                    rows={6}
                                    value={bulkSimilarPastedText}
                                    onChange={(e) => setBulkSimilarPastedText(e.target.value)}
                                    placeholder="Dán toàn bộ danh sách câu hỏi do AI tạo ra (Câu 1:, Câu 2:, ...) vào đây... Hệ thống sẽ tự động phân tích và khớp vào đúng vị trí từng câu tương ứng trong đề thi!"
                                    className="w-full p-3 border border-emerald-300 bg-emerald-50/20 focus:bg-white focus:border-emerald-500 rounded-xl text-xs sm:text-sm font-mono outline-none transition-all"
                                />
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="p-4 bg-gray-50 border-t flex items-center justify-between gap-3 shrink-0">
                            <span className="text-[11px] text-gray-500">
                                * 100% thứ tự câu hỏi, vị trí trong đề và thang điểm ma trận được bảo toàn tuyệt đối.
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setIsBulkSimilarModalOpen(false)}
                                    className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                >
                                    Hủy
                                </button>
                                <button
                                    type="button"
                                    onClick={handleApplyBulkSimilar}
                                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                                    title="Thay thế vào đúng vị trí từng câu trong đề đang xem"
                                >
                                    <Check size={14} /> 📥 Phân tích & Thay thế
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const updated = handleApplyBulkSimilar();
                                        if (updated && updated.length > 0) {
                                            handleSaveToSimilarBank(updated);
                                        }
                                    }}
                                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                                    title="Thay thế và lưu ngay vào Kho Đề Tương Tự riêng biệt (không lẫn đề gốc)"
                                >
                                    <Sparkles size={14} /> 💾 Thay thế & Lưu Kho Đề Tương Tự
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* UPLOAD & RECOVER EXAM MODAL */}
            <ExamUploadModal
                isOpen={showUploadModal}
                onClose={() => setShowUploadModal(false)}
                onLoadIntoEditor={handleLoadUploadedExam}
                onSaveToMainBank={handleSaveUploadedExamToMainBank}
                onSaveToSimilarBank={handleSaveUploadedExamToSimilarBank}
            />

            {/* REVIEW GUIDE MODAL (HƯỚNG DẪN ÔN TẬP 6-7-8-9) */}
            <ReviewGuideModal
                isOpen={isReviewGuideOpen}
                onClose={() => setIsReviewGuideOpen(false)}
                initialGrade={reviewGuideGrade}
                initialPeriod={reviewGuidePeriod}
                matrixName={reviewGuideMatrixName}
                matrixData={reviewGuideMatrixData}
                examQuestions={generatedTest}
            />

            {/* TOAST NOTIFICATION */}
            {toastMsg && (
                <div className="fixed bottom-6 right-6 bg-gray-900 text-white px-5 py-3.5 rounded-xl shadow-2xl flex items-center gap-3 z-50 max-w-md">
                    <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
                    <span className="text-xs sm:text-sm font-semibold">{toastMsg}</span>
                </div>
            )}
        </div>
    );
};

export default ExamGenerator;
