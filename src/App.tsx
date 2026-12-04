import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { BusinessProfileView } from './components/BusinessProfileView';
import { ComplianceView } from './components/ComplianceView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { InboxView } from './components/InboxView';
import { JourneysApiView } from './components/JourneysApiView';
import { KnowledgeView } from './components/KnowledgeView';
import { SimulatorView } from './components/SimulatorView';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { apiFetch, isSupabaseConfigured, parseApiResponse, supabase } from './lib/supabase';
import {
  BusinessProfile,
  ConversationPriority,
  FaqCategory,
  OnboardingProfile,
  PersonalProfile,
  ProductItem,
  WorkspaceState,
} from './types/assistant';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [inboxThreadId, setInboxThreadId] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setSidebarCollapsed(window.localStorage.getItem('kestrel-sidebar-collapsed') === 'true');
    setDarkMode(window.localStorage.getItem('kestrel-theme') === 'dark');
  }, []);

  useEffect(() => {
    window.localStorage.setItem('kestrel-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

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
          if (data.session) setLoading(true);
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
      if (nextSession) setLoading(true);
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
      const data = await parseApiResponse<WorkspaceState & { error?: unknown }>(res);
      if (!res.ok) {
        const message = data && typeof data.error === 'string'
          ? data.error
          : `Failed to load workspace (${res.status})`;
        if (res.status === 403 && message === 'Complete your business profile before using workspace features.') {
          setOnboarding((current) => current ? { ...current, completed: false } : current);
          setWorkspace(null);
          return;
        }
        throw new Error(message);
      }
      setWorkspace(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach assistant backend');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAccount = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await apiFetch('/api/onboarding');
      const data = await parseApiResponse<OnboardingProfile & { error?: string }>(response);
      if (!response.ok) throw new Error(data.error || `Failed to load account profile (${response.status}).`);
      const profile = data as OnboardingProfile;
      setOnboarding(profile);
      if (profile.completed) {
        await fetchState();
      } else {
        setWorkspace(null);
        setLoading(false);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load your account profile.');
      setLoading(false);
    }
  }, [fetchState]);

  useEffect(() => {
    if (session) {
      void fetchAccount();
    } else {
      setOnboarding(null);
      setWorkspace(null);
      setLoading(false);
    }
  }, [fetchAccount, session]);

  useEffect(() => {
    if (!session || !['dashboard', 'inbox', 'customers'].includes(activeTab)) return;
    const timer = window.setInterval(() => {
      void fetchState();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [activeTab, fetchState, session]);

  const handleSendMessage = useCallback(async (text: string, useAi: boolean, threadId: string) => {
    setSending(true);
    setSimError(null);
    try {
      const res = await apiFetch('/api/simulator/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId, text, useAi }),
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

  const handleCreateSimulatorConversation = useCallback(async (customerName: string, customerPhone: string) => {
    setSending(true);
    setSimError(null);
    try {
      const response = await apiFetch('/api/simulator/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerName, customerPhone }),
      });
      const data = await parseApiResponse<{
        error?: string;
        state?: WorkspaceState;
      }>(response);
      if (!response.ok) throw new Error(data.error || 'Could not create the test conversation.');
      setWorkspace(data.state as WorkspaceState);
      showToast('Test conversation created.');
    } catch (error) {
      setSimError(error instanceof Error ? error.message : 'Could not create the test conversation.');
    } finally {
      setSending(false);
    }
  }, [showToast]);

  const handleResetSimulator = useCallback(async () => {
    setSending(true);
    setSimError(null);
    try {
      const res = await apiFetch('/api/simulator/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reset the test conversation.');
      setWorkspace(data);
      showToast('Simulator conversation reset to initial state.');
    } catch (error) {
      setSimError(error instanceof Error ? error.message : 'Could not reset the test conversation.');
    } finally {
      setSending(false);
    }
  }, [showToast]);

  const handleRunPortfolioDemo = useCallback(async () => {
    setActiveTab('simulator');
  }, []);

  const handleSaveBusinessProfile = useCallback(async (
    personal: PersonalProfile,
    business: BusinessProfile
  ) => {
    const endpoint = onboarding?.completed ? '/api/profile' : '/api/onboarding/complete';
    const method = onboarding?.completed ? 'PATCH' : 'POST';
    const response = await apiFetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personal, business }),
    });
    const data = await parseApiResponse<{
      error?: string;
      profile?: OnboardingProfile;
      state?: WorkspaceState;
    }>(response);
    if (!response.ok) throw new Error(data.error || 'Could not save your business profile.');
    setOnboarding(data.profile as OnboardingProfile);
    setWorkspace(data.state as WorkspaceState);
    setActiveTab('dashboard');
    showToast(onboarding?.completed ? 'Business profile saved.' : 'Your workspace is ready.');
  }, [onboarding?.completed, showToast]);

  const handleEmailChange = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Supabase authentication is not configured.');
    const { error } = await supabase.auth.updateUser({ email });
    if (error) throw error;
  }, []);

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
      if (action === 'takeover') showToast('Conversation taken over by your team.');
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

  const handleSaveCustomer = useCallback(
    async (phone: string, note: string, tags: string[]) => {
      const res = await apiFetch(`/api/customers/${encodeURIComponent(phone)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note, tags }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save customer profile.');
      if (data.state) setWorkspace(data.state);
      showToast('Customer profile saved.');
    },
    [showToast]
  );

  const handleUpdateThreadMetadata = useCallback(
    async (threadId: string, updates: { priority?: ConversationPriority; assignedAgent?: string }) => {
      const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/metadata`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update conversation.');
      if (data.state) setWorkspace(data.state);
    },
    []
  );

  const handleAddInternalNote = useCallback(async (threadId: string, text: string) => {
    const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not save internal note.');
    if (data.state) setWorkspace(data.state);
  }, []);

  const handleMarkRead = useCallback(async (threadId: string) => {
    const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/read`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not mark conversation as read.');
    if (data.state) setWorkspace(data.state);
  }, []);

  const handleGenerateSummary = useCallback(async (threadId: string) => {
    const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/summary`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not generate conversation summary.');
    if (data.state) setWorkspace(data.state);
    return data.summary as string;
  }, []);

  const handleToggleFaqApproval = useCallback(
    async (faqId: string, approved: boolean) => {
      const res = await apiFetch(`/api/faqs/${encodeURIComponent(faqId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not update FAQ approval.');
        return;
      }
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
      if (!res.ok) throw new Error(data.error || 'Could not save this FAQ.');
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
      if (!res.ok) {
        showToast(data.error || 'Could not update product availability.');
        return;
      }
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
      if (!res.ok) throw new Error(data.error || 'Could not save this product.');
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
    if (onboarding && !onboarding.completed && !loadError) {
      return (
        <BusinessProfileView
          mode="onboarding"
          profile={onboarding}
          userId={session.user.id}
          onSave={handleSaveBusinessProfile}
          onEmailChange={handleEmailChange}
        />
      );
    }
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-700 mx-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Unable to Load Workspace</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={fetchAccount}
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
  const unreadCount = workspace.threads.reduce((count, thread) => count + (thread.unreadCount || 0), 0);

  return (
    <div
      data-theme={darkMode ? 'dark' : 'light'}
      className={`min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900 transition-colors ${sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64'}`}
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunPortfolioDemo={handleRunPortfolioDemo}
        pendingCount={pendingCount}
        handoffCount={handoffCount}
        unreadCount={unreadCount}
        userEmail={session.user.email}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((value) => !value)}
        darkMode={darkMode}
        onToggleTheme={() => {
          setDarkMode((value) => {
            const next = !value;
            window.localStorage.setItem('kestrel-theme', next ? 'dark' : 'light');
            return next;
          });
        }}
        onSignOut={async () => {
          if (!supabase) return;
          const { error } = await supabase.auth.signOut();
          if (error) showToast(error.message);
        }}
      />

      {activeTab === 'settings' && onboarding && (
        <BusinessProfileView
          mode="settings"
          profile={onboarding}
          userId={session.user.id}
          onSave={handleSaveBusinessProfile}
          onEmailChange={handleEmailChange}
          onCancel={() => setActiveTab('dashboard')}
        />
      )}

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
        {activeTab === 'dashboard' && (
          <DashboardView
            workspace={workspace}
            onOpenInbox={(threadId) => {
              setInboxThreadId(threadId);
              setActiveTab('inbox');
            }}
          />
        )}

        {activeTab === 'customers' && (
          <CustomersView
            workspace={workspace}
            onSaveProfile={handleSaveCustomer}
            onOpenSimulator={() => setActiveTab('simulator')}
            onOpenConversation={(threadId) => {
              setInboxThreadId(threadId);
              setActiveTab('inbox');
            }}
          />
        )}

        {activeTab === 'simulator' && (
          <SimulatorView
            workspace={workspace}
            onSendMessage={handleSendMessage}
            onCreateConversation={handleCreateSimulatorConversation}
            onResetSimulator={handleResetSimulator}
            onOpenInbox={(threadId) => {
              setInboxThreadId(threadId);
              setActiveTab('inbox');
            }}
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
            onUpdateMetadata={handleUpdateThreadMetadata}
            onAddInternalNote={handleAddInternalNote}
            onMarkRead={handleMarkRead}
            onGenerateSummary={handleGenerateSummary}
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
          <span>WhatsApp Cloud API and account security depend on configured production services.</span>
        </div>
      </footer>
    </div>
  );
}
