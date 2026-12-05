import { create } from 'zustand';

export const useAuthStore = create((set, get) => ({
    status: 'checking',
    session: null,
    user: null,
    sessionVersion: 0,
    signOutStatus: 'idle',

    async signOut(request, beforeSignOut) {
        if (get().signOutStatus === 'pending') return;
        const accountId = get().session?.user.id;
        set({ signOutStatus: 'pending' });
        try {
            beforeSignOut?.();
            const { error } = await request();
            if (error) throw error;
            if (get().session?.user.id === accountId && get().status !== 'unauthenticated') {
                get().setSession(null);
            }
            set({ signOutStatus: 'idle' });
        } catch {
            set({ signOutStatus: get().session?.user.id === accountId ? 'error' : 'idle' });
        }
    },


    setChecking: () => {
        set((state) => ({
            status: 'checking',
            session: null,
            user: null,
            sessionVersion: state.sessionVersion + 1,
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
            }));
            return;
        }

        set((state) => {
            const sameRejectedSession =
                state.status === 'reauth_required' &&
                state.session?.user.id === session.user.id &&
                state.session.access_token === session.access_token;

            if (sameRejectedSession) return state;

            const keepProfile =
                state.status === 'authenticated' &&
                state.session?.user.id === session.user.id &&
                state.user?.id === session.user.id;

            return {
                status: keepProfile ? 'authenticated' : 'profile_pending',
                session,
                user: keepProfile ? state.user : null,
                sessionVersion:
                    state.sessionVersion +
                    (state.session?.user.id !== session.user.id ? 1 : 0),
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
