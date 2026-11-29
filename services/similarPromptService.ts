import { ExerciseQuestion, QuestionSubtype, getQuestionSubtype, getQuestionSubtypeLabel } from '../types';
import { parseStructuredTextQuestions, callGeminiWithFailover, cleanTextbookReferences } from './geminiService';
import { generateOfflineQuestions } from './offlineQuestionGenerator';
import { cleanQuestionContentForWord } from '../utils';

export interface BankQuestion extends ExerciseQuestion {
    lesson: string;
    points?: number;
    uniqueId?: number;
}

/**
 * Chuẩn hóa và hiển thị đầy đủ mức độ nhận thức kèm diễn giải sư phạm
 */
export const formatCognitiveLevel = (level?: string): string => {
    const l = (level || 'NB').toUpperCase().trim();
    switch (l) {
        case 'NB':
            return 'NB (Nhận biết - Nhớ, nhận diện, gọi tên sự kiện, khái niệm, thuật ngữ)';
        case 'TH':
            return 'TH (Thông hiểu - Giải thích, so sánh, phân biệt, làm rõ ý nghĩa bản chất)';
        case 'VD':
            return 'VD (Vận dụng - Áp dụng kiến thức, kỹ năng giải quyết tình huống bài toán cụ thể)';
        case 'VDC':
            return 'VDC (Vận dụng cao - Vận dụng tổng hợp, đánh giá, tối ưu hóa bài toán phức hợp)';
        default:
            return `${l} (Mức độ nhận thức GDPT 2018)`;
    }
};

/**
 * Hướng dẫn sư phạm đặc thù tương ứng với từng mức độ nhận thức
 */
export const getCognitivePedagogicalGuide = (level?: string): string => {
    const l = (level || 'NB').toUpperCase().trim();
    switch (l) {
        case 'NB':
            return '  + Mức NHẬN BIẾT [NB]: Câu hỏi yêu cầu học sinh nhận diện, gọi tên, nhớ lại kiến thức cốt lõi, thuật ngữ, thiết bị hoặc thao tác cơ bản. Tránh câu hỏi lắt léo, suy luận phức tạp.';
        case 'TH':
            return '  + Mức THÔNG HIỂU [TH]: Câu hỏi yêu cầu học sinh giải thích nguyên lý, hiểu bản chất thao tác, so sánh đối chiếu hoặc phân biệt sự khác nhau giữa các đối tượng.';
        case 'VD':
            return '  + Mức VẬN DỤNG [VD]: Thiết kế tình huống thực tế, bài toán hoặc ngữ cảnh ứng dụng cụ thể đòi hỏi học sinh vận dụng kiến thức/kỹ năng để tính toán, thiết lập hoặc giải quyết.';
        case 'VDC':
            return '  + Mức VẬN DỤNG CAO [VDC]: Tình huống phức hợp, đòi hỏi phân tích đa chiều, tổng hợp nhiều mảng kiến thức, đánh giá hoặc tìm phương án tối ưu nhất.';
        default:
            return '  + Đảm bảo câu hỏi bám sát chuẩn mức độ nhận thức theo chương trình GDPT 2018.';
    }
};

/**
 * Định dạng nội dung phương án và đáp án của một câu hỏi gốc thành chuỗi văn bản rõ ràng
 */
export const formatQuestionOptionsAndAnswer = (q: ExerciseQuestion | BankQuestion): string => {
    const subtype = getQuestionSubtype(q);
    const lines: string[] = [];

    if (subtype === 'true-false') {
        if (Array.isArray(q.options) && q.options.some((o: any) => ['a', 'b', 'c', 'd'].includes(String(o.id || '').toLowerCase()))) {
            q.options.forEach((opt: any, i: number) => {
                const subId = opt.id || ['a', 'b', 'c', 'd'][i];
                lines.push(`  ${subId}) ${opt.text} [${opt.isCorrect ? 'Đúng' : 'Sai'}]`);
            });
            const ansStr = q.options.map((o: any) => `${o.id}-${o.isCorrect ? 'Đ' : 'S'}`).join(', ');
            lines.push(`  Đáp án: ${ansStr}`);
        } else {
            lines.push(`  Đáp án: ${q.answer || (q.options?.find(o => o.isCorrect)?.id === 'Sai' ? 'Sai' : 'Đúng')}`);
        }
    } else if (subtype === 'essay') {
        if (q.answer) {
            lines.push(`  Hướng dẫn chấm / Barem:`);
            const ansLines = q.answer.split('\n');
            ansLines.forEach(l => lines.push(`    ${l}`));
        }
    } else if (subtype === 'short-answer') {
        lines.push(`  Đáp án ngắn: ${q.answer || ''}`);
    } else {
        // single-choice hoặc multiple-answer
        if (Array.isArray(q.options) && q.options.length > 0) {
            q.options.forEach((opt: any, i: number) => {
                const optId = opt.id || String.fromCharCode(65 + i);
                const mark = opt.isCorrect ? '*' : '';
                lines.push(`  ${mark}${optId}. ${opt.text}`);
            });
            const correctIds = q.options.filter((o: any) => o.isCorrect).map((o: any) => o.id).join(', ');
            lines.push(`  Đáp án: ${correctIds || q.answer || ''}`);
        } else if (q.answer) {
            lines.push(`  Đáp án: ${q.answer}`);
        }
    }

    return lines.join('\n');
};

