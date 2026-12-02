/**
 * Dịch vụ Quản lý & Xuất Hướng dẫn ôn tập (Đề cương ôn tập kiểm tra định kỳ)
 * Thiết kế chuẩn xác 100% theo phong cách "Tinhoc9_OnTapGiuaHKI2627.pdf"
 * Dành cho Khối 6, 7, 8, 9 môn Tin học THCS theo CT GDPT 2018 (SGK & SBT Kết nối tri thức)
 */
import { CANONICAL_REQUIREMENTS, KNTT_LESSON_MAPPINGS } from '../data/curriculum/index';

export interface ReviewLessonItem {
  id: string;
  lessonTitle: string; // VD: "- Bài 1: Thế giới kỹ thuật số" hoặc để trống nếu gộp với tiêu đề chủ đề
  criteria: string[];  // VD: ["+ Nhận biết được sự có mặt của các thiết bị có gắn bộ xử lý thông tin ở khắp nơi và nêu được ví dụ minh họa. (Hoạt động 1 SGK/5)", ...]
}

export interface ReviewTopicItem {
  id: string;
  topicTitle: string;  // VD: "Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG" hoặc "Chủ đề 6: Bài 17 - TIN HỌC VÀ THẾ GIỚI NGHỀ NGHIỆP"
  lessons: ReviewLessonItem[];
}

export type ExamPeriodType = 'giua-khi-1' | 'cuoi-khi-1' | 'giua-khi-2' | 'cuoi-khi-2' | 'custom';

export interface ReviewPracticeExercise {
  id: string;
  title: string;
  stem: string;
  subQuestions: string[];
}

export interface ReviewGuideData {
  subDepartment: string; // "UBND PHƯỜNG HẢI CHÂU" hoặc "PHÒNG GD&ĐT QUẬN HẢI CHÂU"
  schoolName: string;    // "TRƯỜNG THCS LÊ HỒNG PHONG"
  examTitle: string;     // "HƯỚNG DẪN ÔN TẬP GIỮA KÌ I"
  schoolYear: string;    // "Năm học: 2026-2027"
  subject: string;       // "Môn: TIN HỌC 9"
  grade: '6' | '7' | '8' | '9';
  examPeriod: ExamPeriodType;
  topics: ReviewTopicItem[];
  practiceExercises?: ReviewPracticeExercise[];
  notes: {
    cungCoLessons: string;   // "1, 2, 3, 17"
    luyenTapLessons: string; // "1, 2, 3, 17"
    sbtNote: string;         // "Xem thêm bài tập trong Sách bài tập."
    quizLink: string;        // "bom.so/gk1lop9"
    extraNotes?: string[];
  };
}

/**
 * Dữ liệu mẫu chuẩn hóa 100% bám sát SGK & SBT Kết nối tri thức và phong cách Tinhoc9_OnTapGiuaHKI2627.pdf
 */
