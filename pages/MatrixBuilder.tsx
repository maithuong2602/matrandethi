import React, { useState, useEffect } from 'react';
import { 
    ChevronRight, Copy, Trash2, Upload, FileEdit, Printer, Share2, Clipboard, FileText, FileJson, CheckSquare, Square, FolderPlus, Save, Settings, PieChart, Sparkles, Database, ShieldCheck, BookOpen
} from 'lucide-react';
import FileExplorer from '../components/FileExplorer';
import MatrixView from '../components/MatrixView';
import { ReviewGuideModal } from '../components/ReviewGuideModal';
import CurriculumJsonImportModal from '../components/CurriculumJsonImportModal';
import { buildMatrixDataFromCurriculumBook, type CurriculumBookJson } from '../services/curriculumJsonService';
import { detectExamPeriodFromContext, detectGradeFromMatrixOrFolder, ExamPeriodType } from '../services/reviewGuideService';
import { FileSystemItem, DraggedItemInfo, ToastState, AvailableCounts, ImportedMatrixData, MatrixData, ExerciseQuestion, NewMatrixFormatRowConfig } from '../types';
import { PREDEFINED_FOLDERS as predefinedFoldersByGrade, REQUIREMENTS_DATA as requirementsData, getDefaultCompetencyForTopic, createEmptyNewFormatRow } from '../data/matrixConstants';
import { getRequirementsHtml, generatePrintHTML } from '../utils';
import { loadQuestionBank } from '../services/storage/questionBankStorage';
import { saveMatrixFileSystemSafe, idbGet } from '../services/storage/indexedDbStorage';
import { scheduleAutoCloudSync } from '../services/database/dbService';
import { downloadMatrixAndSpecDocx } from '../services/docxExportService';
import { CANONICAL_REQUIREMENTS, KNTT_LESSON_MAPPINGS } from '../data/curriculum/index';
import { syncSpecHtmlWithCustomStore, CUSTOM_CRITERIA_STORAGE_KEY, isQuestionCriteriaValidForLesson, filterQuestionsByActiveCriteria, purgeInvalidQuestionsAndResync, loadCustomCriteriaStore, GradeCriteriaMap, detectGradeFromLessonOrContext, buildSpecHtmlFromQuestionPool, parseYccdSections, serializeYccdSections, getLevelCodeFromTitle } from '../services/criteriaService';

const collectRowPoolQuestionsFromDir = (
    dir: FileSystemItem | null | undefined,
    subTopic: string,
    lessonName: string,
    gradeNum: string,
    customStore: GradeCriteriaMap,
    liveBankQuestions: any[] = []
): any[] => {
    const folderQuestions: any[] = [];
    const normSub = (subTopic || '').trim();
    const normLesson = (lessonName || '').trim();
    const lessonNum = normLesson.match(/Bài\s*\d+[ab]?/i)?.[0]?.toLowerCase();

    if (dir && Array.isArray(dir.children)) {
        const subTopicFolder = dir.children.find(c => c.type === 'folder' && c.name === normSub);
        const files = subTopicFolder?.children?.filter(c => c.type === 'file' && c.content) || [];
        files.forEach(file => {
            const fileLesson = String(
                file.content?.info?.lesson ||
                file.content?.thongTinChung?.bai ||
                file.name.replace(/\.json$/i, '') ||
                ''
            ).trim();
            const fileLessonNum = fileLesson.match(/Bài\s*\d+[ab]?/i)?.[0]?.toLowerCase();

            const matchesLesson =
                !normLesson ||
                fileLesson === normLesson ||
                (lessonNum && fileLessonNum === lessonNum);

            if (!matchesLesson) return;

            const effLesson = fileLesson || normLesson;
            (file.content?.tracNghiem || []).forEach((q: any) => {
                if (!isQuestionCriteriaValidForLesson(q, gradeNum, effLesson, customStore)) return;
                folderQuestions.push({
                    ...q,
                    level: (q.mucDo || q.level || 'NB').toUpperCase(),
                    category: 'mc',
                    criteria: q.tieuChi || q.criteria || ''
                });
            });
            (file.content?.tuLuan || []).forEach((q: any) => {
                if (!isQuestionCriteriaValidForLesson(q, gradeNum, effLesson, customStore)) return;
                folderQuestions.push({
                    ...q,
                    level: (q.mucDo || q.level || 'NB').toUpperCase(),
                    category: 'essay',
                    criteria: q.tieuChi || q.criteria || ''
                });
            });
            (file.content?.questions || []).forEach((q: any) => {
                if (!isQuestionCriteriaValidForLesson(q, gradeNum, effLesson, customStore)) return;
                folderQuestions.push({
                    ...q,
                    level: (q.level || q.mucDo || 'NB').toUpperCase(),
                    category: q.category || 'mc',
                    criteria: q.criteria || q.tieuChi || ''
                });
            });
        });
    }

    if (folderQuestions.length > 0) {
        return folderQuestions;
    }

    const bankMatched: any[] = [];
    if ((normLesson || normSub) && Array.isArray(liveBankQuestions) && liveBankQuestions.length > 0) {
        liveBankQuestions.forEach(q => {
            const qLesson = String(q.lesson || '').trim();
            const qLessonNum = qLesson.match(/Bài\s*\d+[ab]?/i)?.[0]?.toLowerCase();
            const isMatch =
                (normLesson && (qLesson === normLesson || (lessonNum && qLessonNum === lessonNum))) ||
                (!normLesson && normSub && qLesson.toLowerCase().includes(normSub.replace(/^\d+\.\s*/, '').toLowerCase()));
            if (isMatch) {
                bankMatched.push({
                    ...q,
                    level: (q.level || q.mucDo || 'NB').toUpperCase(),
                    category: q.category || 'mc',
                    criteria: q.criteria || q.tieuChi || ''
                });
            }
        });
    }

    return bankMatched;
};

