import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';
import FormField from '../components/FormField';
import { authButtonClass, authLinkClass, authTitleClass } from '../components/AuthForm';
import { forgotPasswordSchema } from '../schemas/authSchemas';
import { forgotPasswordRequest, getErrorMessage } from '../services/authApi';

/**
 * ForgotPasswordPage /forgot-password (issue #30, ТЗ «Forgot your password?»).
 * Asks for the email and sends a reset link. The backend answers the same way
 * whether or not the email is registered, so the success screen is worded neutrally.
 */
function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
    mode: 'onTouched',
  });

  async function onSubmit({ email }) {
    try {
      await forgotPasswordRequest({ email });
      setSentTo(email);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <AuthLayout>
      <div className="w-full">
        <h1 className={authTitleClass}>Forgot password</h1>

        {sentTo ? (
          <div role="status" className="flex flex-col gap-4 font-roboto text-base leading-5 text-text">
            <p>
              If an account for <span className="break-all font-medium">{sentTo}</span> exists, we&apos;ve
              sent a link to set a new password. It&apos;s valid for 1 hour.
            </p>
            <p className="text-sm leading-[18px]">
              No email? Check the spam folder, or try again in a minute.
            </p>
            <button type="button" onClick={() => setSentTo(null)} className={`${authLinkClass} self-start`}>
              Send again
            </button>
          </div>
        ) : (
          <>
            <p className="mb-4 font-roboto text-base leading-5 text-text">
              Enter the email you signed up with and we&apos;ll send you a link to set a new password.
            </p>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
              <FormField
                id="forgot-email"
                label="Enter your email"
                type="email"
                placeholder="E-mail"
                autoComplete="email"
                error={errors.email}
                registration={register('email')}
              />
              <button type="submit" disabled={isSubmitting} className={authButtonClass}>
                {isSubmitting ? 'Please wait…' : 'Send link'}
              </button>
            </form>
          </>
        )}

        <Link to="/signin" className={`${authLinkClass} mt-4 inline-block`}>
          Back to Sign in
        </Link>
      </div>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
