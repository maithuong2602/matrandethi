import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  ScanLine,
  Plus,
  Save,
  Trash2,
  Upload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Send,
  RotateCcw,
  FileSpreadsheet,
  SlidersHorizontal,
  ClipboardPaste,
  Eye,
  Lock,
  Sparkles,
  FileText,
  Printer,
  Shuffle,
  Users,
  Download,
  ShieldCheck,
  Archive,
} from "lucide-react";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import {
  DEFAULT_OMR_CALIBRATION,
  DEFAULT_SCORING_CONFIG,
  createEmptyPaper,
  extractLast8Digits,
  gradeOmrSheet,
  parseExamCodeConvention,
  scanOmrV32Canvas,
  type OmrAuditLogEntry,
  type OmrCalibration,
  type OmrClassDistribution,
  type OmrExam,
  type OmrGradedSheet,
  type OmrPaperConfig,
  type OmrTemplateType,
  type Part1Choice,
  type Part2Choice,
} from "../services/omr/omrV32";
import {
  buildEduTeamOmrPage1Svg,
  openPrintOmrSheetWindow,
} from "../services/omr/omrSheetGenerator";
import {
  assignExamCodesByClassGroups,
  generateShuffledPaperBatch,
  openPrintableShuffledPapersWindow,
  openPrintableStudentExamSlipsWindow,
  type ClassGroupInput,
  type ClassGroupStudentInput,
} from "../services/omr/omrPaperShuffler";
import { exportClassOmrPdfsAsZip } from "../services/omr/omrPdfZipExporter";
import { parseOmrExamFromText, type ParsedExamResult } from "../services/omr/omrExamParser";
import { parseOmrExamFromSpreadsheet } from "../services/omr/omrTemplateAndPromptService";
import { buildOmrAuditZipBlob } from "../services/omr/omrComplianceBrowser";
import OmrUploadHubModal from "../components/omr/OmrUploadHubModal";
import {
  readOmrEvidenceBytes,
  readOmrEvidenceDataUrl,
  saveOmrEvidencePair,
} from "../services/omr/omrEvidenceService";
import {
  deleteOmrExam,
  listOmrExams,
  listOmrRosters,
  lockOmrExam,
  saveOmrExam,
  saveOmrRoster,
  type OmrRoster,
  type OmrRosterStudent,
} from "../services/omr/omrStorageService";
import OmrLockConfirmModal from "../components/omr/OmrLockConfirmModal";

interface RosterStudent {
  name: string;
  studentCode: string;
  systemId: string;
  sbd8: string;
  className: string;
}