const MatrixBuilder: React.FC = () => {
    // --- State ---
    const [fileSystem, setFileSystem] = useState<FileSystemItem>({ name: 'Thư mục gốc', type: 'folder', children: [] });
    const [currentPath, setCurrentPath] = useState<string[]>([]);
    const [selectedItems, setSelectedItems] = useState<string[]>([]);
    const [clipboard, setClipboard] = useState<FileSystemItem[] | null>(null);
    const [draggedItem, setDraggedItem] = useState<DraggedItemInfo | null>(null);
    const [toast, setToast] = useState<ToastState>({ message: '', type: 'success', visible: false });
    
    // Modal States
    const [showFolderModal, setShowFolderModal] = useState(false);
    const [folderModalMode, setFolderModalMode] = useState<'create' | 'rename'>('create');
    const [modalInputValue, setModalInputValue] = useState('');
    
    // Create Exam Type Form State
    const [gradeSelectValue, setGradeSelectValue] = useState('');
    const [gradeDescType, setGradeDescType] = useState('Giữa kì I');
    const [gradeDescValue, setGradeDescValue] = useState(''); // Only used when type is 'Khác'
    const [newFolderFormat, setNewFolderFormat] = useState<'classic' | 'new_4part'>('new_4part');
    
    const [selectedTopicValue, setSelectedTopicValue] = useState('');
    
    const [showConfirmModal, setShowConfirmModal] = useState(false);

    // New State for bulk topic selection
    const [tempSelectedGroups, setTempSelectedGroups] = useState<string[]>([]);

    // Review Guide (Hướng dẫn ôn tập) State
    const [isReviewGuideOpen, setIsReviewGuideOpen] = useState(false);
    const [showJsonCurriculumModal, setShowJsonCurriculumModal] = useState(false);

    const handleCreateMatrixFromCurriculumJson = (params: {
        book: CurriculumBookJson;
        selectedLessonIds: string[];
        folderName: string;
        useShortAnswer: boolean;
    }) => {
        const { book, selectedLessonIds, folderName, useShortAnswer } = params;
        const matrixData = buildMatrixDataFromCurriculumBook(book, {
            selectedLessonIds,
            useShortAnswer,
        });
        const baseName = folderName.trim() || `Ma trận ${book.bookMeta.subject} ${book.bookMeta.grade}`;
        const existingNames = new Set((fileSystem.children || []).map(c => c.name));
        let uniqueName = baseName;
        let suffix = 2;
        while (existingNames.has(uniqueName)) {
            uniqueName = `${baseName} (${suffix++})`;
        }

        const newFolder: FileSystemItem = {
            name: uniqueName,
            type: 'folder',
            children: [],
            matrixData,
        };

        const updatedFs: FileSystemItem = {
            ...fileSystem,
            children: [newFolder, ...(fileSystem.children || [])],
        };

        setFileSystem(updatedFs);
        saveMatrixFileSystemSafe(updatedFs);
        scheduleAutoCloudSync();
        setCurrentPath([uniqueName]);
        showToast(`Đã nạp YCCĐ chuẩn & tạo Ma trận "${uniqueName}" (${matrixData.matrix.rows.length} bài)!`);
    };
    const [reviewGuideGrade, setReviewGuideGrade] = useState<'6' | '7' | '8' | '9'>('9');
    const [reviewGuidePeriod, setReviewGuidePeriod] = useState<ExamPeriodType>('giua-khi-1');
    const [reviewGuideMatrixName, setReviewGuideMatrixName] = useState<string>('');

    const handleOpenReviewGuide = (dir?: FileSystemItem) => {
        const targetDir = dir || currentDirectory;
        const searchContext = `${targetDir?.name || ''} ${currentPath.join(' ')}`;
        const g = detectGradeFromMatrixOrFolder(searchContext);
        const p = detectExamPeriodFromContext(targetDir?.name, targetDir?.name, currentPath.join(' '));
        setReviewGuideGrade(g);
        setReviewGuidePeriod(p);
        setReviewGuideMatrixName(targetDir?.name || 'Ma trận đang chọn');
        setIsReviewGuideOpen(true);
    };
    
    // State for Distribution Ratio
    const [ratioOption, setRatioOption] = useState<'40-30-30' | '30-40-30' | '40-30-20-10'>('40-30-20-10');
    const [isSmartRatioApplied, setIsSmartRatioApplied] = useState(false);

    // --- Persistence ---
    useEffect(() => {
        const syncTreeWithCustomCriteria = (
            node: FileSystemItem,
            customStore: GradeCriteriaMap,
            allBankQuestions: any[],
            currentGrade?: string
        ) => {
            if (!node) return;
            let g = currentGrade;
            const m = node.name?.match(/(?:Lớp|Khối)\s*(\d+)/i) || node.name?.match(/\b([6-9])\b/);
            if (m && ['6', '7', '8', '9'].includes(m[1])) {
                g = m[1];
            }
            if (node.type === 'file' && node.content) {
                const fGrade = String(node.content.info?.grade || node.content.thongTinChung?.khoi || g || '7').match(/\d+/)?.[0] || g || '7';
                const fLesson = String(node.content.info?.lesson || node.content.thongTinChung?.bai || node.name.replace(/\.json$/i, '') || '').trim();
                if (Array.isArray(node.content.questions)) {
                    const filtered = filterQuestionsByActiveCriteria(node.content.questions, fGrade, fLesson, customStore);
                    if (filtered.valid.length > 0 || node.content.questions.length === 0) {
                        node.content.questions = filtered.valid;
                    }
                }
                if (Array.isArray(node.content.tracNghiem)) {
                    const filtered = filterQuestionsByActiveCriteria(node.content.tracNghiem, fGrade, fLesson, customStore);
                    if (filtered.valid.length > 0 || node.content.tracNghiem.length === 0) {
                        node.content.tracNghiem = filtered.valid;
                    }
                }
                if (Array.isArray(node.content.tuLuan)) {
                    const filtered = filterQuestionsByActiveCriteria(node.content.tuLuan, fGrade, fLesson, customStore);
                    if (filtered.valid.length > 0 || node.content.tuLuan.length === 0) {
                        node.content.tuLuan = filtered.valid;
                    }
                }

                // Tự động khôi phục từ Ngân hàng câu hỏi nếu file bài học trong đề từng bị lọc rỗng do lỗi cũ
                const totalInFile =
                    (node.content.questions?.length || 0) +
                    (node.content.tracNghiem?.length || 0) +
                    (node.content.tuLuan?.length || 0);
                if (totalInFile === 0 && fLesson && allBankQuestions.length > 0) {
                    const fLessonNum = fLesson.match(/Bài\s*\d+[ab]?/i)?.[0]?.toLowerCase();
                    const restored = allBankQuestions.filter(q => {
                        if (fGrade && q.grade && String(q.grade) !== fGrade) return false;
                        const qLesson = String(q.lesson || '').trim();
                        const qLessonNum = qLesson.match(/Bài\s*\d+[ab]?/i)?.[0]?.toLowerCase();
                        return qLesson === fLesson || (fLessonNum && qLessonNum === fLessonNum);
                    });
                    if (restored.length > 0) {
                        node.content.questions = restored;
                    }
                }
            }
            if (Array.isArray(node.children)) {
                node.children.forEach(c => syncTreeWithCustomCriteria(c, customStore, allBankQuestions, g));
            }
            if (node.matrixData?.specifications?.rows && Array.isArray(node.matrixData.specifications.rows)) {
                node.matrixData.specifications.rows.forEach((row: string[], rIdx: number) => {
                    const mainTopic = row[1] || node.matrixData?.matrix?.rows?.[rIdx]?.[1] || '';
                    const subTopic = row[2] || node.matrixData?.matrix?.rows?.[rIdx]?.[2] || '';
                    const lessonName = row[3] || node.matrixData?.matrix?.rows?.[rIdx]?.[3] || '';
                    const effGrade = g || detectGradeFromLessonOrContext(lessonName || subTopic || mainTopic, node.name);

                    const gradeBankQs = allBankQuestions.filter(q => !effGrade || !q.grade || String(q.grade) === effGrade);
                    const poolQs = collectRowPoolQuestionsFromDir(node, subTopic, lessonName, effGrade, customStore, gradeBankQs);
                    if (poolQs.length > 0) {
                        const poolSpec = buildSpecHtmlFromQuestionPool(effGrade, lessonName, subTopic, poolQs, customStore);
                        if (poolSpec && poolSpec.specHtml) {
                            row[4] = poolSpec.specHtml;
                            return;
                        }
                    }

                    if (row[4] || lessonName || subTopic) {
                        const baseHtml = row[4] || getRequirementsHtml(effGrade, mainTopic, subTopic, lessonName, customStore);
                        const syncedHtml = syncSpecHtmlWithCustomStore(
                            baseHtml,
                            effGrade,
                            subTopic,
                            lessonName,
                            customStore
                        );
                        row[4] = syncedHtml || getRequirementsHtml(effGrade, mainTopic, subTopic, lessonName, customStore);
                    }
                });

                // Tự động làm sạch phân bổ mức độ không hợp lệ trong dữ liệu Ma trận lưu sẵn:
                // 1. Nếu bài học không có YCCĐ mức Nhận biết (ví dụ Bài 13 Tin 8 chỉ có Thông hiểu) mà đang bị gán câu Biết (B > 0),
                //    tự động chuyển số câu Biết đó sang các bài học thực sự có YCCĐ Nhận biết (ưu tiên cùng cụm bài mới / cùng Nội dung)
                // 2. Nếu đề cuối kỳ (có cả bài đã KT và bài mới) đang bị dồn quá 35% (> 14 câu TN) vào cụm bài đã KT do dữ liệu cũ,
                //    tự động cân đối lại phần dư sang các bài mới có YCCĐ Nhận biết để giữ đúng trần <= 35% bài đã KT.
                const specRows = node.matrixData.specifications.rows;
                const matRows = node.matrixData.matrix?.rows || [];
                const nfRows = node.matrixData.newFormatRows || {};

                const rowHasLevel = specRows.map((sRow: string[], idx: number) => {
                    const mainTopic = sRow[1] || matRows[idx]?.[1] || '';
                    const subTopic = sRow[2] || matRows[idx]?.[2] || '';
                    const lessonName = sRow[3] || matRows[idx]?.[3] || '';
                    const st = parseFloat(String(matRows[idx]?.[4] || '0')) || 0;
                    const ex = Math.min(Math.max(parseFloat(String(matRows[idx]?.[14] || '0')) || 0, 0), st);
                    const effGrade = g || detectGradeFromLessonOrContext(lessonName || subTopic || mainTopic, node.name);
                    const canonicalHtml = getRequirementsHtml(effGrade, mainTopic, subTopic, lessonName, customStore) || sRow[4] || '';
                    const secs = parseYccdSections(canonicalHtml);
                    if (canonicalHtml && (!sRow[4] || !sRow[4].includes('Nhận biết'))) {
                        const synced = syncSpecHtmlWithCustomStore(canonicalHtml, effGrade, subTopic, lessonName, customStore);
                        if (synced) sRow[4] = synced;
                    }
                    return {
                        idx,
                        subTopic,
                        soTiet: st,
                        examined: ex,
                        isOld: ex > 0 && ex >= st,
                        isNew: st > ex,
                        hasNB: secs.some(s => getLevelCodeFromTitle(s.levelTitle) === 'NB' && s.items.some(it => it.text.trim().length > 0)),
                        hasTH: secs.some(s => getLevelCodeFromTitle(s.levelTitle) === 'TH' && s.items.some(it => it.text.trim().length > 0)),
                        hasVD: secs.some(s => ['VD', 'VDC'].includes(getLevelCodeFromTitle(s.levelTitle)) && s.items.some(it => it.text.trim().length > 0))
                    };
                });

                const syncRowFromNf = (rIdx: number) => {
                    const cfg = nfRows[rIdx];
                    const mRow = matRows[rIdx];
                    const sRow = specRows[rIdx];
                    if (!cfg || !mRow) return;
                    const bTN = (cfg.mc?.B?.count || 0) + (cfg.tf?.B?.count || 0) + (cfg.sa?.B?.count || 0);
                    const hTN = (cfg.mc?.H?.count || 0) + (cfg.tf?.H?.count || 0) + (cfg.sa?.H?.count || 0);
                    const vdTN = (cfg.mc?.VD?.count || 0) + (cfg.tf?.VD?.count || 0) + (cfg.sa?.VD?.count || 0);
                    const bTL = cfg.essay?.B?.count || 0;
                    const hTL = cfg.essay?.H?.count || 0;
                    const vdTL = cfg.essay?.VD?.count || 0;
                    mRow[5] = bTN > 0 ? String(bTN) : '';
                    mRow[6] = bTL > 0 ? String(bTL) : '';
                    mRow[7] = hTN > 0 ? String(hTN) : '';
                    mRow[8] = hTL > 0 ? String(hTL) : '';
                    mRow[9] = vdTN > 0 ? String(vdTN) : '';
                    mRow[10] = vdTL > 0 ? String(vdTL) : '';
                    const totalRowPts = (bTN + hTN + vdTN) * 0.25 + (bTL + hTL + vdTL) * 1.0;
                    if (totalRowPts > 0) {
                        mRow[13] = ((totalRowPts / 10.0) * 100).toFixed(1);
                    }
                    if (sRow) {
                        sRow[5] = `${bTN}-${bTL}`;
                        sRow[6] = `${hTN}-${hTL}`;
                        sRow[7] = `${vdTN}-${vdTL}`;
                    }
                };

                const nbValidIndices = rowHasLevel.filter((m: any) => m.hasNB).map((m: any) => m.idx);
                rowHasLevel.forEach((m: any) => {
                    if (m.hasNB) return;
                    const rIdx = m.idx;
                    const cfg = nfRows[rIdx];

                    if (cfg) {
                        const samePoolNbIndices = nbValidIndices.filter((idx: number) => rowHasLevel[idx]?.isNew === m.isNew);
                        (['mc', 'tf', 'sa'] as const).forEach(pKey => {
                            let invalidB = cfg[pKey]?.B?.count || 0;
                            if (invalidB > 0) {
                                cfg[pKey].B.count = 0;
                                if (samePoolNbIndices.length > 0) {
                                    while (invalidB > 0) {
                                        samePoolNbIndices.sort((a: number, b: number) => {
                                            const ma = rowHasLevel[a];
                                            const mb = rowHasLevel[b];
                                            const aSameSub = ma.subTopic === m.subTopic ? 1 : 0;
                                            const bSameSub = mb.subTopic === m.subTopic ? 1 : 0;
                                            if (aSameSub !== bSameSub) return bSameSub - aSameSub;
                                            const ca = nfRows[a]?.[pKey]?.B?.count || 0;
                                            const cb = nfRows[b]?.[pKey]?.B?.count || 0;
                                            return ca - cb;
                                        });
                                        const targetIdx = samePoolNbIndices[0];
                                        if (nfRows[targetIdx]?.[pKey]?.B) {
                                            nfRows[targetIdx][pKey].B.count = (nfRows[targetIdx][pKey].B.count || 0) + 1;
                                        }
                                        invalidB--;
                                    }
                                } else if (m.hasTH && cfg[pKey]?.H) {
                                    // Nếu trong cùng nhóm (bài mới / bài cũ) không có bài nào có YCCĐ Nhận biết,
                                    // chuyển câu Biết không hợp lệ sang mức Thông hiểu ngay trên bài đó để giữ nguyên tỷ lệ % điểm theo tiết
                                    cfg[pKey].H.count = (cfg[pKey].H.count || 0) + invalidB;
                                    invalidB = 0;
                                } else if (nbValidIndices.length > 0) {
                                    while (invalidB > 0) {
                                        nbValidIndices.sort((a: number, b: number) => {
                                            const ca = nfRows[a]?.[pKey]?.B?.count || 0;
                                            const cb = nfRows[b]?.[pKey]?.B?.count || 0;
                                            return ca - cb;
                                        });
                                        const targetIdx = nbValidIndices[0];
                                        if (nfRows[targetIdx]?.[pKey]?.B) {
                                            nfRows[targetIdx][pKey].B.count = (nfRows[targetIdx][pKey].B.count || 0) + 1;
                                        }
                                        invalidB--;
                                    }
                                }
                            }
                        });
                        syncRowFromNf(rIdx);
                        nbValidIndices.forEach((idx: number) => syncRowFromNf(idx));
                    }
                });

                // Kiểm tra nếu đề hỗn hợp (Cuối kỳ) đang có tổng câu TN ở các bài đã kiểm tra vượt quá 14 câu (35%)
                // hoặc phân bổ giữa các bài cũ lệch so với số tiết -> tự động cân đối lại
                const oldRowsMeta = rowHasLevel.filter((m: any) => m.isOld && m.soTiet > 0);
                const newRowsMeta = rowHasLevel.filter((m: any) => m.isNew && m.soTiet > 0 && (m.hasNB || m.hasTH));
                const newNbRowsMeta = newRowsMeta.filter((m: any) => m.hasNB);
                const newThRowsMeta = newRowsMeta.filter((m: any) => m.hasTH);
                if (oldRowsMeta.length > 0 && newRowsMeta.length > 0) {
                    const getRowTotalTN = (idx: number) => {
                        const c = nfRows[idx];
                        if (!c) return 0;
                        return (
                            (c.mc?.B?.count || 0) + (c.mc?.H?.count || 0) + (c.mc?.VD?.count || 0) +
                            (c.tf?.B?.count || 0) + (c.tf?.H?.count || 0) + (c.tf?.VD?.count || 0) +
                            (c.sa?.B?.count || 0) + (c.sa?.H?.count || 0) + (c.sa?.VD?.count || 0)
                        );
                    };
                    let totalOldTN = oldRowsMeta.reduce((s: number, m: any) => s + getRowTotalTN(m.idx), 0);
                    const sumOldPeriods = oldRowsMeta.reduce((s: number, m: any) => s + m.soTiet, 0) || 1;
                    let guard = 0;
                    while (totalOldTN > 14 && guard < 100) {
                        guard++;
                        const overloadedOld = oldRowsMeta
                            .filter((m: any) => {
                                const maxForOld = Math.max(1, Math.ceil((m.soTiet / sumOldPeriods) * 14 - 1e-6));
                                return getRowTotalTN(m.idx) > maxForOld;
                            })
                            .sort((a: any, b: any) => getRowTotalTN(b.idx) - getRowTotalTN(a.idx));
                        if (overloadedOld.length === 0) break;
                        const donorIdx = overloadedOld[0].idx;
                        const donorCfg = nfRows[donorIdx];

                        if (newNbRowsMeta.length > 0 && ((donorCfg.mc?.B?.count || 0) + (donorCfg.tf?.B?.count || 0)) > 1) {
                            const partToMove: 'mc' | 'tf' =
                                (donorCfg.mc?.B?.count || 0) >= (donorCfg.tf?.B?.count || 0) ? 'mc' : 'tf';
                            if ((donorCfg[partToMove]?.B?.count || 0) <= 0) break;
                            newNbRowsMeta.sort((a: any, b: any) => {
                                const ba = (nfRows[a.idx]?.mc?.B?.count || 0) + (nfRows[a.idx]?.tf?.B?.count || 0);
                                const bb = (nfRows[b.idx]?.mc?.B?.count || 0) + (nfRows[b.idx]?.tf?.B?.count || 0);
                                return ba - bb;
                            });
                            const recIdx = newNbRowsMeta[0].idx;
                            donorCfg[partToMove].B.count--;
                            nfRows[recIdx][partToMove].B.count = (nfRows[recIdx][partToMove].B.count || 0) + 1;
                            totalOldTN--;
                            syncRowFromNf(donorIdx);
                            syncRowFromNf(recIdx);
                        } else if (newThRowsMeta.length > 0) {
                            // Nếu các bài mới chỉ có Thông hiểu (như Chủ đề D & Chủ đề F), rút câu dư từ bài cũ chuyển sang Thông hiểu của bài mới đang thiếu
                            const donorHasH = ((donorCfg.mc?.H?.count || 0) + (donorCfg.tf?.H?.count || 0)) > 0;
                            const srcLevel: 'H' | 'B' = donorHasH ? 'H' : 'B';
                            const partToMove: 'mc' | 'tf' =
                                (donorCfg.mc?.[srcLevel]?.count || 0) >= (donorCfg.tf?.[srcLevel]?.count || 0) ? 'mc' : 'tf';
                            if ((donorCfg[partToMove]?.[srcLevel]?.count || 0) <= 0) break;
                            newThRowsMeta.sort((a: any, b: any) => getRowTotalTN(a.idx) - getRowTotalTN(b.idx));
                            const recIdx = newThRowsMeta[0].idx;
                            donorCfg[partToMove][srcLevel].count--;
                            nfRows[recIdx][partToMove].H.count = (nfRows[recIdx][partToMove].H.count || 0) + 1;
                            totalOldTN--;
                            syncRowFromNf(donorIdx);
                            syncRowFromNf(recIdx);
                        } else {
                            break;
                        }
                    }

                    // Cân đối nội bộ giữa các bài đã kiểm tra theo tỷ lệ số tiết (tránh bài 2 tiết chiếm 22,5% còn bài 1 tiết chỉ có 5%)
                    let oldBalGuard = 0;
                    while (oldRowsMeta.length >= 2 && oldBalGuard < 50) {
                        oldBalGuard++;
                        const underOld = oldRowsMeta
                            .filter((m: any) => {
                                const minForOld = Math.max(1, Math.round((m.soTiet / sumOldPeriods) * 14));
                                return getRowTotalTN(m.idx) < minForOld;
                            })
                            .sort((a: any, b: any) => getRowTotalTN(a.idx) - getRowTotalTN(b.idx));
                        const overOld = oldRowsMeta
                            .filter((m: any) => {
                                const maxForOld = Math.max(1, Math.ceil((m.soTiet / sumOldPeriods) * 14 - 1e-6));
                                return getRowTotalTN(m.idx) > maxForOld;
                            })
                            .sort((a: any, b: any) => getRowTotalTN(b.idx) - getRowTotalTN(a.idx));
                        if (underOld.length === 0 || overOld.length === 0) break;
                        const recMeta = underOld[0];
                        const donMeta = overOld[0];
                        const donCfg = nfRows[donMeta.idx];
                        const recCfg = nfRows[recMeta.idx];
                        const donHasH = ((donCfg.mc?.H?.count || 0) + (donCfg.tf?.H?.count || 0)) > 0;
                        const srcLvl: 'H' | 'B' = donHasH ? 'H' : 'B';
                        const dstLvl: 'B' | 'H' = recMeta.hasNB && srcLvl === 'B' ? 'B' : 'H';
                        const pMove: 'mc' | 'tf' =
                            (donCfg.mc?.[srcLvl]?.count || 0) >= (donCfg.tf?.[srcLvl]?.count || 0) ? 'mc' : 'tf';
                        if ((donCfg[pMove]?.[srcLvl]?.count || 0) <= 0) break;
                        donCfg[pMove][srcLvl].count--;
                        recCfg[pMove][dstLvl].count = (recCfg[pMove][dstLvl].count || 0) + 1;
                        syncRowFromNf(donMeta.idx);
                        syncRowFromNf(recMeta.idx);
                    }

                    // Cân đối nội bộ giữa các bài mới theo tỷ lệ số tiết và tổng điểm (tránh bài 1 tiết chiếm 22,5% còn bài 2 tiết chỉ có 15%)
                    const getRowPointsVal = (rIdx: number) => {
                        const cfg = nfRows[rIdx];
                        if (!cfg) return 0;
                        const bTN = (cfg.mc?.B?.count || 0) + (cfg.tf?.B?.count || 0) + (cfg.sa?.B?.count || 0);
                        const hTN = (cfg.mc?.H?.count || 0) + (cfg.tf?.H?.count || 0) + (cfg.sa?.H?.count || 0);
                        const vdTN = (cfg.mc?.VD?.count || 0) + (cfg.tf?.VD?.count || 0) + (cfg.sa?.VD?.count || 0);
                        const bTL = cfg.essay?.B?.count || 0;
                        const hTL = cfg.essay?.H?.count || 0;
                        const vdTL = cfg.essay?.VD?.count || 0;
                        return (bTN + hTN + vdTN) * 0.25 + (bTL + hTL + vdTL) * 1.0;
                    };
                    const sumNewPeriods = newRowsMeta.reduce((s: number, m: any) => s + m.soTiet, 0) || 1;
                    const totalNewPoints = newRowsMeta.reduce((s: number, m: any) => s + getRowPointsVal(m.idx), 0);
                    let newBalGuard = 0;
                    while (newRowsMeta.length >= 2 && newBalGuard < 50) {
                        newBalGuard++;
                        const underNew = newRowsMeta
                            .filter((m: any) => {
                                const targetPt = (m.soTiet / sumNewPeriods) * totalNewPoints;
                                return getRowPointsVal(m.idx) < targetPt - 0.26;
                            })
                            .sort((a: any, b: any) => {
                                const gapA = (a.soTiet / sumNewPeriods) * totalNewPoints - getRowPointsVal(a.idx);
                                const gapB = (b.soTiet / sumNewPeriods) * totalNewPoints - getRowPointsVal(b.idx);
                                return gapB - gapA;
                            });
                        const overNew = newRowsMeta
                            .filter((m: any) => {
                                const targetPt = (m.soTiet / sumNewPeriods) * totalNewPoints;
                                return getRowPointsVal(m.idx) > targetPt + 0.26 && getRowTotalTN(m.idx) > (m.soTiet <= 1 ? 1 : 2);
                            })
                            .sort((a: any, b: any) => {
                                const gapA = getRowPointsVal(a.idx) - (a.soTiet / sumNewPeriods) * totalNewPoints;
                                const gapB = getRowPointsVal(b.idx) - (b.soTiet / sumNewPeriods) * totalNewPoints;
                                return gapB - gapA;
                            });
                        if (underNew.length === 0 || overNew.length === 0) break;
                        const recMeta = underNew[0];
                        const donMeta = overNew[0];
                        const donCfg = nfRows[donMeta.idx];
                        const recCfg = nfRows[recMeta.idx];
                        const donHasH = ((donCfg.mc?.H?.count || 0) + (donCfg.tf?.H?.count || 0)) > 0;
                        const srcLvl: 'H' | 'B' = donHasH ? 'H' : 'B';
                        const dstLvl: 'B' | 'H' = recMeta.hasNB && srcLvl === 'B' ? 'B' : 'H';
                        const pMove: 'mc' | 'tf' =
                            (donCfg.mc?.[srcLvl]?.count || 0) >= (donCfg.tf?.[srcLvl]?.count || 0) ? 'mc' : 'tf';
                        if ((donCfg[pMove]?.[srcLvl]?.count || 0) <= 0) break;
                        donCfg[pMove][srcLvl].count--;
                        recCfg[pMove][dstLvl].count = (recCfg[pMove][dstLvl].count || 0) + 1;
                        syncRowFromNf(donMeta.idx);
                        syncRowFromNf(recMeta.idx);
                    }

                    // Đề cuối kỳ: BẮT BUỘC lấy Vận dụng từ bài mới.
                    // Nếu bài cũ (isOld) đang có câu Vận dụng (Tự luận) trong khi bài mới (isNew) CÓ YCCĐ Vận dụng (hasVD),
                    // tự động chuyển câu Vận dụng từ bài cũ sang bài mới có Vận dụng!
                    const newRowsWithVDMeta = rowHasLevel.filter((m: any) => m.isNew && m.soTiet > 0 && m.hasVD);
                    if (newRowsWithVDMeta.length > 0) {
                        oldRowsMeta.forEach((oldM: any) => {
                            const oldCfg = nfRows[oldM.idx];
                            if (!oldCfg) return;
                            let essayVD = oldCfg.essay?.VD?.count || 0;
                            if (essayVD > 0) {
                                oldCfg.essay.VD.count = 0;
                                while (essayVD > 0) {
                                    newRowsWithVDMeta.sort((a: any, b: any) => {
                                        const ca = nfRows[a.idx]?.essay?.VD?.count || 0;
                                        const cb = nfRows[b.idx]?.essay?.VD?.count || 0;
                                        if (ca !== cb) return ca - cb;
                                        return b.soTiet - a.soTiet;
                                    });
                                    const targetM = newRowsWithVDMeta[0];
                                    if (nfRows[targetM.idx]?.essay?.VD) {
                                        nfRows[targetM.idx].essay.VD.count = (nfRows[targetM.idx].essay.VD.count || 0) + 1;
                                    }
                                    essayVD--;
                                }
                                syncRowFromNf(oldM.idx);
                                newRowsWithVDMeta.forEach((m: any) => syncRowFromNf(m.idx));
                            }
                        });
                    }
                }
            }
        };

        const reloadFs = async () => {
            let parsed: any = null;
            try {
                const idbData = await idbGet<any>('matrixFileSystem');
                if (idbData && Array.isArray(idbData.children) && idbData.children.length > 0) {
                    parsed = idbData;
                }
            } catch {
                // fallback to localStorage
            }
            if (!parsed) {
                const saved = localStorage.getItem('matrixFileSystem');
                if (saved) {
                    try {
                        parsed = JSON.parse(saved);
                    } catch (e) {
                        console.error("Failed to load file system", e);
                    }
                }
            }
            if (parsed) {
                try {
                    const customStore = loadCustomCriteriaStore();
                    const bankRes = loadQuestionBank();
                    const validBankQs = filterQuestionsByActiveCriteria(bankRes.data || [], undefined, undefined, customStore).valid;
                    syncTreeWithCustomCriteria(parsed, customStore, validBankQs);
                    setFileSystem(parsed);
                } catch (e) {
                    console.error("Failed to sync file system", e);
                }
            }
        };

        void reloadFs();

        const handleStorage = (e: StorageEvent) => {
            if (e.key === 'matrixFileSystem' || e.key === CUSTOM_CRITERIA_STORAGE_KEY) {
                void reloadFs();
            }
        };

        const handleCustomReload = () => { void reloadFs(); };

        window.addEventListener('storage', handleStorage);
        window.addEventListener('matrix_filesystem_updated', handleCustomReload);
        window.addEventListener('criteria_updated', handleCustomReload);
        return () => {
            window.removeEventListener('storage', handleStorage);
            window.removeEventListener('matrix_filesystem_updated', handleCustomReload);
            window.removeEventListener('criteria_updated', handleCustomReload);
        };
    }, []);

    useEffect(() => {
        if (fileSystem && Array.isArray(fileSystem.children) && fileSystem.children.length > 0) {
            saveMatrixFileSystemSafe(fileSystem);
            scheduleAutoCloudSync();
        }
    }, [fileSystem]);

    const findDirectory = (path: string[], root = fileSystem): FileSystemItem | null => {
        let current = root;
        for (const segment of path) {
            if (!current.children) return null;
            const found = current.children.find(child => child.name === segment && child.type === 'folder');
            if (!found) return null;
            current = found;
        }
        return current;
    };

    // --- SMART DEFAULTS EFFECTS ---

    // 1. Sync tempSelectedGroups when entering a folder
    useEffect(() => {
        if (currentPath.length === 1) {
            const currentDir = findDirectory(currentPath, fileSystem);
            if (currentDir) {
                const activeGroups = predefinedFoldersByGrade[currentDir.name.match(/Lớp \d+/)?.[0] || '']?.filter(grp => {
                    return grp.items.some(item => currentDir.children?.some(c => c.name === item));
                }).map(g => g.group) || [];
                setTempSelectedGroups(activeGroups);
            }
        }
    }, [currentPath, fileSystem]);

    // 2. Advanced Smart Ratio Selection based on Folder Name AND Content Analysis (YCCĐ)
    useEffect(() => {
        if (currentPath.length > 0) {
            const currentFolderName = currentPath[currentPath.length - 1].toLowerCase();
            const currentDir = findDirectory(currentPath, fileSystem);
            const gradeName = currentDir?.name.match(/Lớp \d+/)?.[0];

            let recommendedRatio: '40-30-30' | '30-40-30' | '40-30-20-10' = '40-30-20-10';
            
            // ANALYZE CONTENT (Count YCCĐ lines)
            let countNB = 0;
            let countTH = 0;
            let countVDC = 0;
            let countVDC_New = 0; // Check VDC only in New/Active content

            if (currentDir && gradeName && requirementsData[gradeName]) {
                const gradeReqs = requirementsData[gradeName];
                
                // Iterate through existing sub-folders (Topics/Lessons)
                currentDir.children?.forEach(child => {
                    if (child.type === 'folder') {
                        // Determine if this is likely "New Content" (heuristic: not fully examined)
                        // If MatrixData exists, use it. Else assume all are new unless indicated.
                        let isNewContent = true;
                        if (currentDir.matrixData) {
                            const row = currentDir.matrixData.matrix.rows.find(r => r[3] === child.name || r[3] === child.content?.info?.lesson);
                            if (row) {
                                const st = parseFloat(row[4] as string) || 0;
                                const ex = parseFloat(row[14] as string) || 0;
                                if (ex >= st && st > 0) isNewContent = false;
                            }
                        }

                        // Find which Main Topic this child belongs to
                        const mainTopicEntry = Object.entries(gradeReqs).find(([_, subTopics]) => 
                            Object.keys(subTopics as object).includes(child.name)
                        );
                        
                        if (mainTopicEntry) {
                            const [mainTopicKey, subTopicList] = mainTopicEntry;
                            const reqString = (subTopicList as any)[child.name];
                            
                            if (reqString) {
                                const lines = reqString.split('\n');
                                let currentLevel = '';
                                lines.forEach((line: string) => {
                                    const l = line.trim().toLowerCase();
                                    if (l.startsWith('nhận biết')) currentLevel = 'NB';
                                    else if (l.startsWith('thông hiểu')) currentLevel = 'TH';
                                    else if (l.startsWith('vận dụng cao')) currentLevel = 'VDC';
                                    else if (l.startsWith('vận dụng')) currentLevel = 'VD'; 
                                    else if (l.length > 3) {
                                        if (currentLevel === 'NB') countNB++;
                                        if (currentLevel === 'TH') countTH++;
                                        if (currentLevel === 'VDC') {
                                            countVDC++;
                                            if (isNewContent) countVDC_New++;
                                        }
                                    }
                                });
                            }
                        }
                    }
                });
            }

            const isMidTerm = /giữa\s*k[ỳì]|giua\s*k[yi]|\bgk\s*(i{1,2}|1|2)\b/i.test(currentFolderName);
            const isFinal = /cuối\s*k[ỳì]|cuoi\s*k[yi]|học\s*k[ỳì]|hoc\s*k[yi]|\bhk\s*(i{1,2}|1|2)\b/i.test(currentFolderName);
            
            if (isMidTerm) {
                // Chuẩn CV 7991: Mặc định tỷ lệ nhận thức luôn ưu tiên 4-3-3 (40% NB - 30% TH - 30% VD)
                recommendedRatio = countVDC > 0 ? '40-30-20-10' : '40-30-30';
            } else if (isFinal) {
                recommendedRatio = countVDC_New > 0 ? '40-30-20-10' : '40-30-30';
            } else {
                recommendedRatio = countVDC > 0 ? '40-30-20-10' : '40-30-30';
            }

            setRatioOption(recommendedRatio);
            setIsSmartRatioApplied(true);
            setTimeout(() => setIsSmartRatioApplied(false), 3000); 
        }
    }, [currentPath]);

    // --- Helpers ---
    const showToast = (message: string, type: 'success' | 'error' = 'success') => {
        setToast({ message, type, visible: true });
        setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 3000);
    };

    const getCurrentDirectory = () => findDirectory(currentPath);

    // --- Folder/Matrix Logic ---

    const regenerateMatrix = (dir: FileSystemItem, providedStore?: GradeCriteriaMap) => {
        if (!dir.children) return;
        const subTopicFolders = dir.children.filter(c => c.type === 'folder');
        if (subTopicFolders.length === 0) {
            delete dir.matrixData;
            return;
        }

        const grade = dir.name;
        const gradeNumberMatch = grade.match(/\d+/);
        if (!gradeNumberMatch) { delete dir.matrixData; return; }
        const gradeKey = `Lớp ${gradeNumberMatch[0]}`;
        const topicsForGrade = predefinedFoldersByGrade[gradeKey];
        if (!topicsForGrade) { delete dir.matrixData; return; }

        const customStore = providedStore || loadCustomCriteriaStore();

        // Initialize Data
        const matrixRows: string[][] = [];
        const specRows: string[][] = [];
        const availableCounts: AvailableCounts[] = [];
        
        let stt = 1;

        // Iterate through Predefined Topics to maintain order
        topicsForGrade.forEach((group: any) => {
            const mainTopic = group.group;
            group.items.forEach((subTopic: string) => {
                // Check if this subtopic exists in fileSystem
                const subTopicFolder = subTopicFolders.find(f => f.name === subTopic);
                if (subTopicFolder) {
                    const files = subTopicFolder.children?.filter(c => c.type === 'file' && c.content) || [];
                    
                    if (files.length > 0) {
                        // Create a row for each file (Lesson)
                        files.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
                        
                        files.forEach(file => {
                            // Support both old and new formats for Lesson Name
                            const lessonName = file.content?.info?.lesson || file.content?.thongTinChung?.bai || file.name.replace('.json', '');
                            const soTiet = (file.content?.info?.soTiet || file.content?.thongTinChung?.soTiet || 1).toString();
                            const gradeDigits = gradeNumberMatch[0];
                            
                            // Count available questions & collect question pool (chỉ tính các câu có YCCĐ hợp lệ trong bài học)
                            const counts = { NB: {TN:0,TL:0}, TH: {TN:0,TL:0}, VD: {TN:0,TL:0}, VDC: {TN:0,TL:0} };
                            const filePoolQuestions: any[] = [];
                            
                            // Old format counts
                            (file.content?.tracNghiem || []).forEach((q: any) => {
                                if (!isQuestionCriteriaValidForLesson(q, gradeDigits, lessonName, customStore)) return;
                                const l = (q.mucDo || 'NB').toUpperCase() as keyof AvailableCounts;
                                if(counts[l]) counts[l].TN++;
                                filePoolQuestions.push({ ...q, level: l, category: 'mc', criteria: q.tieuChi || q.criteria || '' });
                            });
                            (file.content?.tuLuan || []).forEach((q: any) => {
                                if (!isQuestionCriteriaValidForLesson(q, gradeDigits, lessonName, customStore)) return;
                                const l = (q.mucDo || 'NB').toUpperCase() as keyof AvailableCounts;
                                if(counts[l]) counts[l].TL++;
                                filePoolQuestions.push({ ...q, level: l, category: 'essay', criteria: q.tieuChi || q.criteria || '' });
                            });

                            // New format counts
                            (file.content?.questions || []).forEach((q: any) => {
                                if (!isQuestionCriteriaValidForLesson(q, gradeDigits, lessonName, customStore)) return;
                                const l = (q.level || 'NB').toUpperCase() as keyof AvailableCounts;
                                const isMC = q.category === 'mc';
                                if(counts[l]) {
                                    if (isMC) counts[l].TN++;
                                    else counts[l].TL++;
                                }
                                filePoolQuestions.push({ ...q, level: l, category: q.category || 'mc', criteria: q.criteria || q.tieuChi || '' });
                            });

                            const poolSpec = filePoolQuestions.length > 0
                                ? buildSpecHtmlFromQuestionPool(gradeDigits, lessonName, subTopic, filePoolQuestions, customStore)
                                : null;
                            const requirements = poolSpec?.specHtml || getRequirementsHtml(grade, mainTopic, subTopic, lessonName, customStore);

                            // Push Rows
                            // Matrix Row: 
                            // 0:STT, 1:Main, 2:Sub, 3:Lesson, 4:SoTiet, 
                            // 5-12: Counts (NB_TN, NB_TL...), 
                            // 13: Percent, 
                            // 14: Examined Periods (string number, initialized to '0')
                            // Preserve existing row if present
                            const existingRow = dir.matrixData?.matrix?.rows?.find((r: any) => 
                                r[1] === mainTopic && r[2] === subTopic && r[3] === lessonName
                            );
                            if (existingRow) {
                                const keptSoTiet = (existingRow[4] && existingRow[4] !== '0') ? existingRow[4] : soTiet;
                                matrixRows.push([
                                    stt.toString(), mainTopic, subTopic, lessonName, keptSoTiet, 
                                    existingRow[5] || '', existingRow[6] || '', existingRow[7] || '', existingRow[8] || '',
                                    existingRow[9] || '', existingRow[10] || '', existingRow[11] || '', existingRow[12] || '',
                                    existingRow[13] || '0', existingRow[14] || '0'
                                ]);
                            } else {
                                matrixRows.push([
                                    stt.toString(), mainTopic, subTopic, lessonName, soTiet, 
                                    '','','','','','','','','0', '0' 
                                ]);
                            }
                            const existingSpec = (dir.matrixData?.specifications?.rows || (dir.matrixData as any)?.spec?.rows)?.find((r: any) =>
                                r[1] === mainTopic && r[2] === subTopic && r[3] === lessonName
                            );
                            if (existingSpec) {
                                const syncedExistingHtml = poolSpec?.specHtml || syncSpecHtmlWithCustomStore(
                                    existingSpec[4] || requirements,
                                    gradeNumberMatch[0],
                                    subTopic,
                                    lessonName,
                                    customStore
                                );
                                specRows.push([
                                    stt.toString(), mainTopic, subTopic, lessonName, syncedExistingHtml || requirements, 
                                    existingSpec[5] || '0-0', existingSpec[6] || '0-0', existingSpec[7] || '0-0', existingSpec[8] || '0-0'
                                ]);
                            } else {
                                specRows.push([
                                    stt.toString(), mainTopic, subTopic, lessonName, requirements, 
                                    '0-0', '0-0', '0-0', '0-0'
                                ]);
                            }
                            availableCounts.push(counts);
                            stt++;
                        });
                    } else {
                        // Create placeholder row for subtopic
                        const requirements = getRequirementsHtml(grade, mainTopic, subTopic);
                        const existingRow = dir.matrixData?.matrix?.rows?.find((r: any) => 
                            r[1] === mainTopic && r[2] === subTopic && (r[3] === '' || !r[3])
                        );
                        if (existingRow) {
                            const keptSoTiet = (existingRow[4] && existingRow[4] !== '0') ? existingRow[4] : '2';
                            matrixRows.push([
                                stt.toString(), mainTopic, subTopic, '', keptSoTiet, 
                                existingRow[5] || '', existingRow[6] || '', existingRow[7] || '', existingRow[8] || '',
                                existingRow[9] || '', existingRow[10] || '', existingRow[11] || '', existingRow[12] || '',
                                existingRow[13] || '0', existingRow[14] || '0'
                            ]);
                        } else {
                            matrixRows.push([
                                stt.toString(), mainTopic, subTopic, '', '2', 
                                '','','','','','','','','0', '0'
                            ]);
                        }
                        const existingSpec = (dir.matrixData?.specifications?.rows || (dir.matrixData as any)?.spec?.rows)?.find((r: any) =>
                            r[1] === mainTopic && r[2] === subTopic && (r[3] === '' || !r[3])
                        );
                        if (existingSpec) {
                            const syncedExistingHtml = syncSpecHtmlWithCustomStore(
                                existingSpec[4] || requirements,
                                gradeNumberMatch[0],
                                subTopic,
                                undefined,
                                customStore
                            );
                            specRows.push([
                                stt.toString(), mainTopic, subTopic, '', syncedExistingHtml, 
                                existingSpec[5] || '0-0', existingSpec[6] || '0-0', existingSpec[7] || '0-0', existingSpec[8] || '0-0'
                            ]);
                        } else {
                            specRows.push([
                                stt.toString(), mainTopic, subTopic, '', requirements, 
                                '0-0', '0-0', '0-0', '0-0'
                            ]);
                        }
                        availableCounts.push({ NB: {TN:0,TL:0}, TH: {TN:0,TL:0}, VD: {TN:0,TL:0}, VDC: {TN:0,TL:0} });
                        stt++;
                    }
                }
            });
        });

        // Calculate Percentages strictly based on SoTiet
        const totalSoTiet = matrixRows.reduce((sum, row) => sum + (parseFloat(row[4] as string) || 0), 0);
        if (totalSoTiet > 0) {
            matrixRows.forEach(row => {
                const periods = parseFloat(row[4] as string) || 0;
                // Store Period Percentage in Column 13
                row[13] = ((periods / totalSoTiet) * 100).toFixed(1);
            });
        }

        // Initialize Matrix Data (preserving format & custom configs)
        const prevFormat = dir.matrixData?.matrixFormat;
        const prevPointsConfig = dir.matrixData?.pointsConfig;
        const prevNewPointsConfig = dir.matrixData?.newPointsConfig;
        const prevNewFormatRows = dir.matrixData?.newFormatRows;
        const prevCustomNote = dir.matrixData?.customNote;

        dir.matrixData = {
            matrix: { rows: matrixRows },
            specifications: { rows: specRows },
            availableCounts: availableCounts,
            normalizedPercentages: {}, // Deprecated in favor of SoTiet calculation
            subTopicPercentages: {}, // Deprecated
            ...(prevFormat ? { matrixFormat: prevFormat } : {}),
            ...(prevPointsConfig ? { pointsConfig: prevPointsConfig } : {}),
            ...(prevNewPointsConfig ? { newPointsConfig: prevNewPointsConfig } : {}),
            ...(prevNewFormatRows ? { newFormatRows: prevNewFormatRows } : {}),
            ...(prevCustomNote !== undefined ? { customNote: prevCustomNote } : {})
        };
    };

    const handleDistribute = () => {
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir || !currentDir.matrixData) return;
        
        const data = currentDir.matrixData;
        const examName = currentDir.name.toLowerCase();
        const isFinalExam = /cuối\s*k[ỳì]|cuoi\s*k[yi]|học\s*k[ỳì]|hoc\s*k[yi]|\bhk\s*(i{1,2}|1|2)\b/i.test(
            examName + ' ' + (currentDir.name || '')
        );

        // --- 1. CONFIGURATIONS ---
        const SCORE_TL = 1.0;
        const SCORE_TN = 0.25;
        const TOTAL_SCORE = 10.0;
        const MAX_OLD_PERCENT = 0.35; // 35% cap for old lessons in Final Exam
        if (!data.pointsConfig) data.pointsConfig = {};
        data.pointsConfig.pointsTL = 1.0;
        data.pointsConfig.pointsTNKQ = 0.25;
        data.pointsConfig.rowEssayPoints = {};
        
        // Calculate Target Counts based on Ratio
        // Standard: 28 TN (7.0 pts) + 3 TL (3.0 pts)
        let targetNB_TN = 16, targetTH_TN = 12; // Default 4:3
        let targetVD_TL = 0, targetVDC_TL = 0;
        
        if (ratioOption === '40-30-20-10') {
            targetNB_TN = 16; targetTH_TN = 12; // 40-30 TN
            targetVD_TL = 2;  targetVDC_TL = 1; // 20-10 TL
        } else if (ratioOption === '40-30-30') {
            targetNB_TN = 16; targetTH_TN = 12; // 40-30 TN
            targetVD_TL = 3;  targetVDC_TL = 0; // 30 VD
        } else if (ratioOption === '30-40-30') {
            targetNB_TN = 12; targetTH_TN = 16; // 30-40 TN (Flip)
            targetVD_TL = 3;  targetVDC_TL = 0; // 30 VD
        }

        // --- 2. PREPARE ROW DATA & REFRESH AVAILABLE COUNTS FROM LIVE QUESTION BANK ---
        const firstRowRef = data.matrix?.rows?.[0];
        const gradeNum = detectGradeFromLessonOrContext(
            String(firstRowRef?.[3] || firstRowRef?.[2] || firstRowRef?.[1] || ''),
            currentDir.name
        );
        const customStore = loadCustomCriteriaStore();
        const liveBankRes = loadQuestionBank();
        const liveBankQuestions = (liveBankRes.data || []).filter(
            q => (!gradeNum || !q.grade || String(q.grade) === gradeNum) && isQuestionCriteriaValidForLesson(q, gradeNum, q.lesson, customStore)
        );

        const rows = data.matrix.rows.map((row: any[], idx: number) => {
            const st = parseFloat(row[4] as string) || 0;
            const examined = parseFloat(row[14] as string) || 0;
            const validExamined = Math.min(Math.max(examined, 0), st);
            const validNew = Math.max(st - validExamined, 0);
            const rowLesson = String(row[3] || '').trim();
            const rowSubTopic = String(row[2] || '').trim();

            // Thu thập kho câu hỏi trong đề (từ tệp JSON trong thư mục đề hoặc Ngân hàng câu hỏi của bài học đó)
            const rowPoolQuestions = collectRowPoolQuestionsFromDir(
                currentDir,
                rowSubTopic,
                rowLesson,
                gradeNum,
                customStore,
                liveBankQuestions
            );

            // Kết hợp số lượng câu có sẵn trong thư mục và trong Ngân hàng câu hỏi nội bộ
            const baseAvail = data.availableCounts?.[idx] || { NB: { TN: 0, TL: 0 }, TH: { TN: 0, TL: 0 }, VD: { TN: 0, TL: 0 }, VDC: { TN: 0, TL: 0 } };
            const poolCounts = { NB: { TN: 0, TL: 0 }, TH: { TN: 0, TL: 0 }, VD: { TN: 0, TL: 0 }, VDC: { TN: 0, TL: 0 } };
            rowPoolQuestions.forEach(q => {
                const lvl = getLevelCodeFromTitle(String(q.level || q.mucDo || 'NB')) as 'NB' | 'TH' | 'VD' | 'VDC';
                if (poolCounts[lvl]) {
                    if (q.category === 'essay') poolCounts[lvl].TL++;
                    else poolCounts[lvl].TN++;
                }
            });

            const mergedAvail = rowPoolQuestions.length > 0
                ? poolCounts
                : {
                    NB: { TN: baseAvail.NB?.TN || 0, TL: baseAvail.NB?.TL || 0 },
                    TH: { TN: baseAvail.TH?.TN || 0, TL: baseAvail.TH?.TL || 0 },
                    VD: { TN: baseAvail.VD?.TN || 0, TL: baseAvail.VD?.TL || 0 },
                    VDC: { TN: baseAvail.VDC?.TN || 0, TL: baseAvail.VDC?.TL || 0 }
                };
            if (data.availableCounts) {
                data.availableCounts[idx] = mergedAvail;
            }

            // Dựa trực tiếp vào KHO CÂU HỎI TRONG ĐỀ để biết có ra Yêu cầu cần đạt ở mức Nhận biết / Thông hiểu / Vận dụng trên Bản đặc tả không
            const poolSpec = rowPoolQuestions.length > 0
                ? buildSpecHtmlFromQuestionPool(gradeNum || currentDir.name, rowLesson, rowSubTopic, rowPoolQuestions, customStore)
                : null;

            const freshSpecHtml = getRequirementsHtml(gradeNum || currentDir.name, String(row[1] || ''), rowSubTopic, rowLesson, customStore);
            const baseCurriculumHtml =
                freshSpecHtml ||
                syncSpecHtmlWithCustomStore(String(data.specifications?.rows?.[idx]?.[4] || ''), gradeNum, rowSubTopic, rowLesson, customStore);

            const baseCurrSections = parseYccdSections(baseCurriculumHtml);
            const currHasNB = baseCurrSections.some(
                s => getLevelCodeFromTitle(s.levelTitle) === 'NB' && s.items.some(it => it.text.trim().length > 0)
            );
            const currHasTH = baseCurrSections.some(
                s => getLevelCodeFromTitle(s.levelTitle) === 'TH' && s.items.some(it => it.text.trim().length > 0)
            );
            const currHasVD = baseCurrSections.some(
                s => ['VD', 'VDC'].includes(getLevelCodeFromTitle(s.levelTitle)) && s.items.some(it => it.text.trim().length > 0)
            );

            let specHtml = poolSpec?.specHtml || baseCurriculumHtml;

            let hasNBSpec = poolSpec ? (poolSpec.hasNB && currHasNB) : currHasNB;
            let hasTHSpec = poolSpec ? (poolSpec.hasTH && currHasTH) : currHasTH;
            let hasVDSpec = poolSpec ? (poolSpec.hasVD && currHasVD) : currHasVD;

            // Nếu dòng không có mảng câu hỏi chi tiết nhưng có cấu hình availableCounts > 0,
            // cũng giới hạn mức độ YCCĐ theo đúng các mức có số lượng câu hỏi > 0 trong kho câu hỏi của dòng đó
            const availNBTotal = (mergedAvail.NB?.TN || 0) + (mergedAvail.NB?.TL || 0);
            const availTHTotal = (mergedAvail.TH?.TN || 0) + (mergedAvail.TH?.TL || 0);
            const availVDTotal = (mergedAvail.VD?.TN || 0) + (mergedAvail.VD?.TL || 0) + (mergedAvail.VDC?.TN || 0) + (mergedAvail.VDC?.TL || 0);
            const hasExplicitAvailCounts = !poolSpec && (availNBTotal + availTHTotal + availVDTotal > 0);

            if (hasExplicitAvailCounts) {
                hasNBSpec = hasNBSpec && availNBTotal > 0;
                hasTHSpec = hasTHSpec && availTHTotal > 0;
                hasVDSpec = hasVDSpec && availVDTotal > 0;

                const parsedSecs = parseYccdSections(specHtml).filter(sec => {
                    const code = getLevelCodeFromTitle(sec.levelTitle);
                    if (code === 'NB') return availNBTotal > 0;
                    if (code === 'TH') return availTHTotal > 0;
                    return availVDTotal > 0;
                });
                if (parsedSecs.length > 0) {
                    specHtml = serializeYccdSections(parsedSecs);
                }
            }

            if (data.specifications?.rows?.[idx]) {
                data.specifications.rows[idx][4] = specHtml;
            }

            return { 
                idx, 
                soTiet: st,
                soTietExamined: validExamined, // For Final Exam logic
                soTietNew: validNew,           // For Final Exam logic
                isOldLesson: validExamined > 0 && validNew === 0,
                isNewLesson: validNew > 0,
                avail: mergedAvail,
                currHasNB,
                currHasTH,
                currHasVD,
                baseCurriculumHtml,
                hasNBSpec,
                hasTHSpec,
                hasVDSpec,
                allocNB: 0, allocTH: 0, allocVD: 0, allocVDC: 0,
                targetScore: 0,
                currentScore: 0,
            };
        });

        // Helper: Update Current Score
        const updateRowScore = (r: any) => {
            r.currentScore = (r.allocNB + r.allocTH) * SCORE_TN + (r.allocVD + r.allocVDC) * SCORE_TL;
        };

        // Calculate Target Score for Old Pool (Max 35% for examined lessons in Final Exam, unified with MatrixView & buildMatrixNotesSummary)
        let totalSoTietAll = rows.reduce((s: number, r: any) => s + r.soTiet, 0);
        let totalSoTietExaminedAll = rows.reduce((s: number, r: any) => s + r.soTietExamined, 0);
        let totalSoTietNewAll = rows.reduce((s: number, r: any) => s + r.soTietNew, 0);

        // Đề Cuối kỳ: nếu người dùng chưa nhập số tiết đã kiểm tra (cột 14), tự động xác định nửa đầu kỳ là bài đã KT giữa kỳ
        if (isFinalExam && totalSoTietExaminedAll === 0 && totalSoTietAll > 0) {
            let runningPeriods = 0;
            const midPoint = totalSoTietAll * 0.45;
            rows.forEach((r: any) => {
                if (runningPeriods + r.soTiet <= midPoint + 1) {
                    r.isOldLesson = true;
                    r.isNewLesson = false;
                    r.soTietExamined = r.soTiet;
                    r.soTietNew = 0;
                    runningPeriods += r.soTiet;
                } else {
                    r.isOldLesson = false;
                    r.isNewLesson = true;
                    r.soTietExamined = 0;
                    r.soTietNew = r.soTiet;
                }
            });
            totalSoTietExaminedAll = rows.reduce((s: number, r: any) => s + r.soTietExamined, 0);
            totalSoTietNewAll = rows.reduce((s: number, r: any) => s + r.soTietNew, 0);
        }

        const hasExaminedReduction = totalSoTietExaminedAll > 0 && totalSoTietNewAll > 0;
        const LIMIT_OLD_SCORE = hasExaminedReduction ? (TOTAL_SCORE * MAX_OLD_PERCENT) : TOTAL_SCORE; // Max 3.5đ (35%)

        if (!hasExaminedReduction) {
            // --- PROPORTIONAL TO TOTAL PERIODS ---
            rows.forEach((r: any) => {
                if (totalSoTietAll > 0) {
                    r.targetScore = (r.soTiet / totalSoTietAll) * TOTAL_SCORE;
                }
            });
        } else {
            // --- WEIGHTED OLD VS NEW (Tổng tỷ lệ % đã kiểm tra không vượt quá 35%) ---
            const naturalOldPct = (totalSoTietExaminedAll / totalSoTietAll) * 100;
            const targetOldPct = Math.min(MAX_OLD_PERCENT * 100, naturalOldPct);
            const scoreForOld = TOTAL_SCORE * (targetOldPct / 100);
            const scoreForNew = TOTAL_SCORE - scoreForOld;

            rows.forEach((r: any) => {
                let sOld = 0, sNew = 0;
                if (totalSoTietExaminedAll > 0) {
                    sOld = (r.soTietExamined / totalSoTietExaminedAll) * scoreForOld;
                }
                if (totalSoTietNewAll > 0) {
                    sNew = (r.soTietNew / totalSoTietNewAll) * scoreForNew;
                }
                r.targetScore = sOld + sNew;
            });
        }

        // --- 4. STEP 1: DISTRIBUTE ESSAY (TL) ---
        // TL Priority Queue: VDC first, then VD
        const tasksTL: ('VDC'|'VD')[] = [];
        for(let i=0; i<targetVDC_TL; i++) tasksTL.push('VDC');
        for(let i=0; i<targetVD_TL; i++) tasksTL.push('VD');

        // Đối với đề Cuối kỳ: BẮT BUỘC lấy Vận dụng từ bài mới; khi nào bài mới HOÀN TOÀN KHÔNG CÓ Vận dụng mới lấy bài cũ.
        const rowHasVD = (r: any) => Boolean(
            r.currHasVD ||
            r.hasVDSpec ||
            (r.avail?.VD?.TL || 0) > 0 ||
            (r.avail?.VD?.TN || 0) > 0 ||
            (r.avail?.VDC?.TL || 0) > 0 ||
            (r.avail?.VDC?.TN || 0) > 0
        );
        const newRowsWithVD = rows.filter((r: any) => r.soTiet > 0 && r.isNewLesson && rowHasVD(r));
        const hasNewLessonWithVD = newRowsWithVD.length > 0;

        if (isFinalExam || hasExaminedReduction) {
            newRowsWithVD.forEach((r: any) => {
                r.hasVDSpec = true;
            });
            // CHỈ KHI NÀO các bài mới HOÀN TOÀN KHÔNG CÓ VẬN DỤNG mới bật hasVDSpec cho bài cũ
            if (!hasNewLessonWithVD) {
                rows.forEach((r: any) => {
                    if (r.soTiet > 0 && !r.hasVDSpec && r.currHasVD) {
                        r.hasVDSpec = true;
                    }
                });
            }
        } else {
            const eligibleVDCount = rows.filter((r: any) => r.soTiet > 0 && r.hasVDSpec).length;
            if (eligibleVDCount < tasksTL.length) {
                rows.forEach((r: any) => {
                    if (r.soTiet > 0 && !r.hasVDSpec && r.currHasVD) {
                        r.hasVDSpec = true;
                    }
                });
            }
        }

        for (const type of tasksTL) {
            // Giới hạn số câu TL/Vận dụng cho 1 bài:
            // Đề cuối kỳ: bài mới có số tiết lớn (ví dụ >= 6 tiết) có thể nhận 2 câu (hoặc 3 nếu chỉ có 1 bài mới có VD), bài >= 4 tiết nhận 2 câu, bài khác 1 câu
            const getMaxTLForRow = (r: any) => {
                if ((isFinalExam || hasExaminedReduction) && r.isNewLesson) {
                    if (newRowsWithVD.length === 1) return tasksTL.length;
                    return Math.max(1, Math.ceil(r.soTiet / 3));
                }
                return 1;
            };

            let candidates: any[] = [];

            // QUY ĐỊNH BẮT BUỘC: Đề cuối kỳ PHẢI lấy Vận dụng từ bài mới,
            // KHI NÀO bài mới HOÀN TOÀN KHÔNG CÓ Vận dụng thì mới được lấy bài cũ.
            if ((isFinalExam || hasExaminedReduction) && hasNewLessonWithVD) {
                // Tier 1A: Bài mới có Vận dụng, còn chỗ và kho câu hỏi có câu TL Vận dụng
                candidates = rows.filter((r: any) => {
                    if (r.soTiet <= 0 || !r.isNewLesson || !rowHasVD(r)) return false;
                    if ((r.allocVD + r.allocVDC) >= getMaxTLForRow(r)) return false;
                    const avail = type === 'VD' ? r.avail.VD.TL : r.avail.VDC.TL;
                    const allocated = type === 'VD' ? r.allocVD : r.allocVDC;
                    return avail > allocated && (r.targetScore - r.currentScore) >= 0.5;
                });

                // Tier 1B: Bài mới có Vận dụng còn chỗ (kể cả khi kho câu hỏi chưa có sẵn TL, vẫn phân bổ ma trận vào bài mới)
                if (candidates.length === 0) {
                    candidates = rows.filter((r: any) =>
                        r.soTiet > 0 && r.isNewLesson && rowHasVD(r) && (r.allocVD + r.allocVDC) < getMaxTLForRow(r)
                    );
                }

                // Tier 1C: Nếu tất cả bài mới có Vận dụng đều đã chạm max nhưng vẫn chưa đủ số câu TL,
                // cho phép bài mới có số tiết lớn nhất nhận thêm câu Vận dụng để TUYỆT ĐỐI KHÔNG lấy sang bài cũ
                if (candidates.length === 0) {
                    candidates = rows.filter((r: any) =>
                        r.soTiet > 0 && r.isNewLesson && rowHasVD(r)
                    );
                }
            }

            // CHỈ KHI NÀO BÀI MỚI HOÀN TOÀN KHÔNG CÓ VẬN DỤNG (!hasNewLessonWithVD hoặc candidates rỗng):
            // MỚI ĐƯỢC PHÉP LẤY BÀI CŨ
            if (candidates.length === 0) {
                candidates = rows.filter((r: any) =>
                    r.soTiet > 0 && rowHasVD(r) && (r.allocVD + r.allocVDC) < 1
                );
            }
            if (candidates.length === 0) {
                candidates = rows.filter((r: any) => r.soTiet > 0 && rowHasVD(r));
            }
            if (candidates.length === 0) {
                candidates = rows.filter((r: any) => r.soTiet > 0);
            }

            candidates.sort((a: any, b: any) => {
                if (isFinalExam || hasExaminedReduction) {
                    // 1. Tuyệt đối ưu tiên bài mới (chưa ra kiểm tra)
                    if (a.isNewLesson && !b.isNewLesson) return -1;
                    if (!a.isNewLesson && b.isNewLesson) return 1;

                    // 2. Ưu tiên bài có YCCĐ Vận dụng
                    const aHasVD = rowHasVD(a) ? 1 : 0;
                    const bHasVD = rowHasVD(b) ? 1 : 0;
                    if (aHasVD !== bHasVD) return bHasVD - aHasVD;

                    // 3. Ưu tiên bài có nhiều tiết hơn (ví dụ bài 6 tiết nhận trước bài 2 tiết)
                    if (Math.abs(a.soTiet - b.soTiet) >= 1) return b.soTiet - a.soTiet;
                }
                // Ưu tiên bài có khoảng trống điểm mục tiêu lớn nhất
                const aGap = a.targetScore - a.currentScore;
                const bGap = b.targetScore - b.currentScore;
                if (Math.abs(aGap - bGap) > 0.05) return bGap - aGap;

                // Nếu cùng khoảng trống điểm mục tiêu, ưu tiên bài chỉ có 1 mức độ TNKQ (ví dụ Bài 4 chỉ có TH, không có NB)
                // nhận câu Tự luận để bài đó không phải gánh 6 câu TNKQ dồn hết vào 1 mức độ
                const aSingleTNLevel = (!a.currHasNB || !a.currHasTH) ? 1 : 0;
                const bSingleTNLevel = (!b.currHasNB || !b.currHasTH) ? 1 : 0;
                if (aSingleTNLevel !== bSingleTNLevel) return bSingleTNLevel - aSingleTNLevel;

                const availA = type === 'VD' ? a.avail.VD.TL : a.avail.VDC.TL;
                const availB = type === 'VD' ? b.avail.VD.TL : b.avail.VDC.TL;
                return availB - availA;
            });

            if (candidates.length > 0) {
                const r = candidates[0];
                if (type === 'VD') r.allocVD++; else r.allocVDC++;
                r.hasVDSpec = true;
                updateRowScore(r);
            }
        }

        // --- 5. STEP 2: DISTRIBUTE MULTIPLE CHOICE (TN) ---
        // Pha 2A: Phân bổ tổng số câu TN (allocTN) cho từng bài theo đúng tỷ lệ targetScore (Largest Gap / Quota Method),
        // đảm bảo bài không có YCCĐ Nhận biết (!canTakeNB) không bao giờ vượt quá hạn mức Thông hiểu (softMaxTHOnlyTN).
        rows.forEach((r: any) => {
            r.allocTN = 0;
            r.tnTargetScore = Math.max(0, r.targetScore - r.currentScore);
            r.tnTargetQuestions = r.tnTargetScore / SCORE_TN;
            r.canTakeNB = Boolean(r.currHasNB && (r.hasNBSpec || r.currHasNB));
            r.canTakeTH = Boolean(r.currHasTH && (r.hasTHSpec || r.currHasTH));
        });

        const totalTargetTN = targetNB_TN + targetTH_TN;
        const activeRowCount = rows.filter((r: any) => r.soTiet > 0).length || 1;
        const nbCapableRowCount = rows.filter((r: any) => r.soTiet > 0 && r.canTakeNB).length;
        const thCapableRowCount = rows.filter((r: any) => r.soTiet > 0 && r.canTakeTH).length;
        const dualCapableRowCount = rows.filter((r: any) => r.soTiet > 0 && r.canTakeNB && r.canTakeTH).length;
        const hasNewNBRowInMatrix = rows.some((r: any) => r.soTiet > 0 && r.isNewLesson && r.canTakeNB);
        const oldActiveRowCount = rows.filter((r: any) => r.soTiet > 0 && r.isOldLesson).length || 1;
        const maxOldRowTN = hasExaminedReduction
            ? Math.max(4, Math.ceil((LIMIT_OLD_SCORE / SCORE_TN) / oldActiveRowCount))
            : 28;
        const maxIdealRowTN = Math.max(6, Math.ceil(totalTargetTN / activeRowCount) + 2);
        const maxIdealNBRowTN = nbCapableRowCount > 0
            ? Math.max(maxIdealRowTN, Math.ceil((targetNB_TN + dualCapableRowCount) / nbCapableRowCount))
            : maxIdealRowTN;
        const getRowMaxTN = (r: any) => {
            if (hasExaminedReduction && r.isOldLesson) {
                const baseCap = Math.max(1, Math.min(maxOldRowTN, Math.ceil((r.tnTargetQuestions || 1) - 1e-6)));
                return (!r.canTakeNB && r.canTakeTH && nbCapableRowCount > 0) ? Math.min(4, baseCap) : baseCap;
            }
            if (hasExaminedReduction && r.isNewLesson) {
                const hasTL = (r.allocVD + r.allocVDC) > 0;
                if (hasTL) {
                    // Bài có ít tiết (<= 1 tiết) đã có Tự luận (1.0đ) thì tối đa chỉ nhận thêm 1 câu TN (để tổng không quá 12.5%)
                    if (r.soTiet <= 1) {
                        return 1;
                    }
                    // Bài >= 2 tiết đã có TL: tối đa bám sát tnTargetQuestions + 1
                    return Math.max(1, Math.ceil((r.tnTargetQuestions || 1) + 1));
                }
                // Bài mới KHÔNG có Tự luận (ví dụ Bài 13 có 2 tiết):
                // Phải cho phép nhận đủ số câu TN tương xứng với số tiết (khoảng 8-9 câu TN = 2.0-2.25đ = 20-22.5%)
                return Math.max(8, Math.ceil((r.tnTargetQuestions || 8) + 1));
            }
            if (!r.canTakeNB && r.canTakeTH && nbCapableRowCount > 0) {
                if (hasExaminedReduction && !hasNewNBRowInMatrix) {
                    return Math.max(4, Math.min(7, Math.ceil((r.tnTargetQuestions || 1) + 1)));
                }
                return Math.min(4, maxIdealRowTN);
            }
            return r.canTakeNB ? maxIdealNBRowTN : maxIdealRowTN;
        };
        const reservedOldNonNBTN = rows
            .filter((r: any) => r.soTiet > 0 && r.isOldLesson && !r.canTakeNB && r.canTakeTH)
            .reduce((s: number, r: any) => s + Math.max(1, Math.round(r.tnTargetQuestions || 1)), 0);
        const sumOldNBMaxTN = rows
            .filter((r: any) => r.soTiet > 0 && r.isOldLesson && r.canTakeNB)
            .reduce((s: number, r: any) => s + getRowMaxTN(r), 0);
        const maxOldNBCapacity = hasExaminedReduction && !hasNewNBRowInMatrix
            ? Math.max(0, Math.min(sumOldNBMaxTN, Math.round(LIMIT_OLD_SCORE / SCORE_TN) - reservedOldNonNBTN))
            : targetNB_TN;
        const maxAllowedTHOnlyTN = hasExaminedReduction && !hasNewNBRowInMatrix
            ? Math.max(targetTH_TN, totalTargetTN - maxOldNBCapacity)
            : targetTH_TN;
        const softMaxTHOnlyTN = hasExaminedReduction && !hasNewNBRowInMatrix
            ? maxAllowedTHOnlyTN
            : Math.max(0, targetTH_TN - dualCapableRowCount);
        const softMaxNBOnlyTN = Math.max(0, targetNB_TN - dualCapableRowCount);

        let allocatedTN = 0;
        let safetyLoop = 0;
        while (allocatedTN < totalTargetTN && safetyLoop < 5000) {
            safetyLoop++;

            // Tính tổng điểm hiện tại của cụm bài học đã kiểm tra (không được vượt quá LIMIT_OLD_SCORE = 3.5đ = 35% khi có bài mới thay thế)
            const currentTotalOldScore = rows.reduce((sum: number, r: any) => {
                if (r.isOldLesson) return sum + r.currentScore;
                if (r.soTietExamined > 0 && r.soTiet > 0) {
                    return sum + r.currentScore * (r.soTietExamined / r.soTiet);
                }
                return sum;
            }, 0);

            // Tổng số câu TN đã cấp cho nhóm bài chỉ có thể nhận TH (!canTakeNB) hoặc chỉ có thể nhận NB (!canTakeTH)
            const currentTHOnlyTN = rows.reduce(
                (sum: number, r: any) => sum + (!r.canTakeNB && r.canTakeTH ? (r.allocTN || 0) : 0),
                0
            );
            const currentNBOnlyTN = rows.reduce(
                (sum: number, r: any) => sum + (r.canTakeNB && !r.canTakeTH ? (r.allocTN || 0) : 0),
                0
            );

            // Chọn bài đang thiếu hụt nhiều nhất so với targetScore và đảm bảo:
            // 1. Bài học phải có YCCĐ mức Biết hoặc Hiểu (canTakeNB || canTakeTH)
            // 2. Tổng điểm bài đã KT <= 35% và số câu từng bài cũ bám sát tỷ lệ số tiết (getRowMaxTN)
            // 3. Nhóm bài không có NB (!canTakeNB) TUYỆT ĐỐI không vượt quá softMaxTHOnlyTN để không bao giờ tràn câu NB sang bài không có NB
            let rowCandidates = rows.filter((r: any) => {
                if (r.soTiet <= 0) return false;
                if (!r.canTakeNB && !r.canTakeTH) return false;
                const rowMax = getRowMaxTN(r);
                if ((r.allocTN || 0) >= rowMax) return false;
                if (!r.canTakeNB && nbCapableRowCount > 0 && currentTHOnlyTN >= softMaxTHOnlyTN) return false;
                if (!r.canTakeTH && thCapableRowCount > 0 && currentNBOnlyTN >= softMaxNBOnlyTN) return false;
                if (hasExaminedReduction && r.soTietExamined > 0) {
                    const addedOldScore = r.isOldLesson ? SCORE_TN : SCORE_TN * (r.soTietExamined / r.soTiet);
                    if (currentTotalOldScore + addedOldScore > LIMIT_OLD_SCORE + 1e-6) return false;
                }
                return true;
            });
            // Fallback 1: Nới lỏng softMaxTHOnlyTN lên maxAllowedTHOnlyTN nhưng VẪN giữ nguyên trần 35% (LIMIT_OLD_SCORE) và getRowMaxTN cho bài đã kiểm tra
            if (rowCandidates.length === 0) {
                rowCandidates = rows.filter((r: any) => {
                    if (r.soTiet <= 0) return false;
                    if (!r.canTakeNB && !r.canTakeTH) return false;
                    const rowMax = getRowMaxTN(r);
                    if ((r.allocTN || 0) >= rowMax) return false;
                    if (!r.canTakeNB && nbCapableRowCount > 0 && currentTHOnlyTN >= maxAllowedTHOnlyTN) return false;
                    if (!r.canTakeTH && thCapableRowCount > 0 && currentNBOnlyTN >= targetNB_TN) return false;
                    if (hasExaminedReduction && r.soTietExamined > 0) {
                        const addedOldScore = r.isOldLesson ? SCORE_TN : SCORE_TN * (r.soTietExamined / r.soTiet);
                        if (currentTotalOldScore + addedOldScore > LIMIT_OLD_SCORE + 1e-6) return false;
                    }
                    return true;
                });
            }
            // Fallback 2: Nới lỏng rowMax cho các bài mới (nhưng vẫn giữ getRowMaxTN và trần 35% cho bài cũ)
            if (rowCandidates.length === 0) {
                rowCandidates = rows.filter((r: any) => {
                    if (r.soTiet <= 0) return false;
                    if (!r.canTakeNB && !r.canTakeTH) return false;
                    if (r.isOldLesson && (r.allocTN || 0) >= getRowMaxTN(r)) return false;
                    if (!r.canTakeNB && nbCapableRowCount > 0 && currentTHOnlyTN >= maxAllowedTHOnlyTN) return false;
                    if (!r.canTakeTH && thCapableRowCount > 0 && currentNBOnlyTN >= targetNB_TN) return false;
                    if (hasExaminedReduction && r.soTietExamined > 0) {
                        const addedOldScore = r.isOldLesson ? SCORE_TN : SCORE_TN * (r.soTietExamined / r.soTiet);
                        if (currentTotalOldScore + addedOldScore > LIMIT_OLD_SCORE + 1e-6) return false;
                    }
                    return true;
                });
            }
            // Fallback 3: Giữ nguyên giới hạn cứng currentTHOnlyTN < maxAllowedTHOnlyTN và trần 35% bài cũ
            if (rowCandidates.length === 0) {
                rowCandidates = rows.filter((r: any) => {
                    if (r.soTiet <= 0) return false;
                    if (!r.canTakeNB && !r.canTakeTH) return false;
                    if (!r.canTakeNB && nbCapableRowCount > 0 && currentTHOnlyTN >= softMaxTHOnlyTN) return false;
                    if (!r.canTakeTH && thCapableRowCount > 0 && currentNBOnlyTN >= softMaxNBOnlyTN) return false;
                    if (hasExaminedReduction && r.soTietExamined > 0) {
                        const addedOldScore = r.isOldLesson ? SCORE_TN : SCORE_TN * (r.soTietExamined / r.soTiet);
                        if (currentTotalOldScore + addedOldScore > LIMIT_OLD_SCORE + 1e-6) return false;
                    }
                    return true;
                });
            }
            if (rowCandidates.length === 0) {
                rowCandidates = rows.filter((r: any) => r.soTiet > 0 && (r.canTakeNB || r.canTakeTH));
            }
            if (rowCandidates.length === 0) {
                rowCandidates = rows.filter((r: any) => r.soTiet > 0);
            }
            if (rowCandidates.length === 0) break;

            rowCandidates.sort((a: any, b: any) => {
                const aGap = a.targetScore - a.currentScore;
                const bGap = b.targetScore - b.currentScore;
                if (Math.abs(aGap - bGap) > 0.01) return bGap - aGap;

                // Nếu cùng độ lệch điểm, ưu tiên bài có ít câu hơn để chia đều tuyệt đối
                const aTotal = (a.allocTN || 0) + a.allocVD + a.allocVDC;
                const bTotal = (b.allocTN || 0) + b.allocVD + b.allocVDC;
                if (aTotal !== bTotal) return aTotal - bTotal;

                // Ưu tiên bài có đủ cả 2 mức độ Nhận biết & Thông hiểu để tránh dồn quá nhiều câu vào 1 mức độ đơn lẻ
                const aDual = (a.canTakeNB && a.canTakeTH) ? 1 : 0;
                const bDual = (b.canTakeNB && b.canTakeTH) ? 1 : 0;
                if (aDual !== bDual) return bDual - aDual;

                return a.idx - b.idx;
            });

            const best = rowCandidates[0];
            best.allocTN = (best.allocTN || 0) + 1;
            allocatedTN++;
            best.currentScore = best.allocTN * SCORE_TN + (best.allocVD + best.allocVDC) * SCORE_TL;
        }

        // Đảm bảo tính khả thi toán học cho tỷ lệ 4-3-3 (targetNB_TN : targetTH_TN) và cân bằng mức độ trước khi bước vào Pha 2B:
        // 1. Chỉ mở mức YCCĐ khi bài học THỰC SỰ CÓ mức độ đó trong chương trình/YCCĐ hiện hành (currHasNB / currHasTH)
        //    TUYỆT ĐỐI KHÔNG bao giờ gán hasNBSpec = true cho bài không có YCCĐ Nhận biết (như Bài 3, Bài 4, Bài 12, Bài 13, Bài 14)!
        rows.forEach((r: any) => {
            if (!r.currHasNB) r.hasNBSpec = false;
            if (!r.currHasTH) r.hasTHSpec = false;
            if ((r.allocTN || 0) > 0 && !r.hasNBSpec && !r.hasTHSpec) {
                r.hasNBSpec = Boolean(r.currHasNB);
                r.hasTHSpec = Boolean(r.currHasTH);
            }
        });

        let currentNBCapacity = rows.reduce((sum: number, r: any) => sum + (r.hasNBSpec ? (r.allocTN || 0) : 0), 0);
        let currentTHCapacity = rows.reduce((sum: number, r: any) => sum + (r.hasTHSpec ? (r.allocTN || 0) : 0), 0);
        if (currentNBCapacity < targetNB_TN || currentTHCapacity < targetTH_TN) {
            rows.forEach((r: any) => {
                if ((r.allocTN || 0) > 0) {
                    if (!r.hasNBSpec && r.currHasNB) r.hasNBSpec = true;
                    if (!r.hasTHSpec && r.currHasTH) r.hasTHSpec = true;
                }
            });
            currentNBCapacity = rows.reduce((sum: number, r: any) => sum + (r.hasNBSpec ? (r.allocTN || 0) : 0), 0);
            currentTHCapacity = rows.reduce((sum: number, r: any) => sum + (r.hasTHSpec ? (r.allocTN || 0) : 0), 0);
        }

        // 2. Nếu tổng số câu TN trên các bài có hasNBSpec vẫn nhỏ hơn requiredTNOnNBRows,
        //    dịch chuyển bớt allocTN từ các bài chỉ có TH (!hasNBSpec) sang các bài thực sự có hasNBSpec.
        //    Khi có bài đã kiểm tra (hasExaminedReduction), chỉ dịch chuyển trong cùng nhóm (mới -> mới, cũ -> cũ) để giữ nguyên trần <= 35% bài đã KT!
        const validNBRows = rows.filter((r: any) => r.soTiet > 0 && r.hasNBSpec);
        const hasNewNBRow = validNBRows.some((r: any) => r.isNewLesson);
        const dualSpecCount = rows.filter((r: any) => r.soTiet > 0 && r.hasNBSpec && r.hasTHSpec).length;
        const requiredTNOnNBRows = hasExaminedReduction && !hasNewNBRow
            ? Math.min(currentNBCapacity, maxOldNBCapacity)
            : Math.min(totalTargetTN, targetNB_TN + Math.min(targetTH_TN, dualSpecCount));
        let shiftGuard = 0;
        while (currentNBCapacity < requiredTNOnNBRows && validNBRows.length > 0 && shiftGuard < 500) {
            shiftGuard++;
            const donors = rows
                .filter((r: any) => {
                    if (r.hasNBSpec || (r.allocTN || 0) <= 1) return false;
                    // Không lấy câu của bài cũ nếu người nhận là bài mới (để bài cũ không bị tụt xuống 5% quá thấp so với số tiết)
                    if (hasExaminedReduction && r.isOldLesson) {
                        const minOldForDonor = Math.max(1, Math.floor((r.tnTargetQuestions || 1) + 1e-6));
                        const oldReceiversAvailable = validNBRows.some((rec: any) => rec.isOldLesson && (rec.allocTN || 0) < getRowMaxTN(rec));
                        if (!oldReceiversAvailable || (r.allocTN || 0) <= minOldForDonor) return false;
                    }
                    if (hasExaminedReduction && r.isNewLesson && !hasNewNBRow) {
                        return false;
                    }
                    return true;
                })
                .sort((a: any, b: any) => {
                    if (a.isNewLesson !== b.isNewLesson) return a.isNewLesson ? -1 : 1;
                    if ((b.allocTN || 0) !== (a.allocTN || 0)) return (b.allocTN || 0) - (a.allocTN || 0);
                    return b.idx - a.idx;
                });
            if (donors.length === 0) break;
            const donor = donors[0];
            // Ưu tiên chuyển trong cùng nhóm (mới -> mới, cũ -> cũ) để giữ nguyên tổng 35% bài cũ - 65% bài mới
            let candidateReceivers = hasExaminedReduction
                ? validNBRows.filter((r: any) => r.isOldLesson === donor.isOldLesson && (!r.isOldLesson || (r.allocTN || 0) < getRowMaxTN(r)))
                : validNBRows;
            if (candidateReceivers.length === 0) {
                candidateReceivers = hasNewNBRow
                    ? validNBRows.filter((r: any) => r.isNewLesson)
                    : validNBRows;
            }
            const receivers = [...(candidateReceivers.length > 0 ? candidateReceivers : validNBRows)].sort((a: any, b: any) => {
                if ((a.allocTN || 0) !== (b.allocTN || 0)) return (a.allocTN || 0) - (b.allocTN || 0);
                if (a.isNewLesson !== b.isNewLesson) return a.isNewLesson ? -1 : 1;
                return a.idx - b.idx;
            });
            donor.allocTN--;
            receivers[0].allocTN = (receivers[0].allocTN || 0) + 1;
            currentNBCapacity++;
        }

        // 3. Cân bằng số câu TN giữa các bài chỉ có Thông hiểu (!hasNBSpec && hasTHSpec) trong CÙNG nhóm (mới với mới, cũ với cũ):
        const thOnlyRows = rows.filter((r: any) => r.soTiet > 0 && !r.hasNBSpec && r.hasTHSpec);
        let thBalanceGuard = 0;
        while (thOnlyRows.length >= 2 && thBalanceGuard < 200) {
            thBalanceGuard++;
            const needyNew = thOnlyRows
                .filter((r: any) => {
                    const minNeeded = Math.max(1, Math.floor(r.tnTargetQuestions || 1));
                    return (r.allocTN || 0) < minNeeded;
                })
                .sort((a: any, b: any) => (a.allocTN || 0) - (b.allocTN || 0));
            if (needyNew.length === 0) break;
            const richDonor = thOnlyRows
                .filter((r: any) => {
                    if (r === needyNew[0] || r.isNewLesson !== needyNew[0].isNewLesson) return false;
                    const maxAllowed = Math.ceil((r.tnTargetQuestions || 1) + 1);
                    return (r.allocTN || 0) > maxAllowed;
                })
                .sort((a: any, b: any) => (b.allocTN || 0) - (a.allocTN || 0));
            if (richDonor.length === 0) break;
            richDonor[0].allocTN--;
            needyNew[0].allocTN = (needyNew[0].allocTN || 0) + 1;
        }

        // Pha 2B: Tách số câu TN của từng bài (r.allocTN) thành mức Biết (allocNB) và Hiểu (allocTH)
        // theo thuật toán Min-Max Level Balancing sao cho:
        // 1. Bài không có YCCĐ mức Biết (!hasNBSpec) TUYỆT ĐỐI KHÔNG nhận câu Biết (allocNB = 0)
        // 2. Bài không có YCCĐ mức Hiểu (!hasTHSpec) TUYỆT ĐỐI KHÔNG nhận câu Hiểu (allocTH = 0)
        // 3. Bài có cả YCCĐ mức Biết và Thông hiểu (hasNBSpec && hasTHSpec) và có từ 2 câu TN trở lên
        //    LUÔN được chọn cả mức Biết (allocNB >= 1) VÀ mức Thông hiểu (allocTH >= 1) khi còn dư hạn mức NB
        // 4. Không có bài nào bị dồn quá nhiều câu vào 1 mức độ (ưu tiên chia đều Biết - Hiểu trên các bài có nhiều câu TN)
        // 5. Tổng toàn đề đạt chính xác tỷ lệ targetNB_TN : targetTH_TN (hoặc tối đa năng lực NB hợp lệ của các bài có YCCĐ Nhận biết mà không vượt trần 35% bài cũ)
        const finalNBCapacity = rows.reduce((sum: number, r: any) => sum + (r.hasNBSpec ? (r.allocTN || 0) : 0), 0);
        let remNB = Math.min(targetNB_TN, finalNBCapacity);
        let remTH = Math.max(0, totalTargetTN - remNB);

        rows.forEach((r: any) => {
            r.allocNB = 0;
            r.allocTH = 0;
            r.remRowTN = r.allocTN || 0;
        });

        const getRemNBCapacity = () =>
            rows.reduce((sum: number, r: any) => sum + (r.hasNBSpec ? (r.remRowTN || 0) : 0), 0);

        // Bước 2B.1: Bài chỉ có mức Nhận biết (hasNBSpec && !hasTHSpec) bắt buộc nhận 100% câu NB
        rows.forEach((r: any) => {
            if (r.remRowTN > 0 && r.hasNBSpec && !r.hasTHSpec) {
                const take = remNB > 0 ? Math.min(r.remRowTN, remNB) : r.remRowTN;
                r.allocNB += take;
                r.remRowTN -= take;
                remNB = Math.max(0, remNB - take);
            }
        });

        // Bước 2B.2: Bài chỉ có mức Thông hiểu (hasTHSpec && !hasNBSpec, ví dụ Bài 3, Bài 4, Bài 13 Tin 8)
        // bắt buộc nhận 100% câu TH — tuyệt đối không cấp câu NB vào bài không có YCCĐ Nhận biết!
        rows.forEach((r: any) => {
            if (r.remRowTN > 0 && r.hasTHSpec && !r.hasNBSpec) {
                const take = remTH > 0 ? Math.min(r.remRowTN, remTH) : r.remRowTN;
                r.allocTH += take;
                r.remRowTN -= take;
                remTH = Math.max(0, remTH - take);
            }
        });

        // Bước 2B.3: Với mọi bài học có CẢ Nhận biết VÀ Thông hiểu (hasNBSpec && hasTHSpec) và có >= 2 câu TN,
        // đảm bảo bài đó luôn nhận ít nhất 1 câu Nhận biết VÀ 1 câu Thông hiểu (khi tổng chỗ trống NB còn dư cho phép cấp 1 câu sang TH)
        rows.forEach((r: any) => {
            if (r.remRowTN >= 2 && r.hasNBSpec && r.hasTHSpec && remNB > 0 && remTH > 0 && getRemNBCapacity() > remNB) {
                r.allocNB++;
                r.allocTH++;
                r.remRowTN -= 2;
                remNB--;
                remTH--;
            }
        });

        // Bước 2B.4: Phân bổ cân bằng số câu TN còn lại (remTH và remNB) trên toàn bộ các bài theo nguyên lý Min-Max:
        let balanceGuard = 0;
        while (remTH > 0 && balanceGuard < 1000) {
            balanceGuard++;
            const remNBCap = getRemNBCapacity();
            const thCandidates = rows.filter((r: any) => r.remRowTN > 0 && r.hasTHSpec && (!r.hasNBSpec || remNBCap > remNB));
            if (thCandidates.length === 0) break;
            thCandidates.sort((a: any, b: any) => {
                const aPotentialNB = a.allocNB + a.remRowTN;
                const bPotentialNB = b.allocNB + b.remRowTN;
                if (bPotentialNB !== aPotentialNB) return bPotentialNB - aPotentialNB;
                if (a.allocTH !== b.allocTH) return a.allocTH - b.allocTH;
                if (b.remRowTN !== a.remRowTN) return b.remRowTN - a.remRowTN;
                return a.idx - b.idx;
            });
            const pick = thCandidates[0];
            pick.allocTH++;
            pick.remRowTN--;
            remTH--;
        }

        // - Khi cấp thêm câu Nhận biết (remNB > 0): Ưu tiên bài có (allocTH + remRowTN) lớn nhất, sau đó ưu tiên bài đang có ít câu Biết nhất (allocNB nhỏ nhất).
        while (remNB > 0 && balanceGuard < 2000) {
            balanceGuard++;
            const nbCandidates = rows.filter((r: any) => r.remRowTN > 0 && r.hasNBSpec);
            if (nbCandidates.length === 0) break;
            nbCandidates.sort((a: any, b: any) => {
                const aPotentialTH = a.allocTH + a.remRowTN;
                const bPotentialTH = b.allocTH + b.remRowTN;
                if (bPotentialTH !== aPotentialTH) return bPotentialTH - aPotentialTH;
                if (a.allocNB !== b.allocNB) return a.allocNB - b.allocNB;
                if (b.remRowTN !== a.remRowTN) return b.remRowTN - a.remRowTN;
                return a.idx - b.idx;
            });
            const pick = nbCandidates[0];
            pick.allocNB++;
            pick.remRowTN--;
            remNB--;
        }

        // Dự phòng nếu còn dư remRowTN trên bất kỳ dòng nào
        rows.forEach((r: any) => {
            while (r.remRowTN > 0) {
                if (!r.hasNBSpec && r.hasTHSpec) {
                    r.allocTH++;
                } else if (r.hasNBSpec && !r.hasTHSpec) {
                    r.allocNB++;
                } else if (r.allocNB <= r.allocTH) {
                    r.allocNB++;
                } else {
                    r.allocTH++;
                }
                r.remRowTN--;
            }
            updateRowScore(r);
        });

        // Cân đối lại lần cuối cho các bài mới ở đề cuối kỳ theo tỷ lệ số tiết và targetScore
        if (hasExaminedReduction) {
            const newRows = rows.filter((r: any) => r.soTiet > 0 && r.isNewLesson);
            let postPassGuard = 0;
            while (newRows.length >= 2 && postPassGuard < 50) {
                postPassGuard++;
                const under = newRows
                    .filter((r: any) => {
                        const targetTN = Math.max(1, Math.round(r.tnTargetQuestions || 1));
                        return (r.allocTN || 0) < targetTN;
                    })
                    .sort((a: any, b: any) => {
                        const gapA = (a.tnTargetQuestions || 1) - (a.allocTN || 0);
                        const gapB = (b.tnTargetQuestions || 1) - (b.allocTN || 0);
                        return gapB - gapA;
                    });
                const over = newRows
                    .filter((r: any) => {
                        const hasTL = (r.allocVD + r.allocVDC) > 0;
                        if (r.soTiet <= 1 && hasTL) {
                            return (r.allocTN || 0) > 1;
                        }
                        const maxAllowed = Math.ceil((r.tnTargetQuestions || 1) + 1);
                        return (r.allocTN || 0) > maxAllowed;
                    })
                    .sort((a: any, b: any) => {
                        const gapA = (a.allocTN || 0) - (a.tnTargetQuestions || 1);
                        const gapB = (b.allocTN || 0) - (b.tnTargetQuestions || 1);
                        return gapB - gapA;
                    });
                if (under.length === 0 || over.length === 0) break;
                const don = over[0];
                const rec = under[0];
                if (don.allocTH > 0) {
                    don.allocTH--;
                    don.allocTN--;
                    if (rec.hasNB && remNB > 0) rec.allocNB++; else rec.allocTH++;
                    rec.allocTN++;
                } else if (don.allocNB > 0 && rec.hasNB) {
                    don.allocNB--;
                    don.allocTN--;
                    rec.allocNB++;
                    rec.allocTN++;
                } else {
                    break;
                }
                updateRowScore(don);
                updateRowScore(rec);
            }
        }

        // --- 6. APPLY TO DATA OBJECT (BOTH CLASSIC & NEW 4-PART FORMAT) ---
        if (!data.newFormatRows) data.newFormatRows = {};

        // Track remaining quotas for 4-part split across rows:
        // Standard 10.0pt exam:
        // - Nhiều lựa chọn (mc): 12 câu = 3,0đ (30%) -> 8 Biết + 4 Hiểu (hoặc 6 Biết + 6 Hiểu)
        // - "Đúng – Sai" (tf): 16 lệnh hỏi = 4,0đ (40%) -> 8 Biết + 8 Hiểu (khi tắt Trả lời ngắn, theo đúng yêu cầu: cả trắc nghiệm nhiều đáp án đúng và đúng sai là 4 điểm)
        // - Trả lời ngắn (sa): 8 câu = 2,0đ (20%) -> chỉ khi bật useShortAnswer
        // - Tự luận (essay): 3 câu = 3,0đ (30%) -> 3 Vận dụng
        const useShortAnswer = data.newPointsConfig?.useShortAnswer === true;
        const capMC = 12;
        const capTF = useShortAnswer ? 8 : 16;
        const capSA = useShortAnswer ? 8 : 0;
        if (!data.newPointsConfig) data.newPointsConfig = {};
        data.newPointsConfig.useShortAnswer = useShortAnswer;
        data.newPointsConfig.mcPoint = 0.25;
        data.newPointsConfig.tfPoint = 0.25;
        data.newPointsConfig.essayPoint = 1.0;

        let remMC_B = ratioOption === '30-40-30' ? 6 : 8;
        let remTF_B = useShortAnswer
            ? (ratioOption === '30-40-30' ? 3 : 4)
            : (ratioOption === '30-40-30' ? 6 : 8);
        let remSA_B = useShortAnswer ? (ratioOption === '30-40-30' ? 3 : 4) : 0;

        // Điều chỉnh hạn mức Biết (B) của 3 phần TNKQ khớp chính xác với tổng số câu NB thực tế được phân bổ
        const totalAllocatedNB = rows.reduce((s: number, r: any) => s + (r.allocNB || 0), 0);
        let guardAdjust = 0;
        while ((remMC_B + remTF_B + remSA_B) > totalAllocatedNB && guardAdjust < 100) {
            guardAdjust++;
            if (remMC_B >= remTF_B && remMC_B >= remSA_B && remMC_B > 0) remMC_B--;
            else if (remTF_B >= remSA_B && remTF_B > 0) remTF_B--;
            else if (remSA_B > 0) remSA_B--;
            else break;
        }
        while ((remMC_B + remTF_B + remSA_B) < totalAllocatedNB && guardAdjust < 200) {
            guardAdjust++;
            if ((capMC - remMC_B) >= (capTF - remTF_B) && (capMC - remMC_B) >= (capSA - remSA_B) && remMC_B < capMC) remMC_B++;
            else if ((capTF - remTF_B) >= (capSA - remSA_B) && remTF_B < capTF) remTF_B++;
            else if (remSA_B < capSA) remSA_B++;
            else break;
        }

        let remMC_H = Math.max(0, capMC - remMC_B);
        let remTF_H = Math.max(0, capTF - remTF_B);
        let remSA_H = Math.max(0, capSA - remSA_B);

        rows.forEach((r: any) => {
            const idx = r.idx;
            const totalRowVD = (r.allocVD || 0) + (r.allocVDC || 0);
            data.specifications.rows[idx][5] = `${r.allocNB}-0`;      
            data.specifications.rows[idx][6] = `${r.allocTH}-0`;      
            data.specifications.rows[idx][7] = `0-${totalRowVD}`; 
            data.specifications.rows[idx][8] = `0-0`;

            const mRow = data.matrix.rows[idx];
            mRow[5] = r.allocNB > 0 ? r.allocNB.toString() : ''; mRow[6] = '';
            mRow[7] = r.allocTH > 0 ? r.allocTH.toString() : ''; mRow[8] = '';
            mRow[9] = '';                                        mRow[10] = totalRowVD > 0 ? totalRowVD.toString() : '';
            mRow[11] = '';                                       mRow[12] = '';

            const pts = r.currentScore;
            mRow[13] = (pts / TOTAL_SCORE * 100).toFixed(1);

            // Populate new 4-part structure (Nhiều lựa chọn, Đúng-Sai, Trả lời ngắn, Tự luận + NLa-NLe)
            // Chia đều số câu trong cùng một dòng & mức độ giữa các dạng TNKQ (Nhiều lựa chọn, Đúng-Sai, Trả lời ngắn)
            // bằng cách ưu tiên dạng đang có ít câu nhất trên dòng đó trước, rồi mới xét đến hạn mức còn lại toàn đề.
            const defaultNL = getDefaultCompetencyForTopic(String(mRow[1] || ''), String(mRow[2] || ''));
            const rowCfg = createEmptyNewFormatRow(defaultNL);

            let nbLeft = r.allocNB;
            while (nbLeft > 0) {
                const bParts: { key: 'mc' | 'tf' | 'sa'; rem: number; rowCount: number }[] = [
                    { key: 'mc', rem: remMC_B, rowCount: rowCfg.mc.B.count },
                    { key: 'tf', rem: remTF_B, rowCount: rowCfg.tf.B.count },
                    ...(useShortAnswer ? [{ key: 'sa' as const, rem: remSA_B, rowCount: rowCfg.sa.B.count }] : [])
                ].filter(p => p.rem > 0);

                if (bParts.length > 0) {
                    bParts.sort((a, b) => {
                        if (a.rowCount !== b.rowCount) return a.rowCount - b.rowCount;
                        return b.rem - a.rem;
                    });
                    const chosen = bParts[0].key;
                    rowCfg[chosen].B.count++;
                    if (chosen === 'mc') remMC_B--;
                    else if (chosen === 'tf') remTF_B--;
                    else remSA_B--;
                } else {
                    rowCfg.mc.B.count++;
                }
                nbLeft--;
            }

            let thLeft = r.allocTH;
            while (thLeft > 0) {
                const hParts: { key: 'mc' | 'tf' | 'sa'; rem: number; rowCount: number }[] = [
                    { key: 'mc', rem: remMC_H, rowCount: rowCfg.mc.H.count },
                    { key: 'tf', rem: remTF_H, rowCount: rowCfg.tf.H.count },
                    ...(useShortAnswer ? [{ key: 'sa' as const, rem: remSA_H, rowCount: rowCfg.sa.H.count }] : [])
                ].filter(p => p.rem > 0);

                if (hParts.length > 0) {
                    hParts.sort((a, b) => {
                        if (a.rowCount !== b.rowCount) return a.rowCount - b.rowCount;
                        return b.rem - a.rem;
                    });
                    const chosen = hParts[0].key;
                    rowCfg[chosen].H.count++;
                    if (chosen === 'mc') remMC_H--;
                    else if (chosen === 'tf') remTF_H--;
                    else remSA_H--;
                } else {
                    rowCfg.mc.H.count++;
                }
                thLeft--;
            }

            rowCfg.essay.VD.count = totalRowVD;
            data.newFormatRows[idx] = rowCfg;

            // Tự động đồng bộ cột Yêu cầu cần đạt trên Bản đặc tả:
            // Đảm bảo mọi mức độ được phân bổ câu hỏi (quota > 0) đều có đầy đủ YCCĐ từ kho câu hỏi hoặc chương trình học của bài đó
            let rawReqHtml = String(data.specifications.rows[idx]?.[4] || '');
            const quotaByLevel: Record<'B' | 'H' | 'VD', number> = {
                B: r.allocNB || 0,
                H: r.allocTH || 0,
                VD: totalRowVD
            };

            const currentSecs = parseYccdSections(rawReqHtml);
            const currSecs = parseYccdSections(r.baseCurriculumHtml || '');
            const mapSecToQuotaKey = (secTitle: string): 'B' | 'H' | 'VD' => {
                const code = getLevelCodeFromTitle(secTitle);
                if (code === 'NB') return 'B';
                if (code === 'TH') return 'H';
                return 'VD';
            };

            const finalSecs = (['B', 'H', 'VD'] as const).flatMap(qKey => {
                const existingInCurrent = currentSecs.filter(s => mapSecToQuotaKey(s.levelTitle) === qKey && s.items.length > 0);
                if (existingInCurrent.length > 0) {
                    return existingInCurrent;
                }
                if (quotaByLevel[qKey] > 0) {
                    return currSecs.filter(s => mapSecToQuotaKey(s.levelTitle) === qKey && s.items.length > 0);
                }
                return [];
            });

            if (finalSecs.length > 0) {
                rawReqHtml = serializeYccdSections(finalSecs);
            }

            if (rawReqHtml) {
                const keptByLevel: Record<'B' | 'H' | 'VD', number> = { B: 0, H: 0, VD: 0 };

                const updatedReqHtml = rawReqHtml.replace(
                    /<strong\b[^>]*>([\s\S]*?)<\/strong>([\s\S]*?)(?=(?:<strong\b[^>]*>|$))/gi,
                    (_fullMatch, rawTitle, bodyHtml) => {
                        const lower = String(rawTitle || '').replace(/<[^>]*>/g, '').trim().toLowerCase();
                        let lvlKey: 'B' | 'H' | 'VD' = 'VD';
                        if (lower.startsWith('nhận biết') || lower.startsWith('biết') || lower.startsWith('- biết')) {
                            lvlKey = 'B';
                        } else if (lower.startsWith('thông hiểu') || lower.startsWith('hiểu') || lower.startsWith('- hiểu')) {
                            lvlKey = 'H';
                        } else {
                            lvlKey = 'VD';
                        }
                        const lvlQuota = quotaByLevel[lvlKey];
                        const updatedBody = String(bodyHtml).replace(
                            /<div([^>]*)>([\s\S]*?)<\/div>/gi,
                            (_divMatch, _attrs, innerTxt) => {
                                keptByLevel[lvlKey]++;
                                const isSelected = lvlQuota > 0 && keptByLevel[lvlKey] <= lvlQuota;
                                return `<div class="pl-2"${isSelected ? '' : ' data-unchecked="true"'}>${innerTxt}</div>`;
                            }
                        );
                        return `<strong class="block font-semibold">${rawTitle}</strong>${updatedBody}`;
                    }
                );
                data.specifications.rows[idx][4] = updatedReqHtml;
            }
        });

        setFileSystem(root);
        
        const finalTLCount = rows.reduce((s: number, r: any) => s + r.allocVD + r.allocVDC, 0);
        const finalNB = rows.reduce((s: number, r: any) => s + r.allocNB, 0);
        const finalTH = rows.reduce((s: number, r: any) => s + r.allocTH, 0);
        
        showToast(`Đã phân bổ ${isFinalExam ? '(Cuối kỳ)' : '(Giữa kỳ)'}. Biết: ${finalNB} - Hiểu: ${finalTH} - Vận dụng: ${finalTLCount}.`);
    };

    // ... (rest of the file remains same: handleNavigate, handleBreadcrumbClick, etc.)

    const handleNavigate = (folderName: string) => {
        setCurrentPath([...currentPath, folderName]);
        setSelectedItems([]);
    };

    const handleBreadcrumbClick = (index: number) => {
        if (index === -1) {
            setCurrentPath([]);
        } else {
            setCurrentPath(currentPath.slice(0, index + 1));
        }
        setSelectedItems([]);
    };

    const handleCreateFolder = () => {
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir) return;

        let folderName = '';
        if (folderModalMode === 'create') {
            if (currentPath.length === 0) {
                // Logic update: Use dropdown value, or text input if "Khác"
                const desc = gradeDescType === 'Khác' ? gradeDescValue : gradeDescType;
                
                if (!gradeSelectValue || !desc) {
                    showToast('Vui lòng nhập đầy đủ thông tin', 'error');
                    return;
                }
                folderName = `${gradeSelectValue} - ${desc}`;
            } else if (currentPath.length === 1) {
                folderName = selectedTopicValue;
            } else {
                folderName = modalInputValue;
            }
        } else {
            folderName = modalInputValue;
        }

        if (!folderName) { showToast('Tên không được để trống', 'error'); return; }
        
        // Rename Logic
        if (folderModalMode === 'rename') {
             const item = currentDir.children?.find(c => c.name === selectedItems[0]);
             if (item) item.name = folderName;
        } else {
            // Create Logic
            if (currentDir.children?.some(c => c.name === folderName)) {
                showToast('Tên đã tồn tại', 'error'); return;
            }
            if (!currentDir.children) currentDir.children = [];
            const newFolderNode: FileSystemItem = { name: folderName, type: 'folder', children: [] };
            if (currentPath.length === 0) {
                newFolderNode.matrixData = {
                    matrix: { headers: [], rows: [] },
                    specifications: { headers: [], rows: [] },
                    matrixFormat: newFolderFormat,
                    newPointsConfig: { mc: 3.0, tf: 2.0, sa: 2.0, essay: 3.0 },
                    newFormatRows: {}
                };
                regenerateMatrix(newFolderNode);
            }
            currentDir.children.push(newFolderNode);
        }

        if (currentPath.length === 1 || (currentPath.length === 0 && folderModalMode === 'rename')) {
             const gradeDir = currentPath.length === 1 ? currentDir : findDirectory([folderName], root); 
             if (currentPath.length === 1 && gradeDir) regenerateMatrix(gradeDir);
             if (gradeDir && currentPath.length === 0) regenerateMatrix(gradeDir);
        }

        setFileSystem(root);
        setShowFolderModal(false);
        setModalInputValue('');
        setGradeDescValue('');
        setGradeDescType('Giữa kì I');
        setSelectedTopicValue('');
    };

    const handleBulkApply = () => {
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir) return;
        const gradeName = currentDir.name.match(/Lớp \d+/)?.[0];
        if (!gradeName) return;

        const allGroups = predefinedFoldersByGrade[gradeName];
        if (!currentDir.children) currentDir.children = [];
        
        let changed = false;

        allGroups.forEach(group => {
            const shouldBePresent = tempSelectedGroups.includes(group.group);
            if (shouldBePresent) {
                // Ensure all items exist
                group.items.forEach(item => {
                    if (!currentDir.children!.some((c: any) => c.name === item)) {
                        currentDir.children!.push({ name: item, type: 'folder', children: [] });
                        changed = true;
                    }
                });
            } else {
                // Ensure all items are removed if they exist
                const originalLength = currentDir.children!.length;
                currentDir.children = currentDir.children!.filter((c: any) => !group.items.includes(c.name));
                if (currentDir.children.length !== originalLength) changed = true;
            }
        });

        regenerateMatrix(currentDir);
        setFileSystem(root);
        if (changed) showToast("Đã cập nhật cấu trúc đề thi thành công!");
        else showToast("Cấu trúc không thay đổi.");
    };

    const toggleTempGroup = (groupName: string) => {
        setTempSelectedGroups(prev => 
            prev.includes(groupName) 
                ? prev.filter(g => g !== groupName) 
                : [...prev, groupName]
        );
    };

    const handleDelete = () => {
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir || !currentDir.children) return;

        currentDir.children = currentDir.children.filter(c => !selectedItems.includes(c.name));
        
        // Regenerate if inside Grade or Topic
        if (currentPath.length === 1) {
            regenerateMatrix(currentDir);
        } else if (currentPath.length > 1) {
             const gradeDir = findDirectory([currentPath[0]], root);
             if (gradeDir) regenerateMatrix(gradeDir);
        }

        setFileSystem(root);
        setSelectedItems([]);
        setShowConfirmModal(false);
    };

    const handleCopy = () => {
        const currentDir = getCurrentDirectory();
        if (!currentDir || !currentDir.children) return;
        const items = currentDir.children.filter(c => selectedItems.includes(c.name));
        setClipboard(JSON.parse(JSON.stringify(items)));
        showToast(`Đã sao chép ${items.length} mục`);
        setSelectedItems([]);
    };

    const handlePaste = () => {
        if (!clipboard) return;
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir) return;
        if (!currentDir.children) currentDir.children = [];

        clipboard.forEach(item => {
            let newName = item.name;
            let counter = 1;
            while (currentDir.children!.some(c => c.name === newName)) {
                newName = `${item.name.replace(/\.[^/.]+$/, "")} - Copy (${counter})${item.name.includes('.') ? item.name.substring(item.name.lastIndexOf('.')) : ''}`;
                counter++;
            }
            const newItem = { ...item, name: newName };
            currentDir.children!.push(newItem);
        });

        // Regenerate logic
        if (currentPath.length === 1) regenerateMatrix(currentDir);
        else if (currentPath.length > 1) {
             const gradeDir = findDirectory([currentPath[0]], root);
             if (gradeDir) regenerateMatrix(gradeDir);
        }

        setFileSystem(root);
        setClipboard(null);
        showToast('Đã dán thành công');
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files) return;
        const files: File[] = Array.from(e.target.files);
        const root = JSON.parse(JSON.stringify(fileSystem));
        const currentDir = findDirectory(currentPath, root);
        if (!currentDir) return;
        if (!currentDir.children) currentDir.children = [];

        Promise.all(files.map(file => new Promise<{name: string, content: any, removedCount: number}>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const json = JSON.parse(evt.target?.result as string);
                    
                    // Validate JSON Structure (Check both Old and New formats)
                    const isOldFormat = json.thongTinChung && (json.tracNghiem || json.tuLuan);
                    const isNewFormat = json.info && json.questions;
                    
                    if (!isOldFormat && !isNewFormat) {
                        throw new Error("Invalid format");
                    }
                    const gradeFromPath = currentPath[0]?.match(/\d+/)?.[0] || '';
                    const fGrade = String(json.info?.grade || json.thongTinChung?.khoi || gradeFromPath || '');
                    const fLesson = String(json.info?.lesson || json.thongTinChung?.bai || file.name.replace(/\.json$/i, '') || '');
                    let removedCount = 0;
                    if (Array.isArray(json.questions)) {
                        const filtered = filterQuestionsByActiveCriteria(json.questions, fGrade, fLesson);
                        json.questions = filtered.valid;
                        removedCount += filtered.removedCount;
                    }
                    if (Array.isArray(json.tracNghiem)) {
                        const filtered = filterQuestionsByActiveCriteria(json.tracNghiem, fGrade, fLesson);
                        json.tracNghiem = filtered.valid;
                        removedCount += filtered.removedCount;
                    }
                    if (Array.isArray(json.tuLuan)) {
                        const filtered = filterQuestionsByActiveCriteria(json.tuLuan, fGrade, fLesson);
                        json.tuLuan = filtered.valid;
                        removedCount += filtered.removedCount;
                    }
                    resolve({ name: file.name, content: json, removedCount });
                } catch (err) { reject(err); }
            };
            reader.readAsText(file);
        }))).then(results => {
            let totalRemoved = 0;
            results.forEach(res => {
                totalRemoved += res.removedCount || 0;
                const existing = currentDir.children!.find(c => c.name === res.name);
                if (existing) existing.content = res.content;
                else currentDir.children!.push({ name: res.name, type: 'file', content: res.content });
            });

             // Update Matrix from Grade root
             if (currentPath.length >= 2) {
                 const gradeDir = findDirectory([currentPath[0]], root);
                 if (gradeDir) regenerateMatrix(gradeDir);
             }

            setFileSystem(root);
            const skipMsg = totalRemoved > 0 ? ` (Đã chặn ${totalRemoved} câu không có YCCĐ hợp lệ trong bài học)` : '';
            showToast(`Đã tải lên ${results.length} tệp${skipMsg}`);
        }).catch(() => showToast('Lỗi khi đọc tệp JSON (Sai định dạng)', 'error'));
        
        e.target.value = '';
    };

    const handleSyncFromQuestionBank = () => {
        if (currentPath.length === 0) return;
        const root = JSON.parse(JSON.stringify(fileSystem));
        const gradeDir = findDirectory([currentPath[0]], root);
        if (!gradeDir) return;

        const gradeMatch = gradeDir.name.match(/\d+/);
        if (!gradeMatch) {
            showToast('Không xác định được khối lớp từ tên thư mục.', 'error');
            return;
        }
        const gradeNum = gradeMatch[0];
        const gradeKey = `Lớp ${gradeNum}`;
        const topicsForGrade = predefinedFoldersByGrade[gradeKey] || [];

        const customStore = loadCustomCriteriaStore();
        const bankRes = loadQuestionBank();
        const rawGradeQuestions = (bankRes.data || []).filter(q => String(q.grade) === gradeNum && q.lesson);
        const { valid: gradeQuestions } = filterQuestionsByActiveCriteria(rawGradeQuestions, gradeNum, undefined, customStore);

        if (gradeQuestions.length === 0) {
            showToast(`Chưa có câu hỏi nào thuộc Khối ${gradeNum} trong Ngân hàng câu hỏi nội bộ.`, 'error');
            return;
        }

        // Group questions by lesson
        const byLesson: Record<string, ExerciseQuestion[]> = {};
        gradeQuestions.forEach(q => {
            const lessonName = (q.lesson || '').trim();
            if (!lessonName) return;
            if (!byLesson[lessonName]) byLesson[lessonName] = [];
            byLesson[lessonName].push(q);
        });

        if (!gradeDir.children) gradeDir.children = [];

        let syncedLessonCount = 0;

        Object.entries(byLesson).forEach(([lessonName, qs]) => {
            // Find matching subTopicName for this lesson
            let targetSubTopic = '';

            // 1. Check question curriculum requirementId
            const firstWithReq = qs.find(q => q.curriculum?.requirementId);
            if (firstWithReq?.curriculum?.requirementId) {
                const req = CANONICAL_REQUIREMENTS.find(r => r.id === firstWithReq.curriculum?.requirementId);
                if (req?.subTopicName) targetSubTopic = req.subTopicName;
            }

            // 2. Check KNTT_LESSON_MAPPINGS
            if (!targetSubTopic) {
                const lessonNumMatch = lessonName.match(/Bài\s*\d+[ab]?/i)?.[0];
                const mapping = KNTT_LESSON_MAPPINGS.find(m =>
                    m.grade === Number(gradeNum) &&
                    (m.lessonTitle === lessonName || (lessonNumMatch && m.lessonNumber.toLowerCase() === lessonNumMatch.toLowerCase()))
                );
                if (mapping && mapping.requirementIds.length > 0) {
                    const req = CANONICAL_REQUIREMENTS.find(r => r.id === mapping.requirementIds[0]);
                    if (req?.subTopicName) targetSubTopic = req.subTopicName;
                }
            }

            // 3. Fallback to first available subtopic in predefinedFoldersByGrade
            if (!targetSubTopic && topicsForGrade.length > 0 && topicsForGrade[0].items.length > 0) {
                targetSubTopic = topicsForGrade[0].items[0];
            }

            if (!targetSubTopic) return;

            let subTopicFolder = gradeDir.children!.find((c: FileSystemItem) => c.type === 'folder' && c.name === targetSubTopic);
            if (!subTopicFolder) {
                subTopicFolder = { name: targetSubTopic, type: 'folder', children: [] };
                gradeDir.children!.push(subTopicFolder);
            }
            if (!subTopicFolder.children) subTopicFolder.children = [];

            const fileName = `${lessonName}.json`;
            const filePayload = {
                info: { grade: gradeNum, lesson: lessonName, soTiet: 2 },
                questions: qs
            };

            const existingFile = subTopicFolder.children.find((f: FileSystemItem) => f.type === 'file' && (f.name === fileName || f.content?.info?.lesson === lessonName));
            if (existingFile) {
                existingFile.content = filePayload;
            } else {
                subTopicFolder.children.push({
                    name: fileName,
                    type: 'file',
                    content: filePayload
                });
            }
            syncedLessonCount++;
        });

        regenerateMatrix(gradeDir, customStore);
        setFileSystem(root);
        showToast(`Đã đồng bộ ${gradeQuestions.length} câu hỏi (${syncedLessonCount} bài học) Khối ${gradeNum} từ Ngân hàng!`);
    };

    const handlePurgeInvalidQuestionsInMatrix = () => {
        const report = purgeInvalidQuestionsAndResync();
        const savedRaw = localStorage.getItem('matrixFileSystem');
        if (savedRaw) {
            try {
                const updatedRoot = JSON.parse(savedRaw);
                if (currentPath.length >= 1) {
                    const gradeDir = findDirectory([currentPath[0]], updatedRoot);
                    if (gradeDir && gradeDir.matrixData) {
                        regenerateMatrix(gradeDir, loadCustomCriteriaStore());
                    }
                }
                setFileSystem(updatedRoot);
            } catch (e) {
                console.error(e);
            }
        }
        if (report.removedCount > 0 || report.matrixRemovedCount > 0) {
            const detailStr = report.removedDetails.length > 0 ? ` (${report.removedDetails.join('; ')})` : '';
            showToast(`Đã xóa ${report.removedCount || report.matrixRemovedCount} câu hỏi không có YCCĐ tương ứng${detailStr} và thống kê lại!`);
        } else {
            showToast('Đã kiểm tra: Tất cả câu hỏi đều khớp hợp lệ với Yêu cầu cần đạt và đã thống kê lại!');
        }
    };

    const handlePrint = () => {
        const currentDir = getCurrentDirectory();
        if (currentDir?.matrixData) {
            const html = generatePrintHTML(currentDir.matrixData, currentDir.name);
            const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a'); link.href = url; link.download = `MaTran_${currentDir.name.replace(/\s+/g, '_')}.doc`; 
            document.body.appendChild(link); link.click(); document.body.removeChild(link); URL.revokeObjectURL(url);
        }
    };

    const handleExportJSON = () => {
        const currentDir = getCurrentDirectory();
        if (!currentDir || !currentDir.matrixData) return;

        const { rows: matrixRows } = currentDir.matrixData.matrix;
        const { rows: specRows } = currentDir.matrixData.specifications;

        const useSA = currentDir.matrixData.newPointsConfig?.useShortAnswer !== false;
        const exportData: ImportedMatrixData = {
            thongTinChung: { 
                tenDe: currentDir.name, 
                ngayTao: new Date().toISOString(),
                matrixFormat: currentDir.matrixData.matrixFormat || 'classic',
                useShortAnswer: useSA
            },
            chiTiet: matrixRows.map((row, idx) => {
                const specRow = specRows[idx];
                const newCfg = currentDir.matrixData?.newFormatRows?.[idx];
                const defaultNL = getDefaultCompetencyForTopic(String(row[1] || ''), String(row[2] || ''));
                return {
                    thongTinChung: {
                        stt: row[0],
                        chuong: row[1],
                        noiDung: row[2],
                        bai: row[3] || row[2],
                        soTiet: parseFloat(row[4]) || 0,
                        daThi: (parseFloat(row[14]) || 0) > 0,
                        soTietDaThi: parseFloat(row[14]) || 0
                    },
                    yeuCauCanDat: specRow ? specRow[4] : '',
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
                    ...(newCfg ? {
                        chiTiet4Phan: {
                            nhieuLuaChon: { B: newCfg.mc.B.count, H: newCfg.mc.H.count, VD: newCfg.mc.VD.count, NL: newCfg.mc.B.competency || defaultNL },
                            dungSai: {
                                B: useSA ? newCfg.tf.B.count : (newCfg.tf.B.count + newCfg.sa.B.count),
                                H: useSA ? newCfg.tf.H.count : (newCfg.tf.H.count + newCfg.sa.H.count),
                                VD: useSA ? newCfg.tf.VD.count : (newCfg.tf.VD.count + newCfg.sa.VD.count),
                                NL: newCfg.tf.B.competency || defaultNL
                            },
                            traLoiNgan: {
                                B: useSA ? newCfg.sa.B.count : 0,
                                H: useSA ? newCfg.sa.H.count : 0,
                                VD: useSA ? newCfg.sa.VD.count : 0,
                                NL: newCfg.sa.B.competency || defaultNL
                            },
                            tuLuan: { B: newCfg.essay.B.count, H: newCfg.essay.H.count, VD: newCfg.essay.VD.count, NL: newCfg.essay.VD.competency || defaultNL }
                        }
                    } : {}),
                    tiLeDiem: parseFloat(row[13]) || 0
                };
            })
        };

        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `MaTran_${currentDir.name.replace(/[^a-z0-9]/gi, '_')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    // --- Render Logic ---
    const currentDirectory = getCurrentDirectory() || fileSystem;
    const availableTopics = predefinedFoldersByGrade[currentPath.length > 0 ? `Lớp ${currentPath[0].match(/\d+/)?.[0]}` : ''] || [];
    
    // Logic for Quick Topic Select inside Exam Folder
    const isExamFolder = currentPath.length === 1 && !currentDirectory.matrixData;
    const currentGradeStr = isExamFolder ? (currentDirectory.name.match(/Lớp \d+/)?.[0]) : null;
    const gradeTopics = currentGradeStr ? predefinedFoldersByGrade[currentGradeStr] : null;

    return (
        <div className="container mx-auto p-4 sm:p-6 lg:p-8 max-w-7xl min-h-screen">
            <header className="flex flex-wrap justify-between items-center gap-4 mb-6">
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="text-indigo-600" />
                    Trình quản lý ma trận đề
                </h1>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={() => setShowJsonCurriculumModal(true)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-4 rounded-lg shadow-sm flex items-center gap-2 transition-all text-sm cursor-pointer"
                        title="Upload file JSON Yêu cầu cần đạt (chuẩn 3 mức NB/TH/VD) hoặc copy Prompt AI đa môn để tự động dựng Ma trận"
                    >
                        <FileJson size={18} />
                        Nạp JSON YCCĐ
                    </button>
                    {clipboard && (
                        <button onClick={handlePaste} className="bg-green-500 hover:bg-green-600 text-white font-semibold py-2 px-4 rounded-lg shadow-sm flex items-center gap-2 transition-all">
                            <Clipboard size={20} /> Dán
                        </button>
                    )}
                    {currentPath.length >= 1 && (
                        <>
                            <button
                                onClick={handlePurgeInvalidQuestionsInMatrix}
                                className="bg-amber-500 hover:bg-amber-600 text-white font-semibold py-2 px-4 rounded-lg shadow-sm flex items-center gap-2 transition-all text-sm"
                                title="Kiểm tra toàn bộ câu hỏi: Nếu bài học không có YCCĐ ở mức độ đó (ví dụ không có Nhận biết) hoặc YCCĐ đã xóa thì tự động xóa câu hỏi và thống kê lại"
                            >
                                <ShieldCheck size={18} />
                                Kiểm tra & Lọc câu sai YCCĐ
                            </button>
                            <button
                                onClick={handleSyncFromQuestionBank}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-lg shadow-sm flex items-center gap-2 transition-all text-sm"
                                title="Tự động nạp danh sách bài học và số câu hỏi từ Ngân hàng câu hỏi nội bộ vào Ma trận này"
                            >
                                <Database size={18} />
                                Đồng bộ từ Ngân hàng câu hỏi
                            </button>
                        </>
                    )}
                    {currentPath.length >= 2 && (
                         <label className="bg-sky-500 hover:bg-sky-600 text-white font-semibold py-2 px-4 rounded-lg shadow-sm cursor-pointer flex items-center gap-2 transition-all text-sm">
                             <Upload size={18} />
                             Tải file JSON lẻ
                             <input type="file" className="hidden" accept=".json" multiple onChange={handleFileUpload} />
                         </label>
                    )}
                </div>
            </header>

            <nav className="bg-white p-3 rounded-lg shadow-sm mb-6 flex items-center gap-2 text-sm">
                <button onClick={() => handleBreadcrumbClick(-1)} className="hover:text-indigo-600 font-medium">Thư mục gốc</button>
                {currentPath.map((segment, idx) => (
                    <React.Fragment key={idx}>
                        <ChevronRight size={16} className="text-slate-400" />
                        {idx === currentPath.length - 1 ? (
                            <span className="font-bold text-slate-800">{segment}</span>
                        ) : (
                            <button onClick={() => handleBreadcrumbClick(idx)} className="hover:text-indigo-600">{segment}</button>
                        )}
                    </React.Fragment>
                ))}
            </nav>

            {selectedItems.length > 0 && (
                <div className="flex flex-wrap justify-between items-center gap-4 bg-sky-100 p-3 rounded-lg shadow-sm mb-6 border border-sky-200">
                    <span className="font-semibold text-sky-800">{selectedItems.length} mục đã chọn</span>
                    <div className="flex items-center gap-3">
                        {selectedItems.length === 1 && (
                            <button onClick={() => { setModalInputValue(selectedItems[0]); setFolderModalMode('rename'); setShowFolderModal(true); }} className="flex items-center gap-2 bg-white text-slate-700 py-2 px-4 rounded-lg border hover:bg-slate-50">
                                <FileEdit size={16} /> Sửa tên
                            </button>
                        )}
                        <button onClick={handleCopy} className="flex items-center gap-2 bg-white text-slate-700 py-2 px-4 rounded-lg border hover:bg-slate-50">
                            <Copy size={16} /> Sao chép
                        </button>
                        <button onClick={() => setShowConfirmModal(true)} className="flex items-center gap-2 bg-red-500 text-white py-2 px-4 rounded-lg hover:bg-red-600">
                            <Trash2 size={16} /> Xóa
                        </button>
                    </div>
                </div>
            )}

            {!currentDirectory.matrixData ? (
                <>
                    {/* NEW: Quick Topic Selector for Exam Folders */}
                    {isExamFolder && gradeTopics && (
                        <div className="bg-white p-4 rounded-xl shadow-sm border border-indigo-100 mb-6">
                            <div className="flex items-center justify-between gap-2 mb-3">
                                <div className="flex items-center gap-2">
                                    <FolderPlus size={20} className="text-indigo-600"/>
                                    <h3 className="font-bold text-gray-800">Cấu trúc đề thi (Chọn chủ đề)</h3>
                                </div>
                                <button 
                                    onClick={handleBulkApply} 
                                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center gap-2 text-sm font-semibold shadow-md transition-all"
                                >
                                    <Save size={16}/> Tạo / Cập nhật cấu trúc
                                </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {gradeTopics.map((group, idx) => {
                                    const isChecked = tempSelectedGroups.includes(group.group);
                                    
                                    return (
                                        <div 
                                            key={idx} 
                                            className={`
                                                flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all
                                                ${isChecked 
                                                    ? 'bg-indigo-50 border-indigo-200 text-indigo-800 ring-1 ring-indigo-200' 
                                                    : 'bg-gray-50 border-gray-200 text-gray-600 hover:border-indigo-300 hover:bg-white'}
                                            `}
                                            onClick={() => toggleTempGroup(group.group)}
                                        >
                                            <div className="mt-0.5">
                                                {isChecked ? <CheckSquare size={18} className="text-indigo-600" /> : <Square size={18} className="text-gray-400" />}
                                            </div>
                                            <div>
                                                <div className="font-medium text-sm">{group.group}</div>
                                                <div className="text-xs opacity-70 mt-1">{group.items.length} bài học</div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    <FileExplorer 
                        currentPath={currentPath}
                        currentDir={currentDirectory}
                        selectedItems={selectedItems}
                        onSelectItem={(name) => setSelectedItems(prev => prev.includes(name) ? prev.filter(i => i !== name) : [...prev, name])}
                        onNavigate={handleNavigate}
                        onCreateClick={() => { setFolderModalMode('create'); setShowFolderModal(true); }}
                        onDragStart={(e, item) => setDraggedItem({ name: item.name, type: item.type, sourcePath: currentPath })}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e, targetItem) => {
                            e.preventDefault();
                            if (draggedItem && draggedItem.name !== targetItem.name) {
                                const root = JSON.parse(JSON.stringify(fileSystem));
                                const sourceDir = findDirectory(draggedItem.sourcePath, root);
                                const destDir = findDirectory([...currentPath, targetItem.name], root);
                                if (sourceDir && destDir && sourceDir.children && destDir.children) {
                                    const itemIdx = sourceDir.children.findIndex((c: any) => c.name === draggedItem.name);
                                    if (itemIdx > -1) {
                                        const [moved] = sourceDir.children.splice(itemIdx, 1);
                                        if (!destDir.children.some((c: any) => c.name === moved.name)) {
                                            destDir.children.push(moved);
                                            setFileSystem(root);
                                            showToast(`Đã chuyển ${moved.name} vào ${targetItem.name}`);
                                        } else {
                                            showToast('Tên trùng lặp ở thư mục đích', 'error');
                                        }
                                    }
                                }
                                setDraggedItem(null);
                            }
                        }}
                        onDragEnd={() => setDraggedItem(null)}
                        draggedItemInfo={draggedItem}
                    />
                </>
            ) : (
                <div className="space-y-6">
                    <div className="mb-6">
                         <h3 className="text-lg font-bold mb-4 text-slate-800">Thư mục chủ đề</h3>
                         <FileExplorer 
                            currentPath={currentPath}
                            currentDir={currentDirectory}
                            selectedItems={selectedItems}
                            onSelectItem={(name) => setSelectedItems(prev => prev.includes(name) ? prev.filter(i => i !== name) : [...prev, name])}
                            onNavigate={handleNavigate}
                            onCreateClick={() => { setFolderModalMode('create'); setShowFolderModal(true); }}
                            onDragStart={() => {}} onDragOver={() => {}} onDrop={() => {}} onDragEnd={() => {}} draggedItemInfo={null}
                        />
                     </div>

                     <div className="flex flex-wrap justify-between items-center bg-white px-5 py-3.5 rounded-2xl border border-slate-200/80 gap-3">
                        <h2 className="text-base font-bold text-slate-900">Chi tiết Ma trận</h2>
                        <div className="flex flex-wrap gap-2 items-center">
                             <div className={`flex items-center gap-2 min-w-0 w-full sm:w-auto bg-slate-50 border ${isSmartRatioApplied ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200'} px-2.5 py-1.5 rounded-lg transition-colors`}>
                                <div className="flex items-center gap-1.5 text-slate-600 font-medium border-r border-slate-200 pr-2 shrink-0">
                                    {isSmartRatioApplied ? <Sparkles size={14} className="text-indigo-600" /> : <PieChart size={14} className="text-slate-400" />}
                                    <span className="text-xs">Tỷ lệ:</span>
                                </div>
                                <select 
                                    className="border-none bg-transparent text-xs font-semibold text-slate-800 focus:ring-0 cursor-pointer outline-none min-w-0 flex-1"
                                    value={ratioOption}
                                    onChange={(e) => setRatioOption(e.target.value as any)}
                                >
                                    <option value="40-30-30">40% NB - 30% TH - 30% VD</option>
                                    <option value="30-40-30">30% NB - 40% TH - 30% VD</option>
                                    <option value="40-30-20-10">40% NB - 30% TH - 20% VD - 10% VDC</option>
                                </select>
                             </div>
                             <button onClick={handleDistribute} className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2 px-3.5 rounded-lg transition-colors cursor-pointer">
                                <Share2 size={15} /> Phân bổ
                             </button>
                             <div className="h-6 w-[1px] bg-slate-200 mx-0.5 hidden sm:block"></div>
                             <button onClick={handleExportJSON} className="flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold py-2 px-3 rounded-lg transition-colors cursor-pointer">
                                <FileJson size={15} className="text-slate-500" /> Xuất JSON
                             </button>
                             <button onClick={handlePrint} className="flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold py-2 px-3 rounded-lg transition-colors cursor-pointer">
                                <Printer size={15} className="text-slate-500" /> Tải Word (.doc)
                             </button>
                             <button
                                onClick={async () => {
                                    if (currentDirectory?.matrixData) {
                                        await downloadMatrixAndSpecDocx(currentDirectory.matrixData, currentDirectory.name);
                                        showToast('Đã xuất tệp Ma trận & Bản đặc tả (.docx) chuẩn A4 Ngang!', 'success');
                                    }
                                }}
                                className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-2 px-3.5 rounded-lg transition-colors cursor-pointer"
                                title="Xuất file Word .docx gốc khổ A4 Ngang chuẩn Công văn 7991"
                             >
                                <FileText size={15} /> Xuất .docx (CV 7991)
                             </button>
                             <button 
                                onClick={() => handleOpenReviewGuide(currentDirectory)} 
                                className="flex items-center gap-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold py-2 px-3 rounded-lg transition-colors cursor-pointer"
                                title="Xuất Hướng dẫn ôn tập theo Ma trận này"
                             >
                                <BookOpen size={15} /> Ôn tập
                             </button>
                        </div>
                     </div>

                     <div className="bg-white p-6 rounded-xl shadow-md">
                         <MatrixView 
                            data={currentDirectory.matrixData} 
                            examName={currentDirectory.name} // PASS THE EXAM NAME HERE
                            onUpdateMatrix={(newData) => {
                                const root = JSON.parse(JSON.stringify(fileSystem));
                                const cur = findDirectory(currentPath, root);
                                if (cur) { cur.matrixData = newData; setFileSystem(root); }
                            }}
                            onDeleteRow={(idx) => {
                                const root = JSON.parse(JSON.stringify(fileSystem));
                                const cur = findDirectory(currentPath, root);
                                if (cur && cur.matrixData) {
                                    const row = cur.matrixData.matrix.rows[idx];
                                    const subTopic = row[2];
                                    const lesson = row[3];
                                    const subFolder = cur.children?.find((c: any) => c.name === subTopic);
                                    if(subFolder && subFolder.children && lesson) {
                                         const fileIdx = subFolder.children.findIndex((f: any) => 
                                            (f.content?.thongTinChung?.bai === lesson) || (f.name.replace('.json','') === lesson)
                                         );
                                         if (fileIdx > -1) subFolder.children.splice(fileIdx, 1);
                                    }
                                    regenerateMatrix(cur);
                                    setFileSystem(root);
                                }
                            }}
                            onEditPercentage={() => {}}
                         />
                     </div>
                </div>
            )}

            {showFolderModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-sm">
                        <h3 className="text-lg font-bold mb-4">
                            {folderModalMode === 'create' ? (currentPath.length === 0 ? 'Tạo loại đề mới' : 'Tạo mục mới') : 'Đổi tên'}
                        </h3>
                        {folderModalMode === 'create' && currentPath.length === 0 ? (
                            <div className="space-y-3">
                                <select className="w-full border p-2 rounded" value={gradeSelectValue} onChange={e => setGradeSelectValue(e.target.value)}>
                                    <option value="">-- Chọn khối --</option>
                                    <option value="Lớp 6">Lớp 6</option>
                                    <option value="Lớp 7">Lớp 7</option>
                                    <option value="Lớp 8">Lớp 8</option>
                                    <option value="Lớp 9">Lớp 9</option>
                                </select>
                                
                                <select 
                                    className="w-full border p-2 rounded"
                                    value={gradeDescType}
                                    onChange={(e) => setGradeDescType(e.target.value)}
                                >
                                    <option value="Giữa kì I">Giữa kì I</option>
                                    <option value="Cuối kì I">Cuối kì I</option>
                                    <option value="Giữa kì II">Giữa kì II</option>
                                    <option value="Cuối kì II">Cuối kì II</option>
                                    <option value="Ôn tập">Ôn tập</option>
                                    <option value="Khác">Khác...</option>
                                </select>

                                {gradeDescType === 'Khác' && (
                                    <input 
                                        type="text" 
                                        className="w-full border p-2 rounded" 
                                        placeholder="Nhập tên kỳ thi" 
                                        value={gradeDescValue} 
                                        onChange={e => setGradeDescValue(e.target.value)}
                                        autoFocus
                                    />
                                )}

                                <div className="pt-1">
                                    <label className="block text-xs font-bold text-slate-600 mb-1">Cấu trúc Ma trận &amp; Bảng đặc tả:</label>
                                    <select
                                        className="w-full border p-2 rounded text-sm font-medium bg-indigo-50/50 border-indigo-200 text-indigo-950"
                                        value={newFolderFormat}
                                        onChange={(e) => setNewFolderFormat(e.target.value as 'classic' | 'new_4part')}
                                    >
                                        <option value="new_4part">Mẫu mới (Nhiều lựa chọn, Đúng–Sai, Trả lời ngắn, Tự luận + Năng lực NLa–NLe)</option>
                                        <option value="classic">Mẫu chuẩn (TNKQ &amp; Tự luận truyền thống)</option>
                                    </select>
                                </div>
                            </div>
                        ) : folderModalMode === 'create' && currentPath.length === 1 ? (
                             <select className="w-full border p-2 rounded" value={selectedTopicValue} onChange={e => setSelectedTopicValue(e.target.value)}>
                                <option value="">-- Chọn chủ đề --</option>
                                {availableTopics.map((grp: any, idx: number) => (
                                    <optgroup key={idx} label={grp.group}>
                                        {grp.items.map((it: string) => <option key={it} value={it}>{it}</option>)}
                                    </optgroup>
                                ))}
                             </select>
                        ) : (
                            <input 
                                type="text" 
                                className="w-full border p-2 rounded" 
                                placeholder="Nhập tên" 
                                value={modalInputValue} 
                                onChange={e => setModalInputValue(e.target.value)}
                                autoFocus
                            />
                        )}
                        <div className="flex justify-end gap-3 mt-5">
                            <button onClick={() => setShowFolderModal(false)} className="bg-slate-200 hover:bg-slate-300 px-4 py-2 rounded">Hủy</button>
                            <button onClick={handleCreateFolder} className="bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 rounded">
                                {folderModalMode === 'create' ? 'Tạo' : 'Lưu'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showConfirmModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-sm">
                        <h3 className="text-lg font-bold mb-2">Xác nhận xóa</h3>
                        <p className="text-slate-600 mb-6">Bạn có chắc chắn muốn xóa {selectedItems.length} mục đã chọn?</p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setShowConfirmModal(false)} className="bg-slate-200 hover:bg-slate-300 px-4 py-2 rounded">Hủy</button>
                            <button onClick={handleDelete} className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded">Xóa</button>
                        </div>
                    </div>
                </div>
            )}

            <div className={`fixed bottom-5 right-5 px-5 py-2 rounded-lg shadow-lg text-white transition-all duration-300 z-50 ${toast.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'} ${toast.type === 'error' ? 'bg-red-500' : 'bg-green-500'}`}>
                {toast.message}
            </div>

            {/* CURRICULUM JSON IMPORT & MULTI-SUBJECT AI PROMPT MODAL */}
            <CurriculumJsonImportModal
                open={showJsonCurriculumModal}
                onClose={() => setShowJsonCurriculumModal(false)}
                onCreateMatrixFromBook={handleCreateMatrixFromCurriculumJson}
            />

            {/* REVIEW GUIDE MODAL (HƯỚNG DẪN ÔN TẬP 6-7-8-9) */}
            <ReviewGuideModal
                isOpen={isReviewGuideOpen}
                onClose={() => setIsReviewGuideOpen(false)}
                initialGrade={reviewGuideGrade}
                initialPeriod={reviewGuidePeriod}
                matrixName={reviewGuideMatrixName}
                matrixData={currentDirectory?.matrixData}
            />
        </div>
    );
};

export default MatrixBuilder;