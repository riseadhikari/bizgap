import { Workspace } from '@/components/workspace';
import LoginForm from '@/components/login-form';
import { CreateWorkspace } from '@/components/create-workspace';
import { supabaseConfigured } from '@/lib/supabase/config';
import { serverSupabase } from '@/lib/supabase/server';
import type { Analysis, Project } from '@/lib/types';
export const dynamic = 'force-dynamic';
export default async function Page() {
  if (!supabaseConfigured()) return <LoginForm />;
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <LoginForm />;
  const { data: projects, error } = await supabase
    .from('projects')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error('Unable to load your workspaces. Please refresh and try again.');
  const email = user.email || '';
  if (!projects.length) return <CreateWorkspace email={email} />;
  const { data: latest, error: analysisError } = await supabase
    .from('analyses')
    .select('result')
    .eq('project_id', projects[0].id)
    .eq('status', 'complete')
    .order('created_at', { ascending: false })
    .limit(1);
  if (analysisError) throw new Error('Unable to load your analyses. Please refresh and try again.');
  return (
    <Workspace
      email={email}
      initialProjects={projects as Project[]}
      initialAnalysis={(latest[0]?.result as Analysis) || null}
    />
  );
}
