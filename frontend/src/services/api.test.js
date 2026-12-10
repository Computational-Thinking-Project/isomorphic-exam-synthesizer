import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import axios from 'axios';
import {
    AuthApiError,
    AuthRetryableFetchError,
    AuthSessionMissingError,
    isAuthSessionMissingError,
} from '@supabase/supabase-js';
import { useAuthStore } from '../features/auth/authStore.js';
import { auth } from './test-support/supabase.stub.js';
import { stageSessionHandoff, takeSessionHandoff } from './sessionHandoff.js';

// Đăng ký trước dynamic import để nạp source thực với Auth giả lập.
// Mỗi test file được Node test runner chạy trong process riêng.
register('./test-support/auth-loader.js', import.meta.url);
const { api } = await import('./api.js');
const { finalizeReceiptClient } = await import('./finalizeReceiptService.js');
const { createFinalizeController } = await import('../features/stage3-preview/finalizeController.js');
const { examSettingsClient } = await import('./examSettingsService.js');
const { createMetadataController } = await import('../features/settings/metadataController.js');
const { emptyDraft } = await import('../features/settings/examMetadata.js');

for (const rejected of [false, true]) {
    test(`session mutation clears handoff before dispatch and after settlement (rejected=${rejected})`, async () => {
        const context = fixture();
        const authState = useAuthStore.getState();
        const owner = authState.session.user.id;
        authState.setProfile({ id: owner, email: 'teacher@example.test' }, authState.sessionVersion);
        const path = '/session/s/stage2';
        const detail = { id: 's', user_id: owner, source_questions: [], exam_versions: [] };
        const stage = () => ({ pathname: path, state: stageSessionHandoff(detail, path) });
        const before = stage();
        let during;
        context.adapter((config) => {
            assert.equal(takeSessionHandoff(before, 's'), null);
            during = stage();
            if (rejected) fail(config, 500);
            return ok(config);
        });
        if (rejected) await assert.rejects(api.patch('/sessions/s', { title: 'New' }));
        else await api.patch('/sessions/s', { title: 'New' });
        assert.equal(takeSessionHandoff(during, 's'), null);
    });
}

test('Settings 401 never replays PATCH; explicit GET refreshes auth and preserves edits before another confirmation', async () => {
    const context = fixture();
    const baseline = Object.fromEntries(Object.keys(emptyDraft()).map((key) => [key, null]));
    let writes = 0;
    let staleRead = false;
    context.adapter((config) => {
        if (config.method === 'patch') {
            writes++;
            if (writes === 1) { staleRead = true; fail(config, 401); }
            return { ...ok(config), data: { ...baseline, subject: 'Toán' } };
        }
        if (staleRead && config.headers.get('Authorization') === 'Bearer token-old') fail(config, 401);
        return { ...ok(config), data: baseline };
    });
    const controller = createMetadataController({ client: examSettingsClient });
    await controller.load();
    controller.edit('subject', 'Toán');
    await controller.save();
    assert.equal(writes, 1);
    assert.equal(context.counts.refreshes, 0);
    assert.equal(controller.getSnapshot().phase, 'uncertain');
    await controller.save();
    assert.equal(writes, 1);
    await controller.load();
    assert.equal(context.counts.refreshes, 1);
    assert.equal(writes, 1);
    assert.equal(controller.getSnapshot().draft.subject, 'Toán');
    assert.equal(controller.getSnapshot().phase, 'ready');
    await controller.save();
    assert.equal(writes, 2);
    assert.equal(controller.getSnapshot().baseline.subject, 'Toán');
});

const options = { timeout: 3000 };
const makeSession = (id = 'account-a', token = 'token-old') => ({
    user: { id },
    access_token: token,
});

function deferred() {
    let resolve;
    const promise = new Promise((done) => { resolve = done; });
    return { promise, resolve };
}