/**
 * Sinh Prompt chuẩn sư phạm cho 01 câu hỏi đơn lẻ để giáo viên copy sang AI khác
 * (ChatGPT, Claude, Gemini, DeepSeek...) hoặc gọi AI nội bộ.
 * Chỉ thị AI giữ nguyên vị trí, mức độ, loại câu, YCCĐ và CHỈ ĐỔI NGỮ CẢNH với nguồn tài liệu được cung cấp.
 */
export const buildSimilarQuestionPrompt = (
    q: ExerciseQuestion | BankQuestion,
    index: number,
    customSourceContext?: string,
    grade?: string
): string => {
    const subtype = getQuestionSubtype(q);
    const subtypeLabel = getQuestionSubtypeLabel(subtype);
    const resolvedGrade = q.grade || grade || '8';
    const pointsStr = (q.points ?? (subtype === 'essay' ? 1.0 : 0.25)).toFixed(2).replace('.', ',');

    const rawLevel = q.level || 'NB';
    const critPart = q.criteria ? ` - ${q.criteria}` : '';
    const fullHeaderTag = `Câu ${index + 1} [${rawLevel}${critPart}] [${subtypeLabel}] (${q.lesson})`;

    let typeSpecificRule = '';
    let sampleFormat = '';

    switch (subtype) {
        case 'true-false':
            typeSpecificRule = `- BẮT BUỘC DẠNG TRẮC NGHIỆM ĐÚNG/SAI (Đúng/Sai theo tình huống):
  + Gồm 1 Tình huống thực tế ngắn gọn, súc tích (khoảng 2-4 dòng), tự chứa đầy đủ dữ kiện độc lập.
  + Kèm ĐÚNG 4 phát biểu a), b), c), d) xoay quanh tình huống đó.
  + PHÂN BỐ ĐÚNG/SAI LINH HOẠT, TUYỆT ĐỐI KHÔNG RẬP KHUÔN 2 ĐÚNG 2 SAI:
    Có thể thiết kế: 3 phát biểu Sai - 1 phát biểu Đúng (3S - 1Đ); hoặc 3 phát biểu Đúng - 1 phát biểu Sai (3Đ - 1S); hoặc 2 Đúng - 2 Sai với vị trí đảo ngẫu nhiên.
    Luôn đảm bảo có cả phát biểu Đúng và phát biểu Sai (tối thiểu 1 Đúng, tối thiểu 1 Sai).`;
            sampleFormat = `${fullHeaderTag}:
Tình huống: <Mô tả tình huống thực tế mới ngắn gọn>
Xác định tính đúng hoặc sai của các phát biểu sau:
a) <Phát biểu a mới> [Đúng]
b) <Phát biểu b mới> [Sai]
c) <Phát biểu c mới> [Đúng]
d) <Phát biểu d mới> [Sai]
Đáp án: a-Đ, b-S, c-Đ, d-S (hoặc tỷ lệ 3Đ-1S, 3S-1Đ, 2Đ-2S tương ứng)`;
            break;

        case 'multiple-answer':
            typeSpecificRule = `- BẮT BUỘC DẠNG TRẮC NGHIỆM NHIỀU ĐÁP ÁN ĐÚNG:
  + Gồm 1 câu hỏi dẫn dắt ngắn gọn, rõ ràng.
  + ĐÚNG 4 lựa chọn A, B, C, D. Mọi lựa chọn phải kết thúc bằng dấu chấm (.).
  + PHÂN BỐ SỐ ĐÁP ÁN ĐÚNG: Thiết kế ĐÚNG 2 hoặc ĐÚNG 3 đáp án đúng trong 4 phương án A, B, C, D (ví dụ: A và C đúng; hoặc B, C, D đúng).
  + Đánh dấu dấu sao (*) trước chữ cái của các đáp án đúng (ví dụ: *A. ... và *C. ...).`;
            sampleFormat = `${fullHeaderTag}:
<Nội dung câu hỏi trực tiếp theo ngữ cảnh mới>
*A. <Lựa chọn A đúng>.
B. <Lựa chọn B sai>.
*C. <Lựa chọn C đúng>.
D. <Lựa chọn D sai>.
Đáp án: A, C`;
            break;

        case 'essay':
            typeSpecificRule = `- BẮT BUỘC DẠNG TỰ LUẬN 4 Ý (a, b, c, d) KÈM HƯỚNG DẪN CHẤM ĐỂ DỰNG BẢNG BAREM 2 CỘT:
  + Dòng đầu tiên: Nêu bối cảnh / đề bài tình huống tự luận thực tế ngắn gọn.
  + ĐÚNG 4 ý hỏi đánh dấu: a) ..., b) ..., c) ..., d) ...
  + Hướng dẫn chấm: BẮT BUỘC ghi "Hướng dẫn chấm:" và trình bày ĐÚNG 4 dòng tương ứng a), b), c), d) kèm biểu điểm chi tiết (0,25 điểm/ý, tổng 1,0 điểm) để phần mềm tự động dựng "Bảng Hướng dẫn chấm / Barem (4 ý)" dạng bảng 2 cột (Cột 1: Ý hỏi a, b, c, d | Cột 2: Nội dung đáp án & Thang điểm).`;
            sampleFormat = `${fullHeaderTag}:
<Bối cảnh / tình huống đề bài tự luận mới>
a) <Câu hỏi / Yêu cầu thành phần ý a?>
b) <Câu hỏi / Yêu cầu thành phần ý b?>
c) <Câu hỏi / Yêu cầu thành phần ý c?>
d) <Câu hỏi / Yêu cầu thành phần ý d?>
Hướng dẫn chấm:
a) <Nội dung đáp án chi tiết ý a> (0,25 điểm).
b) <Nội dung đáp án chi tiết ý b> (0,25 điểm).
c) <Nội dung đáp án chi tiết ý c> (0,25 điểm).
d) <Nội dung đáp án chi tiết ý d> (0,25 điểm).
Học sinh có thể trình bày theo cách khác, hợp lí, chính xác thì cho điểm tối đa.`;
            break;

        case 'short-answer':
            typeSpecificRule = `- BẮT BUỘC DẠNG TRẢ LỜI NGẮN:
  + Câu hỏi ngắn gọn, yêu cầu tính toán, xác định giá trị, đếm số lượng hoặc nêu thuật ngữ then chốt.
  + Đáp án là một số hoặc cụm từ ngắn gọn chính xác.`;
            sampleFormat = `${fullHeaderTag}:
<Nội dung câu hỏi mới>
Đáp án: <Giá trị số hoặc từ khóa ngắn gọn>`;
            break;

        default: // single-choice
            typeSpecificRule = `- BẮT BUỘC DẠNG TRẮC NGHIỆM 1 ĐÁP ÁN ĐÚNG:
  + Câu hỏi ngắn gọn, trực diện, không dài dòng nhiều chữ.
  + ĐÚNG 4 lựa chọn A, B, C, D - DUY NHẤT 1 đáp án đúng. Mọi lựa chọn kết thúc bằng dấu chấm (.).
  + Đánh dấu dấu sao (*) trước phương án đúng duy nhất.`;
            sampleFormat = `${fullHeaderTag}:
<Nội dung câu hỏi trực tiếp theo ngữ cảnh mới>
A. <Phương án A>.
*B. <Phương án B đúng>.
C. <Phương án C>.
D. <Phương án D>.
Đáp án: B`;
            break;
    }

    const contextSection = customSourceContext && customSourceContext.trim()
        ? `════════════════════════════════════════════════════════════════════════════════
NGUỒN TÀI LIỆU / NGỮ CẢNH CUNG CẤP (BẮT BUỘC KHAI THÁC LÀM NGỮ CẢNH CÂU MỚI):
${customSourceContext.trim()}
════════════════════════════════════════════════════════════════════════════════
LƯU Ý QUAN TRỌNG: Hãy sử dụng các sự kiện, thuật ngữ, số liệu, bài toán trong nguồn tài liệu trên để làm bối cảnh/ngữ cảnh mới cho câu hỏi. KHÔNG phát minh ra ngữ cảnh nằm ngoài tài liệu nếu tài liệu đã có đủ thông tin.`
        : `LƯU Ý: Vì giáo viên không cung cấp tài liệu nguồn riêng, hãy tự sáng tạo ngữ cảnh/tình huống thực tế đời sống mới lạ, gần gũi với học sinh THCS phù hợp với bài học "${q.lesson}".`;

    return `Bạn là một Chuyên gia khảo thí và sư phạm môn Tin học theo chương trình Giáo dục phổ thông 2018 (GDPT 2018).

NHIỆM VỤ:
Hãy tạo 01 CÂU HỎI MỚI TƯƠNG ĐƯƠNG (câu hỏi song song / biến thể bối cảnh) cho Câu ${index + 1} của đề thi môn Tin học Lớp ${resolvedGrade}.

THÔNG TIN ĐẦY ĐỦ CÁC THÀNH PHẦN CỦA CÂU HỎI GỐC CẦN BÁM THEO:
- Định danh đầy đủ: ${fullHeaderTag}
- 1. Số thứ tự câu: Câu ${index + 1}
- 2. Mức độ nhận thức: ${formatCognitiveLevel(q.level)}
- 3. Mã tiêu chí YCCĐ: ${q.criteria || '1.1'}
- 4. Thể loại câu hỏi: ${subtypeLabel}
- 5. Bài học: "${q.lesson}"
- 6. Yêu cầu cần đạt chi tiết: "${q.criteria || q.lesson}"
- 7. Thang điểm: ${pointsStr} điểm (Điểm: ${pointsStr}đ)

NỘI DUNG VÀ PHƯƠNG ÁN CÂU HỎI GỐC:
${q.content}
${formatQuestionOptionsAndAnswer(q)}

${contextSection}

QUY TẮC SƯ PHẠM CỐT LÕI (BẮT BUỘC TUÂN THỦ 100%):
1. CĂN CỨ TÀI LIỆU SGK & SBT TRONG NGUỒN ("C:\DuAn\matrandethi-main\nguon_dethi"):
   - Dựa sát trên nội dung kiến thức của Sách Giáo Khoa (SGK) và Sách Bài Tập (SBT) môn Tin học.
   - NGUYÊN TẮC QUAN TRỌNG: TUYỆT ĐỐI KHÔNG LẤY GIỐNG Y NGUYÊN VÍ DỤ TRONG SGK/SBT!
   - CHỈ DỰA THEO nội dung bài học để TẠO NGỮ CẢNH KHÁC (CHỈ ĐỔI NGỮ CẢNH: bối cảnh thực tế mới lạ, tình huống học tập, đời sống gần gũi với lứa tuổi học sinh THCS).
2. TẬP TRUNG CHUẨN MỨC ĐỘ NHẬN BIẾT [NB] VÀ THÔNG HIỂU [TH]:
   - Ưu tiên mức độ Nhận biết (nhớ lại, nhận diện trực tiếp thuật ngữ, thiết bị, chức năng) và Thông hiểu (giải thích ý nghĩa bản chất, phân biệt đối tượng, so sánh).
   - Tránh câu hỏi mẹo, đánh đố lắt léo hoặc quá nhiều bước suy luận phức tạp.
3. NGÔN NGỮ NGẮN GỌN, TRỰC DIỆN, SÚC TÍCH:
   - Câu hỏi và từng phương án lựa chọn A, B, C, D phải ngắn gọn, cô đọng, đi thẳng vào vấn đề.
   - TUYỆT ĐỐI KHÔNG viết dài dòng lê thê nhiều chữ gây quá tải và áp lực đọc hiểu cho học sinh THCS.
4. GIỮ NGUYÊN HOÀN TOÀN CÁC THÀNH PHẦN CỐT LÕI:
   - Thể loại câu hỏi: "${subtypeLabel}".
   - Mức độ nhận thức: "${rawLevel}" - ${formatCognitiveLevel(rawLevel)}.
${getCognitivePedagogicalGuide(rawLevel)}
   - Mã tiêu chí YCCĐ: "${q.criteria || '1.1'}".
   - Bài học: "${q.lesson}".
   - Khối lớp: Tin học ${resolvedGrade}.
   - Thang điểm: ${pointsStr} điểm.
5. TUYỆT ĐỐI KHÔNG THAM CHIẾU VỊ TRÍ SGK:
   - CẤM các cụm từ: "Trong bảng...", "Ở Hình X.Y...", "Trong SGK...", "Theo bài học...".
   - Câu hỏi phải hoàn toàn độc lập (self-contained), học sinh làm bài không có sách giáo khoa trước mặt.
6. QUY CÁCH ĐẶT NHÃN ĐẦY ĐỦ CÁC THÀNH PHẦN VÀ ĐỊNH DẠNG ĐẦU RA:
   - Dòng tiêu đề đầu câu hỏi BẮT BUỘC chứa ĐẦY ĐỦ CÁC THÀNH PHẦN theo đúng cú pháp:
     "${fullHeaderTag}:"
     gồm: Số thứ tự câu + Tag Mức độ nhận thức & Mã YCCĐ [${rawLevel}${critPart}] + Tag Thể loại [${subtypeLabel}] + Tag Bài học (${q.lesson}).
   - Phần mềm sẽ tự động nhận diện tất cả các thành phần này để lưu trữ đồng bộ vào hệ thống (đúng mức độ nhận thức, đúng bài, đúng tiêu chí), đồng thời tự động làm sạch các nhãn tag này khi xuất đề Word chính thức cho học sinh làm bài độc lập.
${typeSpecificRule}

ĐỊNH DẠNG ĐẦU RA YÊU CẦU (BẮT BUỘC TRẢ VỀ ĐẦY ĐỦ CÁC THÀNH PHẦN THEO CÚ PHÁP CHUẨN DƯỚI ĐÂY ĐỂ PHẦN MỀM TỰ ĐỘNG PHÂN TÍCH VÀ THAY THẾ VÀO ĐỀ):
${sampleFormat}
`;
};

