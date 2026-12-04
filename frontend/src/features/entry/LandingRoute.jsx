import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import S00Hero from './S00Hero.jsx';

export default function LandingRoute({ bootstrapFailed = false }) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  if (status === 'authenticated' && user) return <Navigate to="/dashboard" replace />;
  if (status === 'profile_pending') return <Navigate to="/login" replace />;

  // A failed bootstrap still allows public content; only the existing Auth
  // bootstrap may unlock protected data or release Login's pending state.
  return <S00Hero restoring={status === 'checking' && !bootstrapFailed} />;
}