function fixture() {
    useAuthStore.getState().setChecking();
    let session;
    let refreshes = 0;
    let calls = 0;
    const refreshStarted = deferred();
    const context = {
        refreshStarted,
        change(nextSession) {
            session = nextSession;
            useAuthStore.getState().setSession(nextSession);
        },
        refresh: async () => ({
            data: { session: makeSession('account-a', 'token-new') },
            error: null,
        }),
        get counts() { return { refreshes, calls }; },
        adapter(handle) {
            api.defaults.adapter = async (config) => {
                calls += 1;
                return handle(config);
            };
        },
    };

    context.change(makeSession());
    auth.getSession = async () => ({ data: { session }, error: null });
    auth.refreshSession = async () => {
        refreshes += 1;
        refreshStarted.resolve();
        const result = await context.refresh();
        if (!result.error && result.data?.session) {
            context.change(result.data.session);
        }
        return result;
    };

    return context;
}

function fail(config, status) {
    throw new axios.AxiosError(
        'Test HTTP error', 'ERR_BAD_RESPONSE', config, null,
        { status, data: {}, headers: {}, config },
    );
}

function ok(config) {
    return { status: 200, data: { ok: true }, headers: {}, config };
}

function rejectOldToken(config) {
    if (config.headers.get('Authorization') === 'Bearer token-old') {
        fail(config, 401);
    }
    return ok(config);
}