/**
 * Sinh Prompt cho TOÀN BỘ ĐỀ THI (hoặc phạm vi câu hỏi được chọn) để tạo đề tương tự hàng loạt
 * Giữ nguyên 100% vị trí, thứ tự câu hỏi từ Câu 1..N, thể loại và mức độ.
 */
export const buildBulkSimilarExamPrompt = (
    questions: BankQuestion[],
    customSourceContext?: string,
    scopeFilter: 'all' | 'NB' | 'TH' | 'VD' | 'VDC' | 'mc' | 'essay' = 'all',
    grade?: string
): string => {
    const resolvedGrade = grade || '8';

    // Lọc theo scopeFilter nếu có
    const filteredIndexedQuestions = questions.map((q, idx) => ({ q, idx })).filter(({ q }) => {
        if (scopeFilter === 'all') return true;
        if (['NB', 'TH', 'VD', 'VDC'].includes(scopeFilter)) return q.level === scopeFilter;
        if (scopeFilter === 'mc') return q.category !== 'essay';
        if (scopeFilter === 'essay') return q.category === 'essay';
        return true;
    });

    const contextSection = customSourceContext && customSourceContext.trim()
        ? `════════════════════════════════════════════════════════════════════════════════
NGUỒN TÀI LIỆU / CHỦ ĐỀ / NGỮ CẢNH MỚI CHO TOÀN ĐỀ (BẮT BUỘC KHAI THÁC):
${customSourceContext.trim()}
════════════════════════════════════════════════════════════════════════════════
LƯU Ý ĐẶC BIỆT: Hãy bám sát nguồn tài liệu trên để làm ngữ cảnh mới cho từng câu hỏi tương ứng trong đề thi.`
        : `LƯU Ý: Không có nguồn tài liệu riêng, hãy sáng tạo ngữ cảnh/tình huống thực tế đời sống mới lạ, gần gũi cho từng câu theo đúng chuẩn bài học.`;

    const questionsListText = filteredIndexedQuestions.map(({ q, idx }) => {
        const subtype = getQuestionSubtype(q);
        const subtypeLabel = getQuestionSubtypeLabel(subtype);
        const pts = (q.points ?? (subtype === 'essay' ? 1.0 : 0.25)).toFixed(2).replace('.', ',');
        const rawLvl = q.level || 'NB';
        const crit = q.criteria ? ` - ${q.criteria}` : '';
        const itemHeader = `Câu ${idx + 1} [${rawLvl}${crit}] [${subtypeLabel}] (${q.lesson})`;

        return `--------------------------------------------------
[CÂU ${idx + 1}] (${pts} điểm) - ${itemHeader}
- Định danh đầy đủ: ${itemHeader}
- Thể loại: ${subtypeLabel}
- Mức độ nhận thức: ${formatCognitiveLevel(q.level)}
- Tiêu chí YCCĐ: ${q.criteria || 'Chuẩn kiến thức'}
- Bài học: "${q.lesson}"
- Thang điểm: ${pts} điểm
- Nội dung gốc:
${q.content}
${formatQuestionOptionsAndAnswer(q)}`;
    }).join('\n\n');

    return `Bạn là một Chuyên gia khảo thí và sư phạm môn Tin học theo chương trình Giáo dục phổ thông 2018 (GDPT 2018).

NHIỆM VỤ:
Hãy tạo một ĐỀ THI MỚI TƯƠNG ĐƯƠNG HÀNG LOẠT (Đề hoán vị ngữ cảnh / Đề song song) cho ${filteredIndexedQuestions.length} câu hỏi môn Tin học Lớp ${resolvedGrade} dưới đây.

${contextSection}

QUY TẮC CỐT LÕI (BẮT BUỘC TUÂN THỦ 100%):
1. CĂN CỨ TÀI LIỆU SGK & SBT TRONG NGUỒN ("C:\DuAn\matrandethi-main\nguon_dethi"):
   - Dựa trên kiến thức của Sách Giáo Khoa (SGK) và Sách Bài Tập (SBT) môn Tin học.
   - NGUYÊN TẮC BẮT BUỘC: TUYỆT ĐỐI KHÔNG LẤY GIỐNG Y NGUYÊN VÍ DỤ TRONG SGK/SBT!
   - CHỈ DỰA THEO để tạo ngữ cảnh khác (CHỈ ĐỔI NGỮ CẢNH: bối cảnh thực tế mới lạ, tình huống học tập, đời sống gần gũi với lứa tuổi học sinh THCS).
2. TẬP TRUNG CHUẨN MỨC ĐỘ NHẬN BIẾT [NB] VÀ THÔNG HIỂU [TH]:
   - Giữ vững và ưu tiên các câu hỏi mức độ Nhận biết (nhớ, nhận diện) và Thông hiểu (giải thích bản chất, phân biệt đối tượng).
   - Câu hỏi ngắn gọn, trực diện, không đánh đố câu chữ lắt léo.
3. NGÔN NGỮ NGẮN GỌN, TRỰC DIỆN, SÚC TÍCH:
   - Câu hỏi và từng phương án lựa chọn phải cô đọng, đi thẳng vào vấn đề, không dài dòng nhiều chữ gây quá tải cho học sinh THCS.
4. GIỮ NGUYÊN 100% VỊ TRÍ VÀ THỨ TỰ CÂU HỎI:
   - Giữ nguyên số thứ tự từng câu (ví dụ: Câu 1 mới tương ứng Câu 1 gốc, Câu 2 mới tương ứng Câu 2 gốc, v.v.).
   - Tuyệt đối không nhảy cóc, không gộp câu, không bỏ sót bất kỳ câu nào.
5. TUÂN THỦ CHÍNH XÁC MỨC ĐỘ NHẬN THỨC VÀ THỂ LOẠI TỪNG CÂU:
   - Giữ nguyên mức độ nhận thức (NB/TH/VD/VDC) của từng câu theo đúng chuẩn GDPT 2018:
     + Mức Nhận biết [NB]: Câu hỏi nhớ lại kiến thức cốt lõi, nhận diện, gọi tên sự kiện, thuật ngữ, công cụ, linh kiện. Tránh câu hỏi đánh đố, lắt léo.
     + Mức Thông hiểu [TH]: Câu hỏi giải thích nguyên lý hoạt động, làm rõ bản chất, phân biệt sự khác nhau, so sánh đối chiếu giữa các khái niệm.
     + Mức Vận dụng [VD]: Câu hỏi tình huống thực tế, bài toán hoặc bài thực hành cụ thể yêu cầu học sinh áp dụng kiến thức/kỹ năng để tính toán, thiết lập hoặc xử lý.
     + Mức Vận dụng cao [VDC]: Tình huống thực tiễn phức hợp, đòi hỏi phân tích chuyên sâu, tổng hợp đa chiều, đánh giá hoặc tìm giải pháp tối ưu.
   - Thể loại câu hỏi phải tương ứng 100%:
     + Nếu câu gốc là [Trắc nghiệm 1 đáp án] -> Tạo câu mới [Trắc nghiệm 1 đáp án] (4 lựa chọn A, B, C, D - duy nhất 1 đáp án đúng).
     + Nếu câu gốc là [Đúng/Sai] theo tình huống -> Tạo tình huống mới + 4 phát biểu a, b, c, d (tỷ lệ 3Đ-1S, 3S-1Đ hoặc 2Đ-2S linh hoạt).
     + Nếu câu gốc là [Nhiều đáp án] -> Tạo câu mới có 4 lựa chọn A, B, C, D với ĐÚNG 2 hoặc 3 đáp án đúng.
     + Nếu câu gốc là [Tự luận] -> Tạo câu tự luận mới gồm lời dẫn + 4 ý a, b, c, d kèm hướng dẫn chấm 4 ý chi tiết.
6. TUYỆT ĐỐI KHÔNG THAM CHIẾU VỊ TRÍ SGK:
   - CẤM các cụm từ: "Trong bảng...", "Ở Hình X.Y...", "Trong SGK...", "Theo bài học...".
   - Câu hỏi phải hoàn toàn độc lập (self-contained), học sinh làm bài không có sách giáo khoa trước mặt.
7. QUY CÁCH ĐẶT NHÃN ĐẦY ĐỦ CÁC THÀNH PHẦN VÀ ĐỊNH DẠNG ĐẦU RA:
   - Đầu mỗi câu hỏi BẮT BUỘC có dòng tiêu đề chứa ĐẦY ĐỦ CÁC THÀNH PHẦN:
     "Câu X [Mức độ - Mã YCCĐ] [Thể loại] (Bài học):"
     Ví dụ: "Câu 1 [NB - 1.1] [Trắc nghiệm 1 đáp án] (Bài 1: Lược sử công cụ tính toán):"
   - Hệ thống phần mềm sẽ tự động nhận diện tất cả các tag thành phần này để lưu trữ đồng bộ vào ngân hàng đề, đồng thời tự động làm sạch các nhãn tag khi xuất file Word đề thi chính thức cho học sinh làm bài độc lập.

DANH SÁCH ${filteredIndexedQuestions.length} CÂU HỎI GỐC CẦN TẠO TƯƠNG TỰ:
${questionsListText}

ĐỊNH DẠNG ĐẦU RA YÊU CẦU (BẮT BUỘC TRẢ VỀ ĐỦ TỪNG CÂU VỚI ĐẦY ĐỦ CÁC THÀNH PHẦN THEO CÚ PHÁP CHUẨN SAU ĐỂ HỆ THỐNG PARSE VÀ THAY THẾ TỰ ĐỘNG VÀO ĐÚNG VỊ TRÍ ĐỀ THI):

Câu 1 [NB - 1.1] [Trắc nghiệm 1 đáp án] (Bài 1: Lược sử công cụ tính toán):
<Nội dung câu 1 trực tiếp theo ngữ cảnh mới>
A. <Phương án A>.
*B. <Phương án B đúng>.
C. <Phương án C>.
D. <Phương án D>.
Đáp án: B

Câu 2 [TH - 2.1] [Trắc nghiệm Đúng - Sai] (Bài 2: Thông tin trong môi trường số):
Tình huống: <Mô tả tình huống câu 2 mới>
Xác định tính đúng hoặc sai của các phát biểu sau:
a) <Phát biểu a> [Đúng]
b) <Phát biểu b> [Sai]
c) <Phát biểu c> [Đúng]
d) <Phát biểu d> [Sai]
Đáp án: a-Đ, b-S, c-Đ, d-S

Câu 3 [VD - 3.1] [Tự luận] (Bài 3: Thực hành xử lý và bảo vệ thông tin):
<Bối cảnh / Tình huống bài toán tự luận>
a) <Câu hỏi / Yêu cầu thành phần ý a?>
b) <Câu hỏi / Yêu cầu thành phần ý b?>
c) <Câu hỏi / Yêu cầu thành phần ý c?>
d) <Câu hỏi / Yêu cầu thành phần ý d?>
Hướng dẫn chấm:
a) <Nội dung đáp án chi tiết ý a> (0,25 điểm).
b) <Nội dung đáp án chi tiết ý b> (0,25 điểm).
c) <Nội dung đáp án chi tiết ý c> (0,25 điểm).
d) <Nội dung đáp án chi tiết ý d> (0,25 điểm).
Học sinh có thể trình bày theo cách khác, hợp lí, chính xác thì cho điểm tối đa.

(Tiếp tục lần lượt đầy đủ các thành phần đến hết tất cả các câu theo danh sách ở trên...)
`;
};

