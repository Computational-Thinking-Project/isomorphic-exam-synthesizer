import LoginView from './LoginView.jsx';
import useLoginController from './useLoginController.js';

export default function LoginPage(props) {
  const login = useLoginController(props);
  return <LoginView {...login} />;
}
