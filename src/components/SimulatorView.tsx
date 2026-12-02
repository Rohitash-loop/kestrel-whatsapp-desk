import {
  AlertCircle,
  CheckCheck,
  Download,
  Lock,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { ConversationThread, WorkspaceState } from '../types/assistant';
import { ProductImage } from './ProductImage';

interface SimulatorViewProps {
  workspace: WorkspaceState;
  onSendMessage: (text: string, useAi: boolean) => Promise<void>;
  onResetSimulator: () => Promise<void>;
  onOpenInbox: (threadId?: string) => void;
  demoStepTrigger: number;
  sending: boolean;
  errorMessage: string | null;
}

const PORTFOLIO_DEMO_STEPS = [
  {
    title: '01. Opening Hours & Catalog FAQ',
    customerText: 'What are your opening hours and how much is the Country Sourdough & Croissant Box?',
    note: 'Demonstrates approved FAQ response + product pricing card without guessing.',
  },
  {
    title: '02. Start Guided Order Journey',
    customerText: 'I would like to place an order for Country Sourdough & Croissant Box',
    note: 'Initiates structured multi-step order capture.',
  },
  {
    title: '03. Choose Local Courier Delivery',
    customerText: 'Local Delivery ($6)',
    note: 'Captures fulfillment mode and prompts for quantity and delivery slot.',
  },
  {
    title: '04. Set Quantity & Delivery Slot',
    customerText: '2 boxes · Tomorrow 9:00 AM',
    note: 'Parses item quantity, date, and requested delivery window.',
  },
  {
    title: '05. Submit Order for Human Confirmation',
    customerText: 'Confirm with Elena Vance — leave with lobby concierge',
    note: 'Logs pending request REQ-xxxx in the Operator Inbox for human sign-off.',
  },
  {
    title: '06. Trigger Human Handoff (Allergy Exception)',
    customerText: 'Also, one colleague has a severe tree nut allergy — can we speak to a person to customize a platter?',
    note: 'Detects severe allergy & human request; hands transcript directly to Maya Patel.',
  },
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function SimulatorView({
  workspace,
  onSendMessage,
  onResetSimulator,
  onOpenInbox,
  demoStepTrigger,
  sending,
  errorMessage,
}: SimulatorViewProps) {
  const simThread: ConversationThread =
    workspace.threads.find((t) => t.id === 'thread-sim-live') || workspace.threads[0];

  const [input, setInput] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [simThread?.messages.length]);

  useEffect(() => {
    if (demoStepTrigger > 0) {
      setDemoStepIndex(0);
      setAutoPlaying(true);
    }
  }, [demoStepTrigger]);

  useEffect(() => {
    if (!autoPlaying) return;
    if (demoStepIndex >= PORTFOLIO_DEMO_STEPS.length) {
      setAutoPlaying(false);
      return;
    }

    const timer = setTimeout(async () => {
      const step = PORTFOLIO_DEMO_STEPS[demoStepIndex];
      await onSendMessage(step.customerText, false);
      setDemoStepIndex((prev) => prev + 1);
    }, 950);

    return () => clearTimeout(timer);
  }, [autoPlaying, demoStepIndex, onSendMessage]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    await onSendMessage(trimmed, useAi);
  };

  const handleRunSingleStep = async () => {
    if (sending || demoStepIndex >= PORTFOLIO_DEMO_STEPS.length) return;
    const step = PORTFOLIO_DEMO_STEPS[demoStepIndex];
    await onSendMessage(step.customerText, false);
    setDemoStepIndex((prev) => prev + 1);
  };

  const handleReset = async () => {
    setAutoPlaying(false);
    setDemoStepIndex(0);
    await onResetSimulator();
  };

  const handleExportTranscript = () => {
    if (!simThread) return;
    const lines = [
      `# WhatsApp Business Assistant Demo Transcript`,
      `Business: ${workspace.business.name}`,
      `Customer: ${simThread.customerName} (${simThread.customerPhone})`,
      `Thread Status: ${simThread.status}`,
      `Exported: ${new Date().toISOString()}`,
      ``,
      `---`,
      ``,
      ...simThread.messages.map(
        (m) => `**[${formatTime(m.timestamp)}] ${m.sender.toUpperCase()}**: ${m.text}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kestrel-whatsapp-demo-transcript.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latestAssistantWithQuickReplies = [...(simThread?.messages || [])]
    .reverse()
    .find((m) => m.sender === 'assistant' && m.quickReplies && m.quickReplies.length > 0);

  const showQuickReplies =
    simThread &&
    !simThread.optedOut &&
    simThread.status === 'bot_active' &&
    latestAssistantWithQuickReplies &&
    simThread.messages[simThread.messages.length - 1]?.id === latestAssistantWithQuickReplies.id;

  const statusLabel =
    simThread?.status === 'opted_out'
      ? 'Opted Out (Blocked)'
      : simThread?.status === 'handoff_requested'
        ? 'Human Handoff Queued'
        : simThread?.status === 'human_active'
          ? `Human Active (${workspace.business.operatorName})`
          : 'Automated Assistant Active';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {workspace.business.name} · {workspace.business.openingHours}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            WhatsApp Conversation Simulator
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportTranscript}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Transcript
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={sending}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Chat
          </button>
        </div>
      </div>

      {/* 2-Column Split: Phone Simulator + Demo & Flow Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 cols: Interactive WhatsApp Mobile Device Frame */}
        <div className="lg:col-span-7 flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* WhatsApp Business Header */}
          <div className="bg-[#075E54] text-white px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-emerald-900 border border-emerald-700 flex items-center justify-center font-bold text-sm shrink-0">
                KB
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-sm truncate">{workspace.business.name}</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-label="Verified Business" />
                </div>
                <p className="text-xs text-emerald-100/90 truncate">
                  Official Business Account · {simThread?.customerName} ({simThread?.customerPhone})
                </p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded bg-[#064E46] text-emerald-100 whitespace-nowrap shrink-0">
              {statusLabel}
            </span>
          </div>

          {/* Handoff Banner when escalated */}
          {(simThread?.status === 'handoff_requested' || simThread?.status === 'human_active') && (
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={workspace.business.operatorAvatarUrl}
                  alt={workspace.business.operatorName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-amber-300 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-950 truncate">
                    {simThread.status === 'handoff_requested'
                      ? `Handoff Requested — Escalated to ${workspace.business.operatorName}`
                      : `${workspace.business.operatorName} is replying live`}
                  </p>
                  {simThread.handoffReason && (
                    <p className="text-xs text-amber-800 truncate">{simThread.handoffReason}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenInbox(simThread.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Open in Inbox
              </button>
            </div>
          )}

          {/* Chat Timeline */}
          <div className="flex-1 bg-[#EFEAE2] p-4 sm:p-5 overflow-y-auto min-h-[430px] max-h-[540px] space-y-3">
            {/* E2EE & Consent Notice */}
            <div className="mx-auto max-w-md bg-[#FFF5C4] text-slate-700 text-xs px-3.5 py-2 rounded-lg text-center border border-amber-200/70">
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <Lock className="w-3 h-3" /> Transport Encrypted
              </span>{' '}
              · Messages follow WhatsApp 24-hour customer service window rules. Reply STOP anytime to opt out.
            </div>

            {simThread?.messages.map((msg) => {
              const isCustomer = msg.sender === 'customer';
              const isSystem = msg.sender === 'system';
              const isHuman = msg.sender === 'human_agent';
              const linkedProduct = msg.productCardId
                ? workspace.products.find((p) => p.id === msg.productCardId)
                : undefined;

              if (isSystem) {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <div className="bg-white/90 border border-slate-200 text-slate-700 text-xs px-3.5 py-2 rounded-lg max-w-md text-center">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[84%] sm:max-w-[78%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                      isCustomer
                        ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-xs'
                        : isHuman
                          ? 'bg-amber-50 border border-amber-200 text-slate-900 rounded-tl-xs'
                          : 'bg-white text-slate-900 rounded-tl-xs'
                    }`}
                  >
                    {!isCustomer && (
                      <div className="text-[11px] font-semibold text-emerald-800 mb-1">
                        {isHuman
                          ? `${workspace.business.operatorName} · Human Team`
                          : 'Kestrel Assistant'}
                      </div>
                    )}

                    {linkedProduct && (
                      <div className="mb-2.5 rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                        <ProductImage
                          imageUrl={linkedProduct.imageUrl}
                          name={linkedProduct.name}
                          category={linkedProduct.category}
                          className="w-full h-36"
                        />
                        <div className="p-2.5 bg-white">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {linkedProduct.name}
                            </span>
                            <span className="text-xs font-mono font-semibold text-emerald-800 tabular-nums shrink-0">
                              ${linkedProduct.price.toFixed(2)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">{linkedProduct.unit}</p>
                        </div>
                      </div>
                    )}

                    <p className="whitespace-pre-line">{msg.text}</p>

                    <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-500 tabular-nums">
                      <span>{formatTime(msg.timestamp)}</span>
                      {isCustomer && <CheckCheck className="w-3.5 h-3.5 text-sky-600" />}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Interactive Quick Replies */}
            {showQuickReplies && latestAssistantWithQuickReplies?.quickReplies && (
              <div className="flex flex-wrap gap-2 pt-1">
                {latestAssistantWithQuickReplies.quickReplies.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    disabled={sending}
                    onClick={() => onSendMessage(qr, useAi)}
                    className="px-3 py-1.5 text-xs font-medium bg-white text-emerald-900 border border-emerald-200 rounded-lg hover:bg-emerald-50 transition-colors disabled:opacity-50"
                  >
                    {qr}
                  </button>
                ))}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="bg-red-50 border-t border-red-200 px-4 py-2.5 flex items-center gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Opt-Out Warning */}
          {simThread?.optedOut && (
            <div className="bg-red-50 border-t border-red-200 px-4 py-2.5 text-xs text-red-900">
              This contact replied STOP. Automated &amp; human replies are blocked until the customer sends <span className="font-mono font-semibold">START</span>.
            </div>
          )}

          {/* Message Composer */}
          <form
            onSubmit={handleSubmit}
            className="bg-[#F0F2F5] border-t border-slate-200 p-3 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                simThread?.optedOut
                  ? 'Reply START to opt back in...'
                  : 'Type a WhatsApp customer message...'
              }
              aria-label="WhatsApp message input"
              className="flex-1 bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>

        {/* Right 5 cols: Portfolio Demo Player + Engine Mode + Flow Inspector */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Portfolio Demo Walkthrough */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Portfolio Demo Script
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Replays a fictional order capture and live handoff to Maya Patel.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                {Math.min(demoStepIndex, PORTFOLIO_DEMO_STEPS.length)}/{PORTFOLIO_DEMO_STEPS.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {PORTFOLIO_DEMO_STEPS.map((step, idx) => {
                const done = idx < demoStepIndex;
                const current = idx === demoStepIndex;
                return (
                  <div
                    key={step.title}
                    className={`px-3.5 py-2.5 text-xs ${
                      current ? 'bg-emerald-50/70' : done ? 'bg-slate-50/70 text-slate-500' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-medium ${current ? 'text-emerald-900' : 'text-slate-800'}`}>
                        {step.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {done ? 'Sent' : current ? 'Next' : 'Queued'}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-0.5">{step.note}</p>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={sending || autoPlaying || demoStepIndex >= PORTFOLIO_DEMO_STEPS.length}
                onClick={handleRunSingleStep}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                {demoStepIndex >= PORTFOLIO_DEMO_STEPS.length ? 'Demo Complete' : 'Send Next Step'}
              </button>
              <button
                type="button"
                disabled={sending || demoStepIndex >= PORTFOLIO_DEMO_STEPS.length}
                onClick={() => setAutoPlaying((prev) => !prev)}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {autoPlaying ? 'Pause Auto-Play' : 'Auto-Play All'}
              </button>
            </div>
          </section>

          {/* Response Engine & Quick Customer Triggers */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Response Mode</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setUseAi(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    !useAi ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Approved FAQs
                </button>
                <button
                  type="button"
                  onClick={() => setUseAi(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    useAi ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gemini Grounded
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              {useAi
                ? `Optional LLM mode (gemini-4-hydrogen) strictly grounded in approved FAQs.${
                    workspace.capabilities.geminiConfigured
                      ? ' Server API key detected.'
                      : ' Set GEMINI_API_KEY in Settings > Secrets to enable.'
                  }`
                : 'Deterministic mode answers strictly from approved FAQs and guided order/booking state.'}
            </p>

            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">Quick Customer Messages</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'Opening Hours', text: 'What are your opening hours?' },
                  { label: 'Delivery Rules', text: 'Do you offer local delivery?' },
                  { label: 'Start Order', text: 'I want to place an order' },
                  { label: 'Book Table', text: 'Book tasting table' },
                  { label: 'Request Human', text: 'Can I speak to a person?' },
                  { label: 'Send STOP (Opt-Out)', text: 'STOP' },
                  { label: 'Send START (Opt-In)', text: 'START' },
                ].map((trigger) => (
                  <button
                    key={trigger.label}
                    type="button"
                    disabled={sending}
                    onClick={() => onSendMessage(trigger.text, useAi)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors disabled:opacity-50"
                  >
                    {trigger.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Live Flow State Inspector */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Active Journey State</h2>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Thread Status</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{statusLabel}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Captured Journey</dt>
                <dd className="font-medium text-slate-900 mt-0.5 capitalize">
                  {simThread?.draftFlow
                    ? `${simThread.draftFlow.journey} (${simThread.draftFlow.step.replace('_', ' ')})`
                    : 'Idle / FAQ Mode'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Selected Item</dt>
                <dd className="font-medium text-slate-900 mt-0.5 truncate">
                  {simThread?.draftFlow?.selectedProductName || 'None yet'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">24h Service Window</dt>
                <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                  Active until {formatTime(simThread?.windowExpiresAt || new Date().toISOString())}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
