import {
  AlertTriangle,
  Bot,
  Check,
  Clock,
  FileText,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { ConversationPriority, ConversationThread, CustomerRequest, WorkspaceState } from '../types/assistant';

interface InboxViewProps {
  workspace: WorkspaceState;
  initialThreadId?: string;
  onThreadAction: (
    threadId: string,
    action: 'takeover' | 'return_to_bot' | 'reply',
    messageText?: string
  ) => Promise<void>;
  onRequestDecision: (
    requestId: string,
    decision: 'confirmed' | 'declined',
    note?: string
  ) => Promise<void>;
  onUpdateMetadata: (
    threadId: string,
    updates: { priority?: ConversationPriority; assignedAgent?: string }
  ) => Promise<void>;
  onAddInternalNote: (threadId: string, text: string) => Promise<void>;
  onMarkRead: (threadId: string) => Promise<void>;
  onGenerateSummary: (threadId: string) => Promise<string>;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function InboxView({
  workspace,
  initialThreadId,
  onThreadAction,
  onRequestDecision,
  onUpdateMetadata,
  onAddInternalNote,
  onMarkRead,
  onGenerateSummary,
}: InboxViewProps) {
  const [filter, setFilter] = useState<'all' | 'handoff' | 'bot' | 'opted_out'>('all');
  const [query, setQuery] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    initialThreadId ||
      workspace.threads.find((t) => t.status === 'handoff_requested')?.id ||
      workspace.threads[0]?.id ||
      ''
  );
  const [replyInput, setReplyInput] = useState('');
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (initialThreadId) {
      setSelectedThreadId(initialThreadId);
      void onMarkRead(initialThreadId).catch((error) =>
        setActionError(error instanceof Error ? error.message : 'Could not mark conversation as read.')
      );
    }
  }, [initialThreadId, onMarkRead]);

  const filteredThreads = workspace.threads.filter((t) => {
    const matchesStatus = filter === 'handoff'
      ? t.status === 'handoff_requested' || t.status === 'human_active'
      : filter === 'bot'
        ? t.status === 'bot_active'
        : filter === 'opted_out'
          ? t.optedOut
          : true;
    const search = query.trim().toLowerCase();
    const matchesQuery = !search ||
      t.customerName.toLowerCase().includes(search) ||
      t.customerPhone.toLowerCase().includes(search) ||
      t.messages.some((message) => message.text.toLowerCase().includes(search));
    return matchesStatus && matchesQuery;
  });

  const activeThread: ConversationThread | undefined =
    workspace.threads.find((t) => t.id === selectedThreadId) || filteredThreads[0];

  const handleSendHumanReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyInput.trim() || busy) return;
    setBusy(true);
    try {
      await onThreadAction(activeThread.id, 'reply', replyInput.trim());
      setReplyInput('');
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (req: CustomerRequest, decision: 'confirmed' | 'declined') => {
    if (busy) return;
    setBusy(true);
    try {
      await onRequestDecision(req.id, decision, decisionNotes[req.id]);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    setActionError(null);
    try {
      await onMarkRead(threadId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not mark conversation as read.');
    }
  };

  const handleSaveInternalNote = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeThread || !noteInput.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      await onAddInternalNote(activeThread.id, noteInput.trim());
      setNoteInput('');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not save internal note.');
    } finally {
      setBusy(false);
    }
  };

  const handleSummary = async () => {
    if (!activeThread) return;
    setSummaryLoading(true);
    setActionError(null);
    try {
      await onGenerateSummary(activeThread.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not generate summary.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const renderStatusText = (t: ConversationThread) => {
    if (t.optedOut) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
          <ShieldAlert className="w-3.5 h-3.5" /> Opted Out
        </span>
      );
    }
    if (t.status === 'handoff_requested') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5" /> Needs Human
        </span>
      );
    }
    if (t.status === 'human_active') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
          <UserCheck className="w-3.5 h-3.5" /> Human Active
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
        <Bot className="w-3.5 h-3.5" /> Assistant
      </span>
    );
  };

  const pendingRequests = workspace.requests.filter((r) => r.status === 'pending_confirmation');
  const resolvedRequests = workspace.requests.filter((r) => r.status !== 'pending_confirmation');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Operator: {workspace.business.operatorName} ({workspace.business.operatorRole})
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            Human Handoff &amp; Confirmation Inbox
          </h1>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start sm:self-auto">
          {[
            { id: 'all', label: 'All Threads' },
            { id: 'handoff', label: 'Needs Human' },
            { id: 'bot', label: 'Bot Active' },
            { id: 'opted_out', label: 'Opted Out' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 3 cols: Threads List */}
        <section className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search conversations…" aria-label="Search conversations" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-emerald-700 focus:bg-white" />
            </label>
            <div className="mt-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Conversation Log</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {filteredThreads.length}
            </span>
            </div>
          </div>
          {filteredThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No threads match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredThreads.map((t) => {
                const isSelected = activeThread?.id === t.id;
                const lastMsg = t.messages[t.messages.length - 1];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleSelectThread(t.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {t.customerName}
                      </span>
                      {(t.unreadCount || 0) > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-700 px-1.5 text-[10px] font-bold text-white">{t.unreadCount}</span>}
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                        {formatTime(t.lastCustomerMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-xs font-mono text-slate-500 truncate">
                        {t.customerPhone}
                      </span>
                      {renderStatusText(t)}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        t.priority === 'urgent' ? 'bg-red-50 text-red-700' :
                          t.priority === 'high' ? 'bg-amber-50 text-amber-800' :
                            'bg-slate-100 text-slate-500'
                      }`}>{t.priority || 'normal'}</span>
                      {t.assignedAgent && <span className="truncate text-[10px] text-slate-500">Assigned · {t.assignedAgent}</span>}
                    </div>
                    {lastMsg && (
                      <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{lastMsg.text}</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Center 5 cols: Active Transcript & Human Takeover Composer */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {activeThread ? (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 truncate">
                      {activeThread.customerName}
                    </h2>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs font-mono text-slate-500 truncate">
                      {activeThread.customerPhone}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                    {renderStatusText(activeThread)}
                    {activeThread.handoffReason && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="truncate">{activeThread.handoffReason}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" disabled={summaryLoading || !workspace.capabilities.geminiConfigured} title={workspace.capabilities.geminiConfigured ? 'Generate a private operator summary with Gemini' : 'Configure GEMINI_API_KEY to enable summaries'} onClick={() => void handleSummary()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <FileText className="h-3.5 w-3.5" /> {summaryLoading ? 'Summarizing…' : workspace.capabilities.geminiConfigured ? 'AI summary' : 'Gemini off'}
                  </button>
                  {activeThread.status === 'bot_active' && !activeThread.optedOut && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onThreadAction(activeThread.id, 'takeover')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      Take Over
                    </button>
                  )}
                  {(activeThread.status === 'handoff_requested' ||
                    activeThread.status === 'human_active') &&
                    !activeThread.optedOut && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onThreadAction(activeThread.id, 'return_to_bot')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        Return to Assistant
                      </button>
                    )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-white px-5 py-3 sm:grid-cols-3">
                <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Priority
                  <select value={activeThread.priority || 'normal'} onChange={(event) => void onUpdateMetadata(activeThread.id, { priority: event.target.value as ConversationPriority }).catch((error) => setActionError(error instanceof Error ? error.message : 'Could not update priority.'))} className="mt-1 block w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs font-medium normal-case text-slate-800">
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </label>
                <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Assigned to
                  <select value={activeThread.assignedAgent || ''} onChange={(event) => void onUpdateMetadata(activeThread.id, { assignedAgent: event.target.value }).catch((error) => setActionError(error instanceof Error ? error.message : 'Could not update assignment.'))} className="mt-1 block w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs font-medium normal-case text-slate-800">
                    <option value="">Unassigned</option><option value={workspace.business.operatorName}>{workspace.business.operatorName}</option>
                  </select>
                </label>
                <div className="col-span-2 flex items-end text-xs text-slate-500 sm:col-span-1">
                  {activeThread.unreadCount ? `${activeThread.unreadCount} unread message${activeThread.unreadCount === 1 ? '' : 's'}` : 'All caught up'}
                </div>
              </div>

              {activeThread.summary && (
                <div className="border-b border-violet-100 bg-violet-50 px-5 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-800">Gemini conversation summary</p>
                  <p className="mt-1 text-xs leading-relaxed text-violet-950">{activeThread.summary}</p>
                </div>
              )}

              <div className="p-4 sm:p-5 space-y-3 max-h-[460px] overflow-y-auto bg-slate-50/50">
                {activeThread.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3.5 py-2.5 text-sm border ${
                      msg.sender === 'customer'
                        ? 'bg-white border-slate-200 text-slate-900 ml-6'
                        : msg.sender === 'human_agent'
                          ? 'bg-amber-50 border-amber-200 text-slate-900 mr-6'
                          : msg.sender === 'system'
                            ? 'bg-slate-100 border-slate-200 text-slate-700 text-xs text-center'
                            : 'bg-emerald-50/60 border-emerald-200 text-slate-900 mr-6'
                    }`}
                  >
                    {msg.sender !== 'system' && (
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 mb-1">
                        <span>
                          {msg.sender === 'customer'
                            ? activeThread.customerName
                            : msg.sender === 'human_agent'
                              ? `${workspace.business.operatorName} (Human)`
                              : 'Automated Assistant'}
                        </span>
                        <span className="font-mono tabular-nums">{formatTime(msg.timestamp)}</span>
                      </div>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>
                    {!!msg.knowledgeSources?.length && (
                      <div className="mt-2 border-t border-slate-200/70 pt-2">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span>Knowledge match · {Math.round((msg.aiConfidence || 0) * 100)}% estimated</span>
                          <span>{msg.intent === 'gemini_grounded_faq' ? 'Gemini' : 'Approved data'}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {msg.knowledgeSources.map((source) => <span key={source.id} className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-600">{source.type === 'faq' ? 'FAQ' : 'Catalog'} · {source.label}</span>)}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {!!activeThread.internalNotes?.length && (
                <div className="border-t border-indigo-100 bg-indigo-50/60 px-5 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-800">Internal notes · not sent to customer</p>
                  <div className="mt-2 max-h-28 space-y-2 overflow-y-auto">
                    {activeThread.internalNotes.map((note) => <div key={note.id} className="rounded-lg bg-white/80 px-3 py-2"><p className="text-xs text-slate-800">{note.text}</p><p className="mt-1 text-[10px] text-slate-400">{note.author} · {formatTime(note.timestamp)}</p></div>)}
                  </div>
                </div>
              )}

              <form onSubmit={(event) => void handleSaveInternalNote(event)} className="flex gap-2 border-t border-slate-200 bg-indigo-50/40 p-3">
                <input value={noteInput} onChange={(event) => setNoteInput(event.target.value)} maxLength={2000} placeholder="Add a private internal note…" aria-label="Internal note" className="min-w-0 flex-1 rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-400" />
                <button type="submit" disabled={busy || !noteInput.trim()} className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-800 disabled:opacity-50">Add note</button>
              </form>

              {actionError && <p role="alert" className="border-t border-red-100 bg-red-50 px-5 py-2 text-xs text-red-800">{actionError}</p>}

              {activeThread.optedOut ? (
                <div className="px-5 py-3.5 bg-red-50 border-t border-red-200 text-xs text-red-900">
                  Contact opted out via STOP. Outbound human and automated messages are strictly disabled by WhatsApp policy.
                </div>
              ) : (
                <form
                  onSubmit={handleSendHumanReply}
                  className="p-4 border-t border-slate-200 bg-white space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <img
                      src={workspace.business.operatorAvatarUrl}
                      alt={workspace.business.operatorName}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover"
                    />
                    <span>
                      Replying as <strong className="font-medium text-slate-900">{workspace.business.operatorName}</strong> · 24h customer window active
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyInput}
                      onChange={(e) => setReplyInput(e.target.value)}
                      placeholder="Write a direct WhatsApp reply as human team..."
                      aria-label="Human agent reply"
                      className="flex-1 border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                    <button
                      type="submit"
                      disabled={busy || !replyInput.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Select a conversation thread to view the transcript.
            </div>
          )}
        </section>

        {/* Right 4 cols: Order & Booking Human Confirmation Queue */}
        <section className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Pending Human Confirmation
              </h2>
              <span className="text-xs font-mono text-amber-800 tabular-nums">
                {pendingRequests.length} awaiting
              </span>
            </div>

            {pendingRequests.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No pending order or booking requests. Run a guided order or booking in the Simulator to queue one here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {pendingRequests.map((req) => (
                  <div key={req.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-slate-500">
                          {req.id} · {req.type.toUpperCase()}
                        </p>
                        <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                          {req.summary}
                        </h3>
                      </div>
                      {req.estimatedTotal !== undefined && (
                        <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                          ${req.estimatedTotal.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-600">
                      <div>
                        <dt className="text-slate-400">Customer</dt>
                        <dd className="font-medium text-slate-800">{req.customerName}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Quantity / Party</dt>
                        <dd className="font-medium text-slate-800">{req.quantityOrGuests}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Fulfillment</dt>
                        <dd className="font-medium text-slate-800 capitalize">{req.fulfillment}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Requested Slot</dt>
                        <dd className="font-medium text-slate-800">
                          {req.requestedDate} · {req.requestedTime}
                        </dd>
                      </div>
                    </dl>

                    {req.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        Notes: {req.notes}
                      </p>
                    )}

                    <input
                      type="text"
                      value={decisionNotes[req.id] || ''}
                      onChange={(e) =>
                        setDecisionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Optional note to include in WhatsApp reply..."
                      aria-label={`Confirmation note for ${req.id}`}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(req, 'confirmed')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Confirm &amp; Notify
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(req, 'declined')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {resolvedRequests.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700">Recent Decisions</h3>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {resolvedRequests.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {resolvedRequests.map((req) => (
                  <div key={req.id} className="px-4 py-3 text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {req.id} · {req.summary}
                      </p>
                      <p className="text-slate-500 truncate">
                        {req.customerName} · {req.requestedDate} {req.requestedTime}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                        req.status === 'confirmed' ? 'text-emerald-800' : 'text-red-700'
                      }`}
                    >
                      {req.status === 'confirmed' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {req.status === 'confirmed' ? 'Confirmed' : 'Declined'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