/**
 * Phân tích văn bản kết quả từ AI khác dán vào, nhận diện từng câu hỏi
 * và thay thế vào ĐÚNG VỊ TRÍ trong danh sách câu hỏi đề thi (giữ nguyên vị trí 100%, giữ nguyên thang điểm).
 */
export const parseAndMapBulkSimilarQuestions = (
    rawText: string,
    currentQuestions: BankQuestion[],
    scopeIndices?: number[]
): {
    updatedQuestions: BankQuestion[];
    appliedCount: number;
    details: string[];
} => {
    if (!rawText || !rawText.trim() || !Array.isArray(currentQuestions) || currentQuestions.length === 0) {
        return { updatedQuestions: currentQuestions, appliedCount: 0, details: ['Văn bản rỗng hoặc danh sách câu hỏi không hợp lệ.'] };
    }

    // 1. Phân tích các khối câu hỏi trong văn bản
    // Cắt block theo regex "Câu \d+:" hoặc parseStructuredTextQuestions
    const parsedList = parseStructuredTextQuestions(rawText);

    if (parsedList.length === 0) {
        return { updatedQuestions: currentQuestions, appliedCount: 0, details: ['Không thể nhận diện câu hỏi nào từ văn bản đã dán. Vui lòng kiểm tra lại định dạng câu hỏi.'] };
    }

    // Trích xuất các nhãn "Câu X" xuất hiện trong văn bản gốc để xác định số thứ tự tường minh
    const questionHeaderMatches: { num: number; rawBlock: string }[] = [];
    const blockRegex = /(?:^|\n)\s*(?:(?:\[[^\]]*\]\s*)*)(?:Câu|Bài)\s*(\d+)\s*[:.]/gi;
    let match: RegExpExecArray | null;
    const indices: { num: number; index: number }[] = [];

    while ((match = blockRegex.exec(rawText)) !== null) {
        indices.push({
            num: parseInt(match[1], 10),
            index: match.index
        });
    }

    const updatedQuestions = [...currentQuestions];
    let appliedCount = 0;
    const details: string[] = [];

    const resolveAnswer = (parsedQ: any, oldQ: BankQuestion): string => {
        if (parsedQ.answer && parsedQ.answer.trim()) return parsedQ.answer.trim();
        if (parsedQ.options && parsedQ.options.length > 0) {
            const isTf = (parsedQ.questionType === 'true-false' || oldQ.questionType === 'true-false');
            const isMulti = (parsedQ.questionType === 'multiple-answer' || oldQ.questionType === 'multiple-answer');
            if (isTf) {
                return parsedQ.options.map((o: any) => `${o.id}-${o.isCorrect ? 'Đ' : 'S'}`).join(', ');
            } else if (isMulti) {
                return parsedQ.options.filter((o: any) => o.isCorrect).map((o: any) => o.id).join(', ');
            } else {
                const correct = parsedQ.options.find((o: any) => o.isCorrect);
                if (correct) return correct.id;
            }
        }
        return oldQ.answer || '';
    };

    // Nếu văn bản có chứa tường minh các số thứ tự Câu X (ví dụ: Câu 1, Câu 2...)
    if (indices.length >= parsedList.length && indices.length > 0) {
        parsedList.forEach((parsedQ, pIdx) => {
            const targetNum = indices[pIdx]?.num;
            if (targetNum !== undefined && targetNum >= 1 && targetNum <= updatedQuestions.length) {
                const targetIdx = targetNum - 1;
                const oldQ = updatedQuestions[targetIdx];

                const mergedQ: BankQuestion = {
                    ...oldQ,
                    content: cleanQuestionContentForWord(parsedQ.content || oldQ.content),
                    options: parsedQ.options && parsedQ.options.length > 0 ? parsedQ.options : oldQ.options,
                    answer: resolveAnswer(parsedQ, oldQ),
                    level: parsedQ.level || oldQ.level,
                    criteria: parsedQ.criteria || oldQ.criteria,
                    lesson: parsedQ.lesson || oldQ.lesson,
                    category: parsedQ.category || oldQ.category,
                    questionType: parsedQ.questionType || oldQ.questionType,
                    mcType: parsedQ.mcType || oldQ.mcType,
                    points: oldQ.points, // Giữ nguyên 100% thang điểm
                    uniqueId: Math.random() // Unique ID mới để React render lại mượt mà
                };

                updatedQuestions[targetIdx] = mergedQ;
                appliedCount++;
                details.push(`Câu ${targetNum}: Đã thay thế thành công vào đúng vị trí.`);
            } else if (scopeIndices && scopeIndices[pIdx] !== undefined) {
                const targetIdx = scopeIndices[pIdx];
                if (targetIdx >= 0 && targetIdx < updatedQuestions.length) {
                    const oldQ = updatedQuestions[targetIdx];
                    const mergedQ: BankQuestion = {
                        ...oldQ,
                        content: cleanQuestionContentForWord(parsedQ.content || oldQ.content),
                        options: parsedQ.options && parsedQ.options.length > 0 ? parsedQ.options : oldQ.options,
                        answer: resolveAnswer(parsedQ, oldQ),
                        level: parsedQ.level || oldQ.level,
                        criteria: parsedQ.criteria || oldQ.criteria,
                        lesson: parsedQ.lesson || oldQ.lesson,
                        category: parsedQ.category || oldQ.category,
                        questionType: parsedQ.questionType || oldQ.questionType,
                        mcType: parsedQ.mcType || oldQ.mcType,
                        points: oldQ.points,
                        uniqueId: Math.random()
                    };
                    updatedQuestions[targetIdx] = mergedQ;
                    appliedCount++;
                    details.push(`Câu ${targetIdx + 1}: Đã thay thế theo thứ tự danh mục.`);
                }
            }
        });
    } else {
        // Áp dụng tuần tự theo danh sách chỉ số (scopeIndices hoặc từ đầu mảng)
        const targetList = scopeIndices && scopeIndices.length > 0
            ? scopeIndices
            : currentQuestions.map((_, i) => i);

        parsedList.forEach((parsedQ, pIdx) => {
            if (pIdx < targetList.length) {
                const targetIdx = targetList[pIdx];
                const oldQ = updatedQuestions[targetIdx];

                const mergedQ: BankQuestion = {
                    ...oldQ,
                    content: cleanQuestionContentForWord(parsedQ.content || oldQ.content),
                    options: parsedQ.options && parsedQ.options.length > 0 ? parsedQ.options : oldQ.options,
                    answer: resolveAnswer(parsedQ, oldQ),
                    level: parsedQ.level || oldQ.level,
                    criteria: parsedQ.criteria || oldQ.criteria,
                    lesson: parsedQ.lesson || oldQ.lesson,
                    category: parsedQ.category || oldQ.category,
                    questionType: parsedQ.questionType || oldQ.questionType,
                    mcType: parsedQ.mcType || oldQ.mcType,
                    points: oldQ.points,
                    uniqueId: Math.random()
                };

                updatedQuestions[targetIdx] = mergedQ;
                appliedCount++;
                details.push(`Câu ${targetIdx + 1}: Đã thay thế thành công.`);
            }
        });
    }

    return { updatedQuestions, appliedCount, details };
};

