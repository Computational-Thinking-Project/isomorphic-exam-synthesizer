import { api } from './api.js';
import { maxQuestions } from './questionTypes.js';
import { validateExamTitle } from '../utils/examTitle.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string';
const tags = (v) => Array.isArray(v) && v.every(text);
function id(value) {
  if (!uuid.test(value)) throw new Error('Định danh bộ đề không hợp lệ.');
  return value;
}
function check(ok) {
  if (!ok) throw new Error('Dữ liệu Bank chưa hợp lệ. Vui lòng tải lại.');
}
function item(v) {
  return object(v) && uuid.test(v.bank_item_id) && text(v.display_name)
    && object(v.metadata) && tags(v.tags) && text(v.created_at);
}
function questions(v) {
  return Array.isArray(v) && v.every((q) => object(q) && Number.isInteger(q.question_no)
    && text(q.content) && validOptions(q.options) && (q.solution_md === null || text(q.solution_md)));
}
function validOptions(value) {
  return Array.isArray(value) ? value.every(text)
    : object(value) && Object.entries(value).every(([key, v]) => /^[A-D]$/.test(key) && text(v));
}
export function optionEntries(value) {
  return Array.isArray(value) ? value.map((v, index) => [String.fromCharCode(65 + index), v]) : Object.entries(value);
}
export function bankError(error) {
  const data = error?.response?.data;
  const code = data?.error_code ?? data?.detail?.code;
  const messages = {
    ERR_BANK_ITEM_NOT_FOUND: 'Bộ đề không còn tồn tại hoặc bạn không có quyền truy cập.',
    ERR_SOURCE_NOT_READY: 'Nguồn chưa đủ dữ liệu để tái sử dụng. Hãy chọn nguồn khác.',
    ERR_BANK_CAPACITY_EXCEEDED: 'Bộ nguồn không đủ sức chứa. Hãy giảm số mã hoặc chọn bộ mới ở bước cấu hình.',
    ERR_IDEMPOTENCY_CONFLICT: 'Yêu cầu này không khớp lần trước. Hãy tải lại trước khi tiếp tục.',
    ERR_SOURCE_NOT_APPROVED: 'Nguồn chưa được duyệt để tái sử dụng.',
    ERR_BANK_UNAVAILABLE: 'Bank chưa được mở trên môi trường này. Vui lòng thử lại sau.',
  };
  return messages[code] ?? (error?.response?.status === 401
    ? 'Phiên đăng nhập cần được xác minh lại. Hãy tải lại trước khi tiếp tục.'
    : 'Không hoàn tất được yêu cầu. Hãy tải lại để kiểm tra kết quả trước khi thử lại.');
}
export function reuseRejectedWithoutWrite(error) {
  const code = error?.response?.data?.detail?.code;
  // Only guards reached AFTER the provider's idempotency-receipt lookup prove
  // there was no earlier commit. Auth/ACL and input failures can precede it.
  const guarded = { ERR_SOURCE_NOT_READY: 422, ERR_SOURCE_NOT_APPROVED: 409,
    ERR_BANK_ITEM_NOT_FOUND: 404, ERR_BANK_CAPACITY_EXCEEDED: 409, ERR_NOT_FOUND: 404 };
  return Object.hasOwn(guarded, code) && guarded[code] === error?.response?.status;
}
export function createExamBankClient(http = api) {
  return {
    async list(filters = {}, { signal } = {}) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value === '' || value === null || value === undefined) continue;
        for (const part of Array.isArray(value) ? value : [value]) params.append(key, String(part));
      }
      const page = Number(filters.page ?? 1);
      const size = Number(filters.page_size ?? 20);
      const { data } = await http.get('/exam-bank', { params, signal });
      check(object(data) && data.page === page && data.page_size === size
        && Number.isInteger(data.total) && data.total >= 0
        && Array.isArray(data.items) && data.items.every((v) => item(v)
          && Number.isInteger(v.version_count) && v.version_count >= 0));
      return data;
    },
    async detail(bankId, { signal } = {}) {
      const { data } = await http.get(`/exam-bank/${id(bankId)}`, { signal });
      check(item(data) && data.bank_item_id === bankId && object(data.original)
        && uuid.test(data.original.session_id) && questions(data.original.questions)
        && Array.isArray(data.versions) && data.versions.every((v) => object(v)
          && uuid.test(v.version_id) && uuid.test(v.session_id) && text(v.public_version_code)
          && v.public_version_code.trim() !== '' && questions(v.questions))
        && new Set(data.versions.map((v) => v.version_id)).size === data.versions.length);
      return data;
    },
    async patch(bankId, patch, { signal } = {}) {
      const body = {};
      if (Object.hasOwn(patch, 'display_name')) {
        const titleCheck = validateExamTitle(patch.display_name);
        check(titleCheck.valid);
        body.display_name = titleCheck.value;
      }
      if (Object.hasOwn(patch, 'tags')) {
        check(tags(patch.tags)); body.tags = [...new Set(patch.tags.map((t) => t.normalize('NFC').trim()).filter(Boolean))];
      }
      check(Object.keys(body).length > 0);
      const { data } = await http.patch(`/exam-bank/${id(bankId)}`,
        body,
        { signal, authReplay: false });
      check(object(data) && data.bank_item_id === bankId && text(data.display_name) && tags(data.tags));
      return data;
    },
    async reuse(bankId, body, key, { signal, sourceSessionId } = {}) {
      check(['original', 'version'].includes(body.source_type)
        && ['ai_generation', 'shuffle_only'].includes(body.generation_mode)
        && (body.source_type === 'version' ? uuid.test(body.source_version_id) : body.source_version_id == null)
        && text(key) && key.trim() !== '');
      const { data } = await http.post(`/exam-bank/${id(bankId)}/reuse`, body,
        { signal, authReplay: false, headers: { 'Idempotency-Key': key } });
      check(object(data) && data.success === true && uuid.test(data.session_id)
        && data.status === 'draft' && data.generation_mode === body.generation_mode
        && ['confirm_source', 'analysis', 'stage2_config'].includes(data.next_step)
        && typeof data.replayed === 'boolean' && Number.isInteger(data.question_count)
        && data.question_count >= 1 && data.question_count <= maxQuestions && object(data.source)
        && data.source.bank_item_id === bankId && uuid.test(data.source.source_session_id)
        && (!sourceSessionId || data.source.source_session_id === sourceSessionId)
        && data.source.source_type === body.source_type
        && data.source.source_version_id === (body.source_version_id ?? null)
        && Array.isArray(data.source.new_source_order) && data.source.new_source_order.length === data.question_count
        && data.source.new_source_order.every((v) => Number.isInteger(v) && v > 0)
        && new Set(data.source.new_source_order).size === data.question_count);
      return data;
    },
  };
}
export const examBankClient = createExamBankClient();
