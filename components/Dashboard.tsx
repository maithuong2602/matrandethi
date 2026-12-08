import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus, GitGraph, LayoutGrid, ArrowUpRight, Database, FileCheck, Layers, BookOpen, ScanLine } from 'lucide-react';
import { FeatureCardProps } from '../types';
import { getStorageStats } from '../services/database/dbService';
import { ReviewGuideModal } from './ReviewGuideModal';

const WorkspaceCard: React.FC<FeatureCardProps & { badge?: string; step?: string }> = ({
  title,
  description,
  icon,
  to,
  badge,
  step
}) => {
  return (
    <Link
      to={to}
      className="bg-white rounded-2xl p-6 border border-slate-200/90 hover:border-indigo-300 hover:shadow-md transition-all duration-200 flex flex-col justify-between group"
    >
      <div>
        <div className="flex items-center justify-between mb-5">
          <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-700 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors">
            {icon}
          </div>
          <div className="flex items-center gap-2">
            {step && (
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {step}
              </span>
            )}
            {badge && (
              <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-md text-xs font-semibold">
                {badge}
              </span>
            )}
          </div>
        </div>
        <h2 className="text-base font-bold text-slate-900 mb-1.5 group-hover:text-indigo-700 transition-colors">
          {title}
        </h2>
        <p className="text-slate-500 text-sm leading-relaxed">
          {description}
        </p>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-500 group-hover:text-indigo-600 transition-colors">
        <span>Mở không gian làm việc</span>
        <ArrowUpRight size={15} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>
    </Link>
  );
};

const Dashboard: React.FC = () => {
  const [stats, setStats] = useState({ questionCount: 0, examCount: 0, matrixCount: 0 });
  const [isReviewGuideOpen, setIsReviewGuideOpen] = useState(false);

  useEffect(() => {
    setStats(getStorageStats());
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 antialiased flex flex-col">
      {/* Top Minimal Brand Bar */}
      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <span className="font-bold text-slate-900 tracking-tight text-sm">ExamMaster</span>
            <span className="hidden sm:inline-block text-xs text-slate-400 font-medium pl-2 border-l border-slate-200">
              Khảo thí Tin học THCS • CV 7991
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/create-exam"
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              Tạo đề mới
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10">
        {/* Clean Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Công Cụ <span className="text-indigo-600">Quản Lý Đề Thi</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1.5">
            Soạn ngân hàng câu hỏi, xây dựng ma trận đặc tả và xuất bộ hồ sơ kiểm tra chuẩn .docx.
          </p>
        </div>

        {/* Crisp 3-Metric Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-8">
          <Link
            to="/questions"
            className="bg-white rounded-xl p-4 border border-slate-200/80 hover:border-slate-300 transition-colors flex items-center justify-between"
          >
            <div>
              <div className="text-xs font-medium text-slate-500">Ngân hàng câu hỏi</div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">{stats.questionCount}</div>
            </div>
            <Database size={18} className="text-slate-400" />
          </Link>

          <Link
            to="/matrix"
            className="bg-white rounded-xl p-4 border border-slate-200/80 hover:border-slate-300 transition-colors flex items-center justify-between"
          >
            <div>
              <div className="text-xs font-medium text-slate-500">Ma trận đặc tả</div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">{stats.matrixCount}</div>
            </div>
            <Layers size={18} className="text-slate-400" />
          </Link>

          <Link
            to="/create-exam"
            className="bg-white rounded-xl p-4 border border-slate-200/80 hover:border-slate-300 transition-colors flex items-center justify-between"
          >
            <div>
              <div className="text-xs font-medium text-slate-500">Đề thi đã lưu</div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">{stats.examCount}</div>
            </div>
            <FileCheck size={18} className="text-slate-400" />
          </Link>
        </div>

        {/* Clean 2x2 Workspace Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <WorkspaceCard
            to="/questions"
            step="Bước 1"
            title="Tạo Bài Tập & Câu Hỏi"
            description="Quản lý câu hỏi trắc nghiệm và tự luận theo Khối lớp, Bài học và Yêu cầu cần đạt."
            icon={<FilePlus size={20} />}
            badge={`${stats.questionCount} câu`}
          />

          <WorkspaceCard
            to="/matrix"
            step="Bước 2"
            title="Xây Dựng Ma Trận"
            description="Thiết lập Ma trận 16 cột, Bản đặc tả 13 cột và xuất file .docx khổ A4 ngang chuẩn CV 7991."
            icon={<LayoutGrid size={20} />}
            badge={`${stats.matrixCount} bộ`}
          />

          <WorkspaceCard
            to="/create-exam"
            step="Bước 3"
            title="Tạo Đề Thi Từ Ma Trận"
            description="Sinh đề bám sát ma trận, trộn đa mã đề và xuất bộ Đề thi + Hướng dẫn chấm .docx chuẩn."
            icon={<GitGraph size={20} />}
            badge={`${stats.examCount} đề`}
          />

          <WorkspaceCard
            to="/omr"
            step="Bước 4"
            title="Chấm Phiếu OMR & Hậu Kiểm"
            description="Trộn đề 3 số, phát đề theo nhóm, quét phiếu PDF/ảnh trên trình duyệt, khóa SHA-256 & xuất gói hậu kiểm ZIP."
            icon={<ScanLine size={20} />}
            badge="TT 89/2026"
          />

          <button
            type="button"
            onClick={() => setIsReviewGuideOpen(true)}
            className="bg-white rounded-2xl p-6 border border-slate-200/90 hover:border-indigo-300 hover:shadow-md transition-all duration-200 flex flex-col justify-between text-left group cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-700 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors">
                  <BookOpen size={20} />
                </div>
                <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-md text-xs font-semibold">
                  Khối 6–9
                </span>
              </div>
              <h2 className="text-base font-bold text-slate-900 mb-1.5 group-hover:text-indigo-700 transition-colors">
                Hướng Dẫn Ôn Tập Định Kỳ
              </h2>
              <p className="text-slate-500 text-sm leading-relaxed">
                Xuất đề cương ôn tập bám sát YCCĐ bài thi ra Word (Times New Roman 13pt), In A4 hoặc gửi Zalo.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-500 group-hover:text-indigo-600 transition-colors">
              <span>Mở đề cương ôn tập</span>
              <ArrowUpRight size={15} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
          </button>
        </div>
      </main>

      <footer className="py-6 text-center text-slate-400 text-xs">
        ExamMaster Pro • Hệ thống khảo thí Tin học THCS
      </footer>

      <ReviewGuideModal
        isOpen={isReviewGuideOpen}
        onClose={() => setIsReviewGuideOpen(false)}
      />
    </div>
  );
};

export default Dashboard;
