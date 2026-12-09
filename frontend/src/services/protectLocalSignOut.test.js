import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GoTrueClient } from '@supabase/supabase-js';
import { useAuthStore } from '../features/auth/authStore.js';
import { protectLocalSignOut } from './protectLocalSignOut.js';

test('locked SDK preserves its stored session and emits no SIGNED_OUT on a failed local logout', async () => {
    const session = {
        access_token: 'header.' + Buffer.from(JSON.stringify({ session_id: 'login' })).toString('base64url') + '.sig',
        refresh_token: 'fixture',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'teacher' },
    };
    const storage = new Map([['auth-test', JSON.stringify(session)]]);
    let requests = 0;
    let status = 500;
    const auth = new GoTrueClient({
        url: 'https://auth.example.invalid',
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'auth-test',
        storage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: (key) => storage.delete(key),
        },
        fetch: async (url) => {
            assert.equal(url, 'https://auth.example.invalid/logout?scope=local');
            requests++;
            return status === 204 ? new Response(null, { status }) : Response.json({ message: 'unavailable' }, { status });
        },
    });
    const events = [];
    const { data: { subscription } } = auth.onAuthStateChange((event) => { events.push(event); });
    try {
        await auth.getSession();
        useAuthStore.getState().setSession(session);
        protectLocalSignOut(auth, useAuthStore.getState);
        await useAuthStore.getState().signOut(() => auth.signOut({ scope: 'local' }));
        assert.equal(requests, 1);
        assert.equal(useAuthStore.getState().signOutStatus, 'error');
        assert.ok(storage.has('auth-test'));
        assert.ok(!events.includes('SIGNED_OUT'));
        status = 204;
        await useAuthStore.getState().signOut(() => auth.signOut({ scope: 'local' }));
        assert.equal(requests, 2);
        assert.equal(storage.has('auth-test'), false);
        assert.ok(events.includes('SIGNED_OUT'));
    } finally {
        subscription.unsubscribe();
        auth.broadcastChannel?.close();
        useAuthStore.getState().setSession(null);
    }
});

for (const status of [401, 403, 404]) {
    test(`clears local session and emits SIGNED_OUT when Supabase returns ${status}`, async () => {
        const session = {
            access_token: 'header.' + Buffer.from(JSON.stringify({ session_id: 'login' })).toString('base64url') + '.sig',
            refresh_token: 'fixture',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'teacher' },
        };
        const storage = new Map([['auth-test', JSON.stringify(session)]]);
        const auth = new GoTrueClient({
            url: 'https://auth.example.invalid',
            autoRefreshToken: false,
            detectSessionInUrl: false,
            storageKey: 'auth-test',
            storage: {
                getItem: (key) => storage.get(key) ?? null,
                setItem: (key, value) => storage.set(key, value),
                removeItem: (key) => storage.delete(key),
            },
            fetch: async () => Response.json({ message: 'invalid session' }, { status }),
        });
        const events = [];
        const { data: { subscription } } = auth.onAuthStateChange((event) => { events.push(event); });
        try {
            await auth.getSession();
            useAuthStore.getState().setSession(session);
            protectLocalSignOut(auth, useAuthStore.getState);
            await useAuthStore.getState().signOut(() => auth.signOut({ scope: 'local' }));
            assert.notEqual(useAuthStore.getState().signOutStatus, 'error');
            assert.equal(storage.has('auth-test'), false);
            assert.ok(events.includes('SIGNED_OUT'));
        } finally {
            subscription.unsubscribe();
            auth.broadcastChannel?.close();
            useAuthStore.getState().setSession(null);
        }
    });
}

