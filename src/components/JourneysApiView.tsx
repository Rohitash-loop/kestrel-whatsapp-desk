import { ArrowRight, CheckCircle2, Code2, Send, ShieldAlert } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { apiFetch } from '../lib/supabase';
import { WorkspaceState } from '../types/assistant';

interface JourneysApiViewProps {
  workspace: WorkspaceState;
  onRefreshState: (nextState: WorkspaceState) => void;
}

const CUSTOMER_JOURNEYS = [
  {
    id: 'enquiry',
    title: '01. FAQ & Product Enquiry Journey',
    summary: 'Resolves routine hours, delivery, allergen, and product questions strictly from approved copy.',
    steps: [
      { label: 'Inbound WhatsApp Text', detail: 'A customer asks about information configured by your business' },
      { label: 'Consent & Opt-Out Check', detail: 'Verifies contact is not in STOP registry; 24h window opens' },
      { label: 'Approved FAQ Lookup', detail: 'Matches approved entries or grounded catalog facts' },
      { label: 'Fallback / Handoff', detail: 'Unmatched or sensitive topics are routed to your configured operator' },
    ],
  },
  {
    id: 'order',
    title: '02. Guided Order Capture Journey',
    summary: 'Collects structured order details from the business catalog and queues them for human sign-off.',
    steps: [
      { label: 'Select Catalog Item', detail: 'Customer selects an item entered in your business catalog' },
      { label: 'Fulfillment Choice', detail: 'Collects the fulfillment option requested by the customer' },
      { label: 'Quantity & Slot', detail: 'Captures quantity and requested date or time' },
      { label: 'Human Confirmation', detail: 'Queues the customer request for review in the Inbox' },
    ],
  },
  {
    id: 'booking',
    title: '03. Tasting Table Booking Journey',
    summary: 'Collects booking details and customer notes for operator confirmation.',
    steps: [
      { label: 'Booking Intent', detail: 'Customer asks to make a booking' },
      { label: 'Date & Party Details', detail: 'Captures details provided during the conversation' },
      { label: 'Guest Name & Notes', detail: "Records the customer's own contact and booking notes" },
      { label: 'Operator Sign-Off', detail: 'Creates a pending booking request for operator review' },
    ],
  },
];

