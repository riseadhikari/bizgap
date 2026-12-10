import { redirect } from 'next/navigation';
import LoginForm from '@/components/login-form';
import { serverSupabase } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/supabase/config';
export default async function LoginPage() {
  if (supabaseConfigured()) {
    const supabase = await serverSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect('/');
  }
  return <LoginForm />;
}
