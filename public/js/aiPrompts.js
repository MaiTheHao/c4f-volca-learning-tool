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
  raw: '[DANH SÁCH TỪ THÔ]'
};

const CSV_FORMAT_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: word,pos,ipa,meaning,example,sub
- Mỗi dòng tiếp theo là đúng một từ/cụm từ, đúng 6 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- word: từ hoặc cụm từ tiếng Anh.
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | (ví dụ: adj|noun).
- ipa: phiên âm IPA; để trống nếu không chắc.
- meaning: nghĩa tiếng Việt ngắn gọn.
- example: một câu tiếng Anh có dùng từ; để trống nếu không cần.
- sub: từ cùng họ, từ đồng nghĩa hoặc ghi chú ngắn; để trống nếu không có.
- Không thêm cột thứ 7, không đổi tên cột, không đổi thứ tự cột, không gộp nhiều từ vào một dòng.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

const UPDATE_CSV_RULES = `ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ xuất CSV thuần. Không thêm lời dẫn, giải thích, nhận xét, markdown fence hay bất kỳ nội dung nào ngoài CSV.
- Dòng 1 là header chính xác: id,word,pos,ipa,meaning,example,sub
- Giữ nguyên id của từng dòng. Không thêm, xoá, đổi thứ tự dòng hoặc đổi id.
- Mỗi dòng tiếp theo là đúng một từ/cụm từ, đúng 7 cột theo thứ tự trên, phân tách bằng dấu phẩy.
- word: giữ nguyên, chỉ sửa lỗi chính tả khi được yêu cầu rõ.
- pos: một hoặc nhiều loại trong noun, verb, adj, adv, prep, phrase; nhiều loại ngăn cách bằng dấu | (ví dụ: adj|noun), theo thứ tự noun,verb,adj,adv,prep,phrase.
- ipa: phiên âm IPA đặt trong /.../; để trống nếu không chắc.
- meaning: nghĩa tiếng Việt ngắn gọn, tự nhiên; các nghĩa khác nhau ngăn bằng dấu ;
- example: một câu tiếng Anh tự nhiên có dùng từ; để trống nếu không cần.
- sub: từ cùng họ, từ đồng nghĩa hoặc ghi chú ngắn, tối đa khoảng 120 ký tự; để trống nếu không có.
- Giữ nguyên field nào đã tốt; chỉ sửa field thiếu hoặc sai.
- Nếu một ô chứa dấu phẩy, dấu ngoặc kép hoặc xuống dòng: bọc toàn bộ ô trong "...", và nhân đôi dấu " bên trong.
- Mã hóa UTF-8, mỗi dòng kết thúc bằng ký tự xuống dòng.`;

export const AI_PROMPT_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'topic-or-list',
    title: 'Tạo từ vựng theo chủ đề',
    description: 'Sinh các dòng từ vựng cho một chủ đề hoặc danh sách từ bạn đưa vào.',
    prompt: `Nhiệm vụ: tạo dữ liệu từ vựng cho ${INPUT_PLACEHOLDER.topic}.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.topic}`
  }),
  Object.freeze({
    id: 'extract-from-text',
    title: 'Trích từ vựng từ đoạn văn',
    description: 'Trích các từ đáng học từ một đoạn văn tiếng Anh thành CSV chuẩn.',
    prompt: `Nhiệm vụ: trích dữ liệu từ vựng từ đoạn văn sau.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.text}`
  }),
  Object.freeze({
    id: 'normalize-raw-words',
    title: 'Chuẩn hóa danh sách từ thô',
    description: 'Bổ sung phiên âm, nghĩa, ví dụ cho danh sách từ thô và xuất CSV chuẩn.',
    prompt: `Nhiệm vụ: chuẩn hóa danh sách từ thô sau thành dữ liệu từ vựng đầy đủ.

${CSV_FORMAT_RULES}

DỮ LIỆU ĐẦU VÀO:
${INPUT_PLACEHOLDER.raw}`
  }),
  Object.freeze({
    id: 'update-existing',
    title: 'Cập nhật từ đã có',
    description: 'Sửa/tinh chỉnh các từ đã có mà không làm mất tiến độ SRS. Dán CSV có cột id.',
    prompt: `Nhiệm vụ: cập nhật và tinh chỉnh dữ liệu từ vựng đã có dưới đây.

${UPDATE_CSV_RULES}

DỮ LIỆU ĐẦU VÀO:
[DÁN CSV CÓ CỘT id Ở ĐÂY]`
  })
]);