/**
 * Sinh câu hỏi tương tự trực tiếp bằng AI (Gemini hoặc Offline Engine dự phòng)
 */
export const generateSimilarQuestionDirectAI = async (
    q: BankQuestion,
    index: number,
    customSourceContext?: string,
    grade?: string
): Promise<BankQuestion> => {
    const prompt = buildSimilarQuestionPrompt(q, index, customSourceContext, grade);
    const subtype = getQuestionSubtype(q);
    const resolvedGrade = q.grade || grade || '8';

    return callGeminiWithFailover(
        async (ai, model) => {
            const response = await ai.models.generateContent({
                model: model,
                contents: prompt,
                config: {
                    temperature: 0.35,
                    maxOutputTokens: 2048
                }
            });

            const text = response.text || '';
            const parsedList = parseStructuredTextQuestions(text);
            if (parsedList.length > 0) {
                const item = parsedList[0];
                return {
                    ...q,
                    content: cleanQuestionContentForWord(cleanTextbookReferences(item.content)),
                    options: Array.isArray(item.options) ? item.options.map((o: any) => ({ ...o, text: cleanTextbookReferences(o.text) })) : q.options,
                    answer: item.answer || q.answer,
                    points: q.points,
                    uniqueId: Math.random()
                };
            }
            throw new Error('AI không trả về đúng cấu trúc câu hỏi.');
        },
        () => {
            // Offline fallback
            const qs = generateOfflineQuestions(resolvedGrade, q.lesson, q.level, q.criteria || '', 1, subtype === 'true-false' ? 'true-false' : subtype === 'multiple-answer' ? 'multiple-answer' : subtype === 'essay' ? 'essay' : 'multiple-choice');
            const fallbackQ = qs[0] || {};
            return {
                ...q,
                content: cleanQuestionContentForWord(cleanTextbookReferences(fallbackQ.content || q.content)),
                options: Array.isArray(fallbackQ.options) ? fallbackQ.options.map((o: any) => ({ ...o, text: cleanTextbookReferences(o.text) })) : q.options,
                answer: fallbackQ.answer || q.answer,
                points: q.points,
                uniqueId: Math.random()
            };
        }
    );
};