for (const committed of [true, false]) {
    test(`EXT Approve 401 reconciles via GET without write replay (committed=${committed})`, options, async () => {
        const context = fixture();
        const sessionId = '20000000-0000-4000-8000-000000000002';
        const receipt = { session_id: sessionId, status: 'approved', approved_at: '2026-11-28T08:30:00Z',
            bank_item_id: '20000000-0000-4000-8000-000000000100', save_action: 'create_new',
            preview_revision: 'opaque', versions: [{ version_id: '20000000-0000-4000-8000-000000000201', public_version_code: '105' }] };
        const requests = [];
        let attempted = false;
        context.adapter((config) => {
            requests.push([config.method, config.url, config.headers.get('Authorization')]);
            if (config.method === 'post') {
                attempted = true;
                // A broken interceptor would replay successfully with a refreshed token.
                if (config.headers.get('Authorization') === 'Bearer token-old') fail(config, 401);
                return { ...ok(config), data: receipt };
            }
            if (config.url.endsWith('/receipt')) {
                if (attempted && config.headers.get('Authorization') === 'Bearer token-old') fail(config, 401);
                if (attempted && committed) return { ...ok(config), data: receipt };
                throw new axios.AxiosError('missing receipt', 'ERR_BAD_RESPONSE', config, null,
                    { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' }, config });
            }
            return { ...ok(config), data: { id: sessionId, status: 'reviewed' } };
        });
        const controller = createFinalizeController(finalizeReceiptClient, sessionId);
        try {
            await controller.load();
            if (committed) await controller.approve('opaque');
            else await assert.rejects(controller.approve('opaque'));
            const writes = requests.filter(([method]) => method === 'post');
            assert.equal(writes.length, 1);
            assert.equal(context.counts.refreshes, 1);
            const afterWrite = requests.slice(requests.findIndex(([method]) => method === 'post') + 1);
            assert.ok(afterWrite.length >= 2);
            assert.ok(afterWrite.every(([method]) => method === 'get'));
            assert.ok(afterWrite[0][1].endsWith('/receipt'));
            assert.equal(controller.getSnapshot().phase, committed ? 'saved' : 'preview');
        } finally { controller.dispose(); }
    });
}

test('gắn token hiện tại và bỏ Authorization cũ khi không có phiên', options, async () => {
    const context = fixture();
    context.adapter(ok);
    const signedIn = await api.get('/test');
    assert.equal(signedIn.config.headers.get('Authorization'), 'Bearer token-old');

    context.change(null);
    const signedOut = await api.get('/test', {
        headers: { Authorization: 'Bearer stale-token' },
    });
    assert.equal(signedOut.config.headers.has('Authorization'), false);
    assert.deepEqual(context.counts, { refreshes: 0, calls: 2 });
});

test('reauth_required chặn request mới trước khi đọc SDK hoặc gửi HTTP', options, async () => {
    const context = fixture();
    useAuthStore.getState().requireReauthentication(
        useAuthStore.getState().sessionVersion,
    );
    const version = useAuthStore.getState().sessionVersion;
    let sessionReads = 0;
    auth.getSession = async () => {
        sessionReads += 1;
        return { data: { session: makeSession() }, error: null };
    };
    context.adapter(ok);

    await assert.rejects(api.get('/test'), (error) => axios.isCancel(error));

    assert.equal(sessionReads, 0);
    assert.deepEqual(context.counts, { refreshes: 0, calls: 0 });
    assert.equal(useAuthStore.getState().status, 'reauth_required');
    assert.equal(useAuthStore.getState().sessionVersion, version);
});

test('401 refresh và retry bằng token mới', options, async () => {
    const context = fixture();
    context.adapter(rejectOldToken);
    const response = await api.get('/test');
    assert.equal(response.config.headers.get('Authorization'), 'Bearer token-new');
    assert.deepEqual(context.counts, { refreshes: 1, calls: 2 });
});

test('401 lần hai dừng, không tạo vòng lặp', options, async () => {
    const context = fixture();
    const version = useAuthStore.getState().sessionVersion;
    context.adapter((config) => fail(config, 401));
    await assert.rejects(api.get('/test'), (error) => error.response?.status === 401);
    assert.deepEqual(context.counts, { refreshes: 1, calls: 2 });
    assert.equal(useAuthStore.getState().status, 'reauth_required');
    assert.equal(useAuthStore.getState().sessionVersion, version + 1);
});

test('401 khi chưa đăng nhập không refresh', options, async () => {
    const context = fixture();
    context.change(null);
    context.adapter((config) => fail(config, 401));
    await assert.rejects(api.get('/test'), (error) => error.response?.status === 401);
    assert.deepEqual(context.counts, { refreshes: 0, calls: 1 });
});

for (const status of [403, 500]) {
    test(`${status} không refresh hoặc thay đổi phiên`, options, async () => {
        const context = fixture();
        const version = useAuthStore.getState().sessionVersion;
        context.adapter((config) => fail(config, status));
        await assert.rejects(api.get('/test'), (error) => error.response?.status === status);
        assert.deepEqual(context.counts, { refreshes: 0, calls: 1 });
        assert.equal(useAuthStore.getState().sessionVersion, version);
        assert.equal(useAuthStore.getState().session.user.id, 'account-a');
    });
}

test('lỗi mạng không refresh hoặc thay đổi phiên', options, async () => {
    const context = fixture();
    const version = useAuthStore.getState().sessionVersion;
    context.adapter((config) => {
        throw new axios.AxiosError('Test network error', 'ERR_NETWORK', config);
    });
    await assert.rejects(api.get('/test'), (error) => error.code === 'ERR_NETWORK');
    assert.deepEqual(context.counts, { refreshes: 0, calls: 1 });
    assert.equal(useAuthStore.getState().sessionVersion, version);
});

test('refresh lỗi không retry, lần sau vẫn có thể refresh lại', options, async () => {
    const context = fixture();
    const refreshFailure = new Error('Test refresh failure');
    context.refresh = async () => ({ data: {}, error: refreshFailure });
    context.adapter(rejectOldToken);
    await assert.rejects(api.get('/test'), (error) => error === refreshFailure);
    assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });

    context.refresh = async () => ({
        data: { session: makeSession('account-a', 'token-new') }, error: null,
    });
    await api.get('/test');
    assert.deepEqual(context.counts, { refreshes: 2, calls: 3 });
});

test('refresh trả null session không retry', options, async () => {
    const context = fixture();
    context.refresh = async () => ({ data: { session: null }, error: null });
    context.adapter(rejectOldToken);
    await assert.rejects(api.get('/test'), (error) => (
        isAuthSessionMissingError(error) && /Không thể làm mới phiên/.test(error.message)
    ));
    assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });
    assert.equal(useAuthStore.getState().status, 'reauth_required');
});

test('getSession trả hoặc throw lỗi hết phiên đều chặn trước HTTP', options, async () => {
    for (const mode of ['return', 'throw']) {
        const context = fixture();
        const version = useAuthStore.getState().sessionVersion;
        const failure = new AuthSessionMissingError();
        auth.getSession = async () => {
            if (mode === 'throw') throw failure;
            return { data: { session: null }, error: failure };
        };
        context.adapter(ok);

        await assert.rejects(api.get('/test'), (error) => error === failure);

        assert.equal(useAuthStore.getState().status, 'reauth_required');
        assert.equal(useAuthStore.getState().user, null);
        assert.equal(useAuthStore.getState().sessionVersion, version + 1);
        assert.deepEqual(context.counts, { refreshes: 0, calls: 0 });
    }
});

