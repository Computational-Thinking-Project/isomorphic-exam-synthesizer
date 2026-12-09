import { create } from 'zustand';

export function supabaseSessionId(token) {
    try {
        const payload = token?.split('.')[1];
        if (!payload) return null;
        const { session_id } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        return typeof session_id === 'string' && session_id ? session_id : null;
    } catch {
        return null;
    }
}

const idleSignOut = { signOutStatus: 'idle', signOutOperation: null, signOutError: '' };

export const useAuthStore = create((set, get) => ({
    status: 'checking',
    session: null,
    user: null,
    sessionVersion: 0,
    ...idleSignOut,

    async signOut(request, beforeSignOut) {
        if (get().signOutStatus === 'pending') return;
        const operation = { version: get().sessionVersion };
        const isCurrent = () => get().sessionVersion === operation.version && get().signOutOperation === operation;
        try {
            set({ ...idleSignOut, signOutStatus: 'pending', signOutOperation: operation });
            beforeSignOut?.();
            if (!isCurrent()) return;
            const { error } = await request();
            if (!isCurrent()) return;
            if (error) throw error;
            get().setSession(null);
        } catch (error) {
            if (isCurrent()) {
                set({ ...idleSignOut, signOutStatus: 'error', signOutError: error?.message || 'Không thể đăng xuất. Vui lòng thử lại.' });
            }
        }
    },

    setChecking: () => {
        set((state) => ({
            status: 'checking',
            session: null,
            user: null,
            sessionVersion: state.sessionVersion + 1,
            ...idleSignOut,
        }));
    },

    requireReauthentication: (expectedVersion) => {
        set((state) => {
            if (
                state.sessionVersion !== expectedVersion ||
                !state.session ||
                state.status === 'reauth_required'
            ) {
                return state;
            }

            return {
                status: 'reauth_required',
                user: null,
                sessionVersion: state.sessionVersion + 1,
                ...idleSignOut,
            };
        });
    },

    setSession: (session) => {
        const validSession = Boolean(
            session &&
            typeof session.access_token === 'string' &&
            session.access_token.trim() &&
            typeof session.user?.id === 'string' &&
            session.user.id.trim(),
        );

        if (!validSession) {
            set((state) => ({
                status: 'unauthenticated',
                session: null,
                user: null,
                sessionVersion: state.sessionVersion + 1,
                ...idleSignOut,
            }));
            return;
        }

        set((state) => {
            const sameRejectedSession =
                state.status === 'reauth_required' &&
                state.session?.user.id === session.user.id &&
                state.session.access_token === session.access_token;

            if (sameRejectedSession) return state;

            const previousSessionId = supabaseSessionId(state.session?.access_token);
            const nextSessionId = supabaseSessionId(session.access_token);
            const newSession = state.session?.user.id !== session.user.id ||
                Boolean(previousSessionId && nextSessionId && previousSessionId !== nextSessionId);

            const keepProfile = !newSession &&
                state.status === 'authenticated' &&
                state.session?.user.id === session.user.id &&
                state.user?.id === session.user.id;

            return {
                status: keepProfile ? 'authenticated' : 'profile_pending',
                session,
                user: keepProfile ? state.user : null,
                sessionVersion: state.sessionVersion + Number(newSession),
                ...(newSession ? idleSignOut : {}),
            };
        });
    },
    setProfile: (profile, expectedVersion) => {
        set((state) => {
            if (
                state.status !== 'profile_pending' ||
                state.sessionVersion !== expectedVersion ||
                !profile ||
                profile.id !== state.session?.user.id ||
                typeof profile.email !== 'string' ||
                !profile.email.trim()
            ) {
                return state;
            }

            return {
                status: 'authenticated',
                user: profile,
            };
        });
    },
    // Tạm giữ cho code mẫu cũ; chưa dùng để xác nhận profile thật.
    setUser: (user) => {
        const validUser = Boolean(
            user &&
            typeof user.id === 'string' &&
            user.id.trim(),
        );

        set((state) => ({
            status: validUser ? 'authenticated' : 'unauthenticated',
            session: null,
            user: validUser ? user : null,
            sessionVersion: state.sessionVersion + 1,
            ...idleSignOut,
        }));
    },
}));
export function isSignOutPending() {
    return useAuthStore.getState().signOutStatus === 'pending';
}

export function registerBeforeSignOut(handler) {
    return useAuthStore.subscribe((state, previous) => {
        if (state.signOutStatus === 'pending' && previous.signOutStatus !== 'pending') handler();
    });
}
