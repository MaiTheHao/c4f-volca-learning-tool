/**
 * ============================================================================
 *  aiPrompts.js — Prompt mẫu để AI sinh CSV 1 từ / 1 dòng
 *  Mọi prompt CHỈ ràng buộc định dạng CSV đầu ra của schema
 *  word,pos,ipa,meaning,example,sub. Không ràng buộc cách AI suy nghĩ
 *  hay quy trình làm việc.
 * ============================================================================
 */

const INPUT_PLACEHOLDER = {
  topic: '[CHỦ ĐỀ HOẶC DANH SÁCH TỪ]',
  text: '[DÁN ĐOẠN VĂN TIẾNG ANH]',
  raw: '[Dán danh sách từ của bạn vào đây]'
};

const CSV_FORMAT_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: word,pos,ipa,meaning,example,sub
- Mỗi dòng tiếp theo là đúng một từ/cụm từ, đúng 6 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- Không thêm cột thứ 7, không đổi tên cột, không đổi thứ tự cột, không gộp nhiều từ vào một dòng.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

const UPDATE_CSV_FORMAT_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: id,word,pos,ipa,meaning,example,sub
- Giữ nguyên id của từng dòng. Không thêm, xoá, đổi thứ tự dòng hoặc đổi id.
- Mỗi dòng tiếp theo là đúng một từ/cụm từ, đúng 7 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

const EXPAND_SUB_RULES = `  1. Family: [từ (loại từ)], ... — liệt kê đầy đủ các loại từ liên quan (n, v, adj, adv).
  2. Syn: [từ đồng nghĩa 1], [từ đồng nghĩa 2] — tối đa 3 từ phổ biến, sát nghĩa nhất.
  3. Ant: [từ trái nghĩa 1], [từ trái nghĩa 2] — tối đa 3 từ phổ biến nhất.
  (Ví dụ mẫu của ô sub: "Family: create (v), creation (n), creative (adj), creatively (adv); Syn: produce, generate; Ant: destroy, ruin")`;

const SUB_RULE = `- sub: bắt buộc mở rộng theo đúng cấu trúc 3 phần sau, ngăn cách bằng dấu chấm phẩy (;). Bỏ qua phần nào thực sự không tồn tại:
${EXPAND_SUB_RULES}`;

const TOPIC_COLUMN_RULES = `QUY TẮC TỪNG CỘT:
- word: từ hoặc cụm từ tiếng Anh (chữ thường, trừ danh từ riêng).
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | theo thứ tự noun,verb,adj,adv,prep,phrase (ví dụ: noun|adj).
- ipa: phiên âm IPA đặt trong /.../; để trống nếu không chắc.
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên; các nghĩa khác nhau ngăn bằng dấu ;
- example: một câu tiếng Anh thực tế, tự nhiên có dùng từ.
${SUB_RULE}`;

const RAW_COLUMN_RULES = `QUY TẮC TỪNG CỘT:
- word: từ hoặc cụm từ tiếng Anh (chữ thường, trừ danh từ riêng).
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | (ví dụ: adj|noun).
- ipa: phiên âm IPA chuẩn (ưu tiên Anh-Anh hoặc Anh-Mỹ nhất quán); để trống nếu không chắc.
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên (nếu nhiều loại từ, phân tách rõ nghĩa theo từng loại).
- example: một câu tiếng Anh thực tế, tự nhiên có dùng từ gốc.
${SUB_RULE}`;

const EXTRACT_COLUMN_RULES = `QUY TẮC TỪNG CỘT:
- word: từ hoặc cụm từ tiếng Anh trích từ đoạn văn (đưa về dạng nguyên thể nếu là động từ chia thì/danh từ số nhiều).
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | theo thứ tự noun,verb,adj,adv,prep,phrase (ví dụ: noun|adj).
- ipa: phiên âm IPA đặt trong /.../; để trống nếu không chắc.
- meaning: nghĩa tiếng Việt sát ngữ cảnh đoạn văn; các nghĩa khác nhau ngăn bằng dấu ;
- example: ưu tiên trích câu gốc chứa từ trong đoạn văn (hoặc viết một câu tự nhiên nếu câu gốc quá dài).
${SUB_RULE}`;

const UPDATE_COLUMN_RULES = `QUY TẮC TỪNG CỘT:
- id: giữ nguyên tuyệt đối.
- word: giữ nguyên, chỉ sửa lỗi chính tả khi được yêu cầu rõ.
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | theo thứ tự noun,verb,adj,adv,prep,phrase (ví dụ: noun|adj).
- ipa: phiên âm IPA đặt trong /.../; để trống nếu không chắc.
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên; các nghĩa khác nhau ngăn bằng dấu ;
- example: một câu tiếng Anh tự nhiên có dùng từ; giữ nguyên nếu câu cũ đã tốt.
- sub: chuẩn hóa và bổ sung đầy đủ 3 phần sau, ngăn cách bằng dấu chấm phẩy (;) (bỏ qua phần không tồn tại, giữ lại ghi chú hữu ích cũ nếu có):
${EXPAND_SUB_RULES}
- Giữ nguyên field nào đã tốt; chỉ sửa hoặc bổ sung field thiếu/sai/chưa đủ mở rộng.`;

export const AI_PROMPT_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'topic-or-list',
    title: 'Tạo từ vựng theo chủ đề',
    description: 'Sinh các dòng từ vựng cho một chủ đề hoặc danh sách từ bạn đưa vào.',
    prompt: `Nhiệm vụ: tạo dữ liệu từ vựng đầy đủ và mở rộng cho ${INPUT_PLACEHOLDER.topic}.

${CSV_FORMAT_RULES}

${TOPIC_COLUMN_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.topic}`
  }),
  Object.freeze({
    id: 'extract-from-text',
    title: 'Trích từ vựng từ đoạn văn',
    description: 'Trích các từ đáng học từ một đoạn văn tiếng Anh thành CSV chuẩn.',
    prompt: `Nhiệm vụ: trích xuất và chuẩn hóa dữ liệu từ vựng đầy đủ, có mở rộng từ đoạn văn sau.

${CSV_FORMAT_RULES}

${EXTRACT_COLUMN_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.text}`
  }),
  Object.freeze({
    id: 'normalize-raw-words',
    title: 'Chuẩn hóa danh sách từ thô',
    description: 'Bổ sung phiên âm, nghĩa, ví dụ cho danh sách từ thô và xuất CSV chuẩn.',
    prompt: `Nhiệm vụ: chuẩn hóa danh sách từ thô sau thành dữ liệu từ vựng đầy đủ và mở rộng.

${CSV_FORMAT_RULES}

${RAW_COLUMN_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.raw}`
  }),
  Object.freeze({
    id: 'update-existing',
    title: 'Cập nhật từ đã có',
    description: 'Sửa/tinh chỉnh các từ đã có mà không làm mất tiến độ SRS. Dán CSV có cột id.',
    prompt: `Nhiệm vụ: cập nhật, tinh chỉnh và bổ sung mở rộng từ vựng cho dữ liệu đã có dưới đây.

${UPDATE_CSV_FORMAT_RULES}

${UPDATE_COLUMN_RULES}

DỮ LIỆU ĐẦU VÀO:
[DÁN CSV CÓ CỘT id Ở ĐÂY]`
  })
]);