for (const mode of ['503', 'network']) {
    test(`preserves local session and reports error on ${mode} sign-out failure`, async () => {
        const session = {
            access_token: 'header.' + Buffer.from(JSON.stringify({ session_id: 'login' })).toString('base64url') + '.sig',
            refresh_token: 'fixture',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'teacher' },
        };
        const storage = new Map([['auth-test', JSON.stringify(session)]]);
        const auth = new GoTrueClient({
            url: 'https://auth.example.invalid',
            autoRefreshToken: false,
            detectSessionInUrl: false,
            storageKey: 'auth-test',
            storage: {
                getItem: (key) => storage.get(key) ?? null,
                setItem: (key, value) => storage.set(key, value),
                removeItem: (key) => storage.delete(key),
            },
            fetch: async () => {
                if (mode === 'network') throw new TypeError('Failed to fetch');
                return Response.json({ message: 'unavailable' }, { status: 503 });
            },
        });
        const events = [];
        const { data: { subscription } } = auth.onAuthStateChange((event) => { events.push(event); });
        try {
            await auth.getSession();
            useAuthStore.getState().setSession(session);
            protectLocalSignOut(auth, useAuthStore.getState);
            await useAuthStore.getState().signOut(() => auth.signOut({ scope: 'local' }));
            assert.equal(useAuthStore.getState().signOutStatus, 'error');
            assert.ok(storage.has('auth-test'));
            assert.ok(!events.includes('SIGNED_OUT'));
        } finally {
            subscription.unsubscribe();
            auth.broadcastChannel?.close();
            useAuthStore.getState().setSession(null);
        }
    });
}

for (const status of [204, 401, 403, 404]) {
    for (const secondUser of ['teacher-a', 'teacher-b']) {
        test('late logout HTTP ' + status + ' leaves the new ' + secondUser + ' session in SDK storage and store', async () => {
            const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url');
            const makeSession = (id, sid) => ({
                access_token: [
                    encode({ alg: 'HS256', typ: 'JWT' }),
                    encode({ sub: id, session_id: sid, exp: Math.floor(Date.now() / 1000) + 3600 }),
                    Buffer.from('fixture-signature').toString('base64url'),
                ].join('.'),
                refresh_token: 'fixture-' + sid,
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id },
            });
            const oldSession = makeSession('teacher-a', 'session-a');
            const newSession = makeSession(secondUser, 'session-b');
            const storageKey = 'logout-isolation';
            const storage = new Map([[storageKey, JSON.stringify(oldSession)]]);
            const events = [];
            let startLogout;
            let finishLogout;
            const logoutStarted = new Promise((resolve) => { startLogout = resolve; });
            const reply = new Promise((resolve) => { finishLogout = resolve; });
            const auth = new GoTrueClient({
                url: 'https://auth.example.invalid',
                autoRefreshToken: false,
                detectSessionInUrl: false,
                storageKey,
                storage: {
                    getItem: (key) => storage.get(key) ?? null,
                    setItem: (key, value) => storage.set(key, value),
                    removeItem: (key) => storage.delete(key),
                },
                fetch: async (url) => {
                    if (url.endsWith('/logout?scope=local')) {
                        startLogout();
                        return reply;
                    }
                    assert.ok(url.endsWith('/user'), url);
                    return Response.json(newSession.user);
                },
            });
            const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
                events.push(event);
                useAuthStore.getState().setSession(session);
            });
            let pending;
            try {
                const { data } = await auth.getSession();
                useAuthStore.getState().setSession(data.session);
                protectLocalSignOut(auth, useAuthStore.getState);
                pending = useAuthStore.getState().signOut(() => auth.signOut({ scope: 'local' }));
                await logoutStarted;
                assert.equal(useAuthStore.getState().signOutStatus, 'pending');
                const { error } = await auth.setSession(newSession);
                assert.equal(error, null);
                assert.ok(events.includes('SIGNED_IN'));
                finishLogout(status === 204 ? new Response(null, { status })
                    : Response.json({ message: 'invalid session' }, { status }));
                await pending;
                assert.equal(JSON.parse(storage.get(storageKey)).access_token, newSession.access_token);
                assert.equal(useAuthStore.getState().session.access_token, newSession.access_token);
                assert.equal(useAuthStore.getState().signOutStatus, 'idle');
                assert.ok(!events.includes('SIGNED_OUT'));
            } finally {
                finishLogout(new Response(null, { status: 204 }));
                await pending;
                subscription.unsubscribe();
                auth.broadcastChannel?.close();
                useAuthStore.getState().setSession(null);
            }
        });
    }
}