export function JourneysApiView({ workspace, onRefreshState }: JourneysApiViewProps) {
  const [fromPhone, setFromPhone] = useState('');
  const [contactName, setContactName] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [simulateInvalidSig, setSimulateInvalidSig] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    httpStatus: number;
    signatureHeaderSent: string;
    requestPayload: unknown;
    responseBody: unknown;
    ignored: boolean;
    outboundFailed: boolean;
  } | null>(null);

  const handleSandboxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTesting(true);
    try {
      const resp = await apiFetch('/api/whatsapp/sandbox-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromPhone,
          contactName,
          messageBody,
          simulateInvalidSignature: simulateInvalidSig,
        }),
      });
      const data = await resp.json();
      const body = data.responseBody as {
        ignored?: boolean;
        processed?: Array<{ outboundStatus?: number }>;
      } | undefined;
      setTestResult({
        httpStatus: data.httpStatus ?? resp.status,
        signatureHeaderSent: data.signatureHeaderSent || 'Not sent',
        requestPayload: data.requestPayload ?? null,
        responseBody: data.responseBody ?? data,
        ignored: Boolean(body?.ignored),
        outboundFailed: Boolean(body?.processed?.some((result) => (result.outboundStatus || 0) >= 300)),
      });
      if (data.state) {
        onRefreshState(data.state);
      }
    } catch (error) {
      setTestResult({
        httpStatus: 0,
        signatureHeaderSent: 'Unavailable',
        requestPayload: null,
        responseBody: error instanceof Error ? error.message : 'Webhook test failed.',
        ignored: false,
        outboundFailed: false,
      });
    } finally {
      setTesting(false);
    }
  };

  const caps = workspace.capabilities;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-slate-500">
          Customer Journey Architecture · Meta WhatsApp Cloud API v21.0
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
          Mapped Customer Journeys &amp; Webhook Test
        </h1>
      </div>

      {/* Mapped Customer Journeys */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Mapped Customer Journeys (Enquiry, Order &amp; Booking)
        </h2>
        <div className="space-y-4">
          {CUSTOMER_JOURNEYS.map((journey) => (
            <div
              key={journey.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{journey.title}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{journey.summary}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {journey.steps.map((step, idx) => (
                  <div
                    key={step.label}
                    className="relative bg-slate-50 border border-slate-200 rounded-lg p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
                      <span>
                        Step {idx + 1}: {step.label}
                      </span>
                      {idx < journey.steps.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 hidden md:block shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{step.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* WhatsApp Cloud API Test Environment & Webhook Tester */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-emerald-800" />
            <h2 className="text-base font-semibold text-slate-900">
              WhatsApp Cloud API Webhook Config
            </h2>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            This server exposes Meta-compatible verification and inbound message endpoints. Webhook verification and delivery are disabled until the required server secrets and your business phone-number ID are configured.
          </p>

          <dl className="space-y-2.5 text-xs border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 font-mono">GET /api/whatsapp/webhook</dt>
              <dd className={caps.whatsappVerifyTokenConfigured ? 'text-emerald-800 font-medium' : 'text-amber-700 font-medium'}>
                {caps.whatsappVerifyTokenConfigured ? 'Configured' : 'Not configured'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 font-mono">POST /api/whatsapp/webhook</dt>
              <dd className={caps.whatsappAppSecretConfigured ? 'text-emerald-800 font-medium' : 'text-amber-700 font-medium'}>
                {caps.whatsappAppSecretConfigured ? 'Signature verification configured' : 'App secret required'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 font-mono">WABA ID / Phone ID</dt>
              <dd className="font-mono text-slate-800 tabular-nums">
                {workspace.business.wabaId || '—'} / {workspace.business.phoneNumberId || '—'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-200 pt-3 space-y-2">
            <h3 className="text-xs font-semibold text-slate-800">Environment Readiness</h3>
            {[
              { name: 'WHATSAPP_VERIFY_TOKEN', ok: caps.whatsappVerifyTokenConfigured, fallback: 'Not configured; webhook verification disabled' },
              { name: 'WHATSAPP_APP_SECRET', ok: caps.whatsappAppSecretConfigured, fallback: 'Not configured; signed webhooks disabled' },
              { name: 'WHATSAPP_ACCESS_TOKEN', ok: caps.whatsappAccessTokenConfigured, fallback: 'Not configured; no outbound messages are sent' },
              { name: 'Business phone-number ID', ok: caps.whatsappPhoneNumberIdConfigured, fallback: 'Add it in Business Settings' },
            ].map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-700">{item.name}</span>
                <span className={item.ok ? 'text-emerald-800 font-medium' : 'text-slate-500'}>
                  {item.ok ? 'Configured' : item.fallback}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Meta Webhook Payload Tester */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Signed Webhook Test
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Sends a signed test event to <span className="font-mono">POST /api/whatsapp/webhook</span>. Provide test contact information; a valid <span className="font-mono">WHATSAPP_APP_SECRET</span> is required.
            </p>
          </div>

          <form onSubmit={handleSandboxSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sender Phone (wa_id)
                </label>
                <input
                  type="text"
                  required
                  value={fromPhone}
                  onChange={(e) => setFromPhone(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  WhatsApp Profile Name
                </label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Inbound Message Payload (<span className="font-mono">text.body</span>)
              </label>
              <input
                type="text"
                required
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={simulateInvalidSig}
                  onChange={(e) => setSimulateInvalidSig(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                />
                Simulate invalid <span className="font-mono">X-Hub-Signature-256</span> header (tests HTTP 401 rejection)
              </label>
              <button
                type="submit"
                disabled={testing}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {testing ? 'Dispatching...' : 'Send Webhook Event'}
              </button>
            </div>
          </form>

          {testResult && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div
                className={`px-4 py-2.5 text-xs font-medium flex items-center justify-between ${
                  testResult.httpStatus >= 200 && testResult.httpStatus < 300 && !testResult.ignored && !testResult.outboundFailed
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {testResult.httpStatus >= 200 && testResult.httpStatus < 300 && !testResult.ignored && !testResult.outboundFailed ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  {testResult.ignored
                    ? 'Webhook ignored: no business workspace matched this phone ID'
                    : testResult.outboundFailed
                      ? 'Webhook received, but WhatsApp reply was not sent'
                      : `HTTP ${testResult.httpStatus} · Signature: ${testResult.signatureHeaderSent.slice(0, 26)}...`}
                </span>
              </div>
              <pre className="p-3.5 bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-56">
                {JSON.stringify(
                  {
                    response: testResult.responseBody,
                    inboundWebhookSample: testResult.requestPayload,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
