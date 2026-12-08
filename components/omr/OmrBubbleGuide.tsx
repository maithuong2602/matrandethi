"use client";

import React from "react";

interface OmrBubbleGuideProps {
  sbd8: string;
  examCode: string;
}

function renderDigitGridSvg(params: {
  title: string;
  digits: string;
  cols: number;
  accentFill: string;
}) {
  const cleanDigits = String(params.digits || "")
    .replace(/\D/g, "")
    .slice(-params.cols)
    .padStart(params.cols, " ");

  const leftAxisW = 18;
  const padR = 8;
  const colStep = 24;
  const rowStep = 20;
  const headerH = 22;
  const boxY = 26;
  const boxH = 22;
  const gridY0 = 62;
  const r = 7.8;

  const width = leftAxisW + params.cols * colStep + padR;
  const height = gridY0 + 9 * rowStep + 16;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`${params.title}: ${cleanDigits.trim()}`}
    >
      {/* Khung giấy trắng chuẩn phiếu OMR */}
      <rect
        x="1"
        y="1"
        width={width - 2}
        height={height - 2}
        rx="8"
        fill="#ffffff"
        stroke="#cbd5e1"
        strokeWidth="1.2"
      />

      {/* Tiêu đề mục */}
      <text
        x={width / 2}
        y={headerH - 5}
        textAnchor="middle"
        fontSize="11"
        fontWeight="800"
        fill="#0f172a"
      >
        {params.title}
      </text>

      {/* Hàng ô vuông viết số ở trên cùng */}
      {Array.from({ length: params.cols }, (_, c) => {
        const cx = leftAxisW + c * colStep + colStep / 2;
        const ch = cleanDigits[c] || "";
        return (
          <g key={`box_${c}`}>
            <rect
              x={cx - 9.5}
              y={boxY}
              width="19"
              height={boxH}
              rx="3"
              fill="#f8fafc"
              stroke="#0f172a"
              strokeWidth="1.3"
            />
            <text
              x={cx}
              y={boxY + 15.5}
              textAnchor="middle"
              fontSize="13.5"
              fontWeight="900"
              fontFamily="monospace"
              fill="#0f172a"
            >
              {ch}
            </text>
          </g>
        );
      })}

      {/* 10 hàng bong bóng 0..9 */}
      {Array.from({ length: 10 }, (_, d) => {
        const cy = gridY0 + d * rowStep;
        return (
          <g key={`row_${d}`}>
            <text
              x={10}
              y={cy + 3.8}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#475569"
            >
              {d}
            </text>
            {Array.from({ length: params.cols }, (_, c) => {
              const cx = leftAxisW + c * colStep + colStep / 2;
              const isFilled = cleanDigits[c] === String(d);
              return (
                <g key={`cell_${d}_${c}`}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={isFilled ? params.accentFill : "#ffffff"}
                    stroke={isFilled ? params.accentFill : "#94a3b8"}
                    strokeWidth={isFilled ? "1.6" : "1.1"}
                  />
                  <text
                    x={cx}
                    y={cy + 3.4}
                    textAnchor="middle"
                    fontSize="9.2"
                    fontWeight={isFilled ? "900" : "600"}
                    fill={isFilled ? "#ffffff" : "#94a3b8"}
                  >
                    {d}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export default function OmrBubbleGuide({ sbd8, examCode }: OmrBubbleGuideProps) {
  const codeCols = String(examCode || "").replace(/\D/g, "").length === 4 ? 4 : 3;

  return (
    <div className="rounded-xl bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-indigo-700/80 p-3.5 sm:p-4 text-slate-900 dark:text-slate-100 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm font-black text-indigo-950 dark:text-cyan-200">
          Mẫu tô trực quan (Nhìn và tô đúng các ô tô đậm vào Phiếu trả lời)
        </div>
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
          Trái: Mục 7 (SBD) • Phải: Mục 8 (Mã đề)
        </span>
      </div>

      <div className="flex flex-col md:flex-row items-center md:items-start justify-center gap-4">
        <div className="w-full max-w-[300px]">
          {renderDigitGridSvg({
            title: "7. Số báo danh (8 số cuối)",
            digits: sbd8,
            cols: 8,
            accentFill: "#1e293b",
          })}
        </div>
        <div className="w-full max-w-[155px]">
          {renderDigitGridSvg({
            title: `8. Mã đề (${codeCols} số)`,
            digits: examCode,
            cols: codeCols,
            accentFill: "#4f46e5",
          })}
        </div>
      </div>
    </div>
  );
}