export const DEFAULT_REVIEW_GUIDES: Record<string, Record<ExamPeriodType, ReviewGuideData>> = {
  // ==========================================
  // KHỐI 9
  // ==========================================
  "9": {
    "giua-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 9",
      grade: "9",
      examPeriod: "giua-khi-1",
      topics: [
        {
          id: "t9-g1-1",
          topicTitle: "Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG",
          lessons: [
            {
              id: "l9-b1",
              lessonTitle: "- Bài 1: Thế giới kỹ thuật số",
              criteria: [
                "+ Nhận biết được sự có mặt của các thiết bị có gắn bộ xử lý thông tin ở khắp nơi và nêu được ví dụ minh họa. (Hoạt động 1 SGK/5)",
                "+ Hiểu được khả năng của máy tính và chỉ ra được một số ứng dụng thực tế của nó trong khoa học kỹ thuật và đời sống. (Hoạt động 2 SGK/6)",
                "+ Giải thích được tác động của công nghệ thông tin lên giáo dục và xã hội thông qua các vấn đề cụ thể. (Hoạt động 2 SGK/7)"
              ]
            }
          ]
        },
        {
          id: "t9-g1-2",
          topicTitle: "Chủ đề 2: TỔ CHỨC LƯU TRỮ, TÌM KIẾM VÀ TRAO ĐỔI THÔNG TIN",
          lessons: [
            {
              id: "l9-b2",
              lessonTitle: "- Bài 2: Thông tin trong giải quyết vấn đề",
              criteria: [
                "+ Giải thích được sự cần thiết phải quan tâm đến chất lượng thông tin khi tìm kiếm, tiếp nhận và trao đổi thông tin. Nêu được ví dụ minh hoạ. (Hoạt động 1 SGK/9)",
                "+ Giải thích được tính mới, tính chính xác, tính đầy đủ, tính sử dụng được của thông tin. Nêu được ví dụ minh hoạ. (Mục 2 + Hoạt động 2 SGK/10)"
              ]
            },
            {
              id: "l9-b3",
              lessonTitle: "- Bài 3: Thực hành: Đánh giá chất lượng thông tin",
              criteria: [
                "+ Biết cách tìm kiếm được thông tin để giải quyết vấn đề.",
                "+ Đánh giá được chất lượng thông tin trong giải quyết vấn đề dựa trên 4 tiêu chí (tính chính xác, tính mới, tính đầy đủ, tính sử dụng được)."
              ]
            }
          ]
        },
        {
          id: "t9-g1-6",
          topicTitle: "Chủ đề 6: Bài 17 - TIN HỌC VÀ THẾ GIỚI NGHỀ NGHIỆP",
          lessons: [
            {
              id: "l9-b17",
              lessonTitle: "",
              criteria: [
                "+ Trình bày được công việc đặc thù và sản phẩm chính của người làm tin học trong ít nhất ba nhóm nghề.",
                "+ Nêu và giải thích được ý kiến cá nhân (thích hay không thích,…) về một nhóm nghề nào đó.",
                "+ Nhận biết được đặc trưng cơ bản của nhóm nghề thuộc hướng Tin học ứng dụng và nhóm nghề thuộc hướng Khoa học máy tính.",
                "+ Tìm hiểu được (thông qua Internet và những kênh thông tin khác) công việc ở một số doanh nghiệp, công ti có sử dụng nhân lực thuộc các nhóm ngành đã được giới thiệu.",
                "+ Giải thích được cả nam và nữ đều có thể thích hợp với các ngành nghề trong lĩnh vực tin học."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 17",
        luyenTapLessons: "1, 2, 3, 17",
        sbtNote: "Xem thêm bài tập trong Sách bài tập.",
        quizLink: "bom.so/gk1lop9"
      }
    },
    "cuoi-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 9",
      grade: "9",
      examPeriod: "cuoi-khi-1",
      topics: [
        {
          id: "t9-c1-1",
          topicTitle: "Chủ đề 1 & 2: MÁY TÍNH VÀ CỘNG ĐỒNG • TỔ CHỨC LƯU TRỮ, TÌM KIẾM THÔNG TIN",
          lessons: [
            {
              id: "l9-b1",
              lessonTitle: "- Bài 1: Thế giới kỹ thuật số",
              criteria: [
                "+ Nhận biết vai trò, khả năng của thiết bị số và tác động của CNTT đối với đời sống, giáo dục."
              ]
            },
            {
              id: "l9-b2-3",
              lessonTitle: "- Bài 2 & 3: Thông tin trong giải quyết vấn đề • Đánh giá chất lượng thông tin",
              criteria: [
                "+ Hiểu 4 tiêu chí đánh giá chất lượng thông tin (tính mới, chính xác, đầy đủ, sử dụng được).",
                "+ Biết tìm kiếm và chọn lọc nguồn thông tin đáng tin cậy."
              ]
            }
          ]
        },
        {
          id: "t9-c1-3",
          topicTitle: "Chủ đề 3: ĐẠO ĐỨC, PHÁP LUẬT VÀ VĂN HOÁ TRONG MÔI TRƯỜNG SỐ",
          lessons: [
            {
              id: "l9-b4",
              lessonTitle: "- Bài 4: Một số vấn đề pháp lí về sử dụng dịch vụ Internet",
              criteria: [
                "+ Nêu được một số hành vi vi phạm pháp luật phổ biến khi sử dụng Internet.",
                "+ Trình bày được trách nhiệm của công dân khi tham gia không gian mạng và bảo vệ quyền sở hữu trí tuệ."
              ]
            }
          ]
        },
        {
          id: "t9-c1-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (PHẦN MỀM MÔ PHỎNG & TRÌNH BÀY THÔNG TIN)",
          lessons: [
            {
              id: "l9-b5-6",
              lessonTitle: "- Bài 5 & 6: Tìm hiểu và khai thác phần mềm mô phỏng",
              criteria: [
                "+ Nhận biết khái niệm mô phỏng và lợi ích của phần mềm mô phỏng trong học tập, nghiên cứu.",
                "+ Thao tác cơ bản, quan sát và rút ra kết luận từ thí nghiệm ảo mô phỏng."
              ]
            },
            {
              id: "l9-b7-8",
              lessonTitle: "- Bài 7 & 8: Trình bày thông tin trong trao đổi và hợp tác",
              criteria: [
                "+ Biết cách sử dụng sơ đồ tư duy, bảng biểu, đồ thị để trực quan hóa thông tin.",
                "+ Sử dụng công cụ trực quan để trình bày báo cáo nhóm hiệu quả."
              ]
            }
          ]
        },
        {
          id: "t9-c1-6",
          topicTitle: "Chủ đề 6: Bài 17 - TIN HỌC VÀ THẾ GIỚI NGHỀ NGHIỆP",
          lessons: [
            {
              id: "l9-b17",
              lessonTitle: "",
              criteria: [
                "+ Đặc trưng cơ bản của nhóm nghề Tin học ứng dụng và Khoa học máy tính.",
                "+ Nhận thức bình đẳng giới và cơ hội phát triển nghề nghiệp trong thời đại số."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 4, 5, 6, 7, 8, 17",
        luyenTapLessons: "1, 2, 3, 4, 5, 6, 7, 8, 17",
        sbtNote: "Xem thêm bài tập trắc nghiệm và tự luận trong Sách bài tập Tin học 9.",
        quizLink: "bom.so/ck1lop9"
      }
    },
    "giua-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 9",
      grade: "9",
      examPeriod: "giua-khi-2",
      topics: [
        {
          id: "t9-g2-4a",
          topicTitle: "Chủ đề 4a: BẢNG TÍNH ĐIỆN TỬ NÂNG CAO (HOẶC CHỦ ĐỀ 4b: PHẦN MỀM LÀM VIDEO)",
          lessons: [
            {
              id: "l9-b9a-10a",
              lessonTitle: "- Bài 9a & 10a: Công cụ xác thực dữ liệu • Hàm COUNTIF",
              criteria: [
                "+ Sử dụng công cụ Data Validation để thiết lập điều kiện nhập dữ liệu hợp lệ trong bảng tính.",
                "+ Hiểu cú pháp và áp dụng hàm COUNTIF để đếm ô thỏa mãn điều kiện tiêu chí."
              ]
            },
            {
              id: "l9-b11a-12a",
              lessonTitle: "- Bài 11a & 12a: Hàm SUMIF • Hàm điều kiện IF",
              criteria: [
                "+ Hiểu cú pháp và áp dụng hàm SUMIF để tính tổng các ô có điều kiện.",
                "+ Vận dụng hàm IF lồng nhau và kết hợp hàm thống kê giải quyết bài toán thực tế quản lý số liệu."
              ]
            },
            {
              id: "l9-b13a",
              lessonTitle: "- Bài 13a: Hoàn thiện bảng tính quản lí tài chính gia đình",
              criteria: [
                "+ Lập bảng tính theo dõi thu chi, định dạng chuyên nghiệp và áp dụng các hàm tính toán tự động."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "9a, 10a, 11a, 12a, 13a (hoặc nhánh 9b-13b)",
        luyenTapLessons: "9a, 10a, 11a, 12a, 13a",
        sbtNote: "Thực hành trên máy tính và làm lại bài tập trong Sách bài tập.",
        quizLink: "bom.so/gk2lop9"
      }
    },
    "cuoi-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 9",
      grade: "9",
      examPeriod: "cuoi-khi-2",
      topics: [
        {
          id: "t9-c2-4",
          topicTitle: "Chủ đề 4: BẢNG TÍNH NÂNG CAO & PHẦN MỀM ỨNG DỤNG",
          lessons: [
            {
              id: "l9-c2-calc",
              lessonTitle: "- Các hàm COUNTIF, SUMIF, IF và hoàn thiện bảng tính",
              criteria: [
                "+ Vận dụng tổng hợp các hàm tính toán có điều kiện giải quyết bài toán quản lý tài chính và bảng lương."
              ]
            }
          ]
        },
        {
          id: "t9-c2-5",
          topicTitle: "Chủ đề 5: GIẢI QUYẾT VẤN ĐỀ VỚI SỰ TRỢ GIÚP CỦA MÁY TÍNH",
          lessons: [
            {
              id: "l9-b14",
              lessonTitle: "- Bài 14: Giải quyết vấn đề",
              criteria: [
                "+ Nhận biết các bước giải quyết vấn đề có sự hỗ trợ của máy tính: chia bài toán lớn thành các bài toán con."
              ]
            },
            {
              id: "l9-b15",
              lessonTitle: "- Bài 15 & 16: Bài toán tin học • Thực hành lập chương trình máy tính",
              criteria: [
                "+ Xác định được Input, Output và mô tả thuật toán giải quyết bài toán.",
                "+ Viết và chạy thử chương trình máy tính (bằng ngôn ngữ Scratch hoặc Python) thực hiện đúng thuật toán."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "9a-13a, 14, 15, 16",
        luyenTapLessons: "9a-13a, 14, 15, 16",
        sbtNote: "Ôn tập kỹ các bài tập lập trình và hàm tính toán trong SBT.",
        quizLink: "bom.so/ck2lop9"
      }
    },
    "custom": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP MÔN TIN HỌC",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 9",
      grade: "9",
      examPeriod: "custom",
      topics: [],
      notes: {
        cungCoLessons: "1, 2, 3",
        luyenTapLessons: "1, 2, 3",
        sbtNote: "Xem thêm bài tập trong Sách bài tập.",
        quizLink: "bom.so/ontaplop9"
      }
    }
  },

  // ==========================================
  // KHỐI 8
  // ==========================================
  "8": {
    "giua-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 8",
      grade: "8",
      examPeriod: "giua-khi-1",
      topics: [
        {
          id: "t8-g1-1",
          topicTitle: "Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG",
          lessons: [
            {
              id: "l8-b1",
              lessonTitle: "- Bài 1: Lược sử công cụ tính toán",
              criteria: [
                "+ Trình bày được sơ lược lịch sử phát triển máy tính qua các mốc thời gian lớn (bàn tính, máy cơ học Pascaline, Babbage, máy tính điện tử ENIAC, vi xử lý). (SGK/5)",
                "+ Nêu được ví dụ cho thấy sự phát triển của máy tính mang lại thay đổi to lớn cho đời sống xã hội. (SGK/8)"
              ]
            }
          ]
        },
        {
          id: "t8-g1-2",
          topicTitle: "Chủ đề 2: THÔNG TIN TRONG MÔI TRƯỜNG SỐ",
          lessons: [
            {
              id: "l8-b2-3",
              lessonTitle: "- Bài 2 & 3: Thông tin trong môi trường số • Khai thác thông tin số",
              criteria: [
                "+ Nhận biết đặc điểm cơ bản của thông tin trong môi trường số (tính đa dạng, dễ sao chép, lan truyền nhanh, khó xóa hoàn toàn). (SGK/10)",
                "+ Biết tìm kiếm, đánh giá và khai thác thông tin số phục vụ học tập một cách an toàn và hiệu quả. (SGK/14)"
              ]
            }
          ]
        },
        {
          id: "t8-g1-3",
          topicTitle: "Chủ đề 3: ĐẠO ĐỨC, PHÁP LUẬT VÀ VĂN HOÁ TRONG MÔI TRƯỜNG SỐ",
          lessons: [
            {
              id: "l8-b4",
              lessonTitle: "- Bài 4: Đạo đức và văn hoá trong sử dụng công nghệ kĩ thuật số",
              criteria: [
                "+ Nêu được các hành vi vi phạm đạo đức, bản quyền và văn hóa ứng xử trên mạng. (SGK/18)",
                "+ Thể hiện tinh thần tôn trọng bản quyền phần mềm, hình ảnh và bảo mật thông tin cá nhân. (SGK/20)"
              ]
            }
          ]
        },
        {
          id: "t8-g1-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (BẢNG TÍNH ĐIỆN TỬ)",
          lessons: [
            {
              id: "l8-b5-6",
              lessonTitle: "- Bài 5 & 6: Sử dụng bảng tính giải quyết bài toán thực tế • Sắp xếp và lọc dữ liệu",
              criteria: [
                "+ Phân biệt và sử dụng được địa chỉ tương đối (A1) và địa chỉ tuyệt đối ($A$1) khi sao chép công thức trong bảng tính. (SGK/21)",
                "+ Thực hiện thành thạo thao tác sắp xếp dữ liệu tăng/giảm dần và sử dụng công cụ lọc (Filter) theo tiêu chí. (SGK/27)"
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 4, 5, 6",
        luyenTapLessons: "1, 2, 3, 4, 5, 6",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 8.",
        quizLink: "bom.so/gk1lop8"
      }
    },
    "cuoi-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 8",
      grade: "8",
      examPeriod: "cuoi-khi-1",
      topics: [
        {
          id: "t8-c1-1",
          topicTitle: "Chủ đề 1 & 2: LỊCH SỬ MÁY TÍNH • THÔNG TIN TRONG MÔI TRƯỜNG SỐ",
          lessons: [
            {
              id: "l8-c1-b1",
              lessonTitle: "- Bài 1, 2, 3, 4: Tổng ôn kiến thức trọng tâm HKI",
              criteria: [
                "+ Lịch sử phát triển công cụ tính toán và đặc điểm thông tin số.",
                "+ Đạo đức, pháp luật, văn hóa và bảo vệ bản quyền trong môi trường số."
              ]
            }
          ]
        },
        {
          id: "t8-c1-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (TRỰC QUAN HÓA & TRÌNH CHIẾU/CHỈNH SỬA ẢNH)",
          lessons: [
            {
              id: "l8-b7",
              lessonTitle: "- Bài 7: Trực quan hoá dữ liệu",
              criteria: [
                "+ Biết lựa chọn loại biểu đồ phù hợp (biểu đồ cột, hình tròn, đường gấp khúc) để biểu diễn dữ liệu bảng tính.",
                "+ Thao tác tạo và định dạng biểu đồ chuyên nghiệp."
              ]
            },
            {
              id: "l8-b8-11",
              lessonTitle: "- Bài 8a-11a (Soạn thảo văn bản & Trình chiếu) hoặc Bài 8b-11b (Phần mềm chỉnh sửa ảnh)",
              criteria: [
                "+ Thiết lập định dạng trang chiếu nâng cao, sử dụng bản mẫu (Slide Master) hoặc cắt ghép xử lý ảnh số cơ bản."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 4, 5, 6, 7, 8a-11a",
        luyenTapLessons: "1, 2, 4, 5, 6, 7, 8a-11a",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 8.",
        quizLink: "bom.so/ck1lop8"
      }
    },
    "giua-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 8",
      grade: "8",
      examPeriod: "giua-khi-2",
      topics: [
        {
          id: "t8-g2-5",
          topicTitle: "Chủ đề 5: GIẢI QUYẾT VẤN ĐỀ VỚI SỰ TRỢ GIÚP CỦA MÁY TÍNH (THUẬT TOÁN & LẬP TRÌNH)",
          lessons: [
            {
              id: "l8-b12",
              lessonTitle: "- Bài 12: Từ thuật toán đến chương trình",
              criteria: [
                "+ Nêu được mối quan hệ giữa thuật toán và chương trình máy tính.",
                "+ Mô tả được thuật toán bằng ngôn ngữ tự nhiên và sơ đồ khối."
              ]
            },
            {
              id: "l8-b13",
              lessonTitle: "- Bài 13: Biểu diễn dữ liệu",
              criteria: [
                "+ Hiểu được hằng, biến, biểu thức và 3 kiểu dữ liệu cơ bản trong Scratch (số, xâu kí tự, lôgic).",
                "+ Biết tạo biến, gán giá trị và sử dụng biểu thức tính toán trong chương trình Scratch."
              ]
            },
            {
              id: "l8-b14",
              lessonTitle: "- Bài 14: Cấu trúc điều khiển",
              criteria: [
                "+ Hiểu và vận dụng thành thạo cấu trúc tuần tự, cấu trúc rẽ nhánh (Nếu... thì...) và cấu trúc lặp (Lặp với số lần biết trước/chưa biết trước).",
                "+ Viết được khối lệnh Scratch (hoặc Python) mô phỏng cấu trúc rẽ nhánh và vòng lặp."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "12, 13, 14",
        luyenTapLessons: "12, 13, 14",
        sbtNote: "Thực hành các bài tập lập trình trên máy và xem lại SBT Tin học 8.",
        quizLink: "bom.so/gk2lop8"
      }
    },
    "cuoi-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 8",
      grade: "8",
      examPeriod: "cuoi-khi-2",
      topics: [
        {
          id: "t8-c2-5",
          topicTitle: "Chủ đề 5: THUẬT TOÁN, CẤU TRÚC ĐIỀU KHIỂN VÀ GỠ LỖI CHƯƠNG TRÌNH",
          lessons: [
            {
              id: "l8-c2-b14-15",
              lessonTitle: "- Bài 14 & 15: Cấu trúc điều khiển • Gỡ lỗi",
              criteria: [
                "+ Nhận biết lỗi logic (sai thuật toán, sai điều kiện lặp/rẽ nhánh hoặc sai giá trị biến) khi chạy chương trình Scratch.",
                "+ Biết chạy thử chương trình với bộ dữ liệu kiểm thử (test), theo dõi giá trị biến để phát hiện và gỡ lỗi chương trình."
              ]
            }
          ]
        },
        {
          id: "t8-c2-6",
          topicTitle: "Chủ đề 6: Bài 16 - TIN HỌC VỚI NGHỀ NGHIỆP",
          lessons: [
            {
              id: "l8-b16",
              lessonTitle: "",
              criteria: [
                "+ Nêu được vai trò của ứng dụng tin học trong các ngành nghề hiện đại.",
                "+ Trình bày được một số nghề nghiệp liên quan đến tin học và kỹ năng công nghệ cần trang bị."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "12, 13, 14, 15, 16",
        luyenTapLessons: "12, 13, 14, 15, 16",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 8.",
        quizLink: "bom.so/ck2lop8"
      }
    },
    "custom": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP MÔN TIN HỌC",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 8",
      grade: "8",
      examPeriod: "custom",
      topics: [],
      notes: {
        cungCoLessons: "1, 2, 5",
        luyenTapLessons: "1, 2, 5",
        sbtNote: "Xem thêm bài tập trong Sách bài tập.",
        quizLink: "bom.so/ontaplop8"
      }
    }
  },

  // ==========================================
  // KHỐI 7
  // ==========================================
  "7": {
    "giua-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 7",
      grade: "7",
      examPeriod: "giua-khi-1",
      topics: [
        {
          id: "t7-g1-1",
          topicTitle: "Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG",
          lessons: [
            {
              id: "l7-b1",
              lessonTitle: "- Bài 1: Thiết bị vào – ra",
              criteria: [
                "+ Nhận biết và phân loại được các thiết bị vào (bàn phím, chuột, máy quét, microphone) và thiết bị ra (màn hình, máy in, loa). (SGK/3)",
                "+ Nêu được chức năng cơ bản của thiết bị vào – ra trong thu thập, xử lý và hiển thị thông tin. (SGK/5)"
              ]
            },
            {
              id: "l7-b2",
              lessonTitle: "- Bài 2: Phần mềm máy tính",
              criteria: [
                "+ Phân biệt được phần mềm hệ thống (hệ điều hành Windows, Android, Linux) và phần mềm ứng dụng (Word, Paint, trình duyệt web). (SGK/7)",
                "+ Nhận biết được phần mở rộng của tệp tin (.docx, .pdf, .jpg, .xlsx) để xác định kiểu tệp. (SGK/8)"
              ]
            },
            {
              id: "l7-b3",
              lessonTitle: "- Bài 3: Quản lí dữ liệu trong máy tính",
              criteria: [
                "+ Hiểu tệp tin và thư mục, biết cách tạo cây thư mục khoa học để quản lý tệp trên máy tính.",
                "+ Nêu được các biện pháp bảo vệ dữ liệu cá nhân (đặt mật khẩu mạnh, sao lưu định kỳ, quét virus). (SGK/10)"
              ]
            }
          ]
        },
        {
          id: "t7-g1-2",
          topicTitle: "Chủ đề 2: MẠNG XÃ HỘI VÀ KÊNH TRAO ĐỔI THÔNG TIN",
          lessons: [
            {
              id: "l7-b4-5",
              lessonTitle: "- Bài 4 & 5: Mạng xã hội • Ứng xử trên mạng",
              criteria: [
                "+ Nhận biết một số mạng xã hội thông dụng và chức năng kết nối, chia sẻ thông tin. (SGK/12)",
                "+ Thực hiện giao tiếp trực tuyến lịch sự, đúng quy tắc văn hóa, bảo vệ thông tin riêng tư và biết phòng tránh nguy cơ nghiện Internet. (SGK/15)"
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 4, 5",
        luyenTapLessons: "1, 2, 3, 4, 5",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 7.",
        quizLink: "bom.so/gk1lop7"
      }
    },
    "cuoi-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 7",
      grade: "7",
      examPeriod: "cuoi-khi-1",
      topics: [
        {
          id: "t7-c1-1",
          topicTitle: "Chủ đề 1 & 2: MÁY TÍNH VÀ CỘNG ĐỒNG • MẠNG XÃ HỘI",
          lessons: [
            {
              id: "l7-c1-b1-5",
              lessonTitle: "- Bài 1 đến Bài 5: Tổng ôn thiết bị, hệ điều hành và văn hóa mạng",
              criteria: [
                "+ Thiết bị vào - ra, phân biệt phần mềm, quản lí dữ liệu và an toàn trên mạng xã hội."
              ]
            }
          ]
        },
        {
          id: "t7-c1-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (LÀM QUEN PHẦN MỀM BẢNG TÍNH)",
          lessons: [
            {
              id: "l7-b6-7",
              lessonTitle: "- Bài 6 & 7: Phần mềm bảng tính • Tính toán tự động",
              criteria: [
                "+ Nhận biết giao diện bảng tính (hàng, cột, ô, địa chỉ ô, thanh công thức).",
                "+ Biết nhập công thức bắt đầu bằng dấu bằng (=) và sử dụng địa chỉ ô để tính toán tự động."
              ]
            },
            {
              id: "l7-b8",
              lessonTitle: "- Bài 8: Công cụ hỗ trợ tính toán",
              criteria: [
                "+ Sử dụng thành thạo các hàm tính toán cơ bản: SUM, AVERAGE, MAX, MIN, COUNT."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 4, 6, 7, 8",
        luyenTapLessons: "1, 2, 3, 4, 6, 7, 8",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 7.",
        quizLink: "bom.so/ck1lop7"
      }
    },
    "giua-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 7",
      grade: "7",
      examPeriod: "giua-khi-2",
      topics: [
        {
          id: "t7-g2-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (HOÀN THIỆN BẢNG TÍNH & BÀI TRÌNH CHIẾU)",
          lessons: [
            {
              id: "l7-b9-10",
              lessonTitle: "- Bài 9 & 10: Trình bày và hoàn thiện bảng tính",
              criteria: [
                "+ Định dạng dữ liệu (số, ngày tháng, phần trăm), kẻ viền ô, căn lề và tô màu trang tính chuyên nghiệp.",
                "+ Thiết lập thông số trang in và in ấn bảng tính đẹp mắt."
              ]
            },
            {
              id: "l7-b11-13",
              lessonTitle: "- Bài 11, 12, 13: Tạo bài trình chiếu • Định dạng đối tượng và hoàn thiện",
              criteria: [
                "+ Sử dụng cấu trúc phân cấp, tạo slide mới và chèn đối tượng (hình ảnh, video, biểu bảng).",
                "+ Thiết lập hiệu ứng chuyển trang (Transitions) và hiệu ứng động (Animations) hợp lý, trang nhã."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "9, 10, 11, 12, 13",
        luyenTapLessons: "9, 10, 11, 12, 13",
        sbtNote: "Thực hành trên máy tính và làm lại bài tập trong SBT Tin học 7.",
        quizLink: "bom.so/gk2lop7"
      }
    },
    "cuoi-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 7",
      grade: "7",
      examPeriod: "cuoi-khi-2",
      topics: [
        {
          id: "t7-c2-4",
          topicTitle: "Chủ đề 4: TỔNG ÔN BẢNG TÍNH & BÀI TRÌNH CHIẾU",
          lessons: [
            {
              id: "l7-c2-app",
              lessonTitle: "- Các hàm tính toán, định dạng bảng tính và thiết kế bài trình chiếu",
              criteria: [
                "+ Tổng hợp kiến thức ứng dụng bảng tính và bài thuyết trình."
              ]
            }
          ]
        },
        {
          id: "t7-c2-5",
          topicTitle: "Chủ đề 5: GIẢI QUYẾT VẤN ĐỀ VỚI SỰ TRỢ GIÚP CỦA MÁY TÍNH (THUẬT TOÁN)",
          lessons: [
            {
              id: "l7-b14",
              lessonTitle: "- Bài 14: Thuật toán tìm kiếm tuần tự",
              criteria: [
                "+ Mô tả được thuật toán tìm kiếm tuần tự qua từng bước duyệt danh sách.",
                "+ Xác định được kết quả tìm kiếm và số bước thực hiện."
              ]
            },
            {
              id: "l7-b15",
              lessonTitle: "- Bài 15: Thuật toán tìm kiếm nhị phân",
              criteria: [
                "+ Hiểu điều kiện áp dụng thuật toán tìm kiếm nhị phân (danh sách đã được sắp xếp).",
                "+ Mô tả các bước chia đôi phạm vi tìm kiếm để tìm phần tử mục tiêu."
              ]
            },
            {
              id: "l7-b16",
              lessonTitle: "- Bài 16: Thuật toán sắp xếp",
              criteria: [
                "+ Trình bày được thuật toán sắp xếp nổi bọt (Bubble Sort) và thuật toán sắp xếp chọn (Selection Sort).",
                "+ Mô phỏng được từng bước sắp xếp một dãy số tăng/giảm dần."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "9, 10, 11, 14, 15, 16",
        luyenTapLessons: "9, 10, 11, 14, 15, 16",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 7.",
        quizLink: "bom.so/ck2lop7"
      }
    },
    "custom": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP MÔN TIN HỌC",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 7",
      grade: "7",
      examPeriod: "custom",
      topics: [],
      notes: {
        cungCoLessons: "1, 2, 6, 7",
        luyenTapLessons: "1, 2, 6, 7",
        sbtNote: "Xem thêm bài tập trong Sách bài tập.",
        quizLink: "bom.so/ontaplop7"
      }
    }
  },

  // ==========================================
  // KHỐI 6
  // ==========================================
  "6": {
    "giua-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 6",
      grade: "6",
      examPeriod: "giua-khi-1",
      topics: [
        {
          id: "t6-g1-1",
          topicTitle: "Chủ đề 1: MÁY TÍNH VÀ CỘNG ĐỒNG",
          lessons: [
            {
              id: "l6-b1",
              lessonTitle: "- Bài 1: Thông tin và dữ liệu",
              criteria: [
                "+ Phân biệt được thông tin với vật mang tin. Nêu ví dụ minh họa. (SGK/5)",
                "+ Nhận biết được sự khác nhau giữa thông tin và dữ liệu, mối quan hệ giữa thông tin và hành động ra quyết định. (SGK/6)"
              ]
            },
            {
              id: "l6-b2",
              lessonTitle: "- Bài 2: Xử lí thông tin",
              criteria: [
                "+ Nêu được 4 bước cơ bản trong quy trình xử lí thông tin: Thu nhận -> Lưu trữ -> Xử lí -> Truyền đạt. (SGK/8)",
                "+ Giải thích được máy tính là công cụ hiệu quả trong xử lí thông tin. (SGK/10)"
              ]
            },
            {
              id: "l6-b3",
              lessonTitle: "- Bài 3: Thông tin trong máy tính",
              criteria: [
                "+ Biết bit là đơn vị nhỏ nhất trong lưu trữ thông tin (biểu diễn bằng 0 và 1). (SGK/12)",
                "+ Nêu được các đơn vị đo dung lượng thông tin cơ bản: Byte, KB, MB, GB, TB và quy đổi gần đúng giữa các đơn vị. (SGK/14)"
              ]
            }
          ]
        },
        {
          id: "t6-g1-2",
          topicTitle: "Chủ đề 2: MẠNG MÁY TÍNH VÀ INTERNET",
          lessons: [
            {
              id: "l6-b4-5",
              lessonTitle: "- Bài 4 & 5: Mạng máy tính • Internet",
              criteria: [
                "+ Nêu được khái niệm mạng máy tính, lợi ích và các thành phần chính (thiết bị đầu cuối, thiết bị kết nối, phần mềm mạng). (SGK/16)",
                "+ Nhận biết được Internet là mạng toàn cầu, các lợi ích nổi bật của Internet đối với học tập và đời sống. (SGK/20)"
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 3, 4, 5",
        luyenTapLessons: "1, 2, 3, 4, 5",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 6.",
        quizLink: "bom.so/gk1lop6"
      }
    },
    "cuoi-khi-1": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ I",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 6",
      grade: "6",
      examPeriod: "cuoi-khi-1",
      topics: [
        {
          id: "t6-c1-1",
          topicTitle: "Chủ đề 1 & 2: THÔNG TIN, DỮ LIỆU • MẠNG MÁY TÍNH",
          lessons: [
            {
              id: "l6-c1-b1-5",
              lessonTitle: "- Bài 1 đến Bài 5: Trọng tâm lý thuyết cơ bản",
              criteria: [
                "+ Phân biệt thông tin, dữ liệu, các bước xử lý thông tin, bit và mạng máy tính."
              ]
            }
          ]
        },
        {
          id: "t6-c1-3",
          topicTitle: "Chủ đề 3: TỔ CHỨC LƯU TRỮ, TÌM KIẾM VÀ TRAO ĐỔI THÔNG TIN",
          lessons: [
            {
              id: "l6-b6-7",
              lessonTitle: "- Bài 6 & 7: Mạng thông tin toàn cầu • Tìm kiếm thông tin trên Internet",
              criteria: [
                "+ Phân biệt được Internet và mạng thông tin toàn cầu (World Wide Web), trang web, website, địa chỉ URL.",
                "+ Sử dụng công cụ tìm kiếm (Google) với từ khóa chính xác để tìm kiếm thông tin nhanh chóng."
              ]
            },
            {
              id: "l6-b8",
              lessonTitle: "- Bài 8: Thư điện tử (Email)",
              criteria: [
                "+ Nêu được ưu điểm của thư điện tử, cấu trúc một địa chỉ email (tên_người_dùng@tên_máy_chủ).",
                "+ Biết các thao tác tạo tài khoản, soạn thư, đính kèm tệp và gửi thư điện tử."
              ]
            }
          ]
        },
        {
          id: "t6-c1-4",
          topicTitle: "Chủ đề 4: Bài 9 - AN TOÀN THÔNG TIN TRÊN INTERNET",
          lessons: [
            {
              id: "l6-b9",
              lessonTitle: "",
              criteria: [
                "+ Nhận biết được một số nguy cơ khi tham gia Internet (lừa đảo, thông tin giả mạo, virus, lộ mật khẩu).",
                "+ Nêu được các quy tắc bảo vệ thông tin cá nhân và cách phòng tránh rủi ro trên không gian mạng."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "1, 2, 4, 6, 7, 8, 9",
        luyenTapLessons: "1, 2, 4, 6, 7, 8, 9",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 6.",
        quizLink: "bom.so/ck1lop6"
      }
    },
    "giua-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP GIỮA KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 6",
      grade: "6",
      examPeriod: "giua-khi-2",
      topics: [
        {
          id: "t6-g2-4",
          topicTitle: "Chủ đề 4: ỨNG DỤNG TIN HỌC (SƠ ĐỒ TƯ DUY & SOẠN THẢO VĂN BẢN)",
          lessons: [
            {
              id: "l6-b10",
              lessonTitle: "- Bài 10: Sơ đồ tư duy",
              criteria: [
                "+ Nêu được khái niệm và lợi ích của sơ đồ tư duy trong học tập, ghi chép và ghi nhớ.",
                "+ Sử dụng phần mềm để vẽ và hoàn thiện sơ đồ tư duy theo chủ đề."
              ]
            },
            {
              id: "l6-b11-13",
              lessonTitle: "- Bài 11, 12, 13: Định dạng văn bản • Trình bày bảng • Tìm kiếm và thay thế",
              criteria: [
                "+ Định dạng kí tự (font, size, color, style) và định dạng đoạn văn (căn lề, giãn dòng, thụt lề).",
                "+ Chèn và định dạng bảng biểu, thao tác thêm/xóa hàng cột, gộp ô.",
                "+ Sử dụng thành thạo công cụ Tìm kiếm (Find) và Thay thế (Replace) trong phần mềm soạn thảo."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "10, 11, 12, 13",
        luyenTapLessons: "10, 11, 12, 13",
        sbtNote: "Thực hành trên máy tính và làm lại bài tập trong SBT Tin học 6.",
        quizLink: "bom.so/gk2lop6"
      }
    },
    "cuoi-khi-2": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP CUỐI KÌ II",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 6",
      grade: "6",
      examPeriod: "cuoi-khi-2",
      topics: [
        {
          id: "t6-c2-4",
          topicTitle: "Chủ đề 4: TỔNG ÔN SOẠN THẢO VĂN BẢN & SỔ LƯU NIỆM",
          lessons: [
            {
              id: "l6-b14",
              lessonTitle: "- Bài 14: Thực hành tổng hợp: Hoàn thiện sổ lưu niệm",
              criteria: [
                "+ Vận dụng tổng hợp các kỹ năng soạn thảo, chèn hình ảnh, bảng biểu để hoàn thiện văn bản."
              ]
            }
          ]
        },
        {
          id: "t6-c2-5",
          topicTitle: "Chủ đề 5: GIẢI QUYẾT VẤN ĐỀ VỚI SỰ TRỢ GIÚP CỦA MÁY TÍNH (THUẬT TOÁN)",
          lessons: [
            {
              id: "l6-b15",
              lessonTitle: "- Bài 15: Thuật toán",
              criteria: [
                "+ Nêu được khái niệm thuật toán: dãy các chỉ dẫn rõ ràng nhằm giải quyết một nhiệm vụ xác định.",
                "+ Mô tả thuật toán bằng hai cách: Liệt kê các bước hoặc Vẽ sơ đồ khối."
              ]
            },
            {
              id: "l6-b16-17",
              lessonTitle: "- Bài 16 & 17: Các cấu trúc điều khiển • Chương trình máy tính",
              criteria: [
                "+ Nhận biết và vẽ sơ đồ khối cho 3 cấu trúc cơ bản: cấu trúc tuần tự, cấu trúc rẽ nhánh, cấu trúc lặp.",
                "+ Hiểu chương trình là bản mô tả thuật toán để máy tính hiểu và thực thi được."
              ]
            }
          ]
        }
      ],
      notes: {
        cungCoLessons: "10, 11, 12, 15, 16, 17",
        luyenTapLessons: "10, 11, 12, 15, 16, 17",
        sbtNote: "Xem thêm bài tập trong Sách bài tập Tin học 6.",
        quizLink: "bom.so/ck2lop6"
      }
    },
    "custom": {
      subDepartment: "UBND PHƯỜNG HẢI CHÂU",
      schoolName: "TRƯỜNG THCS LÊ HỒNG PHONG",
      examTitle: "HƯỚNG DẪN ÔN TẬP MÔN TIN HỌC",
      schoolYear: "Năm học: 2026-2027",
      subject: "Môn: TIN HỌC 6",
      grade: "6",
      examPeriod: "custom",
      topics: [],
      notes: {
        cungCoLessons: "1, 2, 4",
        luyenTapLessons: "1, 2, 4",
        sbtNote: "Xem thêm bài tập trong Sách bài tập.",
        quizLink: "bom.so/ontaplop6"
      }
    }
  }
};

/**
 * Chuẩn hóa chuỗi Unicode sang dạng dựng sẵn (NFC) để tránh lỗi tách dấu tiếng Việt khi hiển thị và xuất Word
 */
export const normalizeNfc = (str: string): string => {
  return (str || '').normalize('NFC');
};

/**
 * Trích xuất mã số bài học (ví dụ: "1", "2", "8a-11a", "17") từ tên bài
 */
const extractLessonBadge = (lessonTitle: string): string | null => {
  const norm = normalizeNfc(lessonTitle).trim();
  const rangeMatch = norm.match(/Bài\s*(\d+[ab]?\s*[-–]\s*\d+[ab]?)/i);
  if (rangeMatch) return rangeMatch[1].replace(/\s+/g, '');
  const singleMatch = norm.match(/Bài\s*(\d+[ab]?)/i);
  if (singleMatch) return singleMatch[1];
  return null;
};

/**
 * Làm sạch chuỗi HTML YCCĐ thành danh sách các gạch đầu dòng "+ ..."
 */
const extractYccdBulletsFromHtml = (html: string): string[] => {
  if (!html) return [];
  const text = normalizeNfc(html)
    .replace(/<div[^>]*data-unchecked="true"[^>]*>[\s\S]*?<\/div>/gi, '') // bỏ các YCCĐ đã bỏ chọn
    .replace(/<strong[^>]*>[\s\S]*?<\/strong>/gi, '\n') // bỏ tiêu đề mức độ Biết/Hiểu/Vận dụng
    .replace(/<\/(div|p|li|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

  const lines = text
    .split('\n')
    .map(l => l.trim())
    .filter(l =>
      l.length > 3 &&
      !/^(nhận biết|thông hiểu|vận dụng|biết|hiểu)\s*:?$/i.test(l) &&
      !/^[-+]?\s*bài\s*\d+[ab]?\s*[:.]/i.test(l)
    );

  return lines.map(l => `+ ${l.replace(/^[\s+\-–—•*]+/, '').trim()}`);
};

/**
 * Tìm bài học chi tiết trong kho mẫu DEFAULT_REVIEW_GUIDES của khối lớp đó
 */
const findRichLessonInDefaults = (grade: string, lessonName: string): ReviewLessonItem | null => {
  const gradeData = DEFAULT_REVIEW_GUIDES[grade];
  if (!gradeData) return null;

  const targetBadge = extractLessonBadge(lessonName);
  const normTarget = normalizeNfc(lessonName).toLowerCase().replace(/^[-+\s]+/, '').replace(/[:.]/g, '').trim();

  for (const periodKey of Object.keys(gradeData) as ExamPeriodType[]) {
    const periodGuide = gradeData[periodKey];
    if (!periodGuide) continue;
    for (const topic of periodGuide.topics) {
      for (const lesson of topic.lessons) {
        const titleToCheck = lesson.lessonTitle || topic.topicTitle;
        const badge = extractLessonBadge(titleToCheck);
        if (targetBadge && badge && targetBadge.toLowerCase() === badge.toLowerCase()) {
          return JSON.parse(JSON.stringify(lesson));
        }
        const normTitle = normalizeNfc(titleToCheck).toLowerCase().replace(/^[-+\s]+/, '').replace(/[:.]/g, '').trim();
        if (normTarget && normTitle && (normTitle.includes(normTarget) || normTarget.includes(normTitle))) {
          return JSON.parse(JSON.stringify(lesson));
        }
      }
    }
  }
  return null;
};

/**
 * Xây dựng Hướng dẫn ôn tập ĐỘNG bám sát chính xác 100% các bài học có trong Ma trận hoặc Đề thi thực tế
 */
export const buildReviewGuideFromMatrixOrExam = (params: {
  grade: '6' | '7' | '8' | '9';
  period: ExamPeriodType;
  matrixData?: any;
  examQuestions?: any[];
  matrixName?: string;
}): ReviewGuideData => {
  const { grade, period, matrixData, examQuestions } = params;
  const baseGuide = getReviewGuideDefaultData(grade, period);

  // Tập hợp các bài học thực tế từ Đề thi (nếu có) hoặc từ Ma trận
  const activeEntries: { topic: string; lesson: string; yccdHtml?: string }[] = [];

  // 1. Nếu có danh sách câu hỏi đề thi đã sinh -> ưu tiên lấy chính xác các bài có mặt trong đề
  const examLessonsSet = new Set<string>();
  const examBadgesSet = new Set<string>();
  if (Array.isArray(examQuestions) && examQuestions.length > 0) {
    examQuestions.forEach(q => {
      const l = normalizeNfc(String(q?.lesson || '')).trim();
      if (l) {
        examLessonsSet.add(l.toLowerCase());
        const b = extractLessonBadge(l);
        if (b) examBadgesSet.add(b.toLowerCase());
      }
    });
  }

  const matchesExamFilter = (lessonStr: string): boolean => {
    if (examLessonsSet.size === 0) return true; // Không có đề thi cụ thể -> lấy theo Ma trận
    const b = extractLessonBadge(lessonStr);
    if (b && examBadgesSet.has(b.toLowerCase())) return true;
    const norm = normalizeNfc(lessonStr).toLowerCase();
    for (const exL of examLessonsSet) {
      if (norm.includes(exL) || exL.includes(norm)) return true;
    }
    return false;
  };

  // 2. Bóc tách từ ImportedMatrixData (chiTiet)
  if (matrixData && Array.isArray(matrixData.chiTiet) && matrixData.chiTiet.length > 0) {
    const rowsWithQuestions = matrixData.chiTiet.filter((d: any) => {
      const tn = (d.tracNghiem?.NB || 0) + (d.tracNghiem?.TH || 0) + (d.tracNghiem?.VD || 0) + (d.tracNghiem?.VDC || 0);
      const tl = (d.tuLuan?.NB || 0) + (d.tuLuan?.TH || 0) + (d.tuLuan?.VD || 0) + (d.tuLuan?.VDC || 0);
      const ds = (d.dungSai?.B || 0) + (d.dungSai?.H || 0) + (d.dungSai?.VD || 0);
      const tln = (d.traLoiNgan?.B || 0) + (d.traLoiNgan?.H || 0) + (d.traLoiNgan?.VD || 0);
      return tn + tl + ds + tln > 0;
    });
    const sourceRows = rowsWithQuestions.length > 0 ? rowsWithQuestions : matrixData.chiTiet;
    sourceRows.forEach((d: any) => {
      const topic = normalizeNfc(d.thongTinChung?.chuong || 'NỘI DUNG ÔN TẬP').trim();
      const lesson = normalizeNfc(d.thongTinChung?.bai || d.thongTinChung?.noiDung || '').trim();
      if (lesson && matchesExamFilter(lesson)) {
        activeEntries.push({ topic, lesson, yccdHtml: d.yeuCauCanDat });
      }
    });
  }
  // 3. Hoặc bóc tách từ MatrixData (matrix.rows + specifications.rows)
  else if (matrixData && matrixData.matrix && Array.isArray(matrixData.matrix.rows)) {
    const mRows: any[][] = matrixData.matrix.rows;
    const sRows: any[][] = matrixData.specifications?.rows || [];
    const nfRows = matrixData.newFormatRows || {};

    const allocatedIndices: number[] = [];
    mRows.forEach((r, idx) => {
      const classicSum = [5, 6, 7, 8, 9, 10, 11, 12].reduce((acc, col) => acc + (parseInt(String(r[col] || '0'), 10) || 0), 0);
      const nf = nfRows[idx];
      const nfSum = nf
        ? ['mc', 'tf', 'sa', 'essay'].reduce((s, p) => s + (nf[p]?.B?.count || 0) + (nf[p]?.H?.count || 0) + (nf[p]?.VD?.count || 0), 0)
        : 0;
      if (classicSum + nfSum > 0) {
        allocatedIndices.push(idx);
      }
    });

    const targetIndices = allocatedIndices.length > 0
      ? allocatedIndices
      : mRows.map((_, i) => i).filter(i => (parseFloat(String(mRows[i]?.[4] || '0')) > 0));

    targetIndices.forEach(idx => {
      const r = mRows[idx];
      const topic = normalizeNfc(String(r[1] || 'NỘI DUNG ÔN TẬP')).trim();
      const lesson = normalizeNfc(String(r[3] || r[2] || '')).trim();
      const rawSpecCol3 = sRows[idx]?.[3] ? String(sRows[idx][3]) : '';
      const rawSpecCol4 = sRows[idx]?.[4] ? String(sRows[idx][4]) : '';
      const yccdHtml = (/<[a-z]/i.test(rawSpecCol4) && !/<[a-z]/i.test(rawSpecCol3)) ? rawSpecCol4 : (rawSpecCol3 || rawSpecCol4);
      if (lesson && matchesExamFilter(lesson)) {
        activeEntries.push({ topic, lesson, yccdHtml });
      }
    });
  }
  // 4. Nếu không có matrixData nhưng có examQuestions
  else if (examLessonsSet.size > 0) {
    Array.from(examLessonsSet).forEach((lLower, idx) => {
      const orig = examQuestions!.find(q => normalizeNfc(String(q?.lesson || '')).trim().toLowerCase() === lLower)?.lesson || lLower;
      activeEntries.push({ topic: `CHỦ ĐỀ ${idx + 1}`, lesson: normalizeNfc(orig).trim() });
    });
  }

  // Nếu không trích xuất được bài nào (mở độc lập không qua ma trận), trả về mẫu chuẩn mặc định đã chuẩn hóa NFC
  if (activeEntries.length === 0) {
    baseGuide.topics.forEach(t => {
      t.topicTitle = normalizeNfc(t.topicTitle);
      t.lessons.forEach(l => {
        l.lessonTitle = normalizeNfc(l.lessonTitle);
        l.criteria = l.criteria.map(normalizeNfc);
      });
    });
    return baseGuide;
  }

  // Nhóm các bài học thực tế theo Chủ đề (giữ nguyên thứ tự trong Ma trận)
  const topicMap = new Map<string, ReviewLessonItem[]>();
  const activeLessonBadges: string[] = [];
  const seenLessonKeys = new Set<string>();

  activeEntries.forEach((entry, idx) => {
    const badge = extractLessonBadge(entry.lesson);
    const dedupKey = badge ? `b:${badge.toLowerCase()}` : normalizeNfc(entry.lesson).toLowerCase();
    if (seenLessonKeys.has(dedupKey)) return;
    seenLessonKeys.add(dedupKey);

    if (badge && !activeLessonBadges.includes(badge)) {
      activeLessonBadges.push(badge);
    }

    const formattedTitle = entry.lesson.startsWith('-') ? entry.lesson : `- ${entry.lesson}`;

    // 1. Ưu tiên TUYỆT ĐỐI Yêu cầu cần đạt (YCCĐ) thực tế có trong Ma trận / Bản đặc tả của bài học
    let criteriaList = entry.yccdHtml ? extractYccdBulletsFromHtml(entry.yccdHtml) : [];

    // 2. Nếu Ma trận chưa có YCCĐ HTML -> tra cứu YCCĐ chuẩn quốc gia (CANONICAL_REQUIREMENTS) của đúng bài học đó
    if (criteriaList.length === 0) {
      const gradeNum = Number(grade);
      const normEntry = normalizeNfc(entry.lesson).toLowerCase();
      const matchedMapping = KNTT_LESSON_MAPPINGS.find(m => {
        if (m.grade !== gradeNum) return false;
        const mNum = String(m.lessonNumber || '').toLowerCase();
        if (badge && mNum === badge.toLowerCase()) return true;
        const mTitle = normalizeNfc(m.lessonTitle || '').toLowerCase();
        return mTitle && (normEntry.includes(mTitle) || mTitle.includes(normEntry));
      });
      if (matchedMapping && matchedMapping.requirementIds.length > 0) {
        const reqTexts = matchedMapping.requirementIds
          .map(rid => CANONICAL_REQUIREMENTS.find(r => r.id === rid)?.text)
          .filter((t): t is string => !!t)
          .map(t => normalizeNfc(t.trim()).replace(/^[\s+\-–—•*]+/, '').trim())
          .filter(Boolean)
          .map(t => `+ ${t}`);
        if (reqTexts.length > 0) {
          criteriaList = reqTexts;
        }
      }
    }

    // 3. Chỉ dùng kho mẫu mặc định nếu cả Ma trận và Chương trình chuẩn đều chưa có dữ liệu chi tiết
    if (criteriaList.length === 0) {
      const richLesson = findRichLessonInDefaults(grade, entry.lesson);
      if (richLesson && richLesson.criteria.length > 0) {
        criteriaList = richLesson.criteria.map(normalizeNfc);
      }
    }

    const lessonItem: ReviewLessonItem = {
      id: `dyn-l-${idx}`,
      lessonTitle: normalizeNfc(formattedTitle),
      criteria: criteriaList
    };

    const topicKey = entry.topic.toUpperCase();
    if (!topicMap.has(topicKey)) {
      topicMap.set(topicKey, []);
    }
    topicMap.get(topicKey)!.push(lessonItem);
  });

  const dynamicTopics: ReviewTopicItem[] = Array.from(topicMap.entries()).map(([topicTitle, lessons], idx) => ({
    id: `dyn-t-${idx}`,
    topicTitle: normalizeNfc(topicTitle),
    lessons
  }));

  const lessonNumListStr = activeLessonBadges.length > 0
    ? activeLessonBadges.join(', ')
    : activeEntries.map(e => e.lesson).join(', ');

  // Tạo Bài tập Tự luận Vận dụng thực hành ở nhà dựa trên các câu Tự luận / Vận dụng thực tế trong đề thi hoặc ma trận
  const practiceExercises: ReviewPracticeExercise[] = [];
  const seenPracticeThemes = new Set<string>();

  const buildPracticeForLesson = (lessonTitle: string, idx: number): ReviewPracticeExercise | null => {
    const lower = normalizeNfc(lessonTitle).toLowerCase();
    const g = String(grade);

    if (lower.includes('đạo đức') || lower.includes('văn hóa') || lower.includes('bản quyền') || lower.includes('pháp luật')) {
      if (seenPracticeThemes.has('ethics')) return null;
      seenPracticeThemes.add('ethics');
      return {
        id: `prac-${idx}`,
        title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
        stem: 'Khi làm bài trình chiếu, Minh tải một bức ảnh đẹp trên Internet không rõ tác giả, định cắt ghép lại và ghi tên mình là người chụp.',
        subQuestions: [
          'a) Hành động ghi tên mình là tác giả bức ảnh có vi phạm đạo đức và pháp luật số không? Vì sao?',
          'b) Minh cần làm gì để sử dụng bức ảnh đó hợp lệ và tôn trọng bản quyền?'
        ]
      };
    }

    if (
      lower.includes('thuật toán') ||
      lower.includes('chương trình') ||
      lower.includes('biến') ||
      lower.includes('biểu diễn dữ liệu') ||
      lower.includes('điều khiển') ||
      lower.includes('lặp') ||
      lower.includes('rẽ nhánh') ||
      (g === '7' && (lower.includes('tìm kiếm') || lower.includes('sắp xếp')))
    ) {
      if (seenPracticeThemes.has('algo')) return null;
      seenPracticeThemes.add('algo');
      if (g === '6') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Xét công việc kiểm tra điều kiện qua đường tại ngã tư có đèn tín hiệu giao thông (nếu đèn xanh thì đi qua, ngược lại thì dừng lại chờ).',
          subQuestions: [
            'a) Xác định đầu vào (Input) và đầu ra (Output) của công việc trên.',
            'b) Mô tả thuật toán trên bằng cách liệt kê các bước hoặc vẽ sơ đồ khối sử dụng cấu trúc rẽ nhánh.'
          ]
        };
      }
      if (g === '7') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Cho danh sách điểm kiểm tra đã sắp xếp tăng dần: [5, 6, 7, 8, 9, 10]. Em cần tìm xem trong danh sách có bạn nào đạt điểm 9 hay không.',
          subQuestions: [
            'a) Nêu các bước thực hiện thuật toán tìm kiếm nhị phân để tìm giá trị 9 trong danh sách trên.',
            'b) So sánh số bước kiểm tra của tìm kiếm nhị phân với tìm kiếm tuần tự trong trường hợp này.'
          ]
        };
      }
      if (g === '8') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Xét bài toán nhập vào số tuổi của một người; nếu tuổi nhỏ hơn 6 thì thông báo "Miễn phí vé", ngược lại thì thông báo "Giá vé 50.000 đồng".',
          subQuestions: [
            'a) Xác định biến cần dùng (tên biến, kiểu dữ liệu trong Scratch) và mô tả thuật toán bằng sơ đồ khối.',
            'b) Viết kịch bản khối lệnh Scratch (sử dụng cấu trúc rẽ nhánh Nếu... thì... nếu không thì...) thực hiện thuật toán trên.'
          ]
        };
      }
      // Khối 9
      return {
        id: `prac-${idx}`,
        title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
        stem: 'Xét bài toán nhập vào điểm trung bình môn Tin học của một học sinh; phân loại Đạt nếu điểm >= 5.0, ngược lại là Chưa đạt.',
        subQuestions: [
          'a) Xác định Input, Output và mô tả thuật toán giải quyết bài toán.',
          'b) Viết chương trình (bằng Scratch hoặc Python) cài đặt thuật toán trên và đề xuất 2 bộ dữ liệu kiểm thử (test).'
        ]
      };
    }

    if (lower.includes('bảng tính') || lower.includes('trực quan') || lower.includes('biểu đồ') || lower.includes('lọc') || lower.includes('công thức') || lower.includes('hàm') || lower.includes('tài chính')) {
      if (seenPracticeThemes.has('sheet')) return null;
      seenPracticeThemes.add('sheet');
      if (g === '7') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Lan lập bảng tính ghi điểm kiểm tra 4 môn (Toán, Ngữ văn, Tiếng Anh, Tin học) của mình tại các ô từ B2 đến E2.',
          subQuestions: [
            'a) Viết công thức sử dụng hàm để tính tổng điểm vào ô F2 và điểm trung bình vào ô G2.',
            'b) Viết công thức sử dụng hàm tìm điểm cao nhất và điểm thấp nhất trong 4 môn học đó.'
          ]
        };
      }
      if (g === '9') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Gia đình bạn An lập bảng tính quản lí chi tiêu hàng tháng gồm cột Loại khoản chi (B2:B20) và cột Số tiền (C2:C20).',
          subQuestions: [
            'a) Viết công thức dùng hàm COUNTIF để đếm số lần chi cho mục "Học tập" và hàm SUMIF để tính tổng tiền mục "Học tập".',
            'b) Viết công thức dùng hàm IF để hiển thị "Vượt mức" nếu tổng chi vượt quá ngân sách ở ô F1, ngược lại hiển thị "Hợp lí".'
          ]
        };
      }
      // Khối 8
      return {
        id: `prac-${idx}`,
        title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
        stem: 'Lan lập bảng tính theo dõi số tiết tự học các môn (Toán, Ngữ văn, Tiếng Anh, Tin học) qua 4 tuần và có ô định mức thưởng cố định đặt tại ô $G$1.',
        subQuestions: [
          'a) Giải thích vì sao khi sao chép công thức cần dùng địa chỉ tuyệt đối $G$1 và nêu thao tác sắp xếp các môn theo tổng số tiết giảm dần.',
          'b) Nên chọn loại biểu đồ nào (cột, tròn hay đường gấp khúc) để so sánh số tiết tự học giữa các môn?'
        ]
      };
    }

    if (lower.includes('thông tin') || lower.includes('khai thác') || lower.includes('an toàn') || lower.includes('mạng')) {
      if (seenPracticeThemes.has('info')) return null;
      seenPracticeThemes.add('info');
      if (g === '6') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Nam đọc thấy một tin nhắn lạ trên mạng xã hội hứa tặng quà miễn phí nếu bấm vào đường link và nhập mật khẩu tài khoản.',
          subQuestions: [
            'a) Nam có nên bấm vào đường link và cung cấp mật khẩu không? Vì sao?',
            'b) Nêu 2 nguyên tắc an toàn thông tin em cần thực hiện khi sử dụng Internet.'
          ]
        };
      }
      if (g === '7') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Trên nhóm lớp của mạng xã hội, một bạn đăng bình luận chế giễu bài thuyết trình của bạn khác khiến bạn ấy rất buồn.',
          subQuestions: [
            'a) Nhận xét hành vi trên theo quy tắc ứng xử văn hóa trên mạng xã hội.',
            'b) Nếu là thành viên trong nhóm lớp, em sẽ ứng xử như thế nào cho lịch sự và đúng mực?'
          ]
        };
      }
      if (g === '8') {
        return {
          id: `prac-${idx}`,
          title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
          stem: 'Hùng tìm thấy một bài viết trên mạng xã hội chia sẻ mẹo học tập nhưng không ghi rõ nguồn, không có tên tác giả và nội dung khác với sách giáo khoa.',
          subQuestions: [
            'a) Nêu 2 đặc điểm của thông tin trong môi trường số thể hiện qua tình huống trên.',
            'b) Hùng cần làm gì để kiểm chứng độ tin cậy của nguồn thông tin số trước khi sử dụng?'
          ]
        };
      }
      // Khối 9
      return {
        id: `prac-${idx}`,
        title: `Bài tập ${practiceExercises.length + 1} (${normalizeNfc(lessonTitle)}):`,
        stem: 'Hùng tìm thấy một bài viết ôn tập trên mạng nhưng không ghi ngày đăng, không có tên tác giả và nội dung mâu thuẫn với SGK.',
        subQuestions: [
          'a) Dựa vào 4 tiêu chí chất lượng thông tin trong SGK Tin học 9 (tính chính xác, tính mới, tính đầy đủ, tính sử dụng được), hãy nhận xét chất lượng bài viết trên và nêu cách kiểm chứng nguồn tin đáng tin cậy.'
        ]
      };
    }
    return null;
  };

  // Ưu tiên lấy từ các câu Tự luận / Vận dụng thực tế trong đề thi đã sinh
  if (Array.isArray(examQuestions) && examQuestions.length > 0) {
    const vdQuestions = examQuestions.filter(
      q => q?.category === 'essay' || q?.level === 'VD' || q?.level === 'VDC'
    );
    vdQuestions.forEach((q, idx) => {
      if (practiceExercises.length >= 2) return;
      const built = buildPracticeForLesson(String(q?.lesson || ''), idx);
      if (built) practiceExercises.push(built);
    });
  }

  // Nếu chưa đủ (hoặc chưa sinh đề, mới chọn Ma trận), CHỈ lấy từ các bài có câu Vận dụng (VD/VDC) hoặc Tự luận (TL) trong Ma trận
  if (practiceExercises.length === 0 && matrixData) {
    const vdLessonsFromMatrix: string[] = [];
    if (Array.isArray(matrixData.chiTiet)) {
      matrixData.chiTiet.forEach((d: any) => {
        const hasVdOrTl =
          (d.tracNghiem?.VD || 0) + (d.tracNghiem?.VDC || 0) +
          (d.tuLuan?.NB || 0) + (d.tuLuan?.TH || 0) + (d.tuLuan?.VD || 0) + (d.tuLuan?.VDC || 0) +
          (d.dungSai?.VD || 0) + (d.traLoiNgan?.VD || 0) > 0;
        if (hasVdOrTl) {
          const l = normalizeNfc(d.thongTinChung?.bai || d.thongTinChung?.noiDung || '').trim();
          if (l) vdLessonsFromMatrix.push(l);
        }
      });
    } else if (matrixData.matrix && Array.isArray(matrixData.matrix.rows)) {
      const nfRows = matrixData.newFormatRows || {};
      matrixData.matrix.rows.forEach((r: any[], idx: number) => {
        const classicVdOrTl = [6, 8, 9, 10, 11, 12].some(col => (parseInt(String(r[col] || '0'), 10) || 0) > 0);
        const nf = nfRows[idx];
        const nfVdOrTl = nf
          ? ((nf.mc?.VD?.count || 0) + (nf.tf?.VD?.count || 0) + (nf.sa?.VD?.count || 0) +
             (nf.essay?.B?.count || 0) + (nf.essay?.H?.count || 0) + (nf.essay?.VD?.count || 0)) > 0
          : false;
        if (classicVdOrTl || nfVdOrTl) {
          const l = normalizeNfc(String(r[3] || r[2] || '')).trim();
          if (l) vdLessonsFromMatrix.push(l);
        }
      });
    }

    vdLessonsFromMatrix.forEach((lessonName, idx) => {
      if (practiceExercises.length >= 2) return;
      const built = buildPracticeForLesson(lessonName, idx);
      if (built) practiceExercises.push(built);
    });
  }

  return {
    ...baseGuide,
    topics: dynamicTopics,
    practiceExercises: practiceExercises.length > 0 ? practiceExercises : undefined,
    notes: {
      ...baseGuide.notes,
      cungCoLessons: lessonNumListStr,
      luyenTapLessons: lessonNumListStr
    }
  };
};

/**
 * Lấy dữ liệu Hướng dẫn ôn tập mặc định theo Khối và Kỳ thi (đã chuẩn hóa NFC)
 */
export const getReviewGuideDefaultData = (grade: string | '6' | '7' | '8' | '9', period: ExamPeriodType): ReviewGuideData => {
  const g = ['6', '7', '8', '9'].includes(String(grade)) ? String(grade) : '9';
  const gradeData = DEFAULT_REVIEW_GUIDES[g] || DEFAULT_REVIEW_GUIDES["9"];
  const periodData = gradeData[period] || gradeData["giua-khi-1"];
  const cloned: ReviewGuideData = JSON.parse(JSON.stringify(periodData));
  cloned.topics.forEach(t => {
    t.topicTitle = normalizeNfc(t.topicTitle);
    t.lessons.forEach(l => {
      l.lessonTitle = normalizeNfc(l.lessonTitle);
      l.criteria = l.criteria.map(normalizeNfc);
    });
  });
  return cloned;
};

/**
 * Tạo tên file chuẩn cho Hướng dẫn ôn tập
 * Ví dụ: "HƯỚNG DẪN ÔN TẬP GK1-TIN 8-2627" hoặc "HƯỚNG DẪN ÔN TẬP CK1-TOÁN 7-2627"
 */
export const buildReviewGuideFileName = (guide: ReviewGuideData): string => {
  const cleanGrade = guide.grade || '9';
  const periodCode =
    guide.examPeriod === 'giua-khi-1' ? 'GK1' :
    guide.examPeriod === 'cuoi-khi-1' ? 'CK1' :
    guide.examPeriod === 'giua-khi-2' ? 'GK2' :
    guide.examPeriod === 'cuoi-khi-2' ? 'CK2' : 'OT';

  const yearMatch = (guide.schoolYear || '').match(/(\d{4})\s*[-–]\s*(\d{4})/);
  const shortYear = yearMatch
    ? `${yearMatch[1].slice(-2)}${yearMatch[2].slice(-2)}`
    : (guide.schoolYear.replace(/\D/g, '').slice(-4) || '2627');

  const subjUpper = normalizeNfc(guide.subject || '').toUpperCase();
  let subjShort = 'TIN';
  if (subjUpper.includes('TOÁN') || subjUpper.includes('TOAN')) subjShort = 'TOÁN';
  else if (subjUpper.includes('TIN')) subjShort = 'TIN';
  else if (subjUpper.includes('KHTN')) subjShort = 'KHTN';
  else if (subjUpper.includes('VĂN') || subjUpper.includes('NGỮ VĂN')) subjShort = 'NGỮ VĂN';

  return `HƯỚNG DẪN ÔN TẬP ${periodCode}-${subjShort} ${cleanGrade}-${shortYear}`;
};

/**
 * Sinh mã HTML hoàn chỉnh với thiết kế chuyên nghiệp, viền thanh mảnh sắc nét,
 * không tô màu nền bảng, sẵn sàng in A4 gửi học sinh ngay lập tức.
 */
export const generateReviewGuideHtml = (guide: ReviewGuideData): string => {
  const topicsRowsHtml = guide.topics.map(topic => {
    const lessonsContent = topic.lessons.map(lesson => {
      const lessonTitleHtml = lesson.lessonTitle
        ? `<div style="font-weight: bold; margin-top: 6pt; margin-bottom: 3pt; color: #000;">${normalizeNfc(lesson.lessonTitle)}</div>`
        : '';
      const criteriaHtml = lesson.criteria.map(crit => {
        return `<div style="margin-left: 14pt; margin-bottom: 4pt; text-align: justify; line-height: 1.4;">${normalizeNfc(crit)}</div>`;
      }).join('');
      return `${lessonTitleHtml}${criteriaHtml}`;
    }).join('');

    return `
      <tr>
        <td style="border: 0.75pt solid #334155; padding: 8pt 12pt; vertical-align: top;">
          <div style="font-weight: bold; font-size: 12.5pt; margin-bottom: 4pt; text-transform: uppercase; color: #000;">
            ${normalizeNfc(topic.topicTitle)}
          </div>
          ${lessonsContent}
        </td>
      </tr>
    `;
  }).join('');

  const practiceRowHtml = (guide.practiceExercises && guide.practiceExercises.length > 0) ? `
    <tr>
      <td style="border: 0.75pt solid #334155; padding: 8pt 12pt; vertical-align: top;">
        <div style="font-weight: bold; font-size: 12.5pt; margin-bottom: 6pt; text-transform: uppercase; color: #000;">
          PHẦN VẬN DỤNG – BÀI TẬP TỰ LUẬN THỰC HÀNH Ở NHÀ
        </div>
        ${guide.practiceExercises.map(ex => `
          <div style="margin-bottom: 8pt;">
            <div style="font-weight: bold; margin-bottom: 3pt;">${normalizeNfc(ex.title)}</div>
            <div style="text-align: justify; margin-bottom: 4pt; line-height: 1.4;">${normalizeNfc(ex.stem)}</div>
            ${ex.subQuestions.map(sq => `<div style="margin-left: 14pt; margin-bottom: 3pt; text-align: justify; line-height: 1.4;">${normalizeNfc(sq)}</div>`).join('')}
          </div>
        `).join('')}
      </td>
    </tr>
  ` : '';

  const notesRowHtml = `
    <tr>
      <td style="border: 0.75pt solid #334155; padding: 8pt 12pt; vertical-align: top;">
        <div style="font-weight: bold; text-decoration: underline; margin-bottom: 6pt; font-size: 12.5pt;">
          Lưu ý:
        </div>
        <div style="margin-left: 12pt; margin-bottom: 4pt; line-height: 1.4;">
          - Thực hiện lại các câu hỏi <b>Củng cố</b> trong bài học của bài: ${normalizeNfc(guide.notes.cungCoLessons)}.
        </div>
        <div style="margin-left: 12pt; margin-bottom: 4pt; line-height: 1.4;">
          - Thực hiện lại các câu hỏi <b>Luyện tập</b> của bài: ${normalizeNfc(guide.notes.luyenTapLessons)}.
        </div>
        <div style="margin-left: 12pt; margin-bottom: 6pt; line-height: 1.4;">
          - ${normalizeNfc(guide.notes.sbtNote)}
        </div>
        <div style="margin-top: 4pt; font-size: 12.5pt;">
          Link ôn tập trắc nghiệm: <a href="https://${guide.notes.quizLink.replace(/^https?:\/\//, '')}" target="_blank" style="color: #1d4ed8; text-decoration: underline; font-weight: bold;">${guide.notes.quizLink}</a>
        </div>
      </td>
    </tr>
  `;

  return `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>${buildReviewGuideFileName(guide)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 1.5cm 1.8cm 1.5cm 1.8cm;
    }
    body {
      font-family: 'Times New Roman', 'Liberation Serif', Times, serif;
      font-size: 12.5pt;
      line-height: 1.38;
      color: #000;
      margin: 0;
      padding: 0;
      background-color: #fff;
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
      border: none;
      margin-bottom: 12pt;
    }
    .header-table td {
      border: none;
      vertical-align: top;
      padding: 2pt 4pt;
    }
    .header-left {
      text-align: center;
      width: 46%;
    }
    .header-right {
      text-align: center;
      width: 54%;
    }
    .content-table {
      width: 100%;
      border-collapse: collapse;
      border: 1pt solid #0f172a;
      margin-bottom: 14pt;
    }
    .content-table td {
      border: 0.75pt solid #334155;
    }
    .footer-end {
      text-align: center;
      margin-top: 14pt;
      font-weight: bold;
      letter-spacing: 2px;
      font-size: 12pt;
    }
    @media print {
      body {
        margin: 0;
      }
      .no-print {
        display: none !important;
      }
    }
  </style>
</head>
<body>

  <!-- BẢNG HEADER 2 CỘT -->
  <table class="header-table">
    <tr>
      <td class="header-left">
        <div style="font-size: 12pt; font-weight: normal; text-transform: uppercase;">${normalizeNfc(guide.subDepartment)}</div>
        <div style="font-size: 12.5pt; font-weight: bold; text-transform: uppercase; margin-top: 2pt;">
          <u>${normalizeNfc(guide.schoolName)}</u>
        </div>
      </td>
      <td class="header-right">
        <div style="font-size: 13pt; font-weight: bold; text-transform: uppercase;">${normalizeNfc(guide.examTitle)}</div>
        <div style="font-size: 12pt; margin-top: 2pt;">${normalizeNfc(guide.schoolYear)}</div>
        <div style="font-size: 12.5pt; font-weight: bold; text-transform: uppercase; margin-top: 2pt;">${normalizeNfc(guide.subject)}</div>
      </td>
    </tr>
  </table>

  <!-- BẢNG KHUNG NỘI DUNG ÔN TẬP CHUYÊN NGHIỆP -->
  <table class="content-table">
    <tbody>
      ${topicsRowsHtml}
      ${practiceRowHtml}
      ${notesRowHtml}
    </tbody>
  </table>

  <!-- CHÂN TRANG -->
  <div class="footer-end">--- HẾT ---</div>

</body>
</html>
  `.trim();
};

/**
 * Xuất file Word (.doc) giữ trọn vẹn 100% phong cách bảng viền đen, font Times New Roman,
 * mở trực tiếp trên Microsoft Word không bị lỗi font hay vỡ khung.
 */
export const exportReviewGuideToWord = (guide: ReviewGuideData): void => {
  const topicsRowsHtml = guide.topics.map(topic => {
    const lessonsContent = topic.lessons.map(lesson => {
      const lessonTitleHtml = lesson.lessonTitle
        ? `<p style="margin: 3pt 0 1.5pt 0; font-weight: bold; font-size: 13pt; line-height: 1.15; color: #000;">${normalizeNfc(lesson.lessonTitle)}</p>`
        : '';
      const criteriaHtml = lesson.criteria.map(crit => {
        return `<p style="margin: 1.5pt 0 1.5pt 12pt; text-align: justify; line-height: 1.15; font-size: 13pt; color: #000;">${normalizeNfc(crit)}</p>`;
      }).join('');
      return `${lessonTitleHtml}${criteriaHtml}`;
    }).join('');

    return `
      <tr>
        <td style="border: 0.75pt solid windowtext; mso-border-alt: solid windowtext .5pt; padding: 4pt 8pt; vertical-align: top;">
          <p style="margin: 0 0 2pt 0; font-weight: bold; font-size: 13pt; line-height: 1.15; text-transform: uppercase; color: #000;">
            ${normalizeNfc(topic.topicTitle)}
          </p>
          ${lessonsContent}
        </td>
      </tr>
    `;
  }).join('');

  const practiceRowHtml = (guide.practiceExercises && guide.practiceExercises.length > 0) ? `
    <tr>
      <td style="border: 0.75pt solid windowtext; mso-border-alt: solid windowtext .5pt; padding: 4pt 8pt; vertical-align: top;">
        <p style="margin: 0 0 3pt 0; font-weight: bold; font-size: 13pt; line-height: 1.15; text-transform: uppercase; color: #000;">
          PHẦN VẬN DỤNG – BÀI TẬP TỰ LUẬN THỰC HÀNH Ở NHÀ
        </p>
        ${guide.practiceExercises.map(ex => `
          <p style="margin: 3pt 0 1.5pt 0; font-weight: bold; font-size: 13pt; line-height: 1.15; color: #000;">${normalizeNfc(ex.title)}</p>
          <p style="margin: 0 0 2pt 0; text-align: justify; line-height: 1.15; font-size: 13pt; color: #000;">${normalizeNfc(ex.stem)}</p>
          ${ex.subQuestions.map(sq => `<p style="margin: 1.5pt 0 1.5pt 12pt; text-align: justify; line-height: 1.15; font-size: 13pt; color: #000;">${normalizeNfc(sq)}</p>`).join('')}
        `).join('')}
      </td>
    </tr>
  ` : '';

  const notesRowHtml = `
    <tr>
      <td style="border: 0.75pt solid windowtext; mso-border-alt: solid windowtext .5pt; padding: 4pt 8pt; vertical-align: top;">
        <p style="margin: 0 0 2pt 0; font-weight: bold; text-decoration: underline; font-size: 13pt; line-height: 1.15; color: #000;">
          Lưu ý:
        </p>
        <p style="margin: 1.5pt 0 1.5pt 10pt; line-height: 1.15; font-size: 13pt;">
          - Thực hiện lại các câu hỏi <b>Củng cố</b> trong bài học của bài: ${normalizeNfc(guide.notes.cungCoLessons)}.
        </p>
        <p style="margin: 1.5pt 0 1.5pt 10pt; line-height: 1.15; font-size: 13pt;">
          - Thực hiện lại các câu hỏi <b>Luyện tập</b> của bài: ${normalizeNfc(guide.notes.luyenTapLessons)}.
        </p>
        <p style="margin: 1.5pt 0 2pt 10pt; line-height: 1.15; font-size: 13pt;">
          - ${normalizeNfc(guide.notes.sbtNote)}
        </p>
        <p style="margin: 2pt 0 0 0; line-height: 1.15; font-size: 13pt;">
          Link ôn tập trắc nghiệm: <a href="https://${guide.notes.quizLink.replace(/^https?:\/\//, '')}" style="color: #0563C1; text-decoration: underline; font-weight: bold;">${guide.notes.quizLink}</a>
        </p>
      </td>
    </tr>
  `;

  // Tạo tài liệu Word chuẩn HTML với namespace Word MSO (Times New Roman 13pt, giãn dòng gọn gàng vừa 2 trang A4)
  const wordContent = `
<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset='utf-8'>
  <title>${buildReviewGuideFileName(guide)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: 21.0cm 29.7cm;
      margin: 1.2cm 1.5cm 1.2cm 1.5cm;
      mso-header-margin: 0.8cm;
      mso-footer-margin: 0.8cm;
      mso-paper-source: 0;
    }
    div.Section1 { page: Section1; }
    body {
      font-family: 'Times New Roman', serif;
      font-size: 13pt;
      line-height: 1.15;
      color: #000000;
      margin: 0;
      padding: 0;
    }
    p {
      mso-para-margin-top: 0pt;
      mso-para-margin-bottom: 0pt;
    }
    table {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
  </style>
</head>
<body>
  <div class="Section1">
    <table border="0" cellspacing="0" cellpadding="2" style="width: 100%; border-collapse: collapse; border: none; mso-border-alt: none; margin-bottom: 6pt;">
      <tr>
        <td style="width: 46%; text-align: center; vertical-align: top; border: none; mso-border-alt: none;">
          <p style="margin: 0; font-size: 12.5pt; text-transform: uppercase;">${normalizeNfc(guide.subDepartment)}</p>
          <p style="margin: 1pt 0 0 0; font-size: 13pt; font-weight: bold; text-transform: uppercase;"><u>${normalizeNfc(guide.schoolName)}</u></p>
        </td>
        <td style="width: 54%; text-align: center; vertical-align: top; border: none; mso-border-alt: none;">
          <p style="margin: 0; font-size: 13pt; font-weight: bold; text-transform: uppercase;">${normalizeNfc(guide.examTitle)}</p>
          <p style="margin: 1pt 0 0 0; font-size: 12.5pt;">${normalizeNfc(guide.schoolYear)}</p>
          <p style="margin: 1pt 0 0 0; font-size: 13pt; font-weight: bold; text-transform: uppercase;">${normalizeNfc(guide.subject)}</p>
        </td>
      </tr>
    </table>

    <table border="1" cellspacing="0" cellpadding="4" style="width: 100%; border-collapse: collapse; border: 0.75pt solid windowtext; mso-border-alt: solid windowtext .5pt;">
      <tbody>
        ${topicsRowsHtml}
        ${practiceRowHtml}
        ${notesRowHtml}
      </tbody>
    </table>

    <p style="text-align: center; margin-top: 8pt; font-weight: bold; font-size: 13pt; letter-spacing: 1.5pt;">--- HẾT ---</p>
  </div>
</body>
</html>
  `.trim();

  const blob = new Blob(['\ufeff' + wordContent], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  
  // Tên file chuẩn hóa theo mẫu: "HƯỚNG DẪN ÔN TẬP GK1-TIN 8-2627.doc"
  const fileName = `${buildReviewGuideFileName(guide)}.doc`;
  
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * In trực tiếp hoặc Lưu PDF qua hộp thoại Print của trình duyệt
 */
export const printReviewGuide = (guide: ReviewGuideData): void => {
  const printHtml = generateReviewGuideHtml(guide);
  const printWindow = window.open('', '_blank', 'width=850,height=900');
  if (!printWindow) {
    alert('Vui lòng cho phép mở popup để in tài liệu ôn tập.');
    return;
  }
  printWindow.document.open();
  printWindow.document.write(printHtml);
  printWindow.document.close();
  
  printWindow.onload = () => {
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };
};

/**
 * Sao chép nội dung văn bản thuần (để dán nhanh vào Zalo, Facebook, EduTeam)
 */
export const copyReviewGuidePlainText = (guide: ReviewGuideData): string => {
  const lines: string[] = [];
  lines.push(`${guide.subDepartment}`);
  lines.push(`${guide.schoolName}`);
  lines.push('');
  lines.push(`${guide.examTitle}`);
  lines.push(`${guide.schoolYear}`);
  lines.push(`${guide.subject}`);
  lines.push('=========================================');
  lines.push('');

  guide.topics.forEach(t => {
    lines.push(`【${t.topicTitle}】`);
    t.lessons.forEach(l => {
      if (l.lessonTitle) lines.push(l.lessonTitle);
      l.criteria.forEach(c => lines.push(`  ${c}`));
    });
    lines.push('');
  });

  lines.push('-----------------------------------------');
  lines.push('Lưu ý:');
  lines.push(`- Thực hiện lại các câu hỏi Củng cố trong bài học của bài: ${guide.notes.cungCoLessons}`);
  lines.push(`- Thực hiện lại các câu hỏi Luyện tập của bài: ${guide.notes.luyenTapLessons}`);
  lines.push(`- ${guide.notes.sbtNote}`);
  lines.push(`- Link ôn tập trắc nghiệm: ${guide.notes.quizLink}`);
  lines.push('');
  lines.push('------HẾT------');

  return lines.join('\n');
};

/**
 * Tự động nhận diện Kỳ thi từ tên đề thi, tên ma trận hoặc tên thư mục
 */
export const detectExamPeriodFromContext = (examTitle?: string, matrixName?: string, folderName?: string): ExamPeriodType => {
  const text = `${examTitle || ''} ${matrixName || ''} ${folderName || ''}`.toLowerCase();
  
  // 1. Kiểm tra Giữa kì (Mid-term) trước
  if (/\b(giữa|giua|gk)\b/i.test(text)) {
    if (/(2|ii)\b/i.test(text)) {
      return 'giua-khi-2';
    }
    return 'giua-khi-1';
  }

  // 2. Kiểm tra Cuối kì 2 / Học kì 2
  if (
    /cuối\s*k[ỳì]\s*(2|ii)|cuoi\s*k[yi]\s*(2|ii)|học\s*k[ỳì]\s*(2|ii)|hoc\s*k[yi]\s*(2|ii)|\b(ck|hk)\s*[-_]?\s*(2|ii)\b/i.test(text)
  ) {
    return 'cuoi-khi-2';
  }

  // 3. Kiểm tra Cuối kì 1 / Học kì 1
  if (
    /cuối\s*k[ỳì]|cuoi\s*k[yi]|học\s*k[ỳì]|hoc\s*k[yi]|\b(ck|hk)\b/i.test(text)
  ) {
    return 'cuoi-khi-1';
  }

  // Mặc định là Giữa kì 1
  return 'giua-khi-1';
};

/**
 * Tự động nhận diện Khối lớp (6, 7, 8, 9) từ chuỗi văn bản hoặc tên ma trận
 */
export const detectGradeFromMatrixOrFolder = (text?: string): '6' | '7' | '8' | '9' => {
  if (!text) return '9';
  const str = text.toLowerCase();
  if (/\b(lớp\s*6|khối\s*6|tin\s*6|lop\s*6|khoi\s*6|k6|l6)\b/i.test(str)) return '6';
  if (/\b(lớp\s*7|khối\s*7|tin\s*7|lop\s*7|khoi\s*7|k7|l7)\b/i.test(str)) return '7';
  if (/\b(lớp\s*8|khối\s*8|tin\s*8|lop\s*8|khoi\s*8|k8|l8)\b/i.test(str)) return '8';
  if (/\b(lớp\s*9|khối\s*9|tin\s*9|lop\s*9|khoi\s*9|k9|l9)\b/i.test(str)) return '9';
  if (str.includes('6')) return '6';
  if (str.includes('7')) return '7';
  if (str.includes('8')) return '8';
  return '9';
};