test('getSession lỗi tạm thời giữ phiên và không gửi HTTP', options, async () => {
    const context = fixture();
    const before = useAuthStore.getState();
    const failure = new AuthRetryableFetchError('Test offline', 0);
    auth.getSession = async () => ({ data: { session: null }, error: failure });
    context.adapter(ok);

    await assert.rejects(api.get('/test'), (error) => error === failure);

    assert.equal(useAuthStore.getState().status, before.status);
    assert.equal(useAuthStore.getState().session, before.session);
    assert.equal(useAuthStore.getState().sessionVersion, before.sessionVersion);
    assert.deepEqual(context.counts, { refreshes: 0, calls: 0 });
});

test('refresh token bị thu hồi tự yêu cầu đăng nhập lại và chặn token lặp', options, async () => {
    const context = fixture();
    const version = useAuthStore.getState().sessionVersion;
    const failure = new AuthApiError('Test revoked token', 400, 'refresh_token_already_used');
    context.refresh = async () => ({ data: { session: null }, error: failure });
    context.adapter(rejectOldToken);

    await assert.rejects(api.get('/test'), (error) => error === failure);

    assert.equal(useAuthStore.getState().status, 'reauth_required');
    assert.equal(useAuthStore.getState().sessionVersion, version + 1);
    context.change(makeSession());
    assert.equal(useAuthStore.getState().status, 'reauth_required');
    await assert.rejects(api.get('/test'), (error) => axios.isCancel(error));
    assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });

    // Phiên mới vẫn phải qua kiểm profile, không tự nhận authenticated.
    context.change(makeSession('account-a', 'token-relogin'));
    assert.equal(useAuthStore.getState().status, 'profile_pending');
    await api.get('/test');
    assert.deepEqual(context.counts, { refreshes: 1, calls: 2 });
});

test('refresh lỗi dịch vụ tạm thời giữ nguyên phiên và version', options, async () => {
    const context = fixture();
    const before = useAuthStore.getState();
    const failure = new AuthRetryableFetchError('Test unavailable', 503);
    context.refresh = async () => ({ data: { session: null }, error: failure });
    context.adapter(rejectOldToken);

    await assert.rejects(api.get('/test'), (error) => error === failure);

    assert.equal(useAuthStore.getState().status, before.status);
    assert.equal(useAuthStore.getState().session, before.session);
    assert.equal(useAuthStore.getState().sessionVersion, before.sessionVersion);
    assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });
});

test('lỗi getSession của token cũ không khóa token mới cùng tài khoản', options, async () => {
    const context = fixture();
    const version = useAuthStore.getState().sessionVersion;
    const nextSession = makeSession('account-a', 'token-newer');
    auth.getSession = async () => {
        context.change(nextSession);
        return { data: { session: null }, error: new AuthSessionMissingError() };
    };
    context.adapter(ok);

    await assert.rejects(api.get('/test'), (error) => axios.isCancel(error));

    assert.equal(useAuthStore.getState().status, 'profile_pending');
    assert.equal(useAuthStore.getState().session, nextSession);
    assert.equal(useAuthStore.getState().sessionVersion, version);
    assert.deepEqual(context.counts, { refreshes: 0, calls: 0 });
});

for (const change of ['new-token', 'switch', 'logout']) {
    test(`lỗi refresh hết phiên đến trễ không tác động sau ${change}`, options, async () => {
        const context = fixture();
        const gate = deferred();
        const nextSession = change === 'logout' ? null : makeSession(
            change === 'switch' ? 'account-b' : 'account-a', 'token-newer',
        );
        context.refresh = async () => {
            await gate.promise;
            return {
                data: { session: null },
                error: new AuthApiError('Test stale failure', 400, 'refresh_token_not_found'),
            };
        };
        context.adapter(rejectOldToken);

        const request = api.get('/test');
        await context.refreshStarted.promise;
        context.change(nextSession);
        const version = useAuthStore.getState().sessionVersion;
        gate.resolve();
        await assert.rejects(request, (error) => axios.isCancel(error));

        assert.equal(useAuthStore.getState().status, nextSession ? 'profile_pending' : 'unauthenticated');
        assert.equal(useAuthStore.getState().session, nextSession);
        assert.equal(useAuthStore.getState().sessionVersion, version);
        assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });
    });
}

