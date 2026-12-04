import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  CalendarDays,
  MessageCircle,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WorkspaceState } from '../types/assistant';

interface DashboardViewProps {
  workspace: WorkspaceState;
  onOpenInbox: (threadId?: string) => void;
}

type Range = '7d' | '30d';

function isInRange(timestamp: string, days: number, now: number): boolean {
  const date = new Date(timestamp).getTime();
  return Number.isFinite(date) && date >= now - days * 86_400_000 && date <= now;
}

function shortDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function DashboardView({ workspace, onOpenInbox }: DashboardViewProps) {
  const [range, setRange] = useState<Range>('7d');
  const now = Date.now();
  const days = range === '7d' ? 7 : 30;

  const metrics = useMemo(() => {
    const activeThreads = workspace.threads.filter((thread) => thread.status !== 'closed');
    const resolvedByAssistant = activeThreads.filter((thread) =>
      thread.messages.some((message) =>
        message.intent?.startsWith('faq_') ||
        message.intent === 'product_info' ||
        message.intent === 'gemini_grounded_faq'
      ) && !['handoff_requested', 'human_active'].includes(thread.status)
    ).length;
    const assistantTouched = activeThreads.filter((thread) =>
      thread.messages.some((message) => message.sender === 'assistant')
    ).length;
    const recentRequests = workspace.requests.filter((request) =>
      isInRange(request.createdAt, days, now)
    );
    const priorRequests = workspace.requests.filter((request) => {
      const timestamp = new Date(request.createdAt).getTime();
      return Number.isFinite(timestamp) &&
        timestamp >= now - days * 2 * 86_400_000 &&
        timestamp < now - days * 86_400_000;
    });
    const uniqueCustomers = new Set(workspace.threads.map((thread) => thread.customerPhone)).size;
    return {
      activeThreads: activeThreads.length,
      customers: uniqueCustomers,
      aiResolution: assistantTouched ? Math.round((resolvedByAssistant / assistantTouched) * 100) : 0,
      orders: recentRequests.filter((request) => request.type === 'order').length,
      bookings: recentRequests.filter((request) => request.type === 'booking').length,
      requests: recentRequests.length,
      requestChange: recentRequests.length - priorRequests.length,
    };
  }, [days, now, workspace]);

  const chart = useMemo(() => {
    const bucketCount = range === '7d' ? 7 : 6;
    const span = range === '7d' ? 1 : 5;
    return Array.from({ length: bucketCount }, (_, index) => {
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() - (bucketCount - index - 1) * span);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - span + 1);
      const conversations = workspace.threads.reduce((count, thread) =>
        count + thread.messages.filter((message) => {
          if (message.sender !== 'customer') return false;
          const time = new Date(message.timestamp).getTime();
          return time >= start.getTime() && time <= end.getTime();
        }).length, 0
      );
      const requests = workspace.requests.filter((request) => {
        const time = new Date(request.createdAt).getTime();
        return time >= start.getTime() && time <= end.getTime();
      }).length;
      return {
        label: range === '7d' ? start.toLocaleDateString(undefined, { weekday: 'short' }) : shortDate(start),
        conversations,
        requests,
      };
    });
  }, [now, range, workspace]);

  const maxActivity = Math.max(1, ...chart.map((point) => point.conversations + point.requests));
  const hasActivity = chart.some((point) => point.conversations > 0 || point.requests > 0);
  const activities = workspace.threads
    .flatMap((thread) => thread.messages
      .filter((message) => message.sender !== 'system')
      .map((message) => ({ thread, message })))
    .sort((a, b) => new Date(b.message.timestamp).getTime() - new Date(a.message.timestamp).getTime())
    .slice(0, 5);

  const cards = [
    { label: 'Active conversations', value: metrics.activeThreads, icon: MessageCircle, detail: `${workspace.threads.filter((thread) => (thread.unreadCount || 0) > 0).length} with unread messages` },
    { label: 'AI resolution rate', value: `${metrics.aiResolution}%`, icon: Bot, detail: 'Resolved without a human handoff' },
    { label: 'Orders', value: metrics.orders, icon: ShoppingBag, detail: `${metrics.requestChange >= 0 ? '+' : ''}${metrics.requestChange} requests vs previous period` },
    { label: 'Bookings', value: metrics.bookings, icon: CalendarDays, detail: `${metrics.requests} total requests in this period` },
  ];

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">Workspace overview</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Good to see you</h1>
          <p className="mt-1 text-sm text-slate-500">{workspace.business.name} · Live business activity</p>
        </div>
        <div className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-sm" aria-label="Analytics date range">
          {(['7d', '30d'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              aria-pressed={range === value}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${range === value ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {value === '7d' ? 'Last 7 days' : 'Last 30 days'}
            </button>
          ))}
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Business metrics">
        {cards.map(({ label, value, icon: Icon, detail }) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
              </div>
              <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-800"><Icon className="h-5 w-5" /></span>
            </div>
            <p className="mt-3 text-xs text-slate-500">{detail}</p>
          </article>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Conversation activity</h2>
              <p className="mt-1 text-xs text-slate-500">Customer messages and captured requests from workspace records</p>
            </div>
            <div className="flex gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-700" /> Messages</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-400" /> Requests</span>
            </div>
          </div>
          <div className="mt-6 grid h-48 grid-cols-7 items-end gap-2 sm:gap-4">
            {!hasActivity ? (
              <p className="col-span-7 flex items-center justify-center text-sm text-slate-400">
                No conversation or request activity in this period yet.
              </p>
            ) : chart.map((point) => {
              const conversationHeight = Math.max(4, (point.conversations / maxActivity) * 100);
              const requestHeight = Math.max(4, (point.requests / maxActivity) * 100);
              return (
                <div key={point.label} className="flex h-full flex-col items-center justify-end gap-2">
                  <div className="flex h-full w-full items-end justify-center gap-1" title={`${point.conversations} messages, ${point.requests} requests`}>
                    <div className="w-3 rounded-t bg-emerald-700 transition-all" style={{ height: `${conversationHeight}%` }} />
                    <div className="w-3 rounded-t bg-amber-400 transition-all" style={{ height: `${requestHeight}%` }} />
                  </div>
                  <span className="text-[10px] text-slate-400">{point.label}</span>
                </div>
              );
            })}
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Customer reach</h2>
              <p className="mt-1 text-xs text-slate-500">Unique contacts across conversation history</p>
            </div>
            <Users className="h-5 w-5 text-emerald-800" />
          </div>
          <p className="mt-6 text-4xl font-bold tracking-tight text-slate-950">{metrics.customers}</p>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Awaiting a human</span>
              <span className="font-semibold text-amber-700">{workspace.threads.filter((thread) => thread.status === 'handoff_requested').length}</span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="text-slate-500">Pending confirmations</span>
              <span className="font-semibold text-slate-800">{workspace.requests.filter((request) => request.status === 'pending_confirmation').length}</span>
            </div>
          </div>
        </article>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent conversations</h2>
            <p className="mt-1 text-xs text-slate-500">Latest activity across your WhatsApp inbox</p>
          </div>
          <button type="button" onClick={() => onOpenInbox()} className="text-xs font-semibold text-emerald-800 hover:text-emerald-950">Open inbox →</button>
        </div>
        <div className="divide-y divide-slate-100">
          {activities.length ? activities.map(({ thread, message }) => (
            <button key={`${thread.id}-${message.id}`} type="button" onClick={() => onOpenInbox(thread.id)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-slate-50">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${message.sender === 'customer' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'}`}>
                {thread.customerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">{thread.customerName}{thread.priority === 'urgent' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] uppercase text-red-700">Urgent</span>}</span>
                <span className="block truncate text-xs text-slate-500">{message.text}</span>
              </span>
              <time className="shrink-0 text-[11px] text-slate-400">{new Date(message.timestamp).toLocaleDateString()}</time>
            </button>
          )) : <p className="px-5 py-8 text-center text-sm text-slate-500">No recent messages in this workspace yet.</p>}
        </div>
      </section>

      <p className="flex items-center gap-2 text-[11px] text-slate-400">
        {metrics.requestChange >= 0 ? <ArrowUpRight className="h-3.5 w-3.5 text-emerald-700" /> : <ArrowDownRight className="h-3.5 w-3.5 text-rose-600" />}
        Analytics are calculated from stored conversations and requests. AI resolution is an estimate based on assistant-handled threads.
      </p>
    </div>
  );
}
