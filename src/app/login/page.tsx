'use client';
import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ArrowUpRight, Loader2, Network, ShieldCheck } from 'lucide-react';
import { browserSupabase } from '@/lib/supabase/client';
import { supabaseConfigured } from '@/lib/supabase/config';
function LoginForm() {
  const router = useRouter(),
    params = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(params.get('error') || '');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const supabase = browserSupabase();
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw error;
        setMessage('Check your email for your sign-in link.');
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw error;
        if (data.session) {
          router.push('/');
          router.refresh();
        } else setMessage('Check your email to confirm your account, then sign in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push('/');
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-story">
        <Link href="/" className="brand">
          <span className="brand-mark">
            w<span>·</span>
          </span>
          whitespace<span className="brand-dot">®</span>
        </Link>
        <div>
          <span className="eyebrow light">THE OPPORTUNITY IS IN BETWEEN</span>
          <h1>
            See the connections.
            <br />
            <em>Find the possibility.</em>
          </h1>
          <p>
            Your customers, capabilities, and ideas hold more potential than a spreadsheet can show.
          </p>
          <div className="login-network">
            <Network size={130} strokeWidth={0.6} />
            <span>One graph. A new perspective.</span>
          </div>
        </div>
        <small>Built on Supabase. Designed for discovery.</small>
      </div>
      <div className="login-form-panel">
        <Link className="back-link" href="/">
          Explore the demo <ArrowUpRight size={15} />
        </Link>
        <form onSubmit={submit}>
          <span className="eyebrow">YOUR NEXT CHAPTER</span>
          <h2>
            {mode === 'signup'
              ? 'Make room for opportunity.'
              : mode === 'magic'
                ? 'A link to your workspace.'
                : 'Welcome back.'}
          </h2>
          <p>
            {mode === 'signup'
              ? 'Create your account and connect the dots.'
              : 'Sign in to discover what your data is missing.'}
          </p>
          <label>
            Email address
            <input
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {mode !== 'magic' && (
            <label>
              Password
              <input
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
          )}
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="alert success" role="status">
              {message}
            </div>
          )}
          {!supabaseConfigured() && (
            <div className="alert">
              Add the Supabase project URL and public key to enable authentication.
            </div>
          )}
          <button className="button primary full" disabled={busy || !supabaseConfigured()}>
            {busy ? <Loader2 size={17} className="spin" /> : null}
            {mode === 'signup'
              ? 'Create account'
              : mode === 'magic'
                ? 'Send sign-in link'
                : 'Sign in'}
            <ArrowRight size={16} />
          </button>
          <div className="auth-switch">
            {mode === 'signup' ? 'Already have an account?' : 'New to WhiteSpace?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signup' ? 'signin' : 'signup');
                setError('');
                setMessage('');
              }}
            >
              {mode === 'signup' ? 'Sign in' : 'Create an account'}
            </button>
          </div>
          <button
            type="button"
            className="text-button magic-link"
            onClick={() => {
              setMode(mode === 'magic' ? 'signin' : 'magic');
              setError('');
              setMessage('');
            }}
          >
            {mode === 'magic' ? 'Use a password instead' : 'Email me a sign-in link'}
          </button>
          <div className="auth-security">
            <ShieldCheck size={16} /> Your business data stays in your private workspace.
          </div>
        </form>
        <small>Turn what you know into what’s next.</small>
      </div>
    </main>
  );
}
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
