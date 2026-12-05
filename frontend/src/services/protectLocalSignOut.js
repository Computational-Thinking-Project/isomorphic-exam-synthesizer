import { isAuthApiError, isAuthSessionMissingError } from '@supabase/supabase-js';
import { supabaseSessionId } from '../features/auth/authStore.js';

function isSdkIgnoredSignOutError(error) {
    return isAuthSessionMissingError(error) ||
        (isAuthApiError(error) && (error.status === 401 || error.status === 403 || error.status === 404));
}

// Supabase Auth 2.118 clears local storage even for some returned logout errors.
// Throw before it reaches that cleanup, while leaving successful SDK sign-out intact.
export function protectLocalSignOut(auth, getState) {
    const sdkSignOut = auth.signOut.bind(auth);
    const revoke = auth.admin.signOut.bind(auth.admin);
    let active = null;

    function assertCurrent(token) {
        const { session, sessionVersion, signOutOperation } = getState();
        const tokenSession = supabaseSessionId(token);
        const currentSession = supabaseSessionId(session?.access_token);
        if (active.operation !== signOutOperation || active.version !== sessionVersion ||
            (tokenSession && currentSession ? tokenSession !== currentSession : token !== session?.access_token)) {
            throw new Error('Phiên đăng nhập đã thay đổi.');
        }
    }

    auth.admin.signOut = async (token, scope) => {
        if (scope !== 'local' || !active) return revoke(token, scope);
        assertCurrent(token);
        const result = await revoke(token, scope);
        assertCurrent(token);
        if (result.error && !isSdkIgnoredSignOutError(result.error)) {
            throw new Error('Không thể đăng xuất. Vui lòng thử lại.', { cause: result.error });
        }
        return result;
    };

    auth.signOut = async (options) => {
        if (options?.scope !== 'local') return sdkSignOut(options);
        const { sessionVersion, signOutOperation } = getState();
        if (active || !signOutOperation) throw new Error('Không thể bắt đầu đăng xuất. Vui lòng thử lại.');
        active = { version: sessionVersion, operation: signOutOperation };
        try {
            return await sdkSignOut(options);
        } finally {
            active = null;
        }
    };
}
