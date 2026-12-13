import { api } from './api.js';

export async function listWorkspace(view, { sort, query, status, page = 1, pageSize, sessionId, signal } = {}) {
  const { data } = await api.get('/sessions/workspace-list', {
    params: { view, sort, q: query || undefined, status: status === 'all' ? undefined : status, page, page_size: pageSize, session_id: sessionId },
    signal,
  });
  if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || data.page !== page) {
    throw new Error('Dữ liệu danh sách chưa hợp lệ.');
  }
  return data;
}

export function workspaceListError(error) {
  const status = error?.response?.status;
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403) return 'Bạn không có quyền xem danh sách này.';
  return 'Không tải được danh sách. Vui lòng thử lại.';
}
