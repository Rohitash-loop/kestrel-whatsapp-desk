import { FormEvent, useState } from 'react';
import { supabase } from '../lib/supabase';

const authRedirectUrl = import.meta.env.VITE_APP_URL || window.location.origin;

type AuthMode = 'sign_in' | 'sign_up' | 'reset_password' | 'update_password';

interface AuthScreenProps {
  initialMode?: AuthMode;
}

export function AuthScreen({ initialMode = 'sign_in' }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setErrorMessage('Supabase is not configured. Check the VITE_SUPABASE environment variables.');
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      if (mode === 'sign_in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'sign_up') {
        if (fullName.trim().length < 2) {
          throw new Error('Enter your full name.');
        }
        const phoneDigits = phone.trim().replace(/\D/g, '');
        if (!/^\+?[0-9\s().-]+$/.test(phone.trim()) || phoneDigits.length < 7 || phoneDigits.length > 15) {
          throw new Error('Enter a valid phone number, including country code if applicable.');
        }
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: authRedirectUrl,
            data: {
              full_name: fullName.trim(),
              display_name: fullName.trim(),
              phone: phone.trim(),
            },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setSuccessMessage('Account created. Check your email to confirm your address, then sign in to set up your business workspace.');
        }
      } else if (mode === 'reset_password') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: authRedirectUrl,
        });
        if (error) throw error;
        setSuccessMessage('If an account exists for that address, a password reset link is on its way.');
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setSuccessMessage('Your password has been updated.');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const heading =
    mode === 'sign_in'
      ? 'Welcome back'
      : mode === 'sign_up'
        ? 'Create your account'
        : mode === 'update_password'
          ? 'Choose a new password'
          : 'Reset your password';

  return (
    <main className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-5">
      <section className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-7 sm:p-9">
        <p className="text-sm font-bold tracking-tight text-emerald-800">Kestrel Desk</p>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">{heading}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {mode === 'sign_up'
            ? 'Create your account with your personal contact details. Business setup comes next.'
            : 'Sign in with your email to open the WhatsApp workspace.'}
        </p>

        <form onSubmit={submit} className="mt-7 space-y-4">
          {mode === 'sign_up' && (
            <>
              <div>
                <label htmlFor="auth-full-name" className="mb-1.5 block text-sm font-medium text-slate-700">Full name <span className="text-red-600">*</span></label>
                <input id="auth-full-name" type="text" autoComplete="name" required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700" />
              </div>
              <div>
                <label htmlFor="auth-phone" className="mb-1.5 block text-sm font-medium text-slate-700">Phone number <span className="text-red-600">*</span></label>
                <input id="auth-phone" type="tel" autoComplete="tel" required maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700" />
              </div>
            </>
          )}
          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {mode !== 'reset_password' && (
            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          )}

          {mode === 'sign_up' && (
            <div>
              <label htmlFor="auth-confirm-password" className="mb-1.5 block text-sm font-medium text-slate-700">Confirm password <span className="text-red-600">*</span></label>
              <input id="auth-confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700" />
            </div>
          )}

          {errorMessage && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
              {errorMessage}
            </p>
          )}
          {successMessage && (
            <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
              {successMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {busy
              ? 'Please wait...'
              : mode === 'sign_in'
                ? 'Sign in'
                : mode === 'sign_up'
                  ? 'Create account'
                  : mode === 'update_password'
                    ? 'Update password'
                    : 'Send reset link'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          {mode === 'sign_in' ? (
            <>
              <button type="button" onClick={() => changeMode('sign_up')} className="text-emerald-800 hover:underline">
                Create account
              </button>
              <button type="button" onClick={() => changeMode('reset_password')} className="text-slate-600 hover:underline">
                Forgot password?
              </button>
            </>
          ) : mode !== 'update_password' ? (
            <button type="button" onClick={() => changeMode('sign_in')} className="text-emerald-800 hover:underline">
              Back to sign in
            </button>
          ) : null}
        </div>
      </section>
    </main>
  );
}
