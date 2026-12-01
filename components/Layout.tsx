import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { 
  Home, FilePlus, GitGraph, LayoutGrid, ChevronRight, Settings, Key, 
  Check, X, ExternalLink, RefreshCw, Zap, CheckCircle2, AlertCircle,
  Database, Cloud, Download, Upload, HardDrive, FolderArchive, ShieldCheck, UserCheck, Plus, Trash2, BookOpen
} from 'lucide-react';
import { ReviewGuideModal } from './ReviewGuideModal';
import { getCustomApiKey } from '../services/geminiService';
import { 
  getApiKeyPool, 
  saveApiKeyPool, 
  isOfflineFallbackEnabled, 
  setOfflineFallbackEnabled, 
  testGeminiApiKey,
  FALLBACK_MODELS 
} from '../services/apiKeyService';
import { 
  getDatabaseConfig, 
  saveDatabaseConfig, 
  testDatabaseConnection, 
  syncAllDataToCloud, 
  pullUserDataFromCloud,
  SUPABASE_SETUP_SQL,
  exportFullDatabaseJson,
  importFullDatabaseJson,
  getStorageStats
} from '../services/database/dbService';
import { subscribeExamChange } from '../services/examApprovalService';
import {
  getCurrentUser,
  getAllUsers,
  loginWithGmail,
  preAuthorizeGmailUser,
  toggleTeacherApprovalRight,
  deleteUserById,
  subscribeUserChange,
  isSuperAdmin,
  canApproveExam,
  SUPER_ADMIN_EMAIL
} from '../services/authService';
import { DatabaseConfig, UserProfile } from '../types';

