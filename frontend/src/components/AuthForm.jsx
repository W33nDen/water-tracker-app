import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { signinSchema, signupSchema } from '../schemas/authSchemas';
import Field from './FormField';

const CONFIG = {
  signin: {
    title: 'Sign In',
    schema: signinSchema,
    defaults: { email: '', password: '' },
    switchTo: { to: '/signup', label: 'Sign up' },
    forgotLink: true,
  },
  signup: {
    title: 'Sign Up',
    schema: signupSchema,
    defaults: { email: '', password: '', repeatPassword: '' },
    switchTo: { to: '/signin', label: 'Sign in' },
  },
};

/** Shared by AuthForm and the password reset pages (issue #30) */
export const authButtonClass =
  'mt-2 w-full rounded-[10px] bg-primary px-[30px] py-2.5 font-roboto text-lg font-medium leading-6 text-white shadow-btn transition-shadow hover:shadow-btn-hover active:shadow-none disabled:cursor-not-allowed disabled:opacity-60';
export const authTitleClass = 'mb-4 font-roboto text-[26px] font-medium leading-8 text-text';
export const authLinkClass = 'font-roboto text-base leading-5 text-primary transition-colors hover:text-accent';

/**
 * AuthForm — shared Sign In / Sign Up form (issue #6).
 *
 * @param {'signin'|'signup'} mode
 * @param {(values: object) => Promise<void>} onSubmit — may throw; the page handles toasts/redirects
 */
function AuthForm({ mode, onSubmit }) {
  const { title, schema, defaults, switchTo, forgotLink } = CONFIG[mode];
  const {
    register,
    handleSubmit,
    watch,
    trigger,
    formState: { errors, isSubmitting, touchedFields },
  } = useForm({
    resolver: yupResolver(schema),
    defaultValues: defaults,
    mode: 'onTouched', // validate on blur, then live while correcting
  });

  const passwordValue = watch('password');
  useEffect(() => {
    if (mode === 'signup' && touchedFields.repeatPassword) {
      void trigger('repeatPassword');
    }
  }, [mode, passwordValue, trigger, touchedFields.repeatPassword]);

  return (
    <div className="w-full">
      <h1 className={authTitleClass}>{title}</h1>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <Field
          id={`${mode}-email`}
          label="Enter your email"
          type="email"
          placeholder="E-mail"
          autoComplete="email"
          error={errors.email}
          registration={register('email')}
        />
        <Field
          id={`${mode}-password`}
          label="Enter your password"
          type="password"
          placeholder="Password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          error={errors.password}
          registration={register('password')}
        />
        {mode === 'signup' && (
          <Field
            id="signup-repeat-password"
            label="Repeat password"
            type="password"
            placeholder="Repeat password"
            autoComplete="new-password"
            error={errors.repeatPassword}
            registration={register('repeatPassword')}
          />
        )}

        <button type="submit" disabled={isSubmitting} className={authButtonClass}>
          {isSubmitting ? 'Please wait…' : title}
        </button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link to={switchTo.to} className={authLinkClass}>
          {switchTo.label}
        </Link>
        {/* ТЗ: SigninPage has a "Forgot your password?" link (issue #30) */}
        {forgotLink && (
          <Link to="/forgot-password" className={authLinkClass}>
            Forgot your password?
          </Link>
        )}
      </div>
    </div>
  );
}

export default AuthForm;
