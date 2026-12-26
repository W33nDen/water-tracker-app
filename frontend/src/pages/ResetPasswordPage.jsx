import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';
import FormField from '../components/FormField';
import { authButtonClass, authLinkClass, authTitleClass } from '../components/AuthForm';
import useAuthStore from '../store/authStore';
import { resetPasswordSchema } from '../schemas/authSchemas';
import { resetPasswordRequest, getErrorMessage } from '../services/authApi';

const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

/**
 * ResetPasswordPage /reset-password?token=… (issue #30).
 * Opened from the email link. Sets a new password; the backend ends all
 * sessions, so the user is sent to Sign In afterwards.
 */
function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [linkInvalid, setLinkInvalid] = useState(!TOKEN_PATTERN.test(token));
  const logout = useAuthStore((s) => s.logout);

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    formState: { errors, isSubmitting, touchedFields },
  } = useForm({
    resolver: yupResolver(resetPasswordSchema),
    defaultValues: { password: '', repeatPassword: '' },
    mode: 'onTouched',
  });

  // Re-check "Repeat password" when the first password changes (same as AuthForm)
  const passwordValue = watch('password');
  useEffect(() => {
    if (touchedFields.repeatPassword) void trigger('repeatPassword');
  }, [passwordValue, trigger, touchedFields.repeatPassword]);

  async function onSubmit({ password }) {
    try {
      await resetPasswordRequest({ token, password });
      logout(); // the backend has ended every session, including this browser's
      toast.success('Password changed. Please sign in.');
      navigate('/signin', { replace: true });
    } catch (error) {
      if (error?.response?.status === 400) setLinkInvalid(true);
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <AuthLayout>
      <div className="w-full">
        <h1 className={authTitleClass}>New password</h1>

        {linkInvalid ? (
          <div role="alert" className="flex flex-col gap-4 font-roboto text-base leading-5 text-text">
            <p>This reset link is invalid or has expired.</p>
            <Link to="/forgot-password" className={`${authLinkClass} self-start`}>
              Request a new link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
            <FormField
              id="reset-password"
              label="Enter a new password"
              type="password"
              placeholder="Password"
              autoComplete="new-password"
              error={errors.password}
              registration={register('password')}
            />
            <FormField
              id="reset-repeat-password"
              label="Repeat password"
              type="password"
              placeholder="Repeat password"
              autoComplete="new-password"
              error={errors.repeatPassword}
              registration={register('repeatPassword')}
            />
            <button type="submit" disabled={isSubmitting} className={authButtonClass}>
              {isSubmitting ? 'Please wait…' : 'Save password'}
            </button>
          </form>
        )}

        <Link to="/signin" className={`${authLinkClass} mt-4 inline-block`}>
          Back to Sign in
        </Link>
      </div>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
