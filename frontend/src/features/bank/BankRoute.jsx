import { useAuthStore } from '../auth/authStore.js';
import WorkspaceHeader from '../dashboard/WorkspaceHeader.jsx';
import BankPage from './BankPage.jsx';

export default function BankRoute({ client, gradingEnabled, exportEnabled }) {
  const accountId = useAuthStore((state) => state.user?.id ?? '');
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return <div className="paper-ui min-h-screen bg-canvas">
    <WorkspaceHeader bankEnabled gradingEnabled={gradingEnabled} />
    <BankPage key={`${accountId}:${accountVersion}`} accountScope={accountId} client={client}
      gradingEnabled={gradingEnabled} exportEnabled={exportEnabled} />
  </div>;
}
