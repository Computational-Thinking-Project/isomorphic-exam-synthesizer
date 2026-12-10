import { api } from './api.js';

function isSessionItem(item) {
    return (
        item !== null &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        ['id', 'user_id', 'title', 'subject', 'status', 'created_at']
            .every((field) => typeof item[field] === 'string') &&
        item.id.trim() !== '' &&
        item.user_id.trim() !== '' &&
        item.status.trim() !== ''
    );
}

function isSessionMetadata(item) {
    return (
        isSessionItem(item) &&
        Number.isInteger(item.grade) && item.grade >= 1 && item.grade <= 12 &&
        typeof item.updated_at === 'string' && item.updated_at.trim() !== ''
    );
}

function isSessionRecord(row, sessionId) {
    return row !== null && typeof row === 'object' && !Array.isArray(row) &&
        typeof row.id === 'string' && row.id.trim() !== '' &&
        row.session_id === sessionId;
}

export async function createSession(metadata = {}, { signal } = {}) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        throw new Error('Thông tin tạo phiên không hợp lệ.');
    }

    const { title, subject = 'Toán', grade = 12 } = metadata;
    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (!trimmedTitle || [...trimmedTitle].length > 255) {
        throw new Error('Tiêu đề phiên phải có từ 1 đến 255 ký tự.');
    }
    if (typeof subject !== 'string' || [...subject.trim()].length > 100) {
        throw new Error('Môn học phải là văn bản, tối đa 100 ký tự.');
    }
    if (!Number.isInteger(grade) || grade < 1 || grade > 12) {
        throw new Error('Khối lớp phải là số nguyên từ 1 đến 12.');
    }

    const { data } = await api.post('/sessions', {
        title: trimmedTitle,
        subject: subject.trim(),
        grade,
    }, { signal });

    if (!isSessionMetadata(data) || data.status !== 'draft') {
        throw new Error(
            'Phản hồi tạo phiên không hợp lệ. '
            + 'Hãy kiểm tra lại danh sách trước khi thử lại.',
        );
    }
    return data;
}

export async function getSessionDetail(sessionId, { signal } = {}) {
    if (
        typeof sessionId !== 'string' || !sessionId.trim() ||
        sessionId.trim().toLowerCase() === 'new'
    ) {
        throw new Error('Phiên cần đọc không hợp lệ.');
    }
    const id = sessionId.trim();
    const { data } = await api.get(`/sessions/${encodeURIComponent(id)}`, { signal });
    if (
        !isSessionMetadata(data) || data.id.toLowerCase() !== id.toLowerCase() ||
        !Array.isArray(data.source_questions) ||
        !data.source_questions.every((row) => isSessionRecord(row, data.id)) ||
        !Array.isArray(data.exam_versions) ||
        !data.exam_versions.every((row) => isSessionRecord(row, data.id))
    ) {
        throw new Error('Phản hồi chi tiết phiên không hợp lệ. Vui lòng tải lại.');
    }
    return data;
}

export async function deleteSession(sessionId, { signal } = {}) {
    const id = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!id || ['new', '.', '..'].includes(id.toLowerCase())) {
        throw new Error('Phiên cần xóa không hợp lệ.');
    }
    await api.delete(`/sessions/${encodeURIComponent(id)}`, { signal, authReplay: false });
}

export async function listSessions({
    page = 1,
    pageSize = 20,
    status,
    signal,
    bucket,
} = {}) {
    if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 100
    ) {
        throw new Error('Trang hoặc kích thước trang không hợp lệ.');
    }

    const allowedStatuses = bucket === 'drafts' ? ['draft', 'reviewed'] : ['draft', 'approved', 'exported'];
    if (status !== undefined && !allowedStatuses.includes(status)) {
        throw new Error('Bộ lọc trạng thái không hợp lệ.');
    }

    if (bucket !== undefined && bucket !== 'drafts') throw new Error('Nhóm phiên không hợp lệ.');
    const { data } = await api.get('/sessions', {
        params: {
            page,
            page_size: pageSize,
            ...(bucket === undefined ? {} : { bucket }),
            ...(status === undefined ? {} : { status }),
        },
        signal,
    });

    if (
        !data ||
        !Array.isArray(data.items) ||
        !data.items.every(isSessionItem) ||
        (bucket === 'drafts' && !data.items.every((item) =>
            typeof item.display_name === 'string' && item.display_name.trim() !== ''
            && !['approved', 'exported'].includes(item.status) && !item.approved_at)) ||
        !Number.isInteger(data.total) ||
        data.total < 0 ||
        data.page !== page ||
        data.page_size !== pageSize
    ) {
        throw new Error(
            'Phản hồi danh sách phiên không hợp lệ. Vui lòng thử lại.',
        );
    }

    return data;
}

export async function renameDraft(sessionId, name, { signal } = {}) {
    if (typeof sessionId !== 'string' || !sessionId.trim()) throw new Error('Phiên không hợp lệ.');
    const value = name === null ? null : typeof name === 'string' ? name.trim().normalize('NFC') : '';
    if (value !== null && (!value || [...value].length > 255)) throw new Error('Tên quản lý phải có từ 1 đến 255 ký tự.');
    // The PATCH response is DraftMetadataState, not SessionItem. Reread the list
    // to obtain the authoritative management name; never rewrite printed title.
    await api.patch(`/sessions/${encodeURIComponent(sessionId.trim())}/metadata`,
        { new_display_name: value }, { signal, authReplay: false });
}

