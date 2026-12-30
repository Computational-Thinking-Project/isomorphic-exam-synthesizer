import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import S00Hero from './S00Hero.jsx';

export default function LandingRoute({ bootstrapFailed = false, children }) {
  const status = useAuthStore((state) => state.status);

  if (!children && status === 'profile_pending') {
    return <Navigate to="/login" replace state={{ returnToLanding: true }} />;
  }

  // A failed bootstrap still allows public content; only the existing Auth
  // bootstrap may unlock protected data or release Login's pending state.
  return <S00Hero restoring={!children && status === 'checking' && !bootstrapFailed}>{children}</S00Hero>;
}
