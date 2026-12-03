import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { ComplianceView } from './components/ComplianceView';
import { InboxView } from './components/InboxView';
import { JourneysApiView } from './components/JourneysApiView';
import { KnowledgeView } from './components/KnowledgeView';
import { SimulatorView } from './components/SimulatorView';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { apiFetch, isSupabaseConfigured, supabase } from './lib/supabase';
import { FaqCategory, ProductItem, WorkspaceState } from './types/assistant';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('simulator');
  const [inboxThreadId, setInboxThreadId] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [demoStepTrigger, setDemoStepTrigger] = useState(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setAuthReady(true);
      return;
    }

    let active = true;
    const loadSession = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (!active) return;
        if (error) {
          setAuthError(error.message);
        } else {
          setSession(data.session);
        }
      } catch (error) {
        if (active) {
          setAuthError(error instanceof Error ? error.message : 'Unable to restore your sign-in session.');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };

    void loadSession();
    const { data: { subscription } } = client.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setPasswordRecovery(event === 'PASSWORD_RECOVERY');
      setAuthError(null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const fetchState = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await apiFetch('/api/state');
      if (!res.ok) throw new Error(`Failed to load workspace (${res.status})`);
      const data = (await res.json()) as WorkspaceState;
      setWorkspace(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach assistant backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) {
      fetchState();
    }
  }, [fetchState, session]);

  const handleSendMessage = useCallback(async (text: string, useAi: boolean) => {
    setSending(true);
    setSimError(null);
    try {
      const res = await apiFetch('/api/simulator/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId: 'thread-sim-live', text, useAi }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const detail = (await res.text()).trim();
        throw new Error(detail || `Chat API returned an unexpected response (${res.status}).`);
      }
      const data = await res.json();
      if (data.state) {
        setWorkspace(data.state);
      }
      if (!res.ok) {
        setSimError(data.error || 'Failed to process message.');
      }
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Network error sending message.');
    } finally {
      setSending(false);
    }
  }, []);

  const handleResetSimulator = useCallback(async () => {
    setSending(true);
    setSimError(null);
    try {
      const res = await apiFetch('/api/simulator/reset', { method: 'POST' });
      const data = (await res.json()) as WorkspaceState;
      setWorkspace(data);
      showToast('Simulator conversation reset to initial state.');
    } finally {
      setSending(false);
    }
  }, [showToast]);

  const handleRunPortfolioDemo = useCallback(async () => {
    setActiveTab('simulator');
    await handleResetSimulator();
    setDemoStepTrigger((prev) => prev + 1);
  }, [handleResetSimulator]);

  const handleThreadAction = useCallback(
    async (
      threadId: string,
      action: 'takeover' | 'return_to_bot' | 'reply',
      messageText?: string
    ) => {
      const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/handoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, messageText }),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      if (!res.ok) {
        showToast(data.error || 'Could not update thread.');
        return;
      }
      if (action === 'takeover') showToast('Taken over by Maya Patel.');
      if (action === 'return_to_bot') showToast('Returned conversation to automated assistant.');
      if (action === 'reply') showToast('WhatsApp reply sent to customer.');
    },
    [showToast]
  );

  const handleRequestDecision = useCallback(
    async (requestId: string, decision: 'confirmed' | 'declined', note?: string) => {
      const res = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note }),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      if (!res.ok) {
        showToast(data.error || 'Could not update request.');
        return;
      }
      showToast(
        decision === 'confirmed'
          ? `Confirmed ${requestId} and notified customer on WhatsApp.`
          : `Declined ${requestId} and notified customer.`
      );
    },
    [showToast]
  );

  const handleToggleFaqApproval = useCallback(
    async (faqId: string, approved: boolean) => {
      const res = await apiFetch(`/api/faqs/${encodeURIComponent(faqId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved }),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      showToast(approved ? 'FAQ approved for automated replies.' : 'FAQ moved to Draft Only.');
    },
    [showToast]
  );

  const handleAddFaq = useCallback(
    async (payload: {
      category: FaqCategory;
      question: string;
      approvedAnswer: string;
      keywords: string[];
      approved: boolean;
    }) => {
      const res = await apiFetch('/api/faqs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      showToast('Saved new FAQ entry.');
    },
    [showToast]
  );

  const handleToggleProductAvailability = useCallback(
    async (productId: string, available: boolean) => {
      const res = await apiFetch(`/api/products/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ available }),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      showToast(available ? 'Item marked available.' : 'Item paused from WhatsApp menu.');
    },
    [showToast]
  );

  const handleAddProduct = useCallback(
    async (payload: Omit<ProductItem, 'id' | 'available'>) => {
      const res = await apiFetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.state) setWorkspace(data.state);
      showToast('Added item to catalog.');
    },
    [showToast]
  );

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-700 mx-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Supabase Setup Required</h1>
          <p className="text-sm text-slate-600">
            Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the local environment, then restart the app.
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6 text-sm text-slate-600">
        Restoring sign-in session...
      </div>
    );
  }

  if (!session || passwordRecovery) {
    return (
      <>
        {authError && (
          <p role="alert" className="fixed top-3 left-1/2 -translate-x-1/2 z-10 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800">
            {authError}
          </p>
        )}
        <AuthScreen initialMode={passwordRecovery ? 'update_password' : 'sign_in'} />
      </>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="w-full max-w-4xl space-y-4">
          <div className="h-10 bg-slate-200 rounded-lg animate-pulse w-1/3" />
          <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !workspace) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-700 mx-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Unable to Load Workspace</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={fetchState}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-800 rounded-lg"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const pendingCount = workspace.requests.filter(
    (r) => r.status === 'pending_confirmation'
  ).length;
  const handoffCount = workspace.threads.filter(
    (t) => t.status === 'handoff_requested'
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunPortfolioDemo={handleRunPortfolioDemo}
        pendingCount={pendingCount}
        handoffCount={handoffCount}
        userEmail={session.user.email}
        onSignOut={async () => {
          if (!supabase) return;
          const { error } = await supabase.auth.signOut();
          if (error) showToast(error.message);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 max-w-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === 'simulator' && (
          <SimulatorView
            workspace={workspace}
            onSendMessage={handleSendMessage}
            onResetSimulator={handleResetSimulator}
            onOpenInbox={(threadId) => {
              setInboxThreadId(threadId);
              setActiveTab('inbox');
            }}
            demoStepTrigger={demoStepTrigger}
            sending={sending}
            errorMessage={simError}
          />
        )}

        {activeTab === 'inbox' && (
          <InboxView
            workspace={workspace}
            initialThreadId={inboxThreadId}
            onThreadAction={handleThreadAction}
            onRequestDecision={handleRequestDecision}
          />
        )}

        {activeTab === 'knowledge' && (
          <KnowledgeView
            workspace={workspace}
            onToggleFaqApproval={handleToggleFaqApproval}
            onAddFaq={handleAddFaq}
            onToggleProductAvailability={handleToggleProductAvailability}
            onAddProduct={handleAddProduct}
          />
        )}

        {activeTab === 'journeys' && (
          <JourneysApiView
            workspace={workspace}
            onRefreshState={(nextState) => setWorkspace(nextState)}
          />
        )}

        {activeTab === 'compliance' && <ComplianceView workspace={workspace} />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {workspace.business.name} · {workspace.business.address}
          </span>
          <span>
            WhatsApp Business Policy Compliant · Zero Unsolicited Bulk Messaging · TLS 1.3 &amp; AES-256-GCM Standard
          </span>
        </div>
      </footer>
    </div>
  );
}