export async function patchSessionMetadata(sessionId, patch = {}, { signal } = {}) {
    const id = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!id || ['new', '.', '..'].includes(id.toLowerCase())) {
        throw new Error('Phiên cần cập nhật không hợp lệ.');
    }
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new Error('Thông tin cập nhật cấu hình không hợp lệ.');
    }

    const body = {};
    if (patch.title !== undefined) {
        const trimmedTitle = typeof patch.title === 'string' ? patch.title.trim().normalize('NFC') : '';
        if (!trimmedTitle || [...trimmedTitle].length > 255) {
            throw new Error('Tiêu đề phiên phải có từ 1 đến 255 ký tự.');
        }
        body.title = trimmedTitle;
    }
    if (patch.metadata !== undefined) {
        if (!patch.metadata || typeof patch.metadata !== 'object' || Array.isArray(patch.metadata)) {
            throw new Error('Thông tin cấu hình đề thi không hợp lệ.');
        }
        body.metadata = patch.metadata;
    }
    if (patch.new_tags !== undefined) {
        if (!Array.isArray(patch.new_tags) || !patch.new_tags.every((tag) => typeof tag === 'string')) {
            throw new Error('Danh sách thẻ phân loại không hợp lệ.');
        }
        const normalized = [];
        const seen = new Set();
        for (const rawTag of patch.new_tags) {
            const tag = rawTag.normalize('NFC').trim();
            if (!tag) continue;
            if ([...tag].length > 64) {
                throw new Error('Mỗi thẻ phân loại tối đa 64 ký tự.');
            }
            if (!seen.has(tag)) {
                seen.add(tag);
                normalized.push(tag);
            }
        }
        if (normalized.length > 20) {
            throw new Error('Chỉ được gắn tối đa 20 thẻ phân loại.');
        }
        body.new_tags = normalized;
    }

    if (Object.keys(body).length === 0) {
        throw new Error('Không có thông tin cần cập nhật.');
    }

    const { data } = await api.patch(
        `/sessions/${encodeURIComponent(id)}/metadata`,
        body,
        { signal, authReplay: false },
    );
    return data;
}

export async function cloneSession(sessionId, title, options) {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
        throw new Error('Phiên cần nhân bản không hợp lệ.');
    }

    const sourceId = sessionId.trim();
    const newTitle = typeof title === 'string' ? title.trim() : '';

    if (!newTitle || [...newTitle].length > 255) {
        throw new Error('Tên bản sao phải có từ 1 đến 255 ký tự.');
    }

    const { data } = await api.post(
        `/sessions/${encodeURIComponent(sourceId)}/clone`,
        { new_title: newTitle },
        ...(options ? [options] : []),
    );

    if (
        !isSessionItem(data) ||
        data.id === sourceId ||
        data.status !== 'draft'
    ) {
        throw new Error(
            'Phản hồi nhân bản không hợp lệ. '
            + 'Hãy kiểm tra lại danh sách trước khi thử lại.',
        );
    }

    return data;
}

export async function updateSession(sessionId, updates = {}, { signal } = {}) {
    if (
        typeof sessionId !== 'string' || !sessionId.trim() ||
        sessionId.trim().toLowerCase() === 'new'
    ) {
        throw new Error('Phiên cần cập nhật không hợp lệ.');
    }
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        throw new Error('Thông tin cập nhật phiên không hợp lệ.');
    }

    const payload = {};
    if (updates.title !== undefined) {
        const trimmedTitle = typeof updates.title === 'string' ? updates.title.trim() : '';
        if (!trimmedTitle || [...trimmedTitle].length > 255) {
            throw new Error('Tiêu đề phiên phải có từ 1 đến 255 ký tự.');
        }
        payload.title = trimmedTitle;
    }
    if (updates.subject !== undefined) {
        if (typeof updates.subject !== 'string' || [...updates.subject.trim()].length > 100) {
            throw new Error('Môn học phải là văn bản, tối đa 100 ký tự.');
        }
        payload.subject = updates.subject.trim();
    }
    if (updates.grade !== undefined) {
        if (!Number.isInteger(updates.grade) || updates.grade < 1 || updates.grade > 12) {
            throw new Error('Khối lớp phải là số nguyên từ 1 đến 12.');
        }
        payload.grade = updates.grade;
    }

    if (Object.keys(payload).length === 0) {
        throw new Error('Không có thông tin cần cập nhật.');
    }

    const id = sessionId.trim();
    const { data } = await api.patch(
        `/sessions/${encodeURIComponent(id)}`,
        payload,
        { signal },
    );

    if (!isSessionMetadata(data) || data.id.toLowerCase() !== id.toLowerCase()) {
        throw new Error('Phản hồi cập nhật phiên không hợp lệ. Vui lòng đọc lại phiên.');
    }

    return data;
}
