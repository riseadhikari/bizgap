'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CirclePlus,
  FileText,
  FolderOpen,
  GitBranch,
  Eye,
  EyeOff,
  KeyRound,
  Layers3,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_OPENAI_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  parseAIConfig,
  type SavedAIConnection,
} from '@/lib/ai-config';
import { browserSupabase } from '@/lib/supabase/client';
import type { Analysis, Gap, ProgressEvent, Project, SourceDocument } from '@/lib/types';
import { LogoutButton } from './logout-button';
import { KnowledgeGraphView, TYPE_COLORS } from './knowledge-graph';

type Tab = 'overview' | 'graph' | 'opportunities' | 'sources';
const NAV = [
  { id: 'overview' as Tab, label: 'Overview', icon: LayoutDashboard },
  { id: 'graph' as Tab, label: 'Knowledge graph', icon: Network },
  { id: 'opportunities' as Tab, label: 'Opportunities', icon: Lightbulb },
  { id: 'sources' as Tab, label: 'Data sources', icon: Layers3 },
];
function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function reportMarkdown(a: Analysis) {
  return (
    `# ${a.title}\n\nModel: ${a.model}\nCreated: ${a.createdAt}\n\n${a.executiveSummary}\n\n` +
    a.gaps
      .map(
        (g, i) =>
          `## ${i + 1}. ${g.title}\n\n${g.priority.toUpperCase()} priority · ${g.confidence}/100 evidence strength\n\n${g.summary}\n\n${g.reasoning}\n\n**Potential impact:** ${g.impact}\n\n**Evidence**\n${g.evidence.map((e) => `> ${e.quote}\n> — ${e.documentName}`).join('\n\n')}\n\n**Next steps**\n${g.nextSteps.map((s, j) => `${j + 1}. ${s}`).join('\n')}\n\n**Validate:** ${g.validationQuestion}\n`,
      )
      .join('\n') +
    '\nMissing graph links are hypotheses, not proof of missing business relationships. Evidence strength is an AI assessment, not a statistical probability.\n'
  );
}
export function Workspace({
  email,
  initialProjects,
  initialAnalysis,
}: {
  email: string;
  initialProjects: Project[];
  initialAnalysis: Analysis | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview'),
    [activeAnalysis, setAnalysis] = useState<Analysis | null>(initialAnalysis),
    [projects, setProjects] = useState<Project[]>(initialProjects),
    [projectId, setProjectId] = useState(initialProjects[0]?.id || ''),
    [history, setHistory] = useState<
      { id: string; title: string; created_at: string; status: string; error: string | null }[]
    >([]);
  const [highlightedGap, setHighlightedGap] = useState<Gap | undefined>();
  const [selectedGap, setSelectedGap] = useState<Gap | undefined>(),
    [showUpload, setShowUpload] = useState(false),
    [showAISettings, setShowAISettings] = useState(false),
    [showHelp, setShowHelp] = useState(false),
    [showProject, setShowProject] = useState(false),
    [projectName, setProjectName] = useState(''),
    [projectBusy, setProjectBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState<ProgressEvent | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [search, setSearch] = useState(''),
    [category, setCategory] = useState('All opportunities'),
    [dragging, setDragging] = useState(false),
    [live, setLive] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [customProvider, setCustomProvider] = useState(false);
  const [baseURL, setBaseURL] = useState('');
  const [modelName, setModelName] = useState(DEFAULT_OPENAI_MODEL);
  const [showKey, setShowKey] = useState(false);
  const [savedConnection, setSavedConnection] = useState<SavedAIConnection>({ hasKey: false });
  const [connectionLoading, setConnectionLoading] = useState(true);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const effectiveBaseURL = customProvider
    ? baseURL.trim().replace(/\/+$/, '')
    : DEFAULT_OPENAI_BASE_URL;
  const canUseSavedKey = savedConnection.hasKey && savedConnection.baseURL === effectiveBaseURL;
  const providerReady = Boolean(
    !connectionLoading &&
    (apiKey.trim() || canUseSavedKey) &&
    (!customProvider || (baseURL.trim() && modelName.trim())),
  );
  useEffect(() => {
    let active = true;
    void fetch('/api/ai-connection', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load your AI connection.');
        if (!active) return;
        setSavedConnection(data);
        if (data.hasKey) {
          setModelName(data.model);
          setCustomProvider(data.baseURL !== DEFAULT_OPENAI_BASE_URL);
          setBaseURL(data.baseURL === DEFAULT_OPENAI_BASE_URL ? '' : data.baseURL);
        }
      })
      .catch((error) => {
        if (active)
          setError(error instanceof Error ? error.message : 'Unable to load your AI connection.');
      })
      .finally(() => {
        if (active) setConnectionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function saveAIConnection() {
    setConnectionBusy(true);
    setError('');
    try {
      const config = parseAIConfig({
        apiKey: apiKey.trim() || (canUseSavedKey ? 'saved-key' : ''),
        baseURL: customProvider ? baseURL : '',
        model: modelName,
      });
      const response = await fetch('/api/ai-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          baseURL: config.baseURL,
          model: config.model,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save your AI connection.');
      setSavedConnection(data);
      setApiKey('');
      setShowKey(false);
      setModelName(data.model);
      setCustomProvider(data.baseURL !== DEFAULT_OPENAI_BASE_URL);
      setBaseURL(data.baseURL === DEFAULT_OPENAI_BASE_URL ? '' : data.baseURL);
      return data as SavedAIConnection;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save your AI connection.');
      throw error;
    } finally {
      setConnectionBusy(false);
    }
  }
  async function deleteAIConnection() {
    setConnectionBusy(true);
    setError('');
    try {
      const response = await fetch('/api/ai-connection', { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to remove your saved key.');
      setSavedConnection({ hasKey: false });
      setApiKey('');
      setShowKey(false);
      setNotice('Saved AI connection and encrypted key removed.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to remove your saved key.');
    } finally {
      setConnectionBusy(false);
    }
  }
  const fileInput = useRef<HTMLInputElement>(null);
  const dialogOpen = Boolean(
    selectedGap || showUpload || showAISettings || showHelp || showProject,
  );
  useEffect(() => {
    if (!dialogOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = () =>
      [
        ...(dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select, [tabindex="0"]',
        ) || []),
      ].filter((el) => el.offsetParent !== null);
    if (!dialog?.contains(document.activeElement)) focusable()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setSelectedGap(undefined);
        setShowUpload(false);
        setShowAISettings(false);
        setShowHelp(false);
        setShowProject(false);
      }
      if (event.key === 'Tab') {
        const items = focusable(),
          first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener('keydown', keyboard);
      previous?.focus();
    };
  }, [dialogOpen, busy]);
  const loadHistory = useCallback(async () => {
    if (!email || !projectId) return;
    const supabase = browserSupabase();
    const { data, error } = await supabase
      .from('analyses')
      .select('id,title,created_at,status,error')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) {
      setError(error.message);
      return;
    }
    setHistory(data || []);
  }, [email, projectId]);
  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);
  useEffect(() => {
    if (!email || !projectId) return;
    let active = true;
    void browserSupabase()
      .from('analyses')
      .select('result')
      .eq('project_id', projectId)
      .eq('status', 'complete')
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (active) {
          setAnalysis((data?.[0]?.result as Analysis) || null);
          setHighlightedGap(undefined);
        }
      });
    return () => {
      active = false;
    };
  }, [email, projectId]);
  useEffect(() => {
    if (!email || !projectId) return;
    const supabase = browserSupabase();
    const channel = supabase
      .channel(`workspace:${projectId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'analyses', filter: `project_id=eq.${projectId}` },
        () => {
          void loadHistory();
        },
      )
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [email, projectId, loadHistory]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setProjectBusy(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setProjects((p) => [data, ...p]);
      setAnalysis(null);
      setSelectedGap(undefined);
      setHighlightedGap(undefined);
      setHistory([]);
      setFiles([]);
      setProjectId(data.id);
      setShowProject(false);
      setProjectName('');
      setNotice('Workspace created. Add your business data to get started.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create workspace.');
    } finally {
      setProjectBusy(false);
    }
  }
  function requestUpload() {
    setError('');
    if (!email) {
      router.push('/login');
      return;
    }
    if (!projectId) {
      setShowProject(true);
      return;
    }
    setShowUpload(true);
  }
  function addFiles(incoming: FileList | File[] | null) {
    if (!incoming) return;
    setError('');
    const list = Array.from(incoming);
    if (files.length + list.length > 6) {
      setError('Choose up to 6 files per analysis.');
      return;
    }
    if (list.some((f) => f.size > 5 * 1024 * 1024)) {
      setError('Each file must be under 5 MB.');
      return;
    }
    setFiles((old) => [...old, ...list]);
  }
  async function analyze() {
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    setProgress({ stage: 'uploading', message: 'Preparing your business data', progress: 2 });
    try {
      if (
        apiKey.trim() ||
        !canUseSavedKey ||
        !savedConnection.hasKey ||
        modelName.trim() !== savedConnection.model
      )
        await saveAIConnection();
      const form = new FormData();
      form.set('projectId', projectId);
      files.forEach((f) => form.append('files', f));
      const res = await fetch('/api/analyze', { method: 'POST', body: form });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Unable to start analysis.');
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming is unavailable.');
      const decoder = new TextDecoder();
      let buffer = '',
        complete = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let pos;
        while ((pos = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, pos);
          buffer = buffer.slice(pos + 1);
          if (!line.trim()) continue;
          const event: ProgressEvent = JSON.parse(line);
          if (event.stage === 'heartbeat') continue;
          setProgress(event);
          if (event.error) throw new Error(event.error);
          if (event.analysis) {
            complete = true;
            setAnalysis(event.analysis);
            setHighlightedGap(undefined);
            setSelectedGap(undefined);
            setShowUpload(false);
            setFiles([]);
            setTab('overview');
            setNotice(`Analysis complete. ${event.analysis.gaps.length} opportunities to explore.`);
          }
        }
      }
      if (!complete)
        throw new Error(
          'The connection ended before the report arrived. Check Recent analyses in a moment; the server may still be processing.',
        );
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analysis failed.');
      await loadHistory();
    } finally {
      setBusy(false);
    }
  }
  async function openAnalysis(id: string) {
    setError('');
    const supabase = browserSupabase();
    const { data, error } = await supabase
      .from('analyses')
      .select('result,status,error')
      .eq('id', id)
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    if (data.result) {
      setAnalysis(data.result as Analysis);
      setHighlightedGap(undefined);
      setSelectedGap(undefined);
      setTab('overview');
    } else setNotice(data.error || `This analysis is ${data.status}. Refresh after it completes.`);
  }
  async function downloadSource(source: SourceDocument) {
    if (!source.storagePath) {
      download(source.name, source.text);
      return;
    }
    const { data, error } = await browserSupabase()
      .storage.from('business-data')
      .download(source.storagePath);
    if (error) {
      setError(error.message);
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = source.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const activeProject = projects.find((p) => p.id === projectId);
  const analysis: Analysis = activeAnalysis || {
    id: '',
    projectId,
    title: '',
    createdAt: '',
    graph: { nodes: [], edges: [] },
    triangles: [],
    gaps: [],
    executiveSummary: '',
    sources: [],
    model: '',
  };
  const filteredGaps = analysis.gaps.filter(
    (g) =>
      (category === 'All opportunities' || g.category === category) &&
      `${g.title} ${g.summary}`.toLowerCase().includes(search.toLowerCase()),
  );
  const navTo = (next: Tab) => {
    setTab(next);
    setSearch('');
    setSelectedGap(undefined);
    setHighlightedGap(undefined);
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">
            w<span>·</span>
          </span>
          whitespace<span className="brand-dot">®</span>
        </Link>
        <div className="workspace-select">
          <span className="workspace-avatar">
            {activeProject ? activeProject.name.slice(0, 1).toUpperCase() : 'W'}
          </span>
          <div>
            <strong>{activeProject?.name || 'Your workspace'}</strong>
            <span>Business workspace</span>
          </div>
          {projects.length > 0 ? (
            <select
              aria-label="Select workspace"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setAnalysis(null);
                setSelectedGap(undefined);
                setHighlightedGap(undefined);
                setHistory([]);
                setFiles([]);
              }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <ChevronDown size={15} />
          )}
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav>
          {NAV.map((n) => (
            <button
              className={`nav-item ${tab === n.id ? 'active' : ''}`}
              key={n.id}
              onClick={() => navTo(n.id)}
            >
              <n.icon size={18} />
              {n.label}
              {n.id === 'opportunities' && (
                <span className="nav-count">
                  {analysis.gaps.length.toString().padStart(2, '0')}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <section className="sidebar-ai-card" aria-labelledby="sidebar-ai-title">
            <div className="sidebar-ai-heading">
              <KeyRound size={16} />
              <h2 id="sidebar-ai-title">AI connection</h2>
            </div>
            <span className={`sidebar-ai-status ${savedConnection.hasKey ? 'connected' : ''}`}>
              <span />
              {connectionLoading
                ? 'Loading…'
                : savedConnection.hasKey
                  ? apiKey.trim() ||
                    modelName !== savedConnection.model ||
                    effectiveBaseURL !== savedConnection.baseURL
                    ? 'Unsaved changes'
                    : 'Connected'
                  : 'Add your API key to get started'}
            </span>
            <label htmlFor="sidebar-ai-key">API key</label>
            <div className="sidebar-ai-key">
              <input
                id="sidebar-ai-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={canUseSavedKey ? 'Saved key ••••••••' : 'sk-…'}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                maxLength={4096}
                disabled={busy || connectionBusy || connectionLoading}
              />
              <button
                type="button"
                aria-label={showKey ? 'Hide sidebar API key' : 'Show sidebar API key'}
                onClick={() => setShowKey((value) => !value)}
                disabled={busy || connectionBusy || connectionLoading}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <label htmlFor="sidebar-ai-base">
              Base URL <span>Optional</span>
            </label>
            <input
              id="sidebar-ai-base"
              type="url"
              value={customProvider ? baseURL : DEFAULT_OPENAI_BASE_URL}
              onChange={(event) => {
                const value = event.target.value;
                const custom = value.trim().replace(/\/+$/, '') !== DEFAULT_OPENAI_BASE_URL;
                if (custom && !customProvider) setModelName('');
                setBaseURL(value);
                setCustomProvider(custom);
                setError('');
              }}
              placeholder={DEFAULT_OPENAI_BASE_URL}
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              disabled={busy || connectionBusy || connectionLoading}
            />
            <label htmlFor="sidebar-ai-model">Model</label>
            <input
              id="sidebar-ai-model"
              type="text"
              value={modelName}
              onChange={(event) => setModelName(event.target.value)}
              placeholder={customProvider ? 'Provider model ID' : DEFAULT_OPENAI_MODEL}
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              disabled={busy || connectionBusy || connectionLoading}
            />
            <button
              className="sidebar-ai-save"
              disabled={busy || connectionBusy || !providerReady}
              onClick={() =>
                void saveAIConnection()
                  .then(() => setNotice('AI connection saved securely.'))
                  .catch(() => {})
              }
            >
              {connectionBusy ? <Loader2 size={14} className="spin" /> : <ShieldCheck size={14} />}{' '}
              Save AI settings
            </button>
            <div className="sidebar-ai-footer">
              <span>
                <ShieldCheck size={11} /> Encrypted in Vault
              </span>
              {savedConnection.hasKey ? (
                <button
                  disabled={busy || connectionBusy}
                  onClick={() => void deleteAIConnection()}
                  aria-label="Remove AI connection"
                >
                  Remove
                </button>
              ) : (
                <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                  Get a key <ArrowUpRight size={11} />
                </a>
              )}
            </div>
          </section>
          <div className="sidebar-section">
            <div className="sidebar-label row-between">
              RECENT ANALYSES
              <button className="icon-button" aria-label="New analysis" onClick={requestUpload}>
                <Plus size={15} />
              </button>
            </div>
            {history.length ? (
              history.slice(0, 5).map((h) => (
                <button
                  className={`history-item ${analysis.id === h.id ? 'selected' : ''}`}
                  key={h.id}
                  onClick={() => void openAnalysis(h.id)}
                >
                  <span className={`history-dot ${h.status === 'failed' ? 'failed' : ''}`} />
                  <span>{h.title}</span>
                  {h.status !== 'complete' && h.status !== 'failed' && (
                    <Loader2 size={12} className="spin" />
                  )}
                </button>
              ))
            ) : (
              <p className="history-item">No analyses yet</p>
            )}
            {email && (
              <button className="new-workspace" onClick={() => setShowProject(true)}>
                <CirclePlus size={14} /> New workspace
              </button>
            )}
          </div>
          <button className="help-link" onClick={() => setShowHelp(true)}>
            <CircleHelp size={16} /> How WhiteSpace works <ArrowUpRight size={13} />
          </button>
          <div className="sidebar-user">
            <span className="user-avatar">{email ? email.slice(0, 1).toUpperCase() : 'G'}</span>
            <div>
              <strong>{email.split('@')[0]}</strong>
              <span>Personal account</span>
            </div>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <strong>{NAV.find((n) => n.id === tab)?.label}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className="mobile-ai-setup"
              onClick={() => {
                setError('');
                setShowAISettings(true);
              }}
            >
              <KeyRound size={15} /> AI setup
            </button>
            <LogoutButton />
            <span className="powered">
              <span className="supabase-bolt">ϟ</span> Powered by Supabase
            </span>
            {email ? (
              <span className="private-badge">
                <ShieldCheck size={13} /> Private workspace
              </span>
            ) : (
              <Link href="/login" className="top-signin">
                Sign in <ArrowUpRight size={13} />
              </Link>
            )}
          </div>
        </header>
        <main className="main-content animate-in">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="tiny-square" /> BUSINESS INTELLIGENCE, RECONNECTED
              </div>
              <h1>
                {tab === 'overview'
                  ? 'A little space. A lot of possibility.'
                  : tab === 'graph'
                    ? 'The bigger picture. Connected.'
                    : tab === 'opportunities'
                      ? 'Your next move is in the gaps.'
                      : 'Good discoveries start here.'}
              </h1>
              <p>
                {tab === 'overview'
                  ? 'Discover the opportunities hiding between what your business already knows.'
                  : tab === 'graph'
                    ? 'Explore the relationships between your customers, products, and capabilities.'
                    : tab === 'opportunities'
                      ? 'Evidence-backed leads to investigate, prioritize, and turn into action.'
                      : 'Bring your customer insights, product knowledge, and business context together.'}
              </p>
            </div>
            <button className="button primary" onClick={requestUpload}>
              <Plus size={16} /> Add data
            </button>
          </div>
          {error && !showUpload && !showAISettings && !showProject && (
            <div className="alert error dismissible" role="alert">
              {error}
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => setError('')}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {activeAnalysis && (
            <div className="analysis-banner">
              <CheckCheck size={15} />
              <strong>{analysis.title}</strong>
              <span>
                {new Date(analysis.createdAt).toLocaleString('en-CA', {
                  timeZone: 'America/Toronto',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}
          {!activeAnalysis && tab !== 'sources' && (
            <section className="workspace-empty">
              <span className="modal-icon">
                <Upload size={25} />
              </span>
              <span className="eyebrow">YOUR WORKSPACE IS READY</span>
              <h2>Add your first business data.</h2>
              <p>
                Upload customer notes, product information, or partner data to build your knowledge
                graph and discover opportunities.
              </p>
              <button className="button primary" onClick={requestUpload}>
                <Upload size={16} /> Upload business data
              </button>
              <span className="muted">CSV, JSON, PDF, TXT, or Markdown</span>
            </section>
          )}
          {activeAnalysis && (tab === 'overview' || tab === 'graph') && (
            <>
              <div className="stats-grid grid grid-cols-2 gap-4 mb-6 xl:grid-cols-4">
                <Stat
                  label="CONNECTED ENTITIES"
                  value={analysis.graph.nodes.length}
                  icon={<Network size={18} />}
                  detail="Your business building blocks"
                  color="green"
                />
                <Stat
                  label="RELATIONSHIPS MAPPED"
                  value={analysis.graph.edges.length}
                  icon={<GitBranch size={18} />}
                  detail="Connections backed by your data"
                  color="purple"
                />
                <Stat
                  label="OPEN TRIANGLES"
                  value={analysis.triangles.length}
                  icon={<Target size={18} />}
                  detail="Missing links worth a closer look"
                  color="amber"
                />
                <Stat
                  label="OPPORTUNITIES FOUND"
                  value={analysis.gaps.length}
                  icon={<Sparkles size={18} />}
                  detail={`${analysis.gaps.filter((g) => g.priority === 'high').length} high-priority leads to explore`}
                  color="blue"
                />
              </div>
              <div className={`discovery-grid ${tab === 'graph' ? 'expanded' : ''}`}>
                <section className="panel graph-panel">
                  <div className="panel-header">
                    <div>
                      <span className="section-kicker">THE BIGGER PICTURE</span>
                      <h2>
                        Business knowledge graph <span className="small-badge">Your data</span>
                      </h2>
                    </div>
                    <button
                      className="icon-button"
                      aria-label="Learn about the graph"
                      onClick={() => setShowHelp(true)}
                    >
                      <CircleHelp size={16} />
                    </button>
                  </div>
                  <KnowledgeGraphView
                    key={analysis.id}
                    graph={analysis.graph}
                    gap={highlightedGap || selectedGap}
                  />
                  <div className="graph-footer">
                    <div className="graph-legend">
                      {Object.entries(TYPE_COLORS)
                        .filter(([type]) => analysis.graph.nodes.some((n) => n.type === type))
                        .map(([type, color]) => (
                          <span key={type}>
                            <i style={{ background: color }} />
                            {type}
                          </span>
                        ))}
                    </div>
                    <span className="graph-status">
                      <span className="live-dot" />
                      {live ? 'Synced with Supabase' : 'Saved graph'}
                    </span>
                  </div>
                </section>
                {tab === 'overview' && (
                  <aside className="insight-panel">
                    <div className="insight-icon">
                      <Sparkles size={20} />
                    </div>
                    <span className="section-kicker">A NEW WAY TO SEE</span>
                    <h2>
                      The opportunity
                      <br />
                      is in between.
                    </h2>
                    <p>
                      Your graph tells a story. The missing connections might tell an even more
                      interesting one.
                    </p>
                    <div className="triangle-illustration">
                      <svg viewBox="0 0 240 135" aria-hidden="true">
                        <path
                          d="M40 105L120 30L200 105"
                          fill="none"
                          stroke="#77736b"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M40 105H200"
                          stroke="#ded6c8"
                          strokeWidth="1.5"
                          strokeDasharray="5 5"
                        />
                        <circle
                          cx="40"
                          cy="105"
                          r="11"
                          fill="#f5f0e6"
                          stroke="#302e2a"
                          strokeWidth="4"
                        />
                        <circle
                          cx="120"
                          cy="30"
                          r="11"
                          fill="#a39a89"
                          stroke="#302e2a"
                          strokeWidth="4"
                        />
                        <circle
                          cx="200"
                          cy="105"
                          r="11"
                          fill="#c9bfae"
                          stroke="#302e2a"
                          strokeWidth="4"
                        />
                        <text x="120" y="102" textAnchor="middle" fill="#ded6c8" fontSize="18">
                          +
                        </text>
                      </svg>
                      <span>Two connections. One possibility.</span>
                    </div>
                    <div className="insight-bottom">
                      <span className="step-number">01 — 03</span>
                      <p>
                        We find open triangles, then check the evidence to surface useful business
                        hypotheses.
                      </p>
                      <button onClick={() => navTo('opportunities')}>
                        Explore your opportunities <ArrowRight size={15} />
                      </button>
                    </div>
                  </aside>
                )}
              </div>
            </>
          )}
          {activeAnalysis && (tab === 'overview' || tab === 'opportunities') && (
            <section className="opportunities-section">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">FROM INSIGHT TO YOUR NEXT MOVE</span>
                  <h2>
                    {tab === 'overview' ? 'A few gaps worth closing.' : 'Opportunities to explore.'}
                    <span className="count-badge">{analysis.gaps.length}</span>
                  </h2>
                </div>
                {tab === 'overview' ? (
                  <button className="text-button" onClick={() => navTo('opportunities')}>
                    View all opportunities <ArrowUpRight size={15} />
                  </button>
                ) : (
                  <button
                    className="button secondary"
                    onClick={() =>
                      download('whitespace-report.md', reportMarkdown(analysis), 'text/markdown')
                    }
                  >
                    <ArrowDownToLine size={15} /> Export report
                  </button>
                )}
              </div>
              {tab === 'opportunities' && (
                <>
                  <div className="summary-note">
                    <Sparkles size={17} />
                    <div>
                      <strong>Your opportunity brief</strong>
                      <p>{analysis.executiveSummary}</p>
                    </div>
                  </div>
                  <div className="opportunity-filters">
                    <label className="search-input">
                      <Search size={16} />
                      <input
                        aria-label="Search opportunities"
                        placeholder="Search opportunities…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Filter by category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      {['All opportunities', 'Revenue', 'Product', 'Partnership', 'Operations'].map(
                        (c) => (
                          <option key={c}>{c}</option>
                        ),
                      )}
                    </select>
                  </div>
                </>
              )}
              <div className="opportunity-grid">
                {(tab === 'overview' ? analysis.gaps.slice(0, 3) : filteredGaps).map((g, i) => (
                  <button
                    className={`opportunity-card ${selectedGap?.id === g.id ? 'selected' : ''}`}
                    key={g.id}
                    onClick={() => setSelectedGap(g)}
                  >
                    <div className="opportunity-top">
                      <span className="opportunity-number">{String(i + 1).padStart(2, '0')}</span>
                      <span className={`priority ${g.priority}`}>
                        <i />
                        {g.priority === 'high'
                          ? 'High priority'
                          : g.priority === 'medium'
                            ? 'Worth exploring'
                            : 'Early signal'}
                      </span>
                      <ArrowUpRight size={17} />
                    </div>
                    <span className="category-label">{g.category} opportunity</span>
                    <h3>{g.title}</h3>
                    <p>{g.summary}</p>
                    <div className="opportunity-bottom">
                      <span>
                        <FileText size={13} />
                        {new Set(g.evidence.map((e) => e.documentId)).size} sources
                      </span>
                      <span>
                        {g.confidence}
                        <small>/100 evidence</small>
                        <span className="confidence-bar">
                          <i style={{ width: `${g.confidence}%` }} />
                        </span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
              {!filteredGaps.length && (
                <div className="empty-state">
                  <Lightbulb size={30} />
                  <h3>
                    {analysis.gaps.length
                      ? 'No matching opportunities'
                      : 'No strong opportunities found yet'}
                  </h3>
                  <p>
                    {analysis.gaps.length
                      ? 'Try another search or category.'
                      : 'Add complementary customer needs, products, capabilities, or partner data to reveal new connections.'}
                  </p>
                </div>
              )}
            </section>
          )}
          {tab === 'sources' && (
            <>
              <div className="source-intro">
                <div className="source-intro-icon">
                  <FolderOpen size={30} />
                </div>
                <div>
                  <h2>Your business knowledge starts with a file.</h2>
                  <p>
                    Upload customer interviews, sales exports, product inventories, partner lists,
                    or strategy notes. We connect the evidence across them.
                  </p>
                  <div className="source-formats">
                    <span>CSV</span>
                    <span>JSON</span>
                    <span>PDF</span>
                    <span>TXT</span>
                    <span>MD</span>
                  </div>
                </div>
                <button className="button primary" onClick={requestUpload}>
                  <Upload size={16} /> Upload files
                </button>
              </div>
              <section className="panel source-table">
                <div className="panel-header">
                  <h2>
                    Source library <span className="count-badge">{analysis.sources.length}</span>
                  </h2>
                  <span className="muted">Private · Supabase Storage</span>
                </div>
                {analysis.sources.map((s) => (
                  <div className="source-row" key={s.id}>
                    <span className="file-icon">
                      <FileText size={20} />
                    </span>
                    <div>
                      <strong>{s.name}</strong>
                      <span>
                        {(s.size / 1024).toFixed(1)} KB · {s.text.length.toLocaleString()}{' '}
                        characters
                      </span>
                    </div>
                    <span className="source-status">
                      <Check size={13} /> Connected
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`Download ${s.name}`}
                      onClick={() => void downloadSource(s)}
                    >
                      <ArrowDownToLine size={17} />
                    </button>
                  </div>
                ))}
              </section>
              <div className="data-guidance">
                <ShieldCheck size={20} />
                <div>
                  <h3>A workspace for your business alone.</h3>
                  <p>
                    Files stay in a private Supabase bucket. Row-level security isolates each
                    account’s documents, graph, and reports. Your selected documents are sent to
                    your chosen AI provider to perform analysis.
                  </p>
                </div>
              </div>
            </>
          )}
          <footer className="page-footer">
            <span>
              <span className="brand-small">w·</span> A little perspective changes everything.
            </span>
            <span>
              Evidence-led hypotheses · Validate before acting
              <span className="footer-dot">·</span> WhiteSpace
            </span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setNotice('')}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {selectedGap && (
        <div className="drawer-backdrop" onClick={() => setSelectedGap(undefined)}>
          <aside
            className="gap-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={selectedGap.title}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-top">
              <span className="eyebrow">OPPORTUNITY BRIEF</span>
              <button
                className="icon-button"
                aria-label="Close opportunity"
                onClick={() => setSelectedGap(undefined)}
              >
                <X size={20} />
              </button>
            </div>
            <span className={`priority ${selectedGap.priority}`}>
              <i />
              {selectedGap.priority} priority
            </span>
            <h2>{selectedGap.title}</h2>
            <p className="drawer-summary">{selectedGap.summary}</p>
            <div className="drawer-meta">
              <span>{selectedGap.category}</span>
              <span>{selectedGap.confidence}/100 evidence strength</span>
            </div>
            <section>
              <h3>The connection worth making</h3>
              <div className="path-display">
                <span>{analysis.graph.nodes.find((n) => n.id === selectedGap.source)?.label}</span>
                <GitBranch size={16} />
                <span>
                  {selectedGap.bridges
                    .map((id) => analysis.graph.nodes.find((n) => n.id === id)?.label)
                    .join(', ')}
                </span>
                <GitBranch size={16} />
                <span>{analysis.graph.nodes.find((n) => n.id === selectedGap.target)?.label}</span>
              </div>
              <p>{selectedGap.reasoning}</p>
              <button
                className="text-button"
                onClick={() => {
                  setTab('graph');
                  setHighlightedGap(selectedGap);
                  setNotice('Opportunity path highlighted in the graph.');
                  setSelectedGap(undefined);
                }}
              >
                Explore path in graph <ArrowUpRight size={14} />
              </button>
            </section>
            <section>
              <h3>
                What your data says{' '}
                <span className="count-badge">{selectedGap.evidence.length}</span>
              </h3>
              {selectedGap.evidence.map((e, i) => (
                <blockquote key={i}>
                  <p>“{e.quote}”</p>
                  <cite>
                    <FileText size={12} />
                    {e.documentName}
                  </cite>
                </blockquote>
              ))}
            </section>
            <section>
              <h3>Potential impact</h3>
              <p>{selectedGap.impact}</p>
            </section>
            <section>
              <h3>Make the next move</h3>
              <ol className="next-steps">
                {selectedGap.nextSteps.map((s, i) => (
                  <li key={i}>
                    <span>{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </section>
            <div className="validation-box">
              <CircleHelp size={18} />
              <div>
                <strong>Validate before you act</strong>
                <p>{selectedGap.validationQuestion}</p>
              </div>
            </div>
            <p className="fine-print">
              A missing graph connection is a hypothesis, not proof of an unmet need. Evidence
              strength is an AI assessment, not a statistical probability.
            </p>
            <button
              className="button secondary full"
              onClick={() =>
                download(
                  'whitespace-opportunity.md',
                  reportMarkdown({ ...analysis, gaps: [selectedGap] }),
                  'text/markdown',
                )
              }
            >
              <ArrowDownToLine size={16} /> Export opportunity
            </button>
          </aside>
        </div>
      )}
      {(showUpload || showAISettings) && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy && !connectionBusy) {
              setShowUpload(false);
              setShowAISettings(false);
            }
          }}
        >
          <section
            className="modal upload-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-top">
              <span className="modal-icon">
                {showAISettings ? <KeyRound size={22} /> : <Upload size={22} />}
              </span>
              <button
                className="icon-button"
                aria-label={showAISettings ? 'Close AI settings' : 'Close upload'}
                disabled={busy || connectionBusy}
                onClick={() => {
                  setShowUpload(false);
                  setShowAISettings(false);
                }}
              >
                <X size={20} />
              </button>
            </div>
            <span className="eyebrow">
              {showAISettings ? 'YOUR AI CONNECTION' : 'CONNECT THE DOTS'}
            </span>
            <h2 id="upload-title">
              {showAISettings ? 'Connect your AI provider.' : 'What does your business know?'}
            </h2>
            <p>
              {showAISettings
                ? 'Add your API key, optional provider base URL, and model name. Your saved connection is used for all your analyses.'
                : 'Combine customer needs with what you offer. The most useful gaps often live between different sources.'}
            </p>
            <section className="ai-connection" aria-labelledby="ai-connection-title">
              <div className="ai-connection-heading">
                <KeyRound size={17} />
                <h3 id="ai-connection-title">Bring your own AI</h3>
                <span>
                  {connectionLoading
                    ? 'Loading…'
                    : savedConnection.hasKey
                      ? 'Saved securely'
                      : 'Required'}
                </span>
              </div>
              <p>Use your own API key to run analyses. Usage is billed by your provider.</p>
              <label className="form-label" htmlFor="provider-api-key">
                {customProvider ? 'Provider API key' : 'OpenAI API key'}
              </label>
              <div className="api-key-input">
                <input
                  id="provider-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    canUseSavedKey
                      ? 'Saved key •••••••• — enter a new key to replace'
                      : customProvider
                        ? 'Your provider API key'
                        : 'sk-…'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  disabled={busy || connectionBusy || connectionLoading}
                  maxLength={4096}
                />
                <button
                  className="icon-button"
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  aria-pressed={showKey}
                  onClick={() => setShowKey((value) => !value)}
                  disabled={busy || connectionBusy || connectionLoading}
                >
                  {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {!customProvider && (
                <a
                  className="text-button api-key-link"
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get an OpenAI API key <ArrowUpRight size={13} />
                </a>
              )}
              <label className="provider-toggle">
                <input
                  type="checkbox"
                  checked={customProvider}
                  disabled={busy || connectionBusy || connectionLoading}
                  onChange={(event) => {
                    setCustomProvider(event.target.checked);
                    setModelName(event.target.checked ? '' : DEFAULT_OPENAI_MODEL);
                    setBaseURL('');
                    setError('');
                  }}
                />
                Use an OpenAI-compatible provider
              </label>
              {customProvider && (
                <label className="form-label">
                  API base URL
                  <input
                    type="url"
                    placeholder="https://your-provider.com/v1"
                    value={baseURL}
                    onChange={(event) => setBaseURL(event.target.value)}
                    disabled={busy || connectionBusy || connectionLoading}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={2048}
                    required
                  />
                  <small>Use your provider’s public HTTPS API base URL.</small>
                </label>
              )}
              <label className="form-label">
                Model name
                {customProvider && (
                  <span className="required-label">Required for custom providers</span>
                )}
                <input
                  type="text"
                  placeholder={
                    customProvider ? 'Exact model ID from your provider' : DEFAULT_OPENAI_MODEL
                  }
                  value={modelName}
                  onChange={(event) => setModelName(event.target.value)}
                  disabled={busy || connectionBusy || connectionLoading}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  required={customProvider}
                />
              </label>
              {customProvider && (
                <p className="provider-compatibility">
                  The model must support tool calling and structured output through Chat
                  Completions.
                </p>
              )}
              <div className="connection-actions">
                <button
                  className="button secondary"
                  disabled={busy || connectionBusy || !providerReady}
                  onClick={() =>
                    void saveAIConnection()
                      .then(() => setNotice('AI connection saved securely.'))
                      .catch(() => {})
                  }
                >
                  {connectionBusy ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <ShieldCheck size={14} />
                  )}{' '}
                  Save connection
                </button>
                {savedConnection.hasKey && (
                  <button
                    className="text-button"
                    disabled={busy || connectionBusy}
                    onClick={() => void deleteAIConnection()}
                  >
                    Remove saved key
                  </button>
                )}
              </div>
              <div className="key-privacy">
                <ShieldCheck size={14} />
                <span>
                  Your key is encrypted in Supabase Vault and is only decrypted by the server for
                  analysis. Saved keys are never sent back to your browser.
                </span>
              </div>
            </section>
            {showAISettings ? (
              error && (
                <div className="alert error" role="alert">
                  {error}
                </div>
              )
            ) : (
              <>
                <div className="upload-workspace">
                  <FolderOpen size={15} /> {activeProject?.name}
                </div>
                <div
                  className={`drop-zone ${dragging ? 'dragging' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (!busy) addFiles(e.dataTransfer.files);
                  }}
                >
                  <Upload size={27} />
                  <strong>Drop your business files here</strong>
                  <span>
                    or{' '}
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => fileInput.current?.click()}
                    >
                      browse files
                    </button>
                  </span>
                  <small>CSV, JSON, PDF, TXT, MD · 5 MB each · Up to 6 files</small>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    accept=".csv,.json,.pdf,.txt,.md"
                    hidden
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="upload-file-list">
                  {files.map((f, i) => (
                    <div key={`${f.name}-${i}`}>
                      <FileText size={16} />
                      <strong>{f.name}</strong>
                      <span>{(f.size / 1024).toFixed(1)} KB</span>
                      <button
                        className="icon-button"
                        disabled={busy}
                        aria-label={`Remove ${f.name}`}
                        onClick={() => setFiles((list) => list.filter((_, j) => j !== i))}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                {busy && progress && (
                  <div className="analysis-progress" role="status">
                    <div>
                      <Loader2 size={16} className="spin" />
                      <span>{progress.message}</span>
                      <strong>{progress.progress}%</strong>
                    </div>
                    <div className="progress-track">
                      <i style={{ width: `${progress.progress}%` }} />
                    </div>
                    <small>
                      Keep this page open. Extraction and evidence review may take a few minutes.
                    </small>
                  </div>
                )}
                {error && (
                  <div className="alert error" role="alert">
                    {error}
                  </div>
                )}
                <div className="upload-privacy">
                  <ShieldCheck size={15} /> Private storage. Documents are sent to your chosen AI
                  provider. Up to 60,000 text characters.
                </div>
                <button
                  className="button primary full"
                  disabled={busy || connectionBusy || !files.length || !providerReady}
                  onClick={() => void analyze()}
                >
                  {busy ? <Loader2 size={17} className="spin" /> : <Sparkles size={17} />}{' '}
                  {busy ? 'Discovering your opportunities…' : 'Find my business gaps'}
                  {!busy && <ArrowRight size={16} />}
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {showProject && (
        <div className="modal-backdrop" onClick={() => setShowProject(false)}>
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-title"
            onSubmit={createProject}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-top">
              <span className="modal-icon">
                <FolderOpen size={23} />
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="Close workspace form"
                onClick={() => setShowProject(false)}
              >
                <X size={20} />
              </button>
            </div>
            <span className="eyebrow">A PLACE TO CONNECT</span>
            <h2 id="project-title">Create your workspace.</h2>
            <p>Keep related business data and discoveries together.</p>
            <label className="form-label">
              Workspace name
              <input
                autoFocus
                maxLength={120}
                required
                placeholder="e.g. Acme growth opportunities"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
              />
            </label>
            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}
            <button className="button primary full" disabled={projectBusy || !projectName.trim()}>
              {projectBusy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Create
              workspace
            </button>
          </form>
        </div>
      )}
      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <section
            className="modal help-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-top">
              <span className="modal-icon">
                <BookOpen size={23} />
              </span>
              <button
                className="icon-button"
                aria-label="Close help"
                onClick={() => setShowHelp(false)}
              >
                <X size={20} />
              </button>
            </div>
            <span className="eyebrow">A DIFFERENT PERSPECTIVE</span>
            <h2 id="help-title">From data to possibility.</h2>
            {[
              {
                icon: Upload,
                title: 'Bring what you know',
                text: 'Upload customer interviews, sales exports, capability inventories, or partner notes. Complementary sources create a richer picture.',
              },
              {
                icon: Network,
                title: 'See how it connects',
                text: 'LangChain’s graph transformer extracts entities and relationships. Every accepted relationship includes an exact quote verified against your source.',
              },
              {
                icon: Target,
                title: 'Look for the missing link',
                text: 'The open-triangle algorithm finds A–B–C paths without an observed A–C connection. Specific shared neighbors receive higher weight.',
              },
              {
                icon: Sparkles,
                title: 'Check the evidence. Make a move.',
                text: 'A LangChain agent checks original context, filters weak candidates, and suggests next steps. These are leads to validate, not guaranteed business outcomes.',
              },
            ].map((s, i) => (
              <div className="help-step" key={s.title}>
                <span>
                  <s.icon size={19} />
                </span>
                <div>
                  <h3>
                    {String(i + 1).padStart(2, '0')} · {s.title}
                  </h3>
                  <p>{s.text}</p>
                </div>
              </div>
            ))}
            <button className="button primary full" onClick={() => setShowHelp(false)}>
              Let’s explore <ArrowRight size={16} />
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
function Stat({
  label,
  value,
  icon,
  detail,
  color,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  detail: string;
  color: string;
}) {
  return (
    <div className="stat-card">
      <div>
        <span className="stat-label">{label}</span>
        <span className={`stat-icon ${color}`}>{icon}</span>
      </div>
      <strong className="stat-value">{value.toString().padStart(2, '0')}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}
