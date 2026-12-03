/* global window */
const params = new window.URLSearchParams(window.location.search);
let signedIn = window.location.pathname === '/dashboard'
  || /^\/session\/[^/]+\/stage1\/?$/i.test(window.location.pathname)
  || params.get('qa') === 'callback';
const listeners = new Set();
const session = { access_token: 'local-fixture-only', user: { id: 'fixture-teacher' } };

export function getSupabase() {
  return {
    auth: {
      async getSession() {
        return { data: { session: signedIn ? session : null }, error: null };
      },
      onAuthStateChange(callback) {
        listeners.add(callback);
        return { data: { subscription: { unsubscribe() { listeners.delete(callback); } } } };
      },
      async signInWithOAuth() {
        window.location.assign('/login?qa=callback');
        return { error: null };
      },
      async signOut() {
        signedIn = false;
        listeners.forEach((callback) => callback('SIGNED_OUT', null));
        return { error: null };
      },
    },
  };
}
