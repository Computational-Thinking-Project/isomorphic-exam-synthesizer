const pdfErrors = new Map([
  ['PDF_FILE_SIZE', [400, 'Chọn tệp PDF có nội dung và dung lượng tối đa 10 MiB.']],
  ['PDF_FILE_INVALID', [400, 'Tệp PDF bị hỏng hoặc không đọc được. Hãy mở và xuất lại PDF.']],
  ['PDF_FILE_ENCRYPTED', [400, 'PDF được mã hóa. Hãy xuất bản không mã hóa rồi nạp lại.']],
  ['PDF_PAGE_LIMIT', [400, 'PDF phải có từ 1 đến 10 trang.']],
  ['PDF_INSPECTION_TIMEOUT', [503, 'Không kiểm tra được PDF kịp thời. Hãy thử lại hoặc chọn tệp khác.']],
  ['PDF_BUSY', [503, 'Hệ thống đang đọc các tệp khác. Hãy chờ rồi nạp lại PDF.']],
  ['PDF_PROVIDER_LIMIT', [429, 'Dịch vụ đọc PDF đang giới hạn số lượt xử lý. Hãy thử lại sau hoặc nhập nguồn bằng cách khác.']],
  ['PDF_SERVICE_UNAVAILABLE', [503, 'Dịch vụ đọc PDF tạm thời không sẵn sàng. Hãy thử lại sau hoặc nhập nguồn bằng cách khác.']],
  ['PDF_EXTRACTION_TIMEOUT', [504, 'Quá thời gian đọc PDF. Hãy thử lại hoặc nhập nguồn bằng cách khác.']],
  ['PDF_EXTRACTION_INVALID_OUTPUT', [502, 'Dịch vụ trả về bản đọc PDF không đầy đủ. Hãy thử lại hoặc nhập nguồn bằng cách khác.']],
  ['PDF_EXTRACTION_BLOCKED', [502, 'Dịch vụ không thể đọc PDF này. Hãy dùng tệp khác hoặc nhập nguồn bằng cách khác.']],
]);

export function readPdfFailure(cause, operationId) {
  const detail = cause?.response?.data?.detail;
  if (!operationId || detail?.operation_id !== operationId || detail.source_write !== 'not_started'
    || !['upload', 'extraction'].includes(detail.phase)) return null;
  const item = pdfErrors.get(detail.code);
  return item?.[0] === cause.response.status ? item[1] : null;
}

const descriptions = new Map([
  ['MISSING_ANSWER', ['Thiếu đáp án đúng', 'Xác định đáp án đúng (A/B/C/D) cho câu hỏi, hoặc bổ sung đáp án tương ứng vào bảng đáp án cuối đề.']],
  ['UNPARSED_OMML', ['Chưa đọc được công thức Word', 'Chuyển công thức bị lỗi sang văn bản hoặc LaTeX phù hợp rồi nạp lại nguồn.']],
  ['UNPARSED_IMAGE', ['Chưa đọc được hình ảnh', 'Dùng nguồn Đại số dạng văn bản/LaTeX. Bài bắt buộc hình vẽ nằm ngoài phạm vi hiện tại.']],
  ['AMBIGUOUS_FORMAT', ['Cấu trúc câu hỏi chưa rõ', 'Tách rõ số câu, nội dung, các phương án A–D và đáp án đúng trong nguồn.']],
  ['EMPTY_STEM', ['Thiếu nội dung câu hỏi', 'Bổ sung nội dung câu hỏi trong file hoặc văn bản nguồn.']],
  ['CONFLICTING_ANSWER_KEY', ['Đáp án không thống nhất', 'Chốt một đáp án đúng và đồng bộ giữa câu hỏi với bảng đáp án cuối đề.']],
  ['SURPLUS_ANSWER_KEY', ['Có đáp án không khớp câu hỏi', 'Đối chiếu số câu với bảng đáp án; sửa hoặc bỏ đáp án thừa trong nguồn.']],
  ['DUPLICATE_QUESTION_NO', ['Số câu bị trùng', 'Đánh số các câu không trùng nhau và cập nhật bảng đáp án tương ứng.']],
  ['INVALID_QUESTION_NO', ['Số câu không hợp lệ', 'Dùng số nguyên dương cho số câu và đối chiếu lại bảng đáp án.']],
  ['INVALID_FORMAT', ['Nguồn chưa đúng cấu trúc', 'Kiểm tra nội dung câu hỏi, đủ bốn phương án A–D, đáp án và số câu từ 1 đến 20.']],
]);
// Parts II and III are not answered with A-D; the backend message names the exact rule.
const partGuidance = 'Sửa đúng vị trí nêu trên trong nguồn theo đề mẫu ba phần rồi nạp lại.';
const fallback = ['Lỗi nội dung chưa xác định', 'Kiểm tra cấu trúc câu hỏi, các phương án và đáp án trong nguồn rồi nạp lại.'];
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' ? value.trim() : '';
const useful = item => isRecord(item) && (text(item.error_type) !== '' || text(item.message) !== '');

/** Read the ingestion envelope only; leave the original error and source untouched. */
export function readIncompleteError(cause) {
  if (cause?.response?.status !== 422) return null;
  const detail = cause.response.data?.detail;
  if (!isRecord(detail) || !Array.isArray(detail.errors) || !detail.errors.some(useful)) return null;
  return {
    message: 'Chưa đọc được đầy đủ nội dung đề.',
    errors: detail.errors.map(value => {
      const item = isRecord(value) ? value : {};
      const [title, guidance] = descriptions.get(text(item.error_type)) ?? fallback;
      const location = text(item.location) || (item.question_no === 0 ? 'Toàn đề'
        : Number.isInteger(item.question_no) && item.question_no > 0 ? `Câu ${item.question_no}` : 'Chưa xác định vị trí');
      return { location, title, detail: text(item.message),
        guidance: /^Phần II/.test(text(item.location)) ? partGuidance : guidance };
    }),
  };
}
