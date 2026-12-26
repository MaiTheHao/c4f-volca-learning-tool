/**
 * ============================================================================
 *  aiPrompts.js (ZH) — Prompt mẫu để AI sinh CSV tiếng Trung
 *  Mọi prompt ràng buộc đúng header ZH:
 *  word,pinyin,pos,meaning,example,examplePinyin,sub
 *  Nghĩa là tiếng Việt cho người Việt học tiếng Trung.
 * ============================================================================
 */

const INPUT_PLACEHOLDER = {
  topic: '[CHỦ ĐỀ HOẶC DANH SÁCH TỪ TIẾNG TRUNG]',
  text: '[DÁN ĐOẠN VĂN TIẾNG TRUNG]',
  raw: '[Dán danh sách từ Hán ngữ của bạn vào đây]'
};

const EXPAND_SUB_RULES = `  1. Family: [từ (loại từ)], ... — liệt kê đầy đủ các từ cùng họ (n, v, adj, adv).
  2. Syn: [từ đồng nghĩa 1], [từ đồng nghĩa 2] — tối đa 3 từ phổ biến, sát nghĩa nhất.
  3. Ant: [từ trái nghĩa 1], [từ trái nghĩa 2] — tối đa 3 từ phổ biến nhất.
  (Ví dụ mẫu của ô sub: "Family: 帮助 (v), 帮忙 (v), 帮手 (n); Syn: 协助, 支援; Ant: 阻碍, 妨碍")`;

const SUB_RULE = `- sub: bắt buộc mở rộng theo đúng cấu trúc 3 phần sau, ngăn cách bằng dấu chấm phẩy (;). Bỏ qua phần nào thực sự không tồn tại:
${EXPAND_SUB_RULES}`;

const CSV_FORMAT_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: word,pinyin,pos,meaning,example,examplePinyin,sub
- Mỗi dòng tiếp theo là đúng một từ/cụm từ tiếng Trung, đúng 7 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- word: chữ Hán giản thể (không dùng phồn thể), giữ nguyên chữ Hán.
- pinyin: pinyin có dấu thanh đầy đủ, đặt sau các âm tiết phân tách bằng khoảng trắng (ví dụ: nǐ hǎo).
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, pronoun, numeral, classifier, preposition, conjunction, particle, interjection, idiom, phrase; nhiều loại ngăn cách bằng dấu | theo thứ tự chuẩn ở trên (ví dụ: verb|noun).
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên; các nghĩa khác nhau ngăn bằng dấu ;
- example: một câu tiếng Trung tự nhiên có dùng từ; để trống nếu không cần.
- examplePinyin: pinyin có dấu thanh đầy đủ của câu ví dụ; để trống nếu không có ví dụ.
${SUB_RULE}
- Không thêm cột thứ 8, không đổi tên cột, không đổi thứ tự cột, không gộp nhiều từ vào một dòng.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

const UPDATE_CSV_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: id,word,pinyin,pos,meaning,example,examplePinyin,sub
- Giữ nguyên id của từng dòng. Không thêm, xoá, đổi thứ tự dòng hoặc đổi id.
- Mỗi dòng tiếp theo là đúng một từ/cụm từ tiếng Trung, đúng 8 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- word: giữ nguyên chữ Hán giản thể, chỉ sửa lỗi khi được yêu cầu rõ.
- pinyin: pinyin có dấu thanh đầy đủ; sửa nếu thiếu hoặc sai dấu.
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, pronoun, numeral, classifier, preposition, conjunction, particle, interjection, idiom, phrase; nhiều loại ngăn cách bằng dấu |, theo thứ tự chuẩn ở trên.
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên; các nghĩa khác nhau ngăn bằng dấu ;
- example: một câu tiếng Trung tự nhiên có dùng từ; để trống nếu không cần.
- examplePinyin: pinyin có dấu thanh đầy đủ của câu ví dụ; để trống nếu không có ví dụ.
- sub: chuẩn hóa và bổ sung đầy đủ 3 phần sau, ngăn cách bằng dấu chấm phẩy (;) (bỏ qua phần không tồn tại, giữ lại ghi chú hữu ích cũ nếu có):
${EXPAND_SUB_RULES}
- Giữ nguyên field nào đã tốt; chỉ sửa hoặc bổ sung field thiếu/sai/chưa đủ mở rộng.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

export const AI_PROMPT_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'topic-or-list',
    title: 'Tạo từ vựng tiếng Trung theo chủ đề',
    description: 'Sinh các dòng từ vựng Hán ngữ đầy đủ và mở rộng cho một chủ đề hoặc danh sách từ bạn đưa vào.',
    prompt: `Nhiệm vụ: tạo dữ liệu từ vựng tiếng Trung đầy đủ và mở rộng cho ${INPUT_PLACEHOLDER.topic}.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.topic}`
  }),
  Object.freeze({
    id: 'extract-from-text',
    title: 'Trích từ vựng từ đoạn văn tiếng Trung',
    description: 'Trích và chuẩn hóa các từ Hán ngữ đáng học từ một đoạn văn thành CSV chuẩn, có mở rộng.',
    prompt: `Nhiệm vụ: trích xuất và chuẩn hóa dữ liệu từ vựng tiếng Trung đầy đủ, có mở rộng từ đoạn văn sau.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.text}`
  }),
  Object.freeze({
    id: 'normalize-raw-words',
    title: 'Chuẩn hóa danh sách từ Hán ngữ thô',
    description: 'Bổ sung pinyin, nghĩa tiếng Việt, ví dụ, examplePinyin và mở rộng sub cho danh sách từ thô, xuất CSV chuẩn.',
    prompt: `Nhiệm vụ: chuẩn hóa danh sách từ Hán ngữ thô sau thành dữ liệu từ vựng đầy đủ và mở rộng.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.raw}`
  }),
  Object.freeze({
    id: 'update-existing',
    title: 'Cập nhật từ tiếng Trung đã có',
    description: 'Sửa/tinh chỉnh và bổ sung mở rộng các từ đã có mà không làm mất tiến độ SRS. Dán CSV có cột id.',
    prompt: `Nhiệm vụ: cập nhật, tinh chỉnh và bổ sung mở rộng từ vựng cho dữ liệu tiếng Trung đã có dưới đây.

${UPDATE_CSV_RULES}

DỮ LIỆU ĐẦU VÀO:
[DÁN CSV CÓ CỘT id Ở ĐÂY]`
  })
]);
