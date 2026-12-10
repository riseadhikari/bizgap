import { Workspace } from '@/components/workspace';
import { supabaseConfigured } from '@/lib/supabase/config';
import { serverSupabase } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
export default async function Page() {
  let email: string | null = null;
  if (supabaseConfigured()) {
    const supabase = await serverSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    email = user?.email || null;
  }
  return <Workspace email={email} configured={supabaseConfigured()} />;
}