const Layout: React.FC = () => {
  const location = useLocation();
  
  // Modal State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'storage' | 'rbac' | 'api'>('storage');
  
  // Review Guide Modal State
  const [isReviewGuideOpen, setIsReviewGuideOpen] = useState(false);
  const [reviewGuideGrade, setReviewGuideGrade] = useState<'6' | '7' | '8' | '9'>('9');
  const [reviewGuidePeriod, setReviewGuidePeriod] = useState<any>('giua-khi-1');
  
  // Current User & Teacher Permission List
  const [currentUser, setCurrentUserState] = useState<UserProfile>(getCurrentUser());
  const [allUsers, setAllUsersState] = useState<UserProfile[]>(getAllUsers());
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherCanApprove, setNewTeacherCanApprove] = useState(false);
  const [loginEmailInput, setLoginEmailInput] = useState('');

  // Live Storage Stats
  const [stats, setStats] = useState(getStorageStats());

  // Settings State: AI Keys
  const [keysInput, setKeysInput] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.8-flash');
  const [offlineFallback, setOfflineFallback] = useState<boolean>(true);
  const [testingKey, setTestingKey] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Settings State: Database & Sync
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>(getDatabaseConfig());
  const [testingDb, setTestingDb] = useState(false);
  const [testDbResult, setTestDbResult] = useState<{ success: boolean; message: string; latencyMs?: number } | null>(null);
  const [syncingDb, setSyncingDb] = useState(false);
  const [syncDbResult, setSyncDbResult] = useState<{ success: boolean; message: string; counts?: any } | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshStats = () => {
    setStats(getStorageStats());
    setAllUsersState(getAllUsers());
    setCurrentUserState(getCurrentUser());
  };

  useEffect(() => {
    refreshStats();
    const unsubExam = subscribeExamChange(refreshStats);
    const unsubUser = subscribeUserChange((u) => {
      setCurrentUserState(u);
      setAllUsersState(getAllUsers());
      // Khi đổi tài khoản hoặc đăng nhập mới -> tự động tải đúng Ma trận, Đề thi, Câu hỏi của tài khoản đó từ Cloud
      const cfg = getDatabaseConfig();
      if (cfg.provider === 'supabase' && cfg.endpointUrl && cfg.apiKey && u?.email) {
        void pullUserDataFromCloud(u.email).then(() => refreshStats());
      }
    });
    const handleStorage = () => refreshStats();
    const handleCloudStatus = (e: any) => {
      if (e?.detail) setDbConfig(e.detail);
      else setDbConfig(getDatabaseConfig());
    };
    const handleOpenReviewGuide = (e: any) => {
      if (e.detail?.grade) setReviewGuideGrade(e.detail.grade);
      if (e.detail?.period) setReviewGuidePeriod(e.detail.period);
      setIsReviewGuideOpen(true);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('matrix_filesystem_updated', handleStorage);
    window.addEventListener('question_bank_updated', handleStorage);
    window.addEventListener('exam_bank_updated', handleStorage);
    window.addEventListener('cloud_sync_status_changed', handleCloudStatus);
    window.addEventListener('open_review_guide', handleOpenReviewGuide);
    return () => {
      unsubExam();
      unsubUser();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('matrix_filesystem_updated', handleStorage);
      window.removeEventListener('question_bank_updated', handleStorage);
      window.removeEventListener('exam_bank_updated', handleStorage);
      window.removeEventListener('cloud_sync_status_changed', handleCloudStatus);
      window.removeEventListener('open_review_guide', handleOpenReviewGuide);
    };
  }, [location.pathname]);

  // Tự động tải dữ liệu Cloud 1 lần khi vừa mở ứng dụng nếu đã cấu hình Supabase
  useEffect(() => {
    const cfg = getDatabaseConfig();
    const user = getCurrentUser();
    if (cfg.provider === 'supabase' && cfg.endpointUrl && cfg.apiKey && user?.email) {
      void pullUserDataFromCloud(user.email).then(() => refreshStats());
    }
  }, []);

  useEffect(() => {
    if (isSettingsOpen) {
      refreshStats();
      const pool = getApiKeyPool();
      setKeysInput(pool.map(k => k.key).join('\n'));
      setHasApiKey(pool.length > 0 || Boolean(getCustomApiKey()));
      setOfflineFallback(isOfflineFallbackEnabled());
      const storedModel = localStorage.getItem('gemini_model') || 'gemini-3.8-flash';
      setSelectedModel(storedModel);
      setTestResult(null);

      setDbConfig(getDatabaseConfig());
      setTestDbResult(null);
      setSyncDbResult(null);
      setBackupMessage(null);
    } else {
      const active = getCustomApiKey();
      setHasApiKey(Boolean(active));
    }
  }, [isSettingsOpen]);

  const handleSaveSettings = () => {
    const keyLines = keysInput
      .split('\n')
      .map(k => k.trim())
      .filter(Boolean);

    saveApiKeyPool(keyLines);
    setOfflineFallbackEnabled(offlineFallback);
    localStorage.setItem('gemini_model', selectedModel);
    setHasApiKey(keyLines.length > 0);

    saveDatabaseConfig(dbConfig);
    setIsSettingsOpen(false);
  };

  const handleTestConnection = async () => {
    const firstKey = keysInput.split('\n').map(k => k.trim()).filter(Boolean)[0] || getCustomApiKey();
    if (!firstKey) {
      setTestResult({ success: false, message: 'Vui lòng nhập ít nhất 1 API key để kiểm tra.' });
      return;
    }
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await testGeminiApiKey(firstKey);
      setTestResult(res);
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Lỗi không xác định khi kết nối.' });
    } finally {
      setTestingKey(false);
    }
  };

  const handleTestDb = async () => {
    setTestingDb(true);
    setTestDbResult(null);
    try {
      const res = await testDatabaseConnection(dbConfig.endpointUrl || '', dbConfig.apiKey || '');
      setTestDbResult(res);
    } catch (e: any) {
      setTestDbResult({ success: false, message: e.message || 'Lỗi kiểm tra kết nối CSDL.' });
    } finally {
      setTestingDb(false);
    }
  };

  const handleSyncToCloud = async () => {
    setSyncingDb(true);
    setSyncDbResult(null);
    try {
      saveDatabaseConfig(dbConfig);
      const res = await syncAllDataToCloud();
      setSyncDbResult(res);
      setDbConfig(getDatabaseConfig());
    } catch (e: any) {
      setSyncDbResult({ success: false, message: e.message || 'Lỗi đồng bộ đám mây.', counts: undefined });
    } finally {
      setSyncingDb(false);
    }
  };

  const handleExportBackup = () => {
    try {
      const jsonStr = exportFullDatabaseJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `NganHang_DeThi_CauHoi_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupMessage({
        type: 'success',
        text: `Đã tải về tệp sao lưu trọn bộ (${stats.questionCount} câu hỏi, ${stats.examCount} đề thi)!`
      });
    } catch (e: any) {
      setBackupMessage({
        type: 'error',
        text: 'Lỗi sao lưu dữ liệu: ' + e.message
      });
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      if (!content) return;
      const res = importFullDatabaseJson(content, 'merge');
      if (res.success) {
        refreshStats();
        setBackupMessage({ type: 'success', text: res.message });
        window.dispatchEvent(new Event('storage'));
      } else {
        setBackupMessage({ type: 'error', text: res.message });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const getBreadcrumb = () => {
    switch (location.pathname) {
      case '/questions': return 'Thêm & Chuẩn Hóa Câu Hỏi';
      case '/create-exam': return 'Tạo Đề Thi';
      case '/matrix': return 'Xây Dựng Ma Trận';
      default: return '';
    }
  };

  const navItems = [
    { path: '/questions', icon: <FilePlus size={20} />, label: 'Câu Hỏi' },
    { path: '/matrix', icon: <LayoutGrid size={20} />, label: 'Ma Trận' },
    { path: '/create-exam', icon: <GitGraph size={20} />, label: 'Tạo Đề' },
  ];

  return (
    <div className="h-screen bg-gray-50 flex overflow-hidden">
      {/* Sidebar Navigation */}
      <aside className="group w-20 hover:w-60 bg-white shadow-lg flex-shrink-0 flex flex-col border-r border-gray-200 z-50 transition-all duration-300 ease-in-out absolute md:relative h-full">
        <div className="p-4 h-16 border-b border-gray-100 flex items-center justify-center group-hover:justify-start group-hover:px-5 transition-all">
          <Link to="/" className="flex items-center gap-3 text-primary font-bold text-xl overflow-hidden whitespace-nowrap">
            <div className="min-w-[24px]">
               <LayoutGrid className="fill-current w-7 h-7" />
            </div>
            <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200">ExamMaster</span>
          </Link>
        </div>
        
        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto overflow-x-hidden">
          <Link 
            to="/" 
            className="flex items-center gap-3 px-3 py-2.5 text-gray-600 rounded-xl hover:bg-gray-100 transition-colors justify-center group-hover:justify-start"
            title="Trang chủ"
          >
            <Home size={20} className="min-w-[20px]" />
            <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap font-medium text-sm">Trang chủ</span>
          </Link>
          
          <div className="pt-3 pb-1 px-3 text-[10px] font-bold text-gray-400 uppercase tracking-wider text-center group-hover:text-left">
            <span className="hidden group-hover:block">Quy trình 3 bước</span>
            <span className="block group-hover:hidden">•••</span>
          </div>

          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors justify-center group-hover:justify-start text-sm ${
                location.pathname === item.path 
                  ? 'bg-blue-50 text-primary font-bold' 
                  : 'text-gray-600 hover:bg-gray-100 font-medium'
              }`}
              title={item.label}
            >
              <div className="min-w-[20px]">
                {item.icon}
              </div>
              <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap">
                {item.label}
              </span>
            </Link>
          ))}

          {/* Quick Review Guide Button in Sidebar */}
          <button
            onClick={() => {
              setReviewGuideGrade('9');
              setIsReviewGuideOpen(true);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors justify-center group-hover:justify-start text-sm text-indigo-700 hover:bg-indigo-50 font-medium cursor-pointer"
            title="Xuất Hướng Dẫn Ôn Tập Định Kỳ (Khối 6-9)"
          >
            <div className="min-w-[20px]">
              <BookOpen size={20} className="text-indigo-600" />
            </div>
            <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap font-bold">
              Đề Cương Ôn Tập
            </span>
          </button>
        </nav>

        {/* Simple Storage Quick Button in Sidebar Footer */}
        <div className="p-3 border-t border-gray-100">
          <button
            onClick={() => {
              setSettingsTab('storage');
              setIsSettingsOpen(true);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-gray-600 hover:bg-blue-50 hover:text-primary transition-colors justify-center group-hover:justify-start text-xs font-semibold"
            title="Lưu trữ & Sao lưu Ngân hàng"
          >
            <Database size={18} className="min-w-[18px] text-primary" />
            <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap">
              Lưu trữ & Sao lưu
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden ml-20 md:ml-0 transition-all duration-300">
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 flex-shrink-0">
           {/* Breadcrumbs */}
           <div className="flex items-center gap-2 text-sm text-gray-500">
             <Link to="/" className="hover:text-primary transition-colors font-medium">Trang chủ</Link>
             <ChevronRight size={14} />
             <span className="text-gray-900 font-bold">{getBreadcrumb()}</span>
           </div>
           
           {/* Clean Header Right Actions */}
           <div className="flex items-center gap-2.5">
             {/* Account & Permission Pill */}
             <button
               onClick={() => {
                 setSettingsTab('rbac');
                 setIsSettingsOpen(true);
               }}
               className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                 isSuperAdmin(currentUser)
                   ? 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                   : canApproveExam(currentUser)
                   ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                   : 'bg-slate-50 text-gray-700 border-gray-200 hover:bg-gray-100'
               }`}
               title="Quản lý tài khoản & Phân quyền duyệt Ngân hàng đề chung"
             >
               <ShieldCheck size={15} className={isSuperAdmin(currentUser) ? 'text-purple-600' : canApproveExam(currentUser) ? 'text-indigo-600' : 'text-gray-500'} />
               <span className="truncate max-w-[200px]">
                 {isSuperAdmin(currentUser)
                   ? `Admin: ${SUPER_ADMIN_EMAIL}`
                   : canApproveExam(currentUser)
                   ? `GV Duyệt đề: ${currentUser.email || currentUser.name}`
                   : `GV: ${currentUser.email || currentUser.name}`}
               </span>
             </button>

             {/* Direct Storage & Backup Pill */}
             <button
               onClick={() => {
                 setSettingsTab('storage');
                 setIsSettingsOpen(true);
               }}
               className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-50 hover:bg-blue-50 text-gray-700 hover:text-primary border border-gray-200 hover:border-blue-200 rounded-xl text-xs font-semibold transition-all"
               title="Quản lý lưu trữ, sao lưu & khôi phục Ngân hàng Câu hỏi và Đề thi"
             >
               <FolderArchive size={15} className="text-primary" />
               <span>
                 Kho lưu trữ: <strong>{stats.questionCount}</strong> câu • <strong>{stats.examCount}</strong> đề
               </span>
             </button>

             {/* Review Guide Export Button */}
             <button
               onClick={() => {
                 setReviewGuideGrade('9');
                 setIsReviewGuideOpen(true);
               }}
               className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-50 to-indigo-50 hover:from-amber-100 hover:to-indigo-100 text-indigo-900 border border-indigo-200/90 rounded-xl text-xs font-bold transition-all shadow-2xs hover:shadow-xs cursor-pointer"
               title="Xuất Hướng dẫn ôn tập định kỳ cho học sinh các khối 6, 7, 8, 9 (Word, In/PDF, Zalo)"
             >
               <BookOpen size={14} className="text-indigo-600" />
               <span>Hướng Dẫn Ôn Tập</span>
               <span className="px-1.5 py-0.2 bg-indigo-600 text-white rounded-full text-[10px] font-extrabold">6–9</span>
             </button>

              {/* AI Config Badge */}
             <button
               onClick={() => {
                 setSettingsTab('api');
                 setIsSettingsOpen(true);
               }}
               className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                 hasApiKey 
                   ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' 
                   : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
               }`}
               title="Cấu hình khóa AI Gemini & Bộ sinh câu hỏi dự phòng"
             >
               <span className={`w-2 h-2 rounded-full ${hasApiKey ? 'bg-emerald-500' : 'bg-blue-500'}`}></span>
               {hasApiKey ? 'AI Gemini: Sẵn sàng' : 'Chế độ Offline (100%)'}
             </button>

             {/* Settings Icon */}
             <button
               onClick={() => setIsSettingsOpen(true)}
               className="p-2 text-gray-500 hover:text-primary hover:bg-gray-100 rounded-xl transition-colors border border-gray-200/80"
               title="Cài đặt Lưu trữ & AI"
             >
               <Settings size={17} />
             </button>
           </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          <Outlet />
        </main>
      </div>

      {/* Review Guide Modal */}
      <ReviewGuideModal
        isOpen={isReviewGuideOpen}
        onClose={() => setIsReviewGuideOpen(false)}
        initialGrade={reviewGuideGrade}
        initialPeriod={reviewGuidePeriod}
      />

      {/* CLEAN STORAGE & AI SETTINGS MODAL */}
      {isSettingsOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 border border-gray-100 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex justify-between items-center mb-4 border-b pb-3.5">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Database className="text-primary" size={19} /> Trung Tâm Lưu Trữ Ngân Hàng & Cấu Hình AI
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Sao lưu, khôi phục ngân hàng đề thi & câu hỏi đơn giản, an toàn tuyệt đối</p>
              </div>
              <button onClick={() => setIsSettingsOpen(false)} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100">
                <X size={20} />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-200 mb-5 gap-2">
              <button
                type="button"
                onClick={() => setSettingsTab('storage')}
                className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all ${
                  settingsTab === 'storage'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                <FolderArchive size={15} /> Lưu Trữ & Sao Lưu
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab('rbac')}
                className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all ${
                  settingsTab === 'rbac'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                <ShieldCheck size={15} /> Phân Quyền Duyệt Đề (Admin)
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab('api')}
                className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all ${
                  settingsTab === 'api'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                <Key size={15} /> Cấu Hình AI Gemini
              </button>
            </div>

            {/* TAB 2: RBAC & APPROVAL PERMISSIONS */}
            {settingsTab === 'rbac' && (
              <div className="space-y-4">
                {/* Active Account Switcher */}
                <div className="p-3.5 bg-purple-50/60 border border-purple-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <div className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                        <UserCheck size={15} className="text-purple-700" />
                        Tài khoản đang làm việc: <span className="underline">{currentUser.email || currentUser.name}</span>
                      </div>
                      <div className="text-[11px] text-purple-800 mt-0.5">
                        Vai trò: <strong>{isSuperAdmin(currentUser) ? 'Quản trị viên tối cao (Super Admin)' : canApproveExam(currentUser) ? 'Giáo viên có quyền Duyệt đề' : 'Giáo viên bộ môn (Chờ duyệt khi đưa vào kho chung)'}</strong>
                      </div>
                    </div>
                    {!isSuperAdmin(currentUser) && (
                      <button
                        type="button"
                        onClick={() => {
                          loginWithGmail(SUPER_ADMIN_EMAIL, 'Lê Thị Mai Thương');
                          refreshStats();
                        }}
                        className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                      >
                        Chuyển sang Admin ({SUPER_ADMIN_EMAIL})
                      </button>
                    )}
                  </div>

                  {/* Quick Gmail Switcher */}
                  <div className="flex items-center gap-2 pt-2 border-t border-purple-200/60">
                    <input
                      type="email"
                      placeholder="Nhập Gmail để đăng nhập / chuyển tài khoản..."
                      value={loginEmailInput}
                      onChange={(e) => setLoginEmailInput(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 bg-white border border-purple-200 rounded-lg text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!loginEmailInput.trim()) return;
                        loginWithGmail(loginEmailInput.trim());
                        setLoginEmailInput('');
                        refreshStats();
                      }}
                      className="px-3 py-1.5 bg-white hover:bg-purple-100 text-purple-800 border border-purple-300 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Đăng nhập Gmail
                    </button>
                  </div>
                </div>

                {/* Admin Panel for lethimaithuong@gmail.com */}
                <div className="border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">
                        Danh sách Giáo viên & Phân quyền Duyệt Ngân hàng dùng chung
                      </h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Tài khoản Admin gốc (<strong>{SUPER_ADMIN_EMAIL}</strong>) quyết định Giáo viên nào được phép duyệt câu hỏi/đề thi vào Ngân hàng dùng chung.
                      </p>
                    </div>
                  </div>

                  {/* Add Teacher Gmail Form (Enabled for Super Admin) */}
                  {isSuperAdmin(currentUser) && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <div className="text-[11px] font-bold text-slate-700">Thêm / Cấp quyền trước cho Gmail Giáo viên:</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="email"
                          placeholder="Gmail giáo viên (VD: gv.tinhoc@gmail.com)"
                          value={newTeacherEmail}
                          onChange={(e) => setNewTeacherEmail(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Họ tên giáo viên (VD: Cô Nguyễn Thị B)"
                          value={newTeacherName}
                          onChange={(e) => setNewTeacherName(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs outline-none"
                        />
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTeacherCanApprove}
                            onChange={(e) => setNewTeacherCanApprove(e.target.checked)}
                            className="rounded text-primary"
                          />
                          <span>Cho phép GV này <strong>Duyệt đề & câu hỏi</strong> vào Ngân hàng chung</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newTeacherEmail.trim()) return;
                            preAuthorizeGmailUser(
                              newTeacherEmail.trim(),
                              newTeacherCanApprove ? 'reviewer' : 'teacher',
                              newTeacherName.trim() || undefined
                            );
                            setNewTeacherEmail('');
                            setNewTeacherName('');
                            setNewTeacherCanApprove(false);
                            refreshStats();
                          }}
                          className="px-3 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={13} /> Thêm GV
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Users Table */}
                  <div className="divide-y divide-gray-100 max-h-56 overflow-y-auto border border-gray-100 rounded-xl">
                    {allUsers.map((u) => {
                      const isRoot = (u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL;
                      const userHasApprove = isRoot || u.role === 'admin' || u.role === 'reviewer' || u.canApprove === true;
                      return (
                        <div key={u.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 text-xs">
                          <div className="min-w-0">
                            <div className="font-bold text-gray-900 truncate flex items-center gap-1.5">
                              <span>{u.name}</span>
                              {isRoot && (
                                <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded-full text-[10px] font-extrabold">
                                  Admin Gốc
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-500 truncate">{u.email}</div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isRoot ? (
                              <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-bold">
                                Toàn quyền Duyệt & Quản trị
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={!isSuperAdmin(currentUser)}
                                  onClick={() => {
                                    toggleTeacherApprovalRight(u.id, !userHasApprove);
                                    refreshStats();
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                    userHasApprove
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                      : 'bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200'
                                  } ${!isSuperAdmin(currentUser) ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                                  title={isSuperAdmin(currentUser) ? 'Nhấn để Cấp / Thu hồi quyền Duyệt đề' : 'Chỉ Admin lethimaithuong@gmail.com mới được đổi quyền'}
                                >
                                  {userHasApprove ? '✓ Được duyệt đề' : 'Chỉ soạn đề (Chờ duyệt)'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (u.email) {
                                      loginWithGmail(u.email, u.name);
                                      refreshStats();
                                    }
                                  }}
                                  className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[10px] font-bold cursor-pointer"
                                  title="Dùng thử dưới góc nhìn tài khoản này"
                                >
                                  Chọn
                                </button>
                                {isSuperAdmin(currentUser) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteUserById(u.id);
                                      refreshStats();
                                    }}
                                    className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                                    title="Xóa tài khoản"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 1: STORAGE & BACKUP */}
            {settingsTab === 'storage' && (
              <div className="space-y-4">
                {/* Summary Stats */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 bg-blue-50/60 border border-blue-100 rounded-xl text-center">
                    <div className="text-xl font-extrabold text-primary">{stats.questionCount}</div>
                    <div className="text-[11px] font-semibold text-gray-600 mt-0.5">
                      Câu hỏi ({stats.sharedQuestionCount ?? stats.questionCount} đã duyệt)
                    </div>
                  </div>
                  <div className="p-3.5 bg-emerald-50/60 border border-emerald-100 rounded-xl text-center">
                    <div className="text-xl font-extrabold text-emerald-700">{stats.examCount}</div>
                    <div className="text-[11px] font-semibold text-gray-600 mt-0.5">
                      Đề thi ({stats.approvedExamCount ?? 0} dùng chung)
                    </div>
                  </div>
                  <div className="p-3.5 bg-indigo-50/60 border border-indigo-100 rounded-xl text-center">
                    <div className="text-xl font-extrabold text-indigo-700">{stats.matrixCount}</div>
                    <div className="text-[11px] font-semibold text-gray-600 mt-0.5">Khung ma trận</div>
                  </div>
                </div>

                {/* Primary Backup & Restore Box */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">Sao lưu & Khôi phục trọn gói bằng tệp (.json)</h4>
                      <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                        Mọi câu hỏi, ma trận và đề thi được tự động lưu trên trình duyệt. Bạn nên tải tệp sao lưu (.json) về máy hoặc Google Drive để lưu trữ vĩnh viễn và mang sang máy tính khác.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="py-2.5 px-4 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2"
                    >
                      <Download size={15} /> Tải File Sao Lưu (.json)
                    </button>

                    <label className="py-2.5 px-4 bg-white hover:bg-gray-100 text-gray-800 border border-gray-300 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer">
                      <Upload size={15} className="text-primary" /> Khôi Phục / Nhập File (.json)
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportBackup}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {backupMessage && (
                    <div className={`p-2.5 rounded-xl text-xs flex items-center gap-2 border ${
                      backupMessage.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}>
                      {backupMessage.type === 'success' ? <CheckCircle2 size={15} className="text-emerald-600 shrink-0" /> : <AlertCircle size={15} className="text-rose-600 shrink-0" />}
                      <span>{backupMessage.text}</span>
                    </div>
                  )}
                </div>

                {/* Optional Cloud Storage Mode */}
                <div className="border border-gray-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-gray-800">
                      {dbConfig.provider === 'local' ? <HardDrive size={15} className="text-primary" /> : <Cloud size={15} className="text-emerald-600" />}
                      <span>Chế độ lưu trữ: {dbConfig.provider === 'local' ? 'Lưu trực tiếp trên máy (Mặc định)' : 'Đồng bộ Đám mây (Supabase)'}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDbConfig({ ...dbConfig, provider: 'local' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          dbConfig.provider === 'local' ? 'bg-blue-50 text-primary border-blue-200' : 'bg-white text-gray-500 border-gray-200'
                        }`}
                      >
                        Trên máy
                      </button>
                      <button
                        type="button"
                        onClick={() => setDbConfig({ ...dbConfig, provider: 'supabase' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          dbConfig.provider === 'supabase' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-gray-500 border-gray-200'
                        }`}
                      >
                        Đám mây
                      </button>
                    </div>
                  </div>

                  {dbConfig.provider === 'supabase' && (
                    <div className="space-y-2.5 pt-2 border-t border-gray-100">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Supabase Project URL:</label>
                        <input
                          type="url"
                          placeholder="https://xyzcompany.supabase.co"
                          value={dbConfig.endpointUrl || ''}
                          onChange={(e) => setDbConfig({ ...dbConfig, endpointUrl: e.target.value })}
                          className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-mono outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Supabase Anon API Key:</label>
                        <input
                          type="password"
                          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                          value={dbConfig.apiKey || ''}
                          onChange={(e) => setDbConfig({ ...dbConfig, apiKey: e.target.value })}
                          className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-mono outline-none focus:border-primary"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none pt-0.5">
                        <input
                          type="checkbox"
                          checked={!!dbConfig.enableAutoSync}
                          onChange={(e) => {
                            const updated = { ...dbConfig, enableAutoSync: e.target.checked };
                            setDbConfig(updated);
                            saveDatabaseConfig(updated);
                          }}
                          className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                        />
                        <span>Tự động đồng bộ nền mỗi khi lưu Ma trận / Đề thi</span>
                      </label>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleTestDb}
                            disabled={testingDb}
                            className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw size={12} className={testingDb ? 'animate-spin' : ''} />
                            Kiểm tra
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
                              setSyncDbResult({ success: true, message: 'Đã sao chép mã SQL khởi tạo 4 bảng! Hãy dán vào Supabase SQL Editor và bấm Run.' });
                            }}
                            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold cursor-pointer"
                            title="Sao chép đoạn SQL tạo 4 bảng users, questions, matrices, exams trên Supabase"
                          >
                            Sao chép SQL
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              setSyncingDb(true);
                              saveDatabaseConfig(dbConfig);
                              const res = await pullUserDataFromCloud(currentUser.email);
                              setSyncDbResult({ success: res.success, message: res.message });
                              refreshStats();
                              setSyncingDb(false);
                            }}
                            disabled={syncingDb}
                            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                            title="Tải Ma trận, Đề thi và Câu hỏi của tài khoản đang đăng nhập từ đám mây về máy này"
                          >
                            <Download size={12} />
                            Tải về
                          </button>
                          <button
                            type="button"
                            onClick={handleSyncToCloud}
                            disabled={syncingDb}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Cloud size={13} />
                            {syncingDb ? 'Đang đồng bộ...' : 'Đẩy lên mây'}
                          </button>
                        </div>
                      </div>
                      {testDbResult && (
                        <div className={`p-2 rounded-lg text-xs ${testDbResult.success ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
                          {testDbResult.message}
                        </div>
                      )}
                      {syncDbResult && (
                        <div className={`p-2 rounded-lg text-xs ${syncDbResult.success ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
                          {syncDbResult.message}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: AI KEYS */}
            {settingsTab === 'api' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-gray-700">
                      Google Gemini API Key (Mỗi dòng 1 key):
                    </label>
                    <a 
                      href="https://aistudio.google.com/app/apikey" 
                      target="_blank" 
                      rel="noreferrer"
                      className="text-xs text-primary font-bold hover:underline flex items-center gap-1"
                    >
                      Lấy Key miễn phí <ExternalLink size={12} />
                    </a>
                  </div>
                  <textarea 
                    rows={3}
                    className="w-full p-2.5 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-primary outline-none"
                    placeholder="AIzaSy..."
                    value={keysInput}
                    onChange={(e) => setKeysInput(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Mô hình AI Gemini:
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-xl text-xs font-medium outline-none"
                  >
                    {FALLBACK_MODELS.map(m => (
                      <option key={m} value={m}>{m} {m === 'gemini-3.8-flash' ? '(Khuyên dùng)' : ''}</option>
                    ))}
                  </select>
                </div>

                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-start gap-3">
                  <Zap size={16} className="text-primary mt-0.5 shrink-0" />
                  <div className="flex-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-900">Tự động dùng Bộ sinh Sư phạm Offline khi không có API Key</span>
                      <input 
                        type="checkbox"
                        checked={offlineFallback}
                        onChange={(e) => setOfflineFallback(e.target.checked)}
                        className="w-4 h-4 text-primary rounded cursor-pointer"
                      />
                    </div>
                    <p className="text-blue-800/80 mt-0.5">
                      Đảm bảo luôn tạo được câu hỏi chuẩn GDPT 2018 ngay cả khi chưa nhập API Key hoặc mất mạng.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testingKey}
                    className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border border-gray-200"
                  >
                    <RefreshCw size={13} className={testingKey ? 'animate-spin' : ''} />
                    {testingKey ? 'Đang kiểm tra...' : 'Kiểm tra kết nối Key'}
                  </button>
                </div>

                {testResult && (
                  <div className={`p-2.5 rounded-xl text-xs flex items-center gap-2 border ${
                    testResult.success ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}>
                    {testResult.success ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{testResult.message}</span>
                  </div>
                )}
              </div>
            )}

            {/* Footer */}
            <div className="mt-6 flex justify-end gap-2.5 border-t pt-4">
              <button 
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-semibold"
              >
                Đóng
              </button>
              <button 
                type="button"
                onClick={handleSaveSettings}
                className="px-5 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-dark shadow-xs flex items-center gap-1.5"
              >
                <Check size={15} /> Lưu Cài Đặt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Hướng Dẫn Ôn Tập Định Kỳ (Khối 6-9) */}
      <ReviewGuideModal
        isOpen={isReviewGuideOpen}
        onClose={() => setIsReviewGuideOpen(false)}
        initialGrade={reviewGuideGrade}
        initialPeriod={reviewGuidePeriod}
      />
    </div>
  );
};

export default Layout;
