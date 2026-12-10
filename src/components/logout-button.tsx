'use client';
import { useId, useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { browserSupabase } from '@/lib/supabase/client';

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const errorId = useId();
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await browserSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
      // A full navigation also clears private workspace state and cached client routes.
      window.location.replace('/login');
    } catch {
      setError('Could not log out. Please try again.');
      setBusy(false);
    }
  }
  return (
    <div className="logout-control">
      <button
        type="button"
        className="logout-button"
        onClick={() => void logout()}
        disabled={busy}
        aria-describedby={error ? errorId : undefined}
      >
        {busy ? <Loader2 size={15} className="spin" /> : <LogOut size={15} />}
        {busy ? 'Logging out…' : 'Log out'}
      </button>
      {error && (
        <span id={errorId} className="logout-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