export default function OmrGradingPage() {
  const location = useLocation();
  const rosterFileInputRef = useRef<HTMLInputElement>(null);
  const [exams, setExams] = useState<OmrExam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [activeExam, setActiveExam] = useState<OmrExam | null>(null);
  const [activeTab, setActiveTab] = useState<"CONFIG" | "DISTRIBUTE" | "SCAN" | "RESULTS">("CONFIG");
  const [activePaperCode, setActivePaperCode] = useState<string>("101");
  const [newPaperCodeInput, setNewPaperCodeInput] = useState<string>("");

  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [classesList, setClassesList] = useState<
    Array<{ id: string; name: string; students: ClassGroupStudentInput[] }>
  >([]);
  const [classGroups, setClassGroups] = useState<ClassGroupInput[]>([]);
  const [distClassId, setDistClassId] = useState<string>("");
  const [distPaperCodes, setDistPaperCodes] = useState<string[]>([]);
  const [distWarnings, setDistWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<string>("");
  const [scanTemplate, setScanTemplate] = useState<OmrTemplateType>("EDUTEAM_V1");
  const [pdfPageMode, setPdfPageMode] = useState<"FIRST_ONLY" | "EVERY_4" | "EVERY_1">("EVERY_1");
  const [calibration, setCalibration] = useState<OmrCalibration>(DEFAULT_OMR_CALIBRATION);

  // Modal Xuất / In Phiếu OMR EduTeam v1.0 cân đối
  const [showPrintSheetModal, setShowPrintSheetModal] = useState<boolean>(false);
  const [printPages, setPrintPages] = useState<1 | 2>(2);
  const [printPrefill, setPrintPrefill] = useState<boolean>(true);

  // Giữ ảnh canvas gốc & ảnh preview chấm trong RAM trình duyệt + tải từ kho đối chứng VPS khi F5
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [origPreviewMap, setOrigPreviewMap] = useState<Record<string, string>>({});
  const [evidenceViewMode, setEvidenceViewMode] = useState<"graded" | "orig">("graded");
  const sourceCanvasMapRef = useRef<Record<string, HTMLCanvasElement>>({});
  const [selectedSheetId, setSelectedSheetId] = useState<string>("");

  // Lọc bảng điểm & Nhật ký sửa tay / Chốt khóa hậu kiểm (TT 89/2026 & CV 8709)
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [filterExamCode, setFilterExamCode] = useState<string>("ALL");
  const [filterRelease, setFilterRelease] = useState<"ALL" | "RELEASED" | "DRAFT" | "EDITED">("ALL");
  const [manualEditReason, setManualEditReason] = useState<string>("Học sinh tô mờ / tẩy không sạch");
  const [showLockConfirmModal, setShowLockConfirmModal] = useState<boolean>(false);
  const [lockingExam, setLockingExam] = useState<boolean>(false);
  const [exportingArchive, setExportingArchive] = useState<boolean>(false);

  // Modal dán nhanh nội dung câu hỏi & Modal Upload Đề (Excel/CSV mẫu + Prompt AI đa năng)
  const [showPasteQuestionsModal, setShowPasteQuestionsModal] = useState<boolean>(false);
  const [showUploadHubModal, setShowUploadHubModal] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>("");
  const [statusBanner, setStatusBanner] = useState<string>("");
  const [parsingExam, setParsingExam] = useState<boolean>(false);
  const [exportingPdfZip, setExportingPdfZip] = useState<boolean>(false);
  const [exportPdfProgress, setExportPdfProgress] = useState<string>("");

  // Modal Xáo đề thành nhiều mã đề từ cùng 1 đề gốc
  const [showShuffleModal, setShowShuffleModal] = useState<boolean>(false);
  const [shuffleCount, setShuffleCount] = useState<number>(3);
  const [shuffleStartCode, setShuffleStartCode] = useState<string>("");
  const [shuffleBaseName, setShuffleBaseName] = useState<string>("");
  const [shuffleP1Order, setShuffleP1Order] = useState<boolean>(true);
  const [shuffleP1Options, setShuffleP1Options] = useState<boolean>(true);
  const [shuffleP2Order, setShuffleP2Order] = useState<boolean>(true);
  const [shuffleP2SubItems, setShuffleP2SubItems] = useState<boolean>(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const examFileInputRef = useRef<HTMLInputElement>(null);

  const hydrateRostersState = (rosters: OmrRoster[]) => {
    const flat: RosterStudent[] = [];
    const normalizedClasses: Array<{
      id: string;
      name: string;
      students: ClassGroupStudentInput[];
    }> = [];
    const builtGroups: ClassGroupInput[] = [];

    rosters.forEach((r) => {
      const cId = r.id;
      const cName = r.className || "Chưa rõ lớp";
      const clsStudents: ClassGroupStudentInput[] = [];
      const groupMembersMap = new Map<string, Array<{ studentId?: string; systemId?: string; name?: string }>>();

      (r.students || []).forEach((st) => {
        const sysId = String(st.systemId || st.studentCode || "").trim();
        const stCode = String(st.studentCode || st.systemId || "").trim();
        const sbd8 = st.sbd8 || extractLast8Digits(sysId || stCode);
        flat.push({
          name: st.name || "Học sinh",
          studentCode: stCode,
          systemId: sysId,
          sbd8,
          className: cName,
        });
        clsStudents.push({
          studentId: stCode || sysId,
          systemId: sysId,
          sbd8,
          name: st.name || "Học sinh",
          className: cName,
        });
        const gName = (st.groupName || "").trim();
        if (gName) {
          if (!groupMembersMap.has(gName)) groupMembersMap.set(gName, []);
          groupMembersMap.get(gName)!.push({
            studentId: stCode || sysId,
            systemId: sysId,
            name: st.name || "Học sinh",
          });
        }
      });

      normalizedClasses.push({ id: cId, name: cName, students: clsStudents });
      let gIdx = 0;
      groupMembersMap.forEach((members, gName) => {
        gIdx++;
        builtGroups.push({
          id: `${cId}_g_${gIdx}`,
          name: gName,
          classId: cId,
          className: cName,
          members,
        });
      });
    });

    setRoster(flat);
    setClassesList(normalizedClasses);
    setClassGroups(builtGroups);
    if (normalizedClasses.length > 0 && !distClassId) {
      setDistClassId(normalizedClasses[0].id);
    }
  };

  // Nhập danh sách lớp từ file Excel (.xlsx / .xls / .csv)
  const handleImportRosterExcel = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });
      if (rows.length === 0) {
        alert("Tệp Excel không có dữ liệu học sinh.");
        return;
      }

      const defaultClassName = file.name.replace(/\.(xlsx|xls|csv)$/i, "").replace(/[_-]+/g, " ").trim() || "Lớp mới";
      const byClass = new Map<string, OmrRosterStudent[]>();

      rows.forEach((row, idx) => {
        const keys = Object.keys(row);
        const pick = (patterns: RegExp[]): string => {
          const foundKey = keys.find((k) => patterns.some((re) => re.test(k.toLowerCase())));
          return foundKey ? String(row[foundKey] ?? "").trim() : "";
        };
        const name = pick([/họ.*tên/, /ho.*ten/, /^tên$/, /^name$/, /học sinh/]);
        if (!name) return;
        const clsName = pick([/^lớp$/, /^lop$/, /class/]) || defaultClassName;
        const sysId = pick([/định danh/, /dinh danh/, /system/, /mã hs/, /ma hs/, /mã định danh/]);
        const sbdRaw = pick([/sbd/, /số báo danh/, /so bao danh/]) || sysId || String(idx + 1).padStart(8, "0");
        const sbd8 = extractLast8Digits(sbdRaw);
        const groupName = pick([/nhóm/, /nhom/, /tổ/, /^to$/, /group/]);

        if (!byClass.has(clsName)) byClass.set(clsName, []);
        byClass.get(clsName)!.push({
          systemId: sysId || sbd8,
          studentCode: sysId || sbd8,
          sbd8,
          name,
          groupName: groupName || undefined,
        });
      });

      if (byClass.size === 0) {
        alert("Không nhận diện được cột 'Họ và tên' trong tệp Excel. Hãy đảm bảo dòng tiêu đề có cột Họ và tên, Lớp, SBD/Mã định danh, Nhóm.");
        return;
      }

      let savedCount = 0;
      let lastClassId = "";
      for (const [clsName, students] of byClass.entries()) {
        const id = `roster_${clsName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        await saveOmrRoster({ id, className: clsName, classCode: clsName, students });
        savedCount += students.length;
        lastClassId = id;
      }

      const allRosters = await listOmrRosters();
      hydrateRostersState(allRosters);
      if (lastClassId) setDistClassId(lastClassId);
      showToast(`✅ Đã nhập ${savedCount} học sinh (${byClass.size} lớp) từ Excel và lưu thành công!`);
    } catch (e: any) {
      alert("Lỗi đọc tệp Excel danh sách lớp: " + (e?.message || "Không rõ"));
    } finally {
      if (rosterFileInputRef.current) rosterFileInputRef.current.value = "";
    }
  };

  // Tải danh sách kỳ thi OMR & danh sách lớp (từ Supabase / LocalStorage) + hỗ trợ nạp 1 chạm từ ExamGenerator
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const [list, rosters] = await Promise.all([listOmrExams(), listOmrRosters()]);

        if (!mounted) return;
        hydrateRostersState(rosters);

        const navState = (location.state || {}) as {
          importPaper?: OmrPaperConfig;
          importTitle?: string;
          importSubject?: string;
        };

        if (navState.importPaper) {
          const now = Date.now();
          const importedPaper = navState.importPaper;
          const fresh: OmrExam = {
            id: `omr_${now}_${Math.random().toString(36).slice(2, 6)}`,
            teacherId: "",
            title: navState.importTitle || `Đợt chấm OMR (${new Date().toLocaleDateString("vi-VN")})`,
            subject: navState.importSubject || "Tin học",
            examDate: new Date().toISOString().slice(0, 10),
            templateVersion: "v32.0",
            scoring: { ...DEFAULT_SCORING_CONFIG },
            papers: [importedPaper],
            sheets: [],
            createdAt: now,
            updatedAt: now,
          };
          const saved = await saveOmrExam(fresh);
          if (!mounted) return;
          setExams([saved, ...list.filter((e) => e.id !== saved.id)]);
          setSelectedExamId(saved.id);
          setActiveExam(saved);
          setActivePaperCode(importedPaper.examCode);
          setDistPaperCodes([]);
          setActiveTab("CONFIG");
          showToast(`✨ Đã nạp đề gốc ${importedPaper.examCode} trực tiếp từ ExamGenerator sang Chấm OMR!`);
          // Xóa state để F5 không tạo trùng
          window.history.replaceState({}, document.title);
          return;
        }

        setExams(list);
        if (list.length > 0) {
          let savedLastId = "";
          try {
            savedLastId = localStorage.getItem("exammaster_omr_last_exam_id") || "";
          } catch {}
          const chosen = list.find((e) => e.id === savedLastId) || list[0];
          setSelectedExamId(chosen.id);
          setActiveExam(chosen);
          setActivePaperCode(chosen.papers?.[0]?.examCode || "0901");
          const c3 = (chosen.papers || []).filter((p) => p.examCode.length === 3).map((p) => p.examCode);
          setDistPaperCodes(c3.length > 0 ? c3 : (chosen.papers || []).map((p) => p.examCode));
        }
      } catch (e) {
        console.error("Load OMR init error:", e);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const rosterBySbd = useMemo(() => {
    const map = new Map<string, RosterStudent>();
    roster.forEach((st) => {
      if (st.sbd8 && st.sbd8 !== "00000000") {
        map.set(st.sbd8, st);
      }
    });
    return map;
  }, [roster]);

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner((prev) => (prev === msg ? "" : prev)), 4500);
  };

  const handleCreateNewExam = async () => {
    const now = Date.now();
    const fresh: OmrExam = {
      id: `omr_${now}_${Math.random().toString(36).slice(2, 6)}`,
      teacherId: "",
      title: `Kiểm tra định kỳ (${new Date().toLocaleDateString("vi-VN")})`,
      subject: "Tin học",
      examDate: new Date().toISOString().slice(0, 10),
      templateVersion: "v32.0",
      scoring: { ...DEFAULT_SCORING_CONFIG },
      papers: [createEmptyPaper("0901"), createEmptyPaper("0902")],
      sheets: [],
      createdAt: now,
      updatedAt: now,
    };
    setActiveExam(fresh);
    setSelectedExamId(fresh.id);
    setActivePaperCode("0901");
    setDistPaperCodes([]);
    setDistWarnings([]);
    setActiveTab("CONFIG");
    await handleSaveExam(fresh, true);
    showToast("✨ Đã khởi tạo và tự động lưu kỳ thi mới vào CSDL vĩnh viễn!");
  };

  const handleSaveExam = async (examOverride?: OmrExam, silent = false) => {
    const target = examOverride || activeExam;
    if (!target) return;
    try {
      setSaving(true);
      const saved = await saveOmrExam(target);
      setActiveExam(saved);
      setSelectedExamId(saved.id);
      try {
        localStorage.setItem("exammaster_omr_last_exam_id", saved.id);
      } catch {}
      setExams((prev) => {
        const idx = prev.findIndex((e) => e.id === saved.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      if (!silent) showToast("✅ Đã lưu kỳ thi và kết quả chấm OMR thành công!");
    } catch (e: any) {
      if (!silent) alert("Lỗi khi lưu: " + (e?.message || "Không rõ"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async () => {
    if (!activeExam) return;
    if (activeExam.isLocked) {
      alert("Đợt chấm đã Chốt & Khóa (Chỉ đọc), không thể xóa.");
      return;
    }
    if (!confirm(`Cô có chắc muốn xóa kỳ thi "${activeExam.title}" không?`)) return;
    try {
      await deleteOmrExam(activeExam.id);
      const nextList = exams.filter((e) => e.id !== activeExam.id);
      setExams(nextList);
      setActiveExam(nextList[0] || null);
      setSelectedExamId(nextList[0]?.id || "");
      showToast("🗑️ Đã xóa kỳ thi OMR.");
    } catch (e: any) {
      alert(e?.message || "Không thể xóa kỳ thi OMR.");
    }
  };

  // Cập nhật paper hiện hành
  const currentPaper: OmrPaperConfig | null = useMemo(() => {
    if (!activeExam) return null;
    return activeExam.papers.find((p) => p.examCode === activePaperCode) || activeExam.papers[0] || null;
  }, [activeExam, activePaperCode]);

  const updateCurrentPaper = (updater: (paper: OmrPaperConfig) => OmrPaperConfig) => {
    if (!activeExam || !currentPaper) return;
    const nextPapers = activeExam.papers.map((p) =>
      p.examCode === currentPaper.examCode ? updater(p) : p
    );
    setActiveExam({ ...activeExam, papers: nextPapers });
  };

  const handleAddPaperCode = () => {
    if (!activeExam) return;
    const digits = newPaperCodeInput.replace(/\D/g, "").slice(0, 4);
    if (digits.length !== 3 && digits.length !== 4) {
      alert("Vui lòng nhập Đề gốc 4 chữ số theo Khối & Đề (VD: 0901 = K9 Đề A, 0702 = K7 Đề B) hoặc Mã đề 3 chữ số (VD: 101).");
      return;
    }
    if (activeExam.papers.some((p) => p.examCode === digits)) {
      setActivePaperCode(digits);
      setNewPaperCodeInput("");
      return;
    }
    const newPaper = createEmptyPaper(digits);
    setActiveExam({ ...activeExam, papers: [...activeExam.papers, newPaper] });
    setActivePaperCode(digits);
    setNewPaperCodeInput("");
    showToast(`➕ Đã thêm Mã đề ${digits} (${newPaper.label})`);
  };

  const handleRemovePaperCode = (code: string) => {
    if (!activeExam || activeExam.papers.length <= 1) {
      alert("Kỳ thi cần có ít nhất 1 mã đề.");
      return;
    }
    if (!confirm(`Xóa Mã đề ${code}?`)) return;
    const next = activeExam.papers.filter((p) => p.examCode !== code);
    setActiveExam({ ...activeExam, papers: next });
    setActivePaperCode(next[0].examCode);
  };

  const applyParsedExamToActive = async (parsed: ParsedExamResult) => {
    if (!activeExam) return;
    const incomingPaper: OmrPaperConfig = parsed.paper;
    const existingIdx = activeExam.papers.findIndex((p) => p.examCode === incomingPaper.examCode);
    const nextPapers =
      existingIdx >= 0
        ? activeExam.papers.map((p, idx) => (idx === existingIdx ? incomingPaper : p))
        : [...activeExam.papers, incomingPaper];

    const shouldReplaceTitle =
      !activeExam.title || activeExam.title.startsWith("Kiểm tra định kỳ (");

    const nextExam: OmrExam = {
      ...activeExam,
      title: shouldReplaceTitle && parsed.title ? parsed.title : activeExam.title,
      subject: parsed.subject || activeExam.subject,
      papers: nextPapers,
    };
    setActiveExam(nextExam);
    setActivePaperCode(incomingPaper.examCode);
    await handleSaveExam(nextExam, true);

    const st = parsed.stats;
    const p3Note =
      st.part3ShortAnswerFound && st.part3ShortAnswerFound > 0
        ? ` • Điền khuyết: ${st.part3ShortAnswerFound} câu (${st.part3ShortAnswerAnswersFound || 0} đáp án)`
        : "";
    showToast(
      `📄 Đã nạp & lưu đề ${incomingPaper.examCode} (${incomingPaper.label}): P1 ${st.part1QuestionsFound || 0}/12 (${st.part1AnswersFound || 0} ĐA) • P2 ${st.part2QuestionsFound || 0}/4 (${st.part2AnswersFound || 0} ý)${p3Note}!`
    );
  };

  // Upload file Đề thật (.xlsx / .xls / .csv / .docx / .txt) -> Bóc tách trực tiếp trên trình duyệt
  const handleUploadExamFile = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeExam) return;
    const file = files[0];
    try {
      setParsingExam(true);
      const lowerName = file.name.toLowerCase();
      let parsed: ParsedExamResult;

      if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls") || lowerName.endsWith(".csv")) {
        const arrayBuffer = await file.arrayBuffer();
        parsed = parseOmrExamFromSpreadsheet(arrayBuffer, file.name, currentPaper?.examCode || "0901");
      } else if (lowerName.endsWith(".docx")) {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        const rawText = result.value || "";
        if (!rawText.trim()) {
          alert("Không đọc được nội dung văn bản từ tệp Word.");
          return;
        }
        parsed = parseOmrExamFromText(rawText, currentPaper?.examCode || "0901");
      } else if (lowerName.endsWith(".txt") || file.type.startsWith("text/")) {
        const rawText = await file.text();
        if (!rawText.trim()) {
          alert("Tệp văn bản đang trống.");
          return;
        }
        parsed = parseOmrExamFromText(rawText, currentPaper?.examCode || "0901");
      } else {
        alert("Vui lòng chọn tệp định dạng .xlsx, .xls, .csv, .docx hoặc .txt.");
        return;
      }

      await applyParsedExamToActive(parsed);
    } catch (err: any) {
      alert("Lỗi khi tải lên file đề thi: " + (err?.message || "Không rõ"));
    } finally {
      setParsingExam(false);
      if (examFileInputRef.current) examFileInputRef.current.value = "";
    }
  };

  // Dán nhanh nội dung câu hỏi (tự tách Câu 1..12 & Câu 13..16 + a/b/c/d)
  const handleApplyPastedQuestions = () => {
    if (!currentPaper || !pasteText.trim()) return;
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const nextP1 = currentPaper.part1.map((q) => ({ ...q }));
    const nextP2 = currentPaper.part2.map((q) => ({
      ...q,
      items: q.items.map((it) => ({ ...it })),
    }));

    let curP2Idx = -1;
    lines.forEach((line) => {
      const mQ = line.match(/^Câu\s*(\d+)\s*[:.\-)]?\s*(.+)$/i);
      if (mQ) {
        const num = parseInt(mQ[1], 10);
        const text = mQ[2].trim();
        if (num >= 1 && num <= 12) {
          nextP1[num - 1].prompt = text;
          curP2Idx = -1;
        } else if (num >= 13 && num <= 16) {
          curP2Idx = num - 13;
          nextP2[curP2Idx].prompt = text;
        }
        return;
      }
      const mSub = line.match(/^([abcd])\s*[).:\-]\s*(.+)$/i);
      if (mSub && curP2Idx >= 0) {
        const key = mSub[1].toLowerCase() as "a" | "b" | "c" | "d";
        const item = nextP2[curP2Idx].items.find((it) => it.key === key);
        if (item) item.prompt = mSub[2].trim();
      }
    });

    updateCurrentPaper((p) => ({ ...p, part1: nextP1, part2: nextP2 }));
    setShowPasteQuestionsModal(false);
    setPasteText("");
    showToast("📋 Đã tách và điền nhanh nội dung câu hỏi vào Mã đề " + currentPaper.examCode);
  };

  // Hàm chấm 1 canvas phiếu v32.0 -> OmrGradedSheet
  const buildSheetFromCanvas = (
    canvas: HTMLCanvasElement,
    fileName: string,
    pageNumber: number | undefined,
    existingId?: string,
    cal: OmrCalibration = calibration
  ): { sheet: OmrGradedSheet; preview: string } => {
    // Quét lần 1 để đọc SBD, Mã đề
    const initialScan = scanOmrV32Canvas(canvas, null, cal, scanTemplate);
    const paperMatch =
      activeExam?.papers.find((p) => p.examCode === initialScan.examCode) || null;
    // Nếu tìm thấy đúng Mã đề, quét lại với đáp án chuẩn để vẽ vòng Xanh/Đỏ chuẩn xác
    const scan = paperMatch ? scanOmrV32Canvas(canvas, paperMatch, cal, scanTemplate) : initialScan;

    const sbdPadded = scan.sbd ? scan.sbd.padStart(8, "0") : "";
    const matchedStudent = sbdPadded ? rosterBySbd.get(sbdPadded) : undefined;
    const parsedCode = parseExamCodeConvention(scan.examCode);
    const warnings = [...scan.warnings];
    if (!matchedStudent) {
      warnings.push(
        scan.sbd
          ? `Chưa khớp SBD "${scan.sbd}" với 8 số cuối mã định danh HS trong lớp.`
          : "Chưa đọc được Số báo danh."
      );
    }
    if (!paperMatch) {
      warnings.push(
        scan.examCode
          ? `Mã đề "${scan.examCode}" chưa có trong danh sách Đề & Đáp án.`
          : "Chưa đọc được Mã đề."
      );
    }

    const graded = gradeOmrSheet({
      part1Answers: scan.part1Answers,
      part2Answers: scan.part2Answers,
      essayScore: scan.essayScore,
      paper: paperMatch,
      scoring: activeExam?.scoring || DEFAULT_SCORING_CONFIG,
      part1Ambiguous: scan.part1Ambiguous,
      part2Ambiguous: scan.part2Ambiguous,
    });

    const sheetId = existingId || `sh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const sheet: OmrGradedSheet = {
      id: sheetId,
      fileName,
      pageNumber,
      sbd: scan.sbd,
      examCode: scan.examCode,
      examLabel: paperMatch?.label || parsedCode.label,
      studentName: matchedStudent?.name || "(Chưa khớp học sinh)",
      studentCode: matchedStudent?.studentCode || "",
      systemId: matchedStudent?.systemId || "",
      className: matchedStudent?.className || scan.detectedClassName || "Chưa rõ lớp",
      part1Answers: scan.part1Answers,
      part2Answers: scan.part2Answers,
      essayScore: scan.essayScore,
      ...graded,
      warnings,
      isReleased: false,
      releasedAt: null,
      gradedAt: Date.now(),
      scannedAt: Date.now(),
      isManuallyEdited: false,
      auditLog: [],
    };

    sourceCanvasMapRef.current[sheetId] = canvas;
    return { sheet, preview: scan.previewDataUrl };
  };

  // Lưu cặp ảnh đối chứng (gốc + đã chấm) vào IndexedDB + Supabase Storage (không nhét vào JSONB)
  const uploadEvidencePair = async (
    examId: string,
    sheetId: string,
    canvas: HTMLCanvasElement,
    gradedPreviewDataUrl: string
  ): Promise<{ originalImageUrl?: string; gradedImageUrl?: string; originalImageSha256?: string }> => {
    try {
      const originalDataUrl = canvas.toDataURL("image/jpeg", 0.86);
      const saved = await saveOmrEvidencePair({
        examId,
        sheetId,
        originalDataUrl,
        gradedDataUrl: gradedPreviewDataUrl,
        isExamLocked: Boolean(activeExam?.isLocked),
      });
      setOrigPreviewMap((prev) => (prev[sheetId] ? prev : { ...prev, [sheetId]: originalDataUrl }));
      return {
        originalImageUrl: saved.originalSaved ? `idb://${examId}/${sheetId}/orig` : undefined,
        gradedImageUrl: saved.gradedSaved ? `idb://${examId}/${sheetId}/graded` : undefined,
        originalImageSha256: saved.originalImageSha256,
      };
    } catch {
      return {};
    }
  };

  // Xử lý Upload file PDF / Ảnh chụp phiếu tô
  const handleFilesUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeExam) return;
    if (activeExam.isLocked) {
      alert("Đợt chấm OMR đã Chốt & Khóa (Chỉ đọc), không thể quét thêm hay ghi đè phiếu mới.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setScanning(true);
    setScanProgress("Đang khởi tạo bộ đọc phiếu OMR v32.0...");

    const newSheets: OmrGradedSheet[] = [];
    const newPreviews: Record<string, string> = {};

    try {
      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

        if (isPdf) {
          setScanProgress(`Đang đọc PDF (${fIdx + 1}/${files.length}): ${file.name}...`);
          const pdfjsLib = await import("pdfjs-dist");
          pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url
          ).toString();
          const buf = await file.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;

          const pageIndices: number[] = [];
          if (pdfPageMode === "FIRST_ONLY") {
            pageIndices.push(1);
          } else if (pdfPageMode === "EVERY_4") {
            for (let p = 1; p <= pdf.numPages; p += 4) pageIndices.push(p);
          } else {
            for (let p = 1; p <= pdf.numPages; p++) pageIndices.push(p);
          }

          for (const pageNum of pageIndices) {
            setScanProgress(`Đang chấm ${file.name} — Trang ${pageNum}/${pdf.numPages}...`);
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 2.0 });
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext("2d")!;
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;

            const { sheet, preview } = buildSheetFromCanvas(canvas, file.name, pageNum);
            newSheets.push(sheet);
            newPreviews[sheet.id] = preview;
          }
        } else {
          setScanProgress(`Đang chấm ảnh (${fIdx + 1}/${files.length}): ${file.name}...`);
          const imgUrl = URL.createObjectURL(file);
          try {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = reject;
              el.src = imgUrl;
            });
            const canvas = document.createElement("canvas");
            const maxDim = 1800;
            const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
            canvas.width = Math.round(img.width * ratio);
            canvas.height = Math.round(img.height * ratio);
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const { sheet, preview } = buildSheetFromCanvas(canvas, file.name, undefined);
            newSheets.push(sheet);
            newPreviews[sheet.id] = preview;
          } finally {
            URL.revokeObjectURL(imgUrl);
          }
        }
      }

      if (newSheets.length > 0) {
        // Tự động lưu ảnh đối chứng (gốc + đã chấm) lên kho lưu trữ VPS cho từng phiếu vừa quét
        for (let i = 0; i < newSheets.length; i++) {
          const sh = newSheets[i];
          const srcCanvas = sourceCanvasMapRef.current[sh.id];
          const gradedPrev = newPreviews[sh.id];
          if (srcCanvas && gradedPrev) {
            setScanProgress(`Đang lưu ảnh đối chứng (${i + 1}/${newSheets.length})...`);
            const ev = await uploadEvidencePair(activeExam.id, sh.id, srcCanvas, gradedPrev);
            if (ev.originalImageUrl) sh.originalImageUrl = ev.originalImageUrl;
            if (ev.gradedImageUrl) sh.gradedImageUrl = ev.gradedImageUrl;
            if (ev.originalImageSha256) sh.originalImageSha256 = ev.originalImageSha256;
          }
        }

        const updatedExam: OmrExam = {
          ...activeExam,
          sheets: [...newSheets, ...(activeExam.sheets || [])],
        };
        setActiveExam(updatedExam);
        setPreviewMap((prev) => ({ ...prev, ...newPreviews }));
        setSelectedSheetId(newSheets[0].id);
        await handleSaveExam(updatedExam);
        showToast(`🎯 Đã quét, chấm tự động và lưu ảnh đối chứng cho ${newSheets.length} phiếu bài làm!`);
      }
    } catch (err: any) {
      console.error("OMR Scan error:", err);
      alert("Có lỗi khi đọc tệp phiếu tô: " + (err?.message || "Vui lòng thử lại với file PDF/ảnh rõ nét."));
    } finally {
      setScanning(false);
      setScanProgress("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Quét lại phiếu đang chọn sau khi chỉnh thanh hiệu chỉnh (Offset X/Y / Threshold)
  const handleRescanSelectedSheet = async () => {
    if (!activeExam || !selectedSheetId) return;
    if (activeExam.isLocked) {
      alert("Đợt chấm OMR đã Chốt & Khóa (Chỉ đọc), không thể quét lại phiếu.");
      return;
    }
    const canvas = sourceCanvasMapRef.current[selectedSheetId];
    const oldSheet = activeExam.sheets.find((s) => s.id === selectedSheetId);
    if (!canvas || !oldSheet) {
      alert("Phiếu này được tải từ phiên trước nên không còn ảnh gốc trong bộ nhớ trình duyệt. Cô có thể sửa tay trực tiếp bên phải hoặc tải lại file.");
      return;
    }
    const { sheet, preview } = buildSheetFromCanvas(
      canvas,
      oldSheet.fileName,
      oldSheet.pageNumber,
      oldSheet.id,
      calibration
    );
    sheet.isReleased = oldSheet.isReleased;
    sheet.releasedAt = oldSheet.releasedAt;
    sheet.auditLog = oldSheet.auditLog || [];
    sheet.isManuallyEdited = oldSheet.isManuallyEdited || false;
    sheet.originalImageUrl = oldSheet.originalImageUrl;
    sheet.originalImageSha256 = oldSheet.originalImageSha256;
    const ev = await uploadEvidencePair(activeExam.id, sheet.id, canvas, preview);
    if (ev.originalImageUrl) sheet.originalImageUrl = ev.originalImageUrl;
    if (ev.gradedImageUrl) sheet.gradedImageUrl = ev.gradedImageUrl;
    if (ev.originalImageSha256) sheet.originalImageSha256 = ev.originalImageSha256;

    const nextSheets = activeExam.sheets.map((s) => (s.id === sheet.id ? sheet : s));
    const updatedExam = { ...activeExam, sheets: nextSheets };
    setActiveExam(updatedExam);
    setPreviewMap((prev) => ({ ...prev, [sheet.id]: preview }));
    await handleSaveExam(updatedExam, true);
    showToast("🔄 Đã quét lại phiếu, cập nhật ảnh đối chứng và lưu tự động!");
  };

  // Chỉnh tay 1 chạm trên phiếu (SBD, Mã đề, Điểm tự luận, Câu Phần I, Ý Phần II) + Tự động ghi Nhật ký sửa tay (Audit Log)
  const updateSheetAndRegrade = (sheetId: string, patch: Partial<OmrGradedSheet>) => {
    if (!activeExam) return;
    if (activeExam.isLocked) {
      showToast("🔒 Đợt chấm OMR đã Chốt & Khóa (Chỉ đọc) — không thể chỉnh sửa điểm hay đáp án.");
      return;
    }
    const editorName = (() => {
      try {
        const auth = JSON.parse(localStorage.getItem("eduteam_auth") || "{}");
        return auth?.email || auth?.name || activeExam.teacherName || "Giáo viên";
      } catch {
        return activeExam.teacherName || "Giáo viên";
      }
    })();

    const nextSheets = activeExam.sheets.map((sh) => {
      if (sh.id !== sheetId) return sh;
      const merged: OmrGradedSheet = { ...sh, ...patch };
      const newLogs: OmrAuditLogEntry[] = [];
      const now = Date.now();
      const reasonText = manualEditReason.trim() || "Giáo viên hiệu chỉnh thủ công";

      const pushLog = (field: string, questionLabel: string, beforeVal: string, afterVal: string) => {
        if (beforeVal === afterVal) return;
        newLogs.push({
          id: `log_${now}_${Math.random().toString(36).slice(2, 6)}`,
          field,
          questionLabel,
          beforeValue: beforeVal || "(Trống)",
          afterValue: afterVal || "(Trống)",
          editedAt: now,
          editedBy: editorName,
          reason: reasonText,
        });
      };

      if (patch.sbd !== undefined && String(patch.sbd) !== String(sh.sbd)) {
        pushLog("sbd", "SBD", String(sh.sbd || ""), String(patch.sbd || ""));
      }
      if (patch.examCode !== undefined && String(patch.examCode) !== String(sh.examCode)) {
        pushLog("examCode", "Mã đề", String(sh.examCode || ""), String(patch.examCode || ""));
      }
      if (patch.essayScore !== undefined && Number(patch.essayScore) !== Number(sh.essayScore)) {
        pushLog("essayScore", "Điểm tự luận", String(sh.essayScore), String(patch.essayScore));
      }
      if (patch.part1Answers) {
        for (let q = 1; q <= 12; q++) {
          const prevA = sh.part1Answers?.[q] || "";
          const nextA = patch.part1Answers?.[q] || "";
          if (prevA !== nextA) {
            pushLog("part1", `Câu ${q}`, prevA, nextA);
          }
        }
      }
      if (patch.part2Answers) {
        for (const num of [13, 14, 15, 16]) {
          for (const k of ["a", "b", "c", "d"] as const) {
            const prevA = sh.part2Answers?.[num]?.[k] || "";
            const nextA = patch.part2Answers?.[num]?.[k] || "";
            if (prevA !== nextA) {
              const fmt = (v: string) => (v === "D" ? "Đúng" : v === "S" ? "Sai" : "(Trống)");
              pushLog("part2", `Câu ${num}${k}`, fmt(prevA), fmt(nextA));
            }
          }
        }
      }

      // Tự khớp lại HS nếu đổi SBD
      if (patch.sbd !== undefined) {
        const clean8 = patch.sbd.replace(/\D/g, "").slice(-8);
        merged.sbd = clean8;
        const foundSt = clean8 ? rosterBySbd.get(clean8.padStart(8, "0")) : undefined;
        if (foundSt) {
          merged.studentName = foundSt.name;
          merged.studentCode = foundSt.studentCode;
          merged.systemId = foundSt.systemId;
          merged.className = foundSt.className;
        }
      }

      const paperMatch = activeExam.papers.find((p) => p.examCode === merged.examCode) || null;
      merged.examLabel = paperMatch?.label || parseExamCodeConvention(merged.examCode).label;

      const regraded = gradeOmrSheet({
        part1Answers: merged.part1Answers,
        part2Answers: merged.part2Answers,
        essayScore: merged.essayScore,
        paper: paperMatch,
        scoring: activeExam.scoring,
      });

      const nextWarnings: string[] = [];
      if (!merged.systemId) nextWarnings.push("Chưa khớp SBD với 8 số cuối mã định danh HS.");
      if (!paperMatch) nextWarnings.push(`Mã đề "${merged.examCode}" chưa có đáp án.`);

      const combinedLogs: OmrAuditLogEntry[] = [...(sh.auditLog || [])];
      for (const entry of newLogs) {
        const last = combinedLogs[combinedLogs.length - 1];
        const isTypingField = entry.field === "sbd" || entry.field === "examCode" || entry.field === "essayScore";
        if (
          isTypingField &&
          last &&
          last.field === entry.field &&
          last.questionLabel === entry.questionLabel &&
          last.editedBy === entry.editedBy &&
          entry.editedAt - last.editedAt <= 8000
        ) {
          combinedLogs[combinedLogs.length - 1] = {
            ...last,
            afterValue: entry.afterValue,
            editedAt: entry.editedAt,
            reason: entry.reason,
          };
        } else {
          combinedLogs.push(entry);
        }
      }

      return {
        ...merged,
        ...regraded,
        warnings: nextWarnings,
        auditLog: combinedLogs,
        isManuallyEdited: Boolean(sh.isManuallyEdited || combinedLogs.length > 0),
      };
    });
    setActiveExam({ ...activeExam, sheets: nextSheets });
  };

  const handleLockExam = async () => {
    if (!activeExam || activeExam.isLocked) return;
    try {
      setLockingExam(true);
      await handleSaveExam(activeExam, true);
      const locked = await lockOmrExam(activeExam);
      setActiveExam(locked);
      setExams((prev) => prev.map((e) => (e.id === locked.id ? locked : e)));
      setShowLockConfirmModal(false);
      showToast("🔒 Đã Chốt & Khóa đợt chấm OMR thành công! Toàn bộ dữ liệu đã chuyển sang chế độ Chỉ đọc kèm mã SHA-256.");
    } catch (err: any) {
      alert(err?.message || "Lỗi chốt & khóa đợt chấm OMR");
    } finally {
      setLockingExam(false);
    }
  };

  const handleExportArchiveZip = async () => {
    if (!activeExam) return;
    try {
      setExportingArchive(true);
      if (!activeExam.isLocked) {
        await handleSaveExam(activeExam, true);
      }
      const { blob, fileName } = await buildOmrAuditZipBlob(activeExam, readOmrEvidenceBytes);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("🗄️ Đã xuất gói hồ sơ hậu kiểm OMR (.zip) gồm ảnh đối chứng, CSV kết quả, nhật ký sửa tay, đáp án & checksum SHA-256!");
    } catch (err: any) {
      alert(err?.message || "Lỗi xuất gói hậu kiểm OMR");
    } finally {
      setExportingArchive(false);
    }
  };

  const handleDeleteSheet = async (sheetId: string) => {
    if (!activeExam) return;
    if (activeExam.isLocked) {
      alert("Đợt chấm đã Chốt & Khóa (Chỉ đọc), không thể xóa phiếu.");
      return;
    }
    if (!confirm("Xóa phiếu bài làm này khỏi danh sách?")) return;
    const nextExam = {
      ...activeExam,
      sheets: activeExam.sheets.filter((s) => s.id !== sheetId),
    };
    setActiveExam(nextExam);
    if (selectedSheetId === sheetId) setSelectedSheetId(nextExam.sheets[0]?.id || "");
    await handleSaveExam(nextExam);
  };

  // TRẢ BÀI / THU HỒI (cập nhật trạng thái trả bài từng phiếu hoặc toàn lớp)
  const handleReleaseAction = async (
    action: "RELEASE_ONE" | "UNRELEASE_ONE" | "RELEASE_ALL" | "UNRELEASE_ALL",
    sheetId?: string
  ) => {
    if (!activeExam) return;
    try {
      setSaving(true);
      const now = Date.now();
      const targetClass = filterClass !== "ALL" ? filterClass : "";
      const nextSheets = (activeExam.sheets || []).map((sh) => {
        if (action === "RELEASE_ONE" && sh.id === sheetId) {
          return { ...sh, isReleased: true, releasedAt: now };
        }
        if (action === "UNRELEASE_ONE" && sh.id === sheetId) {
          return { ...sh, isReleased: false, releasedAt: null };
        }
        if (action === "RELEASE_ALL" && (!targetClass || sh.className === targetClass)) {
          return { ...sh, isReleased: true, releasedAt: now };
        }
        if (action === "UNRELEASE_ALL" && (!targetClass || sh.className === targetClass)) {
          return { ...sh, isReleased: false, releasedAt: null };
        }
        return sh;
      });
      const updated: OmrExam = { ...activeExam, sheets: nextSheets, updatedAt: now };
      setActiveExam(updated);
      setExams((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      if (!activeExam.isLocked) {
        await saveOmrExam(updated);
      }
      if (action === "RELEASE_ONE") {
        showToast("📢 Đã đánh dấu Trả bài cho học sinh này!");
      } else if (action === "RELEASE_ALL") {
        showToast("📢 Đã đánh dấu Trả bài hàng loạt cho lớp!");
      } else {
        showToast("🔒 Đã thu hồi trạng thái trả bài.");
      }
    } finally {
      setSaving(false);
    }
  };

  // Xuất bảng điểm Excel (.xlsx)
  const handleExportExcel = () => {
    if (!activeExam) return;
    const rows = filteredSheets.map((sh, idx) => ({
      STT: idx + 1,
      "Họ và tên": sh.studentName,
      Lớp: sh.className,
      "Mã định danh": sh.systemId || sh.studentCode || "",
      "SBD (8 số cuối)": sh.sbd,
      "Mã đề": sh.examCode,
      "Khối / Đề": sh.examLabel,
      "Đúng Phần I": `${sh.part1CorrectCount}/12`,
      "Điểm Phần I": sh.part1Score,
      "Đúng Phần II": `${sh.part2CorrectItemCount}/16 ý`,
      "Điểm Phần II": sh.part2Score,
      "Điểm Tự luận": sh.essayScore,
      "TỔNG ĐIỂM": sh.totalScore,
      "Trạng thái": sh.isReleased ? "Đã trả bài" : "Chưa trả",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BangDiem_OMR");
    const safeTitle = (activeExam.title || "BangDiem_OMR").replace(/[/\\?%*:|"<>]/g, "_");
    XLSX.writeFile(wb, `${safeTitle}.xlsx`);
  };

  const selectedSheet = useMemo(() => {
    if (!activeExam) return null;
    return activeExam.sheets.find((s) => s.id === selectedSheetId) || activeExam.sheets[0] || null;
  }, [activeExam, selectedSheetId]);

  // Tự động tải ảnh đối chứng (đã chấm & ảnh gốc) từ IndexedDB / Supabase Storage khi mở lại phiên cũ (F5)
  useEffect(() => {
    if (!selectedSheet || !activeExam) return;
    let cancelled = false;
    const loadEvidence = async (target: "graded" | "orig") => {
      try {
        const dataUrl = await readOmrEvidenceDataUrl(activeExam.id, selectedSheet.id, target);
        if (!dataUrl || cancelled) return;
        if (target === "graded") {
          setPreviewMap((prev) => (prev[selectedSheet.id] ? prev : { ...prev, [selectedSheet.id]: dataUrl }));
        } else {
          setOrigPreviewMap((prev) => (prev[selectedSheet.id] ? prev : { ...prev, [selectedSheet.id]: dataUrl }));
        }
      } catch {}
    };
    if (!previewMap[selectedSheet.id]) {
      loadEvidence("graded");
    }
    if (!origPreviewMap[selectedSheet.id]) {
      loadEvidence("orig");
    }
    return () => {
      cancelled = true;
    };
  }, [activeExam?.id, selectedSheet?.id]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    (activeExam?.sheets || []).forEach((s) => {
      if (s.className) set.add(s.className);
    });
    return Array.from(set).sort();
  }, [activeExam]);

  const filteredSheets = useMemo(() => {
    return (activeExam?.sheets || []).filter((sh) => {
      if (filterClass !== "ALL" && sh.className !== filterClass) return false;
      if (filterExamCode !== "ALL" && sh.examCode !== filterExamCode) return false;
      if (filterRelease === "RELEASED" && !sh.isReleased) return false;
      if (filterRelease === "DRAFT" && sh.isReleased) return false;
      if (filterRelease === "EDITED" && !(sh.isManuallyEdited || (sh.auditLog && sh.auditLog.length > 0))) {
        return false;
      }
      return true;
    });
  }, [activeExam, filterClass, filterExamCode, filterRelease]);

  const stats = useMemo(() => {
    const list = activeExam?.sheets || [];
    const released = list.filter((s) => s.isReleased).length;
    const avg =
      list.length > 0
        ? Math.round((list.reduce((sum, s) => sum + (Number(s.totalScore) || 0), 0) / list.length) * 100) / 100
        : 0;
    return { total: list.length, released, draft: list.length - released, avg };
  }, [activeExam]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b101d] text-slate-900 dark:text-slate-100 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 shrink-0 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white flex items-center justify-center shadow-md">
              <ScanLine className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white">
                  Chấm Phiếu Trắc Nghiệm OMR (EduTeam v1.0 &amp; v32.0)
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200">
                  Chỉ hiển thị bên máy Giáo viên
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                Tự động nhận diện SBD (8 số cuối Mã định danh → tự khớp Lớp), Mã đề 3 số chuẩn Bộ GD&amp;ĐT (101–104 = Đề A, 201–204 = Đề B…), Phần I, Phần II &amp; Tự luận. Học sinh chỉ nhận bài khi Thầy/Cô bấm <strong>Trả bài</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowPrintSheetModal(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
              title="Xem trước và xuất/in mẫu Phiếu Trả Lời Trắc Nghiệm EduTeam v1.0 cân đối chuẩn A4"
            >
              <Printer className="w-4 h-4" />
              <span>Xuất / In Phiếu OMR</span>
            </button>
            <button
              type="button"
              onClick={handleCreateNewExam}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo kỳ thi mới</span>
            </button>
            {activeExam && (
              <button
                type="button"
                disabled={saving || Boolean(activeExam.isLocked)}
                onClick={() => handleSaveExam()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                title={activeExam.isLocked ? "Đợt chấm đã Chốt & Khóa (Chỉ đọc)" : "Lưu thay đổi kỳ thi"}
              >
                <Save className="w-4 h-4" />
                <span>{activeExam.isLocked ? "Đã khóa (Chỉ đọc)" : saving ? "Đang lưu..." : "Lưu kỳ thi"}</span>
              </button>
            )}
          </div>
        </div>

        {activeExam?.isLocked && (
          <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-300 dark:border-teal-700 text-teal-950 dark:text-teal-100 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-5 h-5 shrink-0 text-teal-600 dark:text-teal-400 mt-0.5" />
              <div>
                <div className="font-black">
                  ĐÃ CHỐT &amp; KHÓA ĐỢT CHẤM OMR (CHẾ ĐỘ CHỈ ĐỌC — TT 89/2026 &amp; CV 8709)
                </div>
                <div className="text-[11px] opacity-85">
                  Chốt lúc: {activeExam.lockedAt ? new Date(activeExam.lockedAt).toLocaleString("vi-VN") : "—"} • Người chốt:{" "}
                  <strong>{activeExam.lockedBy || "Giáo viên"}</strong>
                  {activeExam.examIntegrityHash && (
                    <>
                      {" "}• SHA-256: <code className="font-mono">{activeExam.examIntegrityHash.slice(0, 16)}…</code>
                    </>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={exportingArchive}
              onClick={handleExportArchiveZip}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              <span>{exportingArchive ? "Đang đóng gói..." : "Xuất gói hậu kiểm (ZIP)"}</span>
            </button>
          </div>
        )}

        {statusBanner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{statusBanner}</span>
          </div>
        )}

        {/* Thanh chọn kỳ thi hiện có */}
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
          <div className="flex items-center gap-2.5 flex-wrap flex-1">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Kỳ thi đang mở:
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => {
                const found = exams.find((x) => x.id === e.target.value);
                if (found) {
                  setSelectedExamId(found.id);
                  setActiveExam(found);
                  setActivePaperCode(found.papers?.[0]?.examCode || "0901");
                  const f3 = (found.papers || []).filter((p) => p.examCode.length === 3).map((p) => p.examCode);
                  setDistPaperCodes(f3.length > 0 ? f3 : (found.papers || []).map((p) => p.examCode));
                  setDistWarnings([]);
                  setSelectedSheetId(found.sheets?.[0]?.id || "");
                  try {
                    localStorage.setItem("eduteam_omr_last_exam_id", found.id);
                  } catch {}
                }
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white flex-1 min-w-[220px]"
            >
              {exams.length === 0 && !activeExam && <option value="">-- Chưa có kỳ thi nào --</option>}
              {activeExam && !exams.some((e) => e.id === activeExam.id) && (
                <option value={activeExam.id}>{activeExam.title} (Mới - chưa lưu)</option>
              )}
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.sheets?.length || 0} bài • {ex.papers?.length || 0} mã đề)
                </option>
              ))}
            </select>
            {activeExam && exams.some((e) => e.id === activeExam.id) && (
              <button
                type="button"
                disabled={Boolean(activeExam.isLocked)}
                onClick={handleDeleteExam}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center justify-center transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title={activeExam.isLocked ? "Đợt chấm đã chốt khóa — không thể xóa" : "Xóa kỳ thi này"}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {activeExam && (
            <div className="flex items-center gap-2 text-xs font-bold flex-wrap">
              <span className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                Tổng phiếu: {stats.total}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200">
                Đã trả: {stats.released}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200">
                Chưa trả: {stats.draft}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-200">
                ĐTB: {stats.avg}
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Đang tải dữ liệu Chấm phiếu OMR...</div>
        ) : !activeExam ? (
          <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
            <ScanLine className="w-12 h-12 mx-auto text-indigo-500" />
            <h2 className="text-base font-black">Chưa có kỳ thi chấm phiếu OMR nào</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
              Bấm <strong>Tạo kỳ thi mới</strong> để nhập đáp án các Mã đề chuẩn 3 số (101, 102, 201…), tải lên file PDF/ảnh phiếu tô OMR để chấm tự động và trả bài cho học sinh.
            </p>
            <button
              type="button"
              onClick={handleCreateNewExam}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo kỳ thi đầu tiên</span>
            </button>
          </div>
        ) : (
          <>
            {/* 4 Tab chính */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {[
                { id: "CONFIG", label: "1. Đề & Đáp án", icon: FileText },
                {
                  id: "DISTRIBUTE",
                  label: `2. Phát đề theo Nhóm (${(activeExam.distributions || []).filter((d) => d.isPublished).length} lớp)`,
                  icon: Users,
                },
                { id: "SCAN", label: `3. Upload & Chấm OMR (${activeExam.sheets.length})`, icon: ScanLine },
                { id: "RESULTS", label: `4. Bảng điểm & Trả bài (${stats.released}/${stats.total})`, icon: Send },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id as any)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap transition cursor-pointer border ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-md"
                        : "bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* ================= TAB 1: THIẾT LẬP KỲ THI, MÃ ĐỀ & ĐÁP ÁN ================= */}
            {activeTab === "CONFIG" && (
              <div className="space-y-4">
                {/* Thông tin kỳ thi + Thang điểm */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                    <h2 className="text-sm font-black text-slate-900 dark:text-white">Thông tin Kỳ kiểm tra</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Tên kỳ kiểm tra
                        </label>
                        <input
                          type="text"
                          value={activeExam.title}
                          onChange={(e) => setActiveExam({ ...activeExam, title: e.target.value })}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold"
                          placeholder="VD: Kiểm tra Giữa kỳ II - Tin học 8 & 9"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Môn học</label>
                        <input
                          type="text"
                          value={activeExam.subject}
                          onChange={(e) => setActiveExam({ ...activeExam, subject: e.target.value })}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Ngày thi</label>
                        <input
                          type="date"
                          value={activeExam.examDate}
                          onChange={(e) => setActiveExam({ ...activeExam, examDate: e.target.value })}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                    <h2 className="text-sm font-black text-slate-900 dark:text-white">Thang điểm chấm tự động</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Phần I (đ/câu)
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          value={activeExam.scoring.part1PointsPerQuestion}
                          onChange={(e) =>
                            setActiveExam({
                              ...activeExam,
                              scoring: { ...activeExam.scoring, part1PointsPerQuestion: Number(e.target.value) || 0 },
                            })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Phần II (đ/ý Đ-S)
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          disabled={activeExam.scoring.part2Mode === "PROGRESSIVE_2025"}
                          value={activeExam.scoring.part2PointsPerItem}
                          onChange={(e) =>
                            setActiveExam({
                              ...activeExam,
                              scoring: { ...activeExam.scoring, part2PointsPerItem: Number(e.target.value) || 0 },
                            })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold disabled:opacity-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Tự luận tối đa
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          value={activeExam.scoring.essayMaxPoints}
                          onChange={(e) =>
                            setActiveExam({
                              ...activeExam,
                              scoring: { ...activeExam.scoring, essayMaxPoints: Number(e.target.value) || 0 },
                            })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveExam({
                            ...activeExam,
                            scoring: { ...activeExam.scoring, part2Mode: "PER_ITEM", part2PointsPerItem: 0.25 },
                          })
                        }
                        className={`min-h-[44px] px-3 py-1.5 rounded-xl font-bold border cursor-pointer ${
                          activeExam.scoring.part2Mode === "PER_ITEM"
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        ✓ Phần II: Mỗi ý 0.25đ (Mặc định)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveExam({
                            ...activeExam,
                            scoring: { ...activeExam.scoring, part2Mode: "PROGRESSIVE_2025" },
                          })
                        }
                        className={`min-h-[44px] px-3 py-1.5 rounded-xl font-bold border cursor-pointer ${
                          activeExam.scoring.part2Mode === "PROGRESSIVE_2025"
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        Phần II: Lũy tiến Bộ GD (0.1 / 0.25 / 0.5 / 1.0)
                      </button>
                    </div>
                  </div>
                </div>

                {/* Thanh quản lý Bộ mã đề gọn gàng, phân nhóm chuyên nghiệp theo Đề gốc */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5">
                  {/* Hàng 1: Thanh công cụ thao tác */}
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 mr-1">
                        Đề gốc &amp; Mã đề ({activeExam.papers.length})
                      </span>
                      <input
                        type="text"
                        maxLength={4}
                        value={newPaperCodeInput}
                        onChange={(e) => setNewPaperCodeInput(e.target.value.replace(/\D/g, ""))}
                        placeholder="Đề (VD: 0901, 0702)"
                        className="w-40 min-h-[44px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleAddPaperCode}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Thêm đề</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        ref={examFileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv,.docx,.txt"
                        onChange={(e) => handleUploadExamFile(e.target.files)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={parsingExam}
                        onClick={() => setShowUploadHubModal(true)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                        title="Tải lên file Excel/CSV/Word, tải file mẫu kèm hướng dẫn hoặc sinh Prompt AI chuẩn định dạng"
                      >
                        <Upload className="w-4 h-4" />
                        <span>{parsingExam ? "Đang phân tích..." : "Upload Đề"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPasteQuestionsModal(true)}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardPaste className="w-4 h-4" />
                        <span>Dán câu hỏi</span>
                      </button>
                      {currentPaper && (
                        <button
                          type="button"
                          onClick={() => {
                            const rawCode = String(currentPaper.examCode || "").replace(/\D/g, "");
                            let suggested = "102";
                            if (rawCode.length === 3) {
                              const nextNum = (parseInt(rawCode, 10) || 101) + 1;
                              suggested = String(nextNum).padStart(3, "0").slice(-3);
                            } else {
                              const vIdx = currentPaper.variant ? currentPaper.variant.charCodeAt(0) - 64 : 1;
                              const prefix = vIdx >= 1 && vIdx <= 9 ? vIdx : 1;
                              suggested = `${prefix}02`;
                            }
                            setShuffleStartCode(suggested);
                            setShuffleBaseName(
                              currentPaper.variant ? `Đề ${currentPaper.variant}` : `Đề gốc ${currentPaper.examCode}`
                            );
                            setShowShuffleModal(true);
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                          title="Từ đề gốc đang chọn, xáo thứ tự câu hỏi & phương án để sinh nhiều mã đề chống trao đổi bài"
                        >
                          <Shuffle className="w-4 h-4" />
                          <span>Xáo mã đề</span>
                        </button>
                      )}
                      {activeExam.papers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const ok = openPrintableShuffledPapersWindow({
                              exam: activeExam,
                              papers: activeExam.papers,
                              includeAnswerKey: true,
                            });
                            if (!ok) {
                              setStatusBanner("Trình duyệt đang chặn cửa sổ popup. Cô cho phép popup để in/lưu PDF bộ đề nhé!");
                            }
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                          title="In hoặc xuất PDF toàn bộ các mã đề đang có + Bảng đáp án chấm thi"
                        >
                          <Printer className="w-4 h-4" />
                          <span>In / PDF ({activeExam.papers.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Hàng 2: Gom nhóm chuẩn theo Đề gốc (VD: Khối 9 - Đề A, Khối 7 - Đề B...) -> các Mã đề xáo 3 số đi kèm */}
                  {(() => {
                    const groups = new Map<string, OmrPaperConfig[]>();
                    activeExam.papers.forEach((p) => {
                      const parsed = parseExamCodeConvention(p.sourceExamCode || p.examCode);
                      const gradeNum = p.grade ?? parsed.grade;
                      const variantStr = p.variant || parsed.variant || "";
                      const gKey =
                        gradeNum && variantStr
                          ? `Khối ${gradeNum} – Đề ${variantStr}`
                          : variantStr
                          ? `Đề ${variantStr}`
                          : "Khác";
                      const arr = groups.get(gKey) || [];
                      arr.push(p);
                      groups.set(gKey, arr);
                    });
                    const groupEntries = Array.from(groups.entries()).sort(([a], [b]) =>
                      a.localeCompare(b, "vi", { numeric: true })
                    );
                    const p1Done = currentPaper
                      ? currentPaper.part1.filter((q) => Boolean(q.correctAnswer)).length
                      : 0;
                    const p2Done = currentPaper
                      ? currentPaper.part2.reduce(
                          (s, q) => s + q.items.filter((it) => Boolean(it.correctAnswer)).length,
                          0
                        )
                      : 0;

                    return (
                      <div className="space-y-2.5">
                        <div className="space-y-2">
                          {groupEntries.map(([gLabel, gPapers]) => (
                            <div
                              key={gLabel}
                              className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 px-3 py-2"
                            >
                              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 min-w-[116px] shrink-0">
                                {gLabel} ({gPapers.length})
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {gPapers.map((p) => {
                                  const isSelected = currentPaper?.examCode === p.examCode;
                                  const isOrigin = !p.sourceExamCode;
                                  return (
                                    <div key={p.examCode} className="inline-flex items-center">
                                      <button
                                        type="button"
                                        onClick={() => setActivePaperCode(p.examCode)}
                                        title={`${p.examCode} • ${p.label}${p.sourceExamCode ? ` (Xáo từ ${p.sourceExamCode})` : " (Đề gốc)"}`}
                                        className={`min-h-[44px] px-3 py-1.5 rounded-l-lg text-xs font-mono font-black border transition cursor-pointer flex items-center gap-1.5 ${
                                          isSelected
                                            ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                            : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-800"
                                        }`}
                                      >
                                        <span>{p.examCode}</span>
                                        {isOrigin && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-sans font-extrabold uppercase ${
                                              isSelected
                                                ? "bg-white/20 text-white"
                                                : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                            }`}
                                          >
                                            Gốc
                                          </span>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePaperCode(p.examCode)}
                                        className="min-h-[44px] min-w-[36px] px-2 rounded-r-lg border border-l-0 border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer text-xs font-bold flex items-center justify-center"
                                        title={`Xóa mã đề ${p.examCode}`}
                                      >
                                        ×
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        {currentPaper && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 text-xs">
                            <div className="font-bold text-indigo-950 dark:text-indigo-200">
                              Đang mở:{" "}
                              <span className="font-mono font-black text-indigo-700 dark:text-indigo-300">
                                Mã {currentPaper.examCode}
                              </span>{" "}
                              • {currentPaper.label}
                              {currentPaper.sourceExamCode && (
                                <span className="ml-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                                  (Xáo từ {currentPaper.sourceExamCode})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-extrabold">
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  p1Done === 12
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
                                    : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                                }`}
                              >
                                Phần I: {p1Done}/12 đáp án
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  p2Done === 16
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
                                    : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                                }`}
                              >
                                Phần II: {p2Done}/16 ý
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Nhập Đáp án & Nội dung Câu hỏi cho Mã đề đang chọn */}
                  {currentPaper && (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 pt-2">
                      {/* PHẦN I: 12 câu A B C D */}
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                          Phần I — Trắc nghiệm 4 lựa chọn (Câu 1 → Câu 12)
                        </h3>
                        <div className="space-y-2">
                          {currentPaper.part1.map((q) => (
                            <div
                              key={q.number}
                              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="w-14 shrink-0 text-xs font-black text-slate-700 dark:text-slate-300">
                                  Câu {q.number}
                                </span>
                                <input
                                  type="text"
                                  value={q.prompt}
                                  onChange={(e) =>
                                    updateCurrentPaper((p) => ({
                                      ...p,
                                      part1: p.part1.map((it) =>
                                        it.number === q.number ? { ...it, prompt: e.target.value } : it
                                      ),
                                    }))
                                  }
                                  placeholder={`Nội dung câu ${q.number} (để HS xem khi trả bài)...`}
                                  className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                                />
                                <div className="flex items-center gap-1 shrink-0">
                                  {(["A", "B", "C", "D"] as Part1Choice[]).map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        updateCurrentPaper((p) => ({
                                          ...p,
                                          part1: p.part1.map((it) =>
                                            it.number === q.number
                                              ? { ...it, correctAnswer: it.correctAnswer === opt ? "" : opt }
                                              : it
                                          ),
                                        }))
                                      }
                                      className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-black border transition cursor-pointer ${
                                        q.correctAnswer === opt
                                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                          : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100"
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              {q.options && Object.keys(q.options).length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pl-0 sm:pl-16 text-[11px] text-slate-600 dark:text-slate-400">
                                  {(["A", "B", "C", "D"] as const).map((k) =>
                                    q.options?.[k] ? (
                                      <div
                                        key={k}
                                        className={`truncate ${
                                          q.correctAnswer === k
                                            ? "font-bold text-emerald-700 dark:text-emerald-300"
                                            : ""
                                        }`}
                                        title={`${k}. ${q.options[k]}`}
                                      >
                                        <span className="font-bold">{k}.</span> {q.options[k]}
                                      </div>
                                    ) : null
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* PHẦN II: Câu 13..16 x a,b,c,d Đ/S */}
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                          Phần II — Trắc nghiệm Đúng / Sai (Câu 13 → Câu 16)
                        </h3>
                        <div className="space-y-3">
                          {currentPaper.part2.map((q) => (
                            <div
                              key={q.number}
                              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black text-indigo-700 dark:text-indigo-300 shrink-0">
                                  Câu {q.number}:
                                </span>
                                <input
                                  type="text"
                                  value={q.prompt}
                                  onChange={(e) =>
                                    updateCurrentPaper((p) => ({
                                      ...p,
                                      part2: p.part2.map((it) =>
                                        it.number === q.number ? { ...it, prompt: e.target.value } : it
                                      ),
                                    }))
                                  }
                                  placeholder={`Đề dẫn Câu ${q.number}...`}
                                  className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                                />
                              </div>
                              <div className="space-y-1.5 pl-1 sm:pl-2">
                                {q.items.map((sub) => (
                                  <div key={sub.key} className="flex items-center gap-2">
                                    <span className="w-6 shrink-0 text-xs font-black text-slate-600 dark:text-slate-400">
                                      {sub.key})
                                    </span>
                                    <input
                                      type="text"
                                      value={sub.prompt}
                                      onChange={(e) =>
                                        updateCurrentPaper((p) => ({
                                          ...p,
                                          part2: p.part2.map((pq) =>
                                            pq.number === q.number
                                              ? {
                                                  ...pq,
                                                  items: pq.items.map((si) =>
                                                    si.key === sub.key ? { ...si, prompt: e.target.value } : si
                                                  ),
                                                }
                                              : pq
                                          ),
                                        }))
                                      }
                                      placeholder={`Nội dung ý ${sub.key})...`}
                                      className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                                    />
                                    <div className="flex items-center gap-1 shrink-0">
                                      {(
                                        [
                                          { val: "D", label: "Đ" },
                                          { val: "S", label: "S" },
                                        ] as { val: Part2Choice; label: string }[]
                                      ).map((opt) => (
                                        <button
                                          key={opt.val}
                                          type="button"
                                          onClick={() =>
                                            updateCurrentPaper((p) => ({
                                              ...p,
                                              part2: p.part2.map((pq) =>
                                                pq.number === q.number
                                                  ? {
                                                      ...pq,
                                                      items: pq.items.map((si) =>
                                                        si.key === sub.key
                                                          ? {
                                                              ...si,
                                                              correctAnswer:
                                                                si.correctAnswer === opt.val ? "" : opt.val,
                                                            }
                                                          : si
                                                      ),
                                                    }
                                                  : pq
                                              ),
                                            }))
                                          }
                                          className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-black border transition cursor-pointer ${
                                            sub.correctAnswer === opt.val
                                              ? opt.val === "D"
                                                ? "bg-emerald-600 text-white border-emerald-600"
                                                : "bg-rose-600 text-white border-rose-600"
                                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* PHẦN III (MỞ RỘNG ĐA MÔN): ĐIỀN KHUYẾT / TRẢ LỜI NGẮN */}
                      <div className="xl:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <h3 className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                              Phần III (Mở rộng đa môn) — Điền khuyết / Trả lời ngắn ({(currentPaper.part3ShortAnswer || []).length} câu)
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Dành cho các môn Toán, KHTN, Tiếng Anh, Địa lí... (để trống nếu môn Tin học không dùng dạng này).
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(activeExam.isLocked)}
                            onClick={() =>
                              updateCurrentPaper((p) => {
                                const prev = p.part3ShortAnswer || [];
                                const nextNum = prev.length > 0 ? Math.max(...prev.map((q) => q.number)) + 1 : 17;
                                return {
                                  ...p,
                                  part3ShortAnswer: [
                                    ...prev,
                                    { number: nextNum, prompt: "", correctAnswer: "", points: activeExam.scoring.part3PointsPerQuestion ?? 0.25 },
                                  ],
                                };
                              })
                            }
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Thêm câu điền khuyết</span>
                          </button>
                        </div>

                        {(currentPaper.part3ShortAnswer || []).length > 0 && (
                          <div className="space-y-2">
                            {(currentPaper.part3ShortAnswer || []).map((sq, sIdx) => (
                              <div
                                key={`${sq.number}_${sIdx}`}
                                className="p-3 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                              >
                                <div className="md:col-span-6 flex items-center gap-2">
                                  <span className="text-xs font-black text-amber-800 dark:text-amber-300 shrink-0">
                                    Câu {sq.number}.
                                  </span>
                                  <input
                                    type="text"
                                    value={sq.prompt}
                                    onChange={(e) =>
                                      updateCurrentPaper((p) => ({
                                        ...p,
                                        part3ShortAnswer: (p.part3ShortAnswer || []).map((it, idx) =>
                                          idx === sIdx ? { ...it, prompt: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Nội dung câu điền khuyết (dùng ____ cho chỗ trống)..."
                                    className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                                  />
                                </div>
                                <div className="md:col-span-4">
                                  <input
                                    type="text"
                                    value={sq.correctAnswer}
                                    onChange={(e) =>
                                      updateCurrentPaper((p) => ({
                                        ...p,
                                        part3ShortAnswer: (p.part3ShortAnswer || []).map((it, idx) =>
                                          idx === sIdx ? { ...it, correctAnswer: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Đáp án đúng (nhiều đáp án cách bởi ;)"
                                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                                  />
                                </div>
                                <div className="md:col-span-2 flex items-center gap-1.5 justify-end">
                                  <input
                                    type="number"
                                    step="0.25"
                                    min="0.1"
                                    max="5"
                                    value={sq.points ?? 0.25}
                                    onChange={(e) =>
                                      updateCurrentPaper((p) => ({
                                        ...p,
                                        part3ShortAnswer: (p.part3ShortAnswer || []).map((it, idx) =>
                                          idx === sIdx ? { ...it, points: parseFloat(e.target.value) || 0.25 } : it
                                        ),
                                      }))
                                    }
                                    className="w-16 min-h-[40px] px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono text-center"
                                    title="Điểm câu này"
                                  />
                                  <button
                                    type="button"
                                    disabled={Boolean(activeExam.isLocked)}
                                    onClick={() =>
                                      updateCurrentPaper((p) => ({
                                        ...p,
                                        part3ShortAnswer: (p.part3ShortAnswer || []).filter((_, idx) => idx !== sIdx),
                                      }))
                                    }
                                    className="min-w-[40px] min-h-[40px] rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                    title="Xóa câu điền khuyết này"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* PHẦN TỰ LUẬN (hiển thị cho HS khi trả bài & in bộ đề xáo) */}
                      <div className="xl:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h3 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                            {(currentPaper.part3ShortAnswer || []).length > 0 ? "Phần IV" : "Phần III"} — Tự luận ({activeExam.scoring.essayMaxPoints} điểm)
                          </h3>
                          {currentPaper.sourceExamCode && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 dark:bg-violet-900/40 text-violet-800 dark:text-violet-200">
                              Mã đề xáo từ đề gốc {currentPaper.sourceExamCode}
                            </span>
                          )}
                        </div>
                        <textarea
                          rows={4}
                          value={currentPaper.essayPrompt || ""}
                          onChange={(e) =>
                            updateCurrentPaper((p) => ({
                              ...p,
                              essayPrompt: e.target.value,
                            }))
                          }
                          placeholder="Nội dung câu Tự luận (tự động bóc tách khi Upload file Đề, hoặc Thầy/Cô có thể nhập/chỉnh sửa để hiển thị đầy đủ khi trả bài & xuất PDF cho học sinh)..."
                          className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs leading-relaxed"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= TAB 2: PHÁT ĐỀ THEO NHÓM (KHÔNG TRÙNG ĐỀ TRONG NHÓM) ================= */}
            {activeTab === "DISTRIBUTE" && (() => {
              const selectedCls = classesList.find((c) => c.id === distClassId) || classesList[0];
              const existingDist = selectedCls
                ? (activeExam.distributions || []).find(
                    (d) => d.classId === selectedCls.id || d.className === selectedCls.name
                  )
                : undefined;
              // CHỈ cho phép phát các MÃ ĐỀ XÁO (3 số hoặc có sourceExamCode) — TUYỆT ĐỐI KHÔNG phát Đề gốc (0901, 0902...)
              const distributablePapers = activeExam.papers.filter(
                (p) => Boolean(p.sourceExamCode) || p.examCode.length === 3
              );
              const distributableCodes = distributablePapers.map((p) => p.examCode);
              const effectiveCodes =
                distPaperCodes.length > 0
                  ? distPaperCodes.filter((c) => distributableCodes.includes(c))
                  : distributableCodes;

              const handleGenerateGroupDist = async (autoPublish: boolean) => {
                if (!selectedCls) return;
                const codesToUse = effectiveCodes.length > 0 ? effectiveCodes : distributableCodes;
                if (codesToUse.length === 0) {
                  showToast("Chưa có Mã đề xáo (3 số). Cô hãy vào Tab 1 → Xáo mã đề từ Đề gốc trước khi phát nhé!");
                  return;
                }
                const res = assignExamCodesByClassGroups({
                  classId: selectedCls.id,
                  className: selectedCls.name,
                  students: selectedCls.students,
                  groups: classGroups,
                  paperCodes: codesToUse,
                });
                setDistWarnings(res.duplicateWarnings);

                const nextDist: OmrClassDistribution = {
                  classId: selectedCls.id,
                  className: selectedCls.name,
                  isPublished: autoPublish ? true : Boolean(existingDist?.isPublished),
                  publishedAt: autoPublish ? Date.now() : existingDist?.publishedAt ?? null,
                  paperCodes: codesToUse,
                  assignments: res.assignments,
                };
                const prevList = activeExam.distributions || [];
                const idx = prevList.findIndex(
                  (d) => d.classId === selectedCls.id || d.className === selectedCls.name
                );
                const nextList = [...prevList];
                if (idx >= 0) nextList[idx] = nextDist;
                else nextList.push(nextDist);

                const updated: OmrExam = { ...activeExam, distributions: nextList };
                setActiveExam(updated);
                await handleSaveExam(updated, true);
                showToast(
                  autoPublish
                    ? `📢 Đã phát đề theo nhóm cho lớp ${selectedCls.name} (${res.assignments.length} HS • ${res.groupCount} nhóm)!`
                    : `🔀 Đã chia mã đề không trùng trong nhóm cho lớp ${selectedCls.name} (${res.groupCount} nhóm).`
                );
              };

              const handleTogglePublishDist = async (publish: boolean) => {
                if (!selectedCls) return;
                if (publish && (!existingDist || existingDist.assignments.length === 0)) {
                  await handleGenerateGroupDist(true);
                  return;
                }
                const prevList = activeExam.distributions || [];
                const nextList = prevList.map((d) =>
                  d.classId === selectedCls.id || d.className === selectedCls.name
                    ? { ...d, isPublished: publish, publishedAt: publish ? Date.now() : null }
                    : d
                );
                const updated: OmrExam = { ...activeExam, distributions: nextList };
                setActiveExam(updated);
                await handleSaveExam(updated, true);
                showToast(
                  publish
                    ? `📢 Đã mở phát đề cho lớp ${selectedCls.name} — học sinh vào Sổ học tập sẽ thấy ngay mã đề của mình!`
                    : `🔒 Đã thu hồi / đóng đề lớp ${selectedCls.name}.`
                );
              };

              // Gom bảng xem trước theo từng nhóm
              const groupedPreview = new Map<string, typeof existingDist extends undefined ? never : NonNullable<typeof existingDist>["assignments"]>();
              (existingDist?.assignments || []).forEach((a) => {
                const g = a.groupName || "Chưa phân nhóm";
                const arr = groupedPreview.get(g) || [];
                arr.push(a);
                groupedPreview.set(g, arr);
              });
              const groupNames = Array.from(groupedPreview.keys()).sort((a, b) =>
                a.localeCompare(b, "vi", { numeric: true })
              );

              return (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                          <Users className="w-5 h-5 text-indigo-600 dark:text-cyan-400" />
                          <span>Phát đề kiểm tra theo Nhóm (Không trùng mã đề trong cùng nhóm)</span>
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          Hệ thống tự đọc phân nhóm hiện tại của lớp và phát mỗi thành viên trong nhóm một mã đề khác nhau. Học sinh mở <strong>Sổ học tập</strong> sẽ thấy đúng mã đề của mình (không kèm đáp án).
                        </p>
                      </div>
                      {existingDist?.isPublished && (
                        <span className="self-start lg:self-center px-3 py-1.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 whitespace-nowrap">
                          ● ĐANG PHÁT ĐỀ CHO LỚP {selectedCls?.name}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Chọn lớp */}
                      <div className="space-y-2">
                        <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          1. Chọn lớp học cần phát đề
                        </label>
                        <select
                          value={selectedCls?.id || ""}
                          onChange={(e) => {
                            setDistClassId(e.target.value);
                            setDistWarnings([]);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                        >
                          {classesList.length === 0 && <option value="">-- Chưa tải được danh sách lớp --</option>}
                          {classesList.map((cls) => {
                            const d = (activeExam.distributions || []).find(
                              (x) => x.classId === cls.id || x.className === cls.name
                            );
                            return (
                              <option key={cls.id} value={cls.id}>
                                Lớp {cls.name} ({cls.students.length} HS){d?.isPublished ? " — [ĐANG PHÁT ĐỀ]" : ""}
                              </option>
                            );
                          })}
                        </select>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            ref={rosterFileInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={(e) => handleImportRosterExcel(e.target.files)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => rosterFileInputRef.current?.click()}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Nhập danh sách lớp (.xlsx)</span>
                          </button>
                          <span className="text-[11px] text-slate-500">
                            Cột Excel: Họ và tên, Lớp, SBD/Mã định danh, Nhóm
                          </span>
                        </div>
                      </div>

                      {/* Chọn các mã đề xáo sẽ phát (KHÔNG bao gồm Đề gốc 0901, 0902...) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            2. Chọn Mã đề xáo sẽ phát ({effectiveCodes.length}/{distributablePapers.length} mã — đã ẩn Đề gốc)
                          </label>
                          {distributablePapers.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setDistPaperCodes(distributableCodes)}
                              className="min-h-[44px] px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              Chọn tất cả
                            </button>
                          )}
                        </div>
                        {distributablePapers.length === 0 ? (
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Chưa có <strong>Mã đề xáo (3 số)</strong> nào. Hệ thống không phát Đề gốc cho học sinh.
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab("CONFIG")}
                              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold cursor-pointer"
                            >
                              Qua Tab 1 để Xáo mã đề
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {distributablePapers.map((p) => {
                              const checked = effectiveCodes.includes(p.examCode);
                              return (
                                <button
                                  key={p.examCode}
                                  type="button"
                                  title={`${p.examCode} • ${p.label}`}
                                  onClick={() => {
                                    const base = effectiveCodes;
                                    const next = base.includes(p.examCode)
                                      ? base.filter((c) => c !== p.examCode)
                                      : [...base, p.examCode];
                                    setDistPaperCodes(next);
                                  }}
                                  className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-mono font-black border transition cursor-pointer ${
                                    checked
                                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                      : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  }`}
                                >
                                  {checked ? "✓ " : ""}{p.examCode}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Nút hành động */}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={!selectedCls || effectiveCodes.length === 0}
                        onClick={() => handleGenerateGroupDist(false)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>Chia / Xáo lại mã đề theo Nhóm</span>
                      </button>

                      {!existingDist?.isPublished ? (
                        <button
                          type="button"
                          disabled={!selectedCls || effectiveCodes.length === 0}
                          onClick={() => handleTogglePublishDist(true)}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-4 h-4" />
                          <span>Phát bài cho lớp {selectedCls?.name || ""}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleTogglePublishDist(false)}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer"
                        >
                          <Lock className="w-4 h-4" />
                          <span>Thu hồi / Đóng đề lớp {selectedCls?.name || ""}</span>
                        </button>
                      )}

                      {existingDist && existingDist.assignments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const clsNameStr = selectedCls?.name || existingDist.className || "";
                            const mCls = String(clsNameStr).match(/(\d{1,2})\s*[/.\-A-Za-z]\s*(\d{1,2})/);
                            const clsCode4 = mCls
                              ? `${mCls[1].padStart(2, "0")}${mCls[2].padStart(2, "0")}`
                              : "";
                            const getLastName = (full: string) => {
                              const parts = String(full || "").trim().split(/\s+/);
                              return parts[parts.length - 1] || "";
                            };
                            const mapRow = (a: (typeof existingDist.assignments)[number], idx: number) => ({
                              STT: idx + 1,
                              "Nhóm": a.groupName || "Chưa phân nhóm",
                              "Họ và tên": a.studentName,
                              "Lớp": a.className || clsNameStr,
                              "Mã lớp": clsCode4,
                              "Mã định danh": a.systemId || a.studentId || "",
                              "SBD (8 số cuối)": a.sbd8 || "",
                              "Mã đề": a.examCode,
                              "Ký nhận": "",
                            });

                            const byGroup = [...existingDist.assignments].sort(
                              (a, b) =>
                                String(a.groupName || "").localeCompare(String(b.groupName || ""), "vi", {
                                  numeric: true,
                                }) ||
                                getLastName(a.studentName).localeCompare(getLastName(b.studentName), "vi") ||
                                a.studentName.localeCompare(b.studentName, "vi")
                            );
                            const byName = [...existingDist.assignments].sort(
                              (a, b) =>
                                getLastName(a.studentName).localeCompare(getLastName(b.studentName), "vi") ||
                                a.studentName.localeCompare(b.studentName, "vi")
                            );

                            const colWidths = [
                              { wch: 5 },
                              { wch: 12 },
                              { wch: 26 },
                              { wch: 8 },
                              { wch: 10 },
                              { wch: 20 },
                              { wch: 15 },
                              { wch: 10 },
                              { wch: 14 },
                            ];
                            const wsGroup = XLSX.utils.json_to_sheet(byGroup.map(mapRow));
                            wsGroup["!cols"] = colWidths;
                            const wsName = XLSX.utils.json_to_sheet(byName.map(mapRow));
                            wsName["!cols"] = colWidths;

                            const wb = XLSX.utils.book_new();
                            XLSX.utils.book_append_sheet(wb, wsGroup, "Theo_Nhom");
                            XLSX.utils.book_append_sheet(wb, wsName, "Theo_Ten_ABC");
                            const safeCls = clsNameStr.replace(/[^a-zA-Z0-9_-]/g, "_");
                            XLSX.writeFile(
                              wb,
                              `DanhSach_PhatDe_Lop_${safeCls}_${activeExam.examDate || "omr"}.xlsx`
                            );
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer"
                          title="Xuất Excel danh sách phát đề (2 sheet: Theo Nhóm & Theo Tên A-Z) gồm Mã định danh, SBD, Mã lớp, Họ tên, Mã đề"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                          <span>Xuất Excel danh sách phát đề</span>
                        </button>
                      )}

                      {existingDist && existingDist.assignments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const ok = openPrintableStudentExamSlipsWindow({
                              exam: activeExam,
                              className: selectedCls?.name || existingDist.className || "",
                              assignments: existingDist.assignments,
                            });
                            if (!ok) {
                              setStatusBanner("Trình duyệt đang chặn popup. Cô cho phép popup để in Thẻ Mã đề + Mẫu tô nhé!");
                            }
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer"
                          title="In / Xuất PDF Thẻ Mã đề + Mẫu tô OMR (4 thẻ/trang A4, có ô lọc nhanh từng học sinh) cho học sinh máy tính hỏng không vào lớp được"
                        >
                          <Printer className="w-4 h-4" />
                          <span>In Thẻ Mã đề + Mẫu tô (HS máy hỏng)</span>
                        </button>
                      )}
                    </div>

                    {distWarnings.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs space-y-1">
                        <div className="font-black flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>Cảnh báo sĩ số nhóm vượt số lượng mã đề:</span>
                        </div>
                        {distWarnings.map((w, i) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bảng phân công chi tiết theo từng nhóm */}
                  {existingDist && existingDist.assignments.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {groupNames.map((gName) => {
                        const members = groupedPreview.get(gName) || [];
                        const codeSet = new Set(members.map((m) => m.examCode));
                        const hasDup = gName !== "Chưa phân nhóm" && codeSet.size < members.length;
                        return (
                          <div
                            key={gName}
                            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                                {gName} ({members.length} HS)
                              </span>
                              {hasDup ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                                  ⚠ Thiếu mã đề
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                                  ✓ Không trùng đề
                                </span>
                              )}
                            </div>
                            <div className="space-y-1.5">
                              {members.map((m, idx) => (
                                <div
                                  key={`${m.studentId}_${idx}`}
                                  className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-900/70"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                      {m.studentName}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-500">
                                      SBD: {m.sbd8 || "—"}
                                    </div>
                                  </div>
                                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 font-mono font-black text-xs">
                                    Mã {m.examCode}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Bấm <strong>Chia / Xáo lại mã đề theo Nhóm</strong> hoặc <strong>Phát bài cho lớp</strong> để hệ thống tự động gán mã đề không trùng nhau trong từng nhóm của lớp {selectedCls?.name || ""}.
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ================= TAB 3: UPLOAD & QUÉT CHẤM PHIẾU OMR (v32.0) ================= */}
            {activeTab === "SCAN" && (
              <div className="space-y-4">
                {/* Khu vực Upload */}
                <div className="bg-white dark:bg-[#111827] border-2 border-dashed border-indigo-300 dark:border-indigo-700 rounded-2xl p-5 flex flex-col lg:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black">
                        Tải lên File PDF hoặc Ảnh chụp Phiếu Trả Lời Trắc Nghiệm (EduTeam v1.0 &amp; v32.0)
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Chấm trực tiếp trên trình duyệt — không làm chậm máy chủ, hỗ trợ quét hàng loạt 40–50 phiếu/lần.
                      </p>
                    </div>
                  </div>

                  <div className="w-full lg:w-auto min-w-0 flex items-center gap-2 flex-wrap">
                    <select
                      value={scanTemplate}
                      onChange={(e) => setScanTemplate(e.target.value as OmrTemplateType)}
                      className="w-full sm:w-auto max-w-full min-h-[44px] px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-200 text-xs font-extrabold"
                      title="Chọn mẫu phiếu tô đang dùng để quét chấm chính xác nhất"
                    >
                      <option value="EDUTEAM_V1">Mẫu Phiếu EduTeam v1.0 (Cân đối • Khuyên dùng)</option>
                      <option value="V32">Mẫu Phiếu cũ v32.0 (Azota)</option>
                    </select>
                    <select
                      value={pdfPageMode}
                      onChange={(e) => setPdfPageMode(e.target.value as any)}
                      className="w-full sm:w-auto max-w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold"
                      title="Chế độ tách trang PDF khi scan nhiều phiếu"
                    >
                      <option value="EVERY_1">PDF 1 trang / 1 HS (chấm mọi trang)</option>
                      <option value="EVERY_4">PDF mẫu 4 trang / 1 HS (lấy trang 1, 5, 9...)</option>
                      <option value="FIRST_ONLY">Chỉ chấm trang 1 của mỗi PDF</option>
                    </select>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,image/*"
                      onChange={(e) => handleFilesUpload(e.target.files)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={scanning || Boolean(activeExam.isLocked)}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full sm:w-auto justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-700 hover:to-cyan-700 text-white text-xs sm:text-sm font-black flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <ScanLine className="w-4 h-4" />
                      <span>
                        {activeExam.isLocked
                          ? "Đã chốt khóa — Không thể tải thêm"
                          : scanning
                          ? scanProgress || "Đang chấm..."
                          : "Chọn file PDF / Ảnh để chấm"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Đối soát 2 cột giống Azota */}
                {activeExam.sheets.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Cột trái: Danh sách phiếu + Ảnh chấm trực quan */}
                    <div className="lg:col-span-7 space-y-4">
                      {/* Danh sách phiếu cuộn ngang */}
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {activeExam.sheets.map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => setSelectedSheetId(sh.id)}
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-left shrink-0 transition cursor-pointer ${
                              selectedSheet?.id === sh.id
                                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                                : "bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800"
                            }`}
                          >
                            <div className="text-xs font-black flex items-center gap-1.5">
                              <span>{sh.studentName}</span>
                              {sh.warnings.length > 0 && <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
                            </div>
                            <div className="text-[11px] opacity-85">
                              SBD: {sh.sbd || "---"} • Đề {sh.examCode || "---"} • <strong>{sh.totalScore}đ</strong>
                            </div>
                          </button>
                        ))}
                      </div>

                      {/* Thanh hiệu chỉnh vi lệch (Azota Calibration) */}
                      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-extrabold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                            <SlidersHorizontal className="w-4 h-4 text-indigo-500" />
                            Tinh chỉnh khung quét (nếu máy scan bị lệch nhẹ)
                          </span>
                          <button
                            type="button"
                            disabled={Boolean(activeExam.isLocked)}
                            onClick={handleRescanSelectedSheet}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Quét lại phiếu này</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
                          <label className="space-y-1">
                            <span className="font-bold">Lệch ngang X: {(calibration.offsetX * 100).toFixed(1)}%</span>
                            <input
                              type="range"
                              min={-0.025}
                              max={0.025}
                              step={0.001}
                              value={calibration.offsetX}
                              onChange={(e) => setCalibration({ ...calibration, offsetX: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Lệch dọc Y: {(calibration.offsetY * 100).toFixed(1)}%</span>
                            <input
                              type="range"
                              min={-0.025}
                              max={0.025}
                              step={0.001}
                              value={calibration.offsetY}
                              onChange={(e) => setCalibration({ ...calibration, offsetY: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Độ đậm mực: {Math.round(calibration.fillThreshold * 100)}%</span>
                            <input
                              type="range"
                              min={0.12}
                              max={0.42}
                              step={0.01}
                              value={calibration.fillThreshold}
                              onChange={(e) => setCalibration({ ...calibration, fillThreshold: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Ảnh chấm trực quan */}
                      {selectedSheet && (
                        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 overflow-hidden">
                          <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                            <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                              Ảnh đối chứng phiếu làm bài:
                            </span>
                            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 gap-1">
                              <button
                                type="button"
                                onClick={() => setEvidenceViewMode("graded")}
                                className={`min-h-[44px] px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                                  evidenceViewMode === "graded"
                                    ? "bg-indigo-600 text-white"
                                    : "text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                Ảnh đã chấm
                              </button>
                              <button
                                type="button"
                                onClick={() => setEvidenceViewMode("orig")}
                                className={`min-h-[44px] px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                                  evidenceViewMode === "orig"
                                    ? "bg-indigo-600 text-white"
                                    : "text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                Ảnh phiếu gốc
                              </button>
                            </div>
                          </div>
                          {(evidenceViewMode === "orig"
                            ? origPreviewMap[selectedSheet.id]
                            : previewMap[selectedSheet.id]) ? (
                            <img
                              src={
                                evidenceViewMode === "orig"
                                  ? origPreviewMap[selectedSheet.id]
                                  : previewMap[selectedSheet.id]
                              }
                              alt={`Phiếu ${evidenceViewMode === "orig" ? "gốc" : "đã chấm"} ${selectedSheet.studentName}`}
                              className="w-full h-auto rounded-xl border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="p-8 text-center text-xs text-slate-500">
                              Phiếu từ đợt chấm cũ chưa lưu ảnh đối chứng trên máy chủ. Cô vẫn có thể kiểm tra đầy đủ đáp án ở cột bên phải.
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Cột phải: Kiểm duyệt & chỉnh tay 1 chạm */}
                    {selectedSheet && (
                      <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-black text-slate-900 dark:text-white">
                              {selectedSheet.studentName}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {selectedSheet.className} • Mã HS: {selectedSheet.studentCode || "---"} • {selectedSheet.examLabel}
                            </p>
                          </div>
                          <div className="text-right">
                            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                              {selectedSheet.totalScore}
                              <span className="text-xs text-slate-400">/{selectedSheet.maxScore}</span>
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                                selectedSheet.isReleased
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
                                  : "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200"
                              }`}
                            >
                              {selectedSheet.isReleased ? "Đã trả bài" : "Chưa trả (Chỉ GV thấy)"}
                            </span>
                          </div>
                        </div>

                        {selectedSheet.warnings.length > 0 && (
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                            {selectedSheet.warnings.map((w, i) => (
                              <div key={i} className="flex items-start gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Lý do hiệu chỉnh thủ công (ghi vào Nhật ký hậu kiểm Audit Log) */}
                        {!activeExam.isLocked && (
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5">
                            <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                              Lý do sửa tay (tự ghi vào Nhật ký hậu kiểm):
                            </label>
                            <input
                              type="text"
                              value={manualEditReason}
                              onChange={(e) => setManualEditReason(e.target.value)}
                              placeholder="VD: Học sinh tẩy không sạch, tô mờ..."
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {["Tô mờ", "Học sinh tẩy không sạch", "Máy nhận diện nhầm", "Cập nhật điểm tự luận"].map(
                                (preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setManualEditReason(preset)}
                                    className="min-h-[44px] px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 inline-flex items-center cursor-pointer"
                                  >
                                    {preset}
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        {/* Sửa SBD / Mã đề / Điểm tự luận */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">SBD (8 số cuối)</label>
                            <input
                              type="text"
                              maxLength={8}
                              value={selectedSheet.sbd}
                              onChange={(e) => updateSheetAndRegrade(selectedSheet.id, { sbd: e.target.value })}
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-black"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Mã đề (3–4 số)</label>
                            <input
                              type="text"
                              maxLength={4}
                              value={selectedSheet.examCode}
                              onChange={(e) =>
                                updateSheetAndRegrade(selectedSheet.id, {
                                  examCode: e.target.value.replace(/\D/g, ""),
                                })
                              }
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-black"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Điểm tự luận</label>
                            <input
                              type="number"
                              step="0.25"
                              min="0"
                              value={selectedSheet.essayScore}
                              onChange={(e) =>
                                updateSheetAndRegrade(selectedSheet.id, { essayScore: Number(e.target.value) || 0 })
                              }
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-black"
                            />
                          </div>
                        </div>

                        {/* Chỉnh nhanh Phần I */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-black">
                            <span>Phần I ({selectedSheet.part1CorrectCount}/12 câu)</span>
                            <span className="text-indigo-600 dark:text-indigo-400">{selectedSheet.part1Score}đ</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {selectedSheet.gradedPart1.map((g) => (
                              <div
                                key={g.number}
                                className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1 text-[11px] ${
                                  g.isCorrect
                                    ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800"
                                    : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800"
                                }`}
                              >
                                <span className="font-bold shrink-0">C{g.number}:</span>
                                <div className="flex items-center gap-1">
                                  {(["A", "B", "C", "D"] as Part1Choice[]).map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        updateSheetAndRegrade(selectedSheet.id, {
                                          part1Answers: {
                                            ...selectedSheet.part1Answers,
                                            [g.number]: g.selected === opt ? "" : opt,
                                          },
                                        })
                                      }
                                      className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-black cursor-pointer ${
                                        g.selected === opt
                                          ? g.isCorrect
                                            ? "bg-emerald-600 text-white"
                                            : "bg-rose-600 text-white"
                                          : "bg-white/80 dark:bg-slate-900 text-slate-600 dark:text-slate-400"
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Chỉnh nhanh Phần II */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-black">
                            <span>Phần II ({selectedSheet.part2CorrectItemCount}/16 ý Đ/S)</span>
                            <span className="text-indigo-600 dark:text-indigo-400">{selectedSheet.part2Score}đ</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {selectedSheet.gradedPart2.map((q) => (
                              <div
                                key={q.number}
                                className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5"
                              >
                                <div className="text-[11px] font-black flex justify-between">
                                  <span>Câu {q.number}</span>
                                  <span className="text-indigo-600 dark:text-indigo-400">{q.points}đ</span>
                                </div>
                                {q.items.map((sub) => (
                                  <div key={sub.key} className="flex items-center justify-between text-[11px]">
                                    <span className={sub.isCorrect ? "text-emerald-700 dark:text-emerald-300 font-bold" : "text-rose-700 dark:text-rose-300 font-bold"}>
                                      {sub.key}) {sub.isCorrect ? "✓" : "✗"}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {(["D", "S"] as Part2Choice[]).map((opt) => (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() => {
                                            const curQ = selectedSheet.part2Answers[q.number] || { a: "", b: "", c: "", d: "" };
                                            updateSheetAndRegrade(selectedSheet.id, {
                                              part2Answers: {
                                                ...selectedSheet.part2Answers,
                                                [q.number]: {
                                                  ...curQ,
                                                  [sub.key]: sub.selected === opt ? "" : opt,
                                                },
                                              },
                                            });
                                          }}
                                          className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-black cursor-pointer ${
                                            sub.selected === opt
                                              ? sub.isCorrect
                                                ? "bg-emerald-600 text-white"
                                                : "bg-rose-600 text-white"
                                              : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                          }`}
                                        >
                                          {opt === "D" ? "Đ" : "S"}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Nhật ký hiệu chỉnh thủ công (Audit Log) */}
                        {(selectedSheet.auditLog?.length || 0) > 0 && (
                          <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-black text-amber-900 dark:text-amber-200">
                              <span>Nhật ký sửa tay ({selectedSheet.auditLog!.length} lượt)</span>
                              <span className="text-[10px] font-semibold opacity-80">Hậu kiểm TT 89 / CV 8709</span>
                            </div>
                            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                              {[...(selectedSheet.auditLog || [])].reverse().map((log) => (
                                <div
                                  key={log.id}
                                  className="px-2 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-amber-200/70 dark:border-amber-900/50 text-[10px] space-y-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2 font-bold text-slate-800 dark:text-slate-100">
                                    <span>
                                      {log.questionLabel}:{" "}
                                      <span className="text-rose-600 dark:text-rose-400 line-through">{log.beforeValue || "(trống)"}</span>
                                      {" → "}
                                      <span className="text-emerald-700 dark:text-emerald-300">{log.afterValue || "(trống)"}</span>
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-500 shrink-0">
                                      {new Date(log.editedAt).toLocaleString("vi-VN")}
                                    </span>
                                  </div>
                                  <div className="text-slate-600 dark:text-slate-400">
                                    Lý do: <span className="font-semibold text-slate-800 dark:text-slate-200">{log.reason}</span> • GV: {log.editedBy}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Hành động từng phiếu */}
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          {selectedSheet.isReleased ? (
                            <button
                              type="button"
                              onClick={() => handleReleaseAction("UNRELEASE_ONE", selectedSheet.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Lock className="w-4 h-4" />
                              <span>Thu hồi bài</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleReleaseAction("RELEASE_ONE", selectedSheet.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              <Send className="w-4 h-4" />
                              <span>📢 Trả bài cho HS này</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(activeExam.isLocked)}
                            onClick={() => handleDeleteSheet(selectedSheet.id)}
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title={activeExam.isLocked ? "Đợt chấm đã chốt khóa — không thể xóa phiếu" : "Xóa phiếu này"}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 3: BẢNG ĐIỂM, XUẤT EXCEL & TRẢ BÀI ================= */}
            {activeTab === "RESULTS" && (
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={filterClass}
                      onChange={(e) => setFilterClass(e.target.value)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold"
                    >
                      <option value="ALL">Tất cả các lớp ({activeExam.sheets.length})</option>
                      {classOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterExamCode}
                      onChange={(e) => setFilterExamCode(e.target.value)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold"
                    >
                      <option value="ALL">Tất cả mã đề</option>
                      {activeExam.papers.map((p) => (
                        <option key={p.examCode} value={p.examCode}>
                          {p.examCode} ({p.label})
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterRelease}
                      onChange={(e) => setFilterRelease(e.target.value as any)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold"
                    >
                      <option value="ALL">Mọi trạng thái</option>
                      <option value="RELEASED">Đã trả bài</option>
                      <option value="DRAFT">Chưa trả bài</option>
                      <option value="EDITED">Có sửa tay (Nhật ký sửa tay)</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={saving || filteredSheets.length === 0}
                      onClick={() => handleReleaseAction("RELEASE_ALL")}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>📢 Trả bài {filterClass === "ALL" ? "cả lớp" : `lớp ${filterClass}`}</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving || filteredSheets.length === 0}
                      onClick={() => handleReleaseAction("UNRELEASE_ALL")}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Thu hồi</span>
                    </button>
                    <button
                      type="button"
                      disabled={filteredSheets.length === 0}
                      onClick={handleExportExcel}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>Xuất Excel</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingPdfZip || filteredSheets.length === 0}
                      onClick={async () => {
                        if (!activeExam || filteredSheets.length === 0) return;
                        try {
                          setExportingPdfZip(true);
                          setExportPdfProgress(`0/${filteredSheets.length}`);
                          const count = await exportClassOmrPdfsAsZip({
                            exam: activeExam,
                            sheets: filteredSheets,
                            classLabel: filterClass,
                            onProgress: (done, total) => setExportPdfProgress(`${done}/${total}`),
                          });
                          showToast(
                            `📦 Đã xuất file ZIP gồm ${count} file PDF bài làm (mỗi học sinh 1 file giữ nguyên mã đề)!`
                          );
                        } catch (err: any) {
                          alert("Lỗi khi xuất ZIP PDF: " + (err?.message || "Không xác định"));
                        } finally {
                          setExportingPdfZip(false);
                          setExportPdfProgress("");
                        }
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                      title="Xuất file ZIP chứa toàn bộ bài làm dạng PDF (mỗi học sinh 1 file riêng, đầy đủ dữ liệu như bên học sinh nhận, giữ nguyên thứ tự theo mã đề)"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {exportingPdfZip
                          ? `Đang xuất PDF (${exportPdfProgress})...`
                          : `Xuất PDF ${filterClass === "ALL" ? "cả lớp" : `lớp ${filterClass}`} (ZIP)`}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingArchive || activeExam.sheets.length === 0}
                      onClick={handleExportArchiveZip}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                      title="Xuất gói hồ sơ hậu kiểm OMR (.zip) gồm ảnh gốc, ảnh đã chấm, kết quả CSV, nhật ký sửa tay, đáp án các mã đề & checksum SHA-256"
                    >
                      <Archive className="w-4 h-4" />
                      <span>{exportingArchive ? "Đang đóng gói..." : "Xuất gói hậu kiểm (ZIP)"}</span>
                    </button>
                    {!activeExam.isLocked ? (
                      <button
                        type="button"
                        disabled={lockingExam || activeExam.sheets.length === 0}
                        onClick={() => setShowLockConfirmModal(true)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                        title="Chốt & Khóa đợt chấm OMR sang chế độ Chỉ đọc kèm mã băm SHA-256 theo TT 89/2026 & CV 8709"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Chốt &amp; Khóa đợt chấm</span>
                      </button>
                    ) : (
                      <span className="min-h-[44px] px-3.5 py-2 rounded-xl bg-teal-100 dark:bg-teal-900/50 text-teal-900 dark:text-teal-200 border border-teal-300 dark:border-teal-700 text-xs font-black flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        <span>Đã khóa (Chỉ đọc)</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-3 font-extrabold">STT</th>
                        <th className="py-2.5 px-3 font-extrabold">Học sinh</th>
                        <th className="py-2.5 px-3 font-extrabold">Lớp</th>
                        <th className="py-2.5 px-3 font-extrabold">SBD (8 số)</th>
                        <th className="py-2.5 px-3 font-extrabold">Mã đề</th>
                        <th className="py-2.5 px-3 font-extrabold text-center">Phần I</th>
                        <th className="py-2.5 px-3 font-extrabold text-center">Phần II</th>
                        <th className="py-2.5 px-3 font-extrabold text-center">Tự luận</th>
                        <th className="py-2.5 px-3 font-extrabold text-center">Tổng điểm</th>
                        <th className="py-2.5 px-3 font-extrabold text-center">Trạng thái</th>
                        <th className="py-2.5 px-3 font-extrabold text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredSheets.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="py-8 text-center text-slate-500">
                            Chưa có phiếu bài làm nào phù hợp bộ lọc.
                          </td>
                        </tr>
                      ) : (
                        filteredSheets.map((sh, idx) => (
                          <tr key={sh.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                            <td className="py-2.5 px-3 font-bold">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                              <div>{sh.studentName}</div>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                {sh.studentCode && (
                                  <span className="text-[10px] text-slate-500">{sh.studentCode}</span>
                                )}
                                {(sh.isManuallyEdited || (sh.auditLog?.length || 0) > 0) && (
                                  <span
                                    className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-[10px] font-extrabold"
                                    title="Phiếu có hiệu chỉnh thủ công trong Nhật ký sửa tay"
                                  >
                                    ✎ Đã sửa tay ({sh.auditLog?.length || 1})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">{sh.className}</td>
                            <td className="py-2.5 px-3 font-mono font-bold">{sh.sbd || "---"}</td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-200 font-bold">
                                {sh.examCode || "---"}
                              </span>
                              <div className="text-[10px] text-slate-500">{sh.examLabel}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <strong>{sh.part1Score}</strong>
                              <div className="text-[10px] text-slate-500">{sh.part1CorrectCount}/12</div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <strong>{sh.part2Score}</strong>
                              <div className="text-[10px] text-slate-500">{sh.part2CorrectItemCount}/16 ý</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold">{sh.essayScore}</td>
                            <td className="py-2.5 px-3 text-center text-sm font-black text-indigo-700 dark:text-indigo-300">
                              {sh.totalScore}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {sh.isReleased ? (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" /> Đã trả bài
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                                  <Lock className="w-3 h-3" /> Chưa trả
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSheetId(sh.id);
                                    setActiveTab("SCAN");
                                  }}
                                  className="min-h-[44px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Soát</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleReleaseAction(sh.isReleased ? "UNRELEASE_ONE" : "RELEASE_ONE", sh.id)
                                  }
                                  className={`min-h-[44px] px-3 py-1.5 rounded-lg font-extrabold cursor-pointer ${
                                    sh.isReleased
                                      ? "bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                      : "bg-amber-500 hover:bg-amber-600 text-slate-950"
                                  }`}
                                >
                                  {sh.isReleased ? "Thu hồi" : "Trả bài"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal Xem trước & Xuất / In Phiếu OMR EduTeam v1.0 Cân đối */}
      {showPrintSheetModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Xuất / In Phiếu Trả Lời Trắc Nghiệm EduTeam-OMR v1.0 (A4 cân đối)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Bỏ vùng Phần III trống lệch • Xếp Phần I (2 cột × 6 câu) &amp; Phần II (Câu 13–16 ngang hàng) cân xứng • Khớp tâm quét OMR 100%.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintSheetModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                aria-label="Đóng cửa sổ xuất phiếu"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setPrintPages(1)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    printPages === 1
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  Phiếu 1 mặt A4 (Gọn 1 trang)
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPages(2)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    printPages === 2
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  Phiếu 2 mặt A4 (Mặt sau gạch chéo + Tự luận)
                </button>
                <label className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printPrefill}
                    onChange={(e) => setPrintPrefill(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span>Điền sẵn tên kỳ thi &amp; môn</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() =>
                  openPrintOmrSheetWindow({
                    examTitle: activeExam?.title,
                    subject: activeExam?.subject,
                    examDate: activeExam?.examDate,
                    prefillHeader: printPrefill,
                    pages: printPages,
                  })
                }
                className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black flex items-center gap-2 shadow-md cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>In / Lưu thành PDF (A4)</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-slate-200/80 dark:bg-slate-950 flex justify-center">
              <div
                className="w-full max-w-[680px] bg-white rounded-lg shadow-xl overflow-hidden border border-slate-300"
                dangerouslySetInnerHTML={{
                  __html: buildEduTeamOmrPage1Svg({
                    examTitle: activeExam?.title,
                    subject: activeExam?.subject,
                    examDate: activeExam?.examDate,
                    prefillHeader: printPrefill,
                    pages: printPages,
                  }).replace('width="210mm" height="297mm"', 'width="100%" height="auto"'),
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Dán nhanh nội dung câu hỏi */}
      {showPasteQuestionsModal && currentPaper && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                Dán nhanh nội dung câu hỏi cho Mã đề {currentPaper.examCode} ({currentPaper.label})
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteQuestionsModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Mỗi dòng bắt đầu bằng <code>Câu 1: ...</code> đến <code>Câu 16: ...</code> (và <code>a) ...</code>, <code>b) ...</code>, <code>c) ...</code>, <code>d) ...</code> dưới Câu 13–16).
            </p>
            <textarea
              rows={10}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"Câu 1: Thiết bị nào sau đây là thiết bị vào?\nCâu 2: ...\nCâu 13: Khi sử dụng bảng tính điện tử:\na) Hàm SUM dùng để tính tổng\nb) ..."}
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteQuestionsModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleApplyPastedQuestions}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                Áp dụng vào Mã đề {currentPaper.examCode}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xáo đề thành nhiều mã đề từ cùng 1 đề gốc */}
      {showShuffleModal && activeExam && currentPaper && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shuffle className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Xáo nhiều mã đề từ {currentPaper.examCode} ({currentPaper.label})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShuffleModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Mỗi mã đề xáo được lưu thành <strong>một mã đề độc lập</strong> kèm đáp án đã tự động cập nhật. Khi trả bài &amp; xuất PDF, học sinh làm mã đề nào sẽ xem đúng thứ tự câu hỏi và phương án của mã đề đó (không đổi về đề gốc).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Số mã đề tạo thêm
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={shuffleCount}
                  onChange={(e) => setShuffleCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Mã đề bắt đầu (3 số)
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={shuffleStartCode}
                  onChange={(e) => setShuffleStartCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="VD: 102, 202"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Nhãn đề gốc
                </label>
                <input
                  type="text"
                  value={shuffleBaseName}
                  onChange={(e) => setShuffleBaseName(e.target.value)}
                  placeholder="VD: Đề A"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-bold"
                />
              </div>
            </div>

            <div className="space-y-1 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <label className="min-h-[44px] flex items-center gap-2.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={shuffleP1Order}
                  onChange={(e) => setShuffleP1Order(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 shrink-0"
                />
                <span>Xáo thứ tự câu hỏi Phần I (Câu 1 → Câu 12)</span>
              </label>
              <label className="min-h-[44px] flex items-center gap-2.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={shuffleP1Options}
                  onChange={(e) => setShuffleP1Options(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 shrink-0"
                />
                <span>Xáo thứ tự 4 phương án A, B, C, D (tự cập nhật đáp án đúng)</span>
              </label>
              <label className="min-h-[44px] flex items-center gap-2.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={shuffleP2Order}
                  onChange={(e) => setShuffleP2Order(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 shrink-0"
                />
                <span>Xáo thứ tự câu hỏi Phần II (Câu 13 → Câu 16)</span>
              </label>
              <label className="min-h-[44px] flex items-center gap-2.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={shuffleP2SubItems}
                  onChange={(e) => setShuffleP2SubItems(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 shrink-0"
                />
                <span>Xáo thứ tự 4 ý a), b), c), d) trong từng câu Phần II (tự cập nhật Đ/S)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowShuffleModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const existingCodes = activeExam.papers.map((p) => p.examCode);
                  const batch = generateShuffledPaperBatch(currentPaper, existingCodes, {
                    count: shuffleCount,
                    startCode: shuffleStartCode,
                    baseVariantName: shuffleBaseName,
                    shufflePart1Order: shuffleP1Order,
                    shufflePart1Options: shuffleP1Options,
                    shufflePart2Order: shuffleP2Order,
                    shufflePart2SubItems: shuffleP2SubItems,
                  });
                  if (batch.length === 0) {
                    setStatusBanner("Không tạo được mã đề mới (các mã đề đã trùng). Cô hãy đổi Mã đề bắt đầu.");
                    return;
                  }
                  const updatedExam: OmrExam = {
                    ...activeExam,
                    papers: [...activeExam.papers, ...batch],
                  };
                  setActiveExam(updatedExam);
                  setActivePaperCode(batch[0].examCode);
                  setShowShuffleModal(false);
                  handleSaveExam(updatedExam);
                  setStatusBanner(
                    `Đã xáo thành công ${batch.length} mã đề mới (${batch.map((b) => b.examCode).join(", ")}) từ ${currentPaper.examCode} và tự động lưu! Cô có thể bấm "In / PDF Bộ đề" để in phát cho học sinh.`
                  );
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                <span>Tạo {shuffleCount} mã đề xáo &amp; Lưu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Upload Đề (Tải tệp Excel/CSV/Word + Tải mẫu hướng dẫn + Sinh Prompt AI đa năng) */}
      <OmrUploadHubModal
        open={showUploadHubModal}
        parsing={parsingExam}
        defaultSubject={activeExam?.subject || "Tin học"}
        defaultExamCode={currentPaper?.examCode || "0801"}
        onClose={() => setShowUploadHubModal(false)}
        onPickFile={() => examFileInputRef.current?.click()}
        onImportParsedResult={(parsed) => {
          applyParsedExamToActive(parsed);
        }}
      />

      {/* Modal xác nhận Chốt & Khóa đợt chấm OMR (Read-only + SHA-256) */}
      <OmrLockConfirmModal
        open={showLockConfirmModal}
        exam={activeExam}
        locking={lockingExam}
        onCancel={() => setShowLockConfirmModal(false)}
        onConfirm={handleLockExam}
      />
    </div>
  );
}
