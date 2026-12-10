'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, FolderOpen, Loader2, LogOut } from 'lucide-react';
import { browserSupabase } from '@/lib/supabase/client';
export function CreateWorkspace({ email }: { email: string }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create your workspace.');
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to create your workspace.');
      setBusy(false);
    }
  }
  return (
    <main className="onboarding-page">
      <div className="brand">
        <span className="brand-mark">
          w<span>·</span>
        </span>
        whitespace
      </div>
      <form className="onboarding-card" onSubmit={submit}>
        <span className="modal-icon">
          <FolderOpen size={25} />
        </span>
        <span className="eyebrow">LET’S GET STARTED</span>
        <h1>Create your first workspace.</h1>
        <p>Give your business data and discoveries a place of their own.</p>
        <label className="form-label">
          Workspace name
          <input
            autoFocus
            required
            maxLength={120}
            placeholder="e.g. Acme growth opportunities"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
        </label>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <button className="button primary full" disabled={busy || !name.trim()}>
          {busy ? <Loader2 size={17} className="spin" /> : null}
          {busy ? 'Creating your workspace…' : 'Create workspace'}
          {!busy && <ArrowRight size={17} />}
        </button>
      </form>
      <div className="onboarding-account">
        <span>{email}</span>
        <button
          className="text-button"
          onClick={async () => {
            await browserSupabase().auth.signOut();
            router.refresh();
          }}
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </main>
  );
}
