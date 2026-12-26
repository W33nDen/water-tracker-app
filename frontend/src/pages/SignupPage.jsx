import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';
import AuthForm from '../components/AuthForm';
import useAuthStore from '../store/authStore';
import { signupRequest, getErrorMessage } from '../services/authApi';

function SignupPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

  async function handleSignup({ email, password }) {
    try {
      const { token, user } = await signupRequest({ email, password });
      // MVP2 (issue #30): the new user is signed in right away and goes to HomePage.
      setAuth(user, token);
      navigate('/home', { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <AuthLayout>
      <AuthForm mode="signup" onSubmit={handleSignup} />
    </AuthLayout>
  );
}

export default SignupPage;