test('401 ở retry cũ không khóa token vừa được cập nhật', options, async () => {
    const context = fixture();
    const nextSession = makeSession('account-a', 'token-newer');
    const version = useAuthStore.getState().sessionVersion;
    context.adapter((config) => {
        if (config.headers.get('Authorization') !== 'Bearer token-old') {
            context.change(nextSession);
        }
        fail(config, 401);
    });

    await assert.rejects(api.get('/test'), (error) => axios.isCancel(error));

    assert.equal(useAuthStore.getState().status, 'profile_pending');
    assert.equal(useAuthStore.getState().session, nextSession);
    assert.equal(useAuthStore.getState().sessionVersion, version);
    assert.deepEqual(context.counts, { refreshes: 1, calls: 2 });
});

test('hai 401 đồng thời dùng chung một lần refresh', options, async () => {
    const context = fixture();
    const gate = deferred();
    const bothSent = deferred();
    let oldCalls = 0;
    context.refresh = async () => {
        await gate.promise;
        return { data: { session: makeSession('account-a', 'token-new') }, error: null };
    };
    context.adapter(async (config) => {
        if (config.headers.get('Authorization') !== 'Bearer token-old') return ok(config);
        oldCalls += 1;
        if (oldCalls === 2) bothSent.resolve();
        await bothSent.promise;
        fail(config, 401);
    });

    const requests = Promise.all([api.get('/one'), api.get('/two')]);
    await context.refreshStarted.promise;
    // Để cả hai response handler chờ chung promise trước khi kết thúc refresh.
    await nextTurn();
    gate.resolve();
    await requests;
    assert.deepEqual(context.counts, { refreshes: 1, calls: 4 });
});

for (const status of [200, 401]) {
    for (const change of ['switch', 'logout']) {
        test(`bỏ response ${status} cũ sau ${change}`, options, async () => {
            const context = fixture();
            const sent = deferred();
            const done = deferred();
            context.adapter(async (config) => {
                sent.resolve();
                await done.promise;
                if (status === 401) fail(config, status);
                return ok(config);
            });

            const request = api.get('/test');
            await sent.promise;
            context.change(change === 'switch' ? makeSession('account-b', 'token-b') : null);
            done.resolve();
            await assert.rejects(request, (error) => axios.isCancel(error));
            assert.deepEqual(context.counts, { refreshes: 0, calls: 1 });
            assert.equal(
                useAuthStore.getState().session?.user.id ?? null,
                change === 'switch' ? 'account-b' : null,
            );
        });
    }
}

test('401 trễ dùng token đã refresh sẵn, không refresh thêm', options, async () => {
    const context = fixture();
    context.adapter((config) => {
        if (config.headers.get('Authorization') === 'Bearer token-old') {
            context.change(makeSession('account-a', 'token-new'));
            fail(config, 401);
        }
        return ok(config);
    });
    await api.get('/test');
    assert.deepEqual(context.counts, { refreshes: 0, calls: 2 });
});

test('đổi tài khoản khi đang refresh không replay request của A bằng token B', options, async () => {
    const context = fixture();
    const gate = deferred();
    const sessionB = makeSession('account-b', 'token-b');
    context.refresh = async () => {
        await gate.promise;
        return { data: { session: sessionB }, error: null };
    };
    context.adapter(rejectOldToken);

    const request = api.get('/test');
    await context.refreshStarted.promise;
    context.change(sessionB);
    gate.resolve();
    await assert.rejects(request, (error) => axios.isCancel(error));
    assert.deepEqual(context.counts, { refreshes: 1, calls: 1 });
    assert.equal(useAuthStore.getState().session.user.id, 'account-b');
});
