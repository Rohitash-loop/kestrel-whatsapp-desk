import { AlertOctagon, DatabaseZap, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceState } from '../types/assistant';

interface ComplianceViewProps {
  workspace: WorkspaceState;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ComplianceView({ workspace }: ComplianceViewProps) {
  const [logFilter, setLogFilter] = useState<'all' | 'inbound' | 'outbound' | 'security' | 'error'>('all');

  const filteredLogs = workspace.logs.filter((l) =>
    logFilter === 'all' ? true : l.direction === logFilter
  );

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-slate-500">
          WhatsApp Business Policy · Privacy, Consent &amp; Encryption Architecture
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
          Data Encryption, Opt-Out &amp; Audit Logs
        </h1>
      </div>

      {/* Data Encryption Protocols Documentation */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Documented Data Encryption &amp; Privacy Protocols
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <article className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Lock className="w-4 h-4 text-emerald-800" />
              <h3>01. In-Transit Encryption (Signal Protocol &amp; TLS 1.3)</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Customer-to-WhatsApp transport uses the Signal Protocol for end-to-end encryption between the customer device and WhatsApp servers. Webhook traffic between Meta Cloud API (v21.0) and this Express backend requires HTTPS over TLS 1.3 with HSTS and forward secrecy ciphers.
            </p>
          </article>

          <article className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <DatabaseZap className="w-4 h-4 text-emerald-800" />
              <h3>02. At-Rest Encryption &amp; PII Minimization</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Production deployments encrypt persisted conversation logs, customer phone identifiers, and order notes using AES-256-GCM with managed KMS keys rotated every 90 days. Only minimum order fields (name, item, slot, dietary notes) are captured — payment card data is never collected in WhatsApp chat.
            </p>
          </article>

          <article className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="w-4 h-4 text-emerald-800" />
              <h3>03. Webhook Authenticity (HMAC-SHA256)</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every inbound <span className="font-mono">POST /api/whatsapp/webhook</span> request is verified against the raw request buffer using <span className="font-mono">X-Hub-Signature-256</span> and <span className="font-mono">crypto.timingSafeEqual</span> with the server-side <span className="font-mono">WHATSAPP_APP_SECRET</span>. Invalid signatures return HTTP 401 and log a security event.
            </p>
          </article>

          <article className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-emerald-800" />
              <h3>04. Anti-Spam, 24h Window &amp; Opt-Out Enforcement</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Unsolicited bulk messaging is disabled by architecture (no broadcast blast endpoint exists). Free-form replies are restricted to the 24-hour customer service window following an inbound customer message, and <span className="font-mono">STOP</span> / <span className="font-mono">UNSUBSCRIBE</span> immediately blocks all outbound traffic until the user replies <span className="font-mono">START</span>.
            </p>
          </article>
        </div>
      </section>

      {/* Opt-Out Registry */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Opt-Out &amp; Consent Registry</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contacts who replied STOP or UNSUBSCRIBE. Operators cannot manually override customer opt-outs.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            {workspace.optOuts.filter((o) => o.active).length} active opt-outs
          </span>
        </div>

        {workspace.optOuts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No contacts have opted out yet. Test by sending STOP in the Simulator.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Phone</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Keyword</th>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium text-right">Policy State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workspace.optOuts.map((record) => (
                  <tr key={`${record.phone}-${record.optedOutAt}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-800">{record.phone}</td>
                    <td className="py-2.5 px-4 text-slate-800 font-medium">{record.customerName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{record.keyword}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                      {formatTimestamp(record.optedOutAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {record.active ? (
                        <span className="inline-flex items-center gap-1 font-medium text-red-700">
                          <AlertOctagon className="w-3.5 h-3.5" /> Outbound Blocked
                        </span>
                      ) : (
                        <span className="font-medium text-emerald-800">Re-Opted In (START)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Webhook & Error Audit Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Webhook, Security &amp; Error Log</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Structured audit trail of Cloud API webhooks, HMAC failures, opt-out suppressions, and handoffs.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            {[
              { id: 'all', label: 'All' },
              { id: 'inbound', label: 'Inbound' },
              { id: 'outbound', label: 'Outbound' },
              { id: 'security', label: 'Security' },
              { id: 'error', label: 'Errors' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLogFilter(tab.id as typeof logFilter)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  logFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No audit events recorded for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Endpoint</th>
                  <th className="py-2.5 px-4 font-medium">Summary</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.slice(0, 30).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 capitalize font-medium text-slate-700">
                      {log.direction}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {log.endpoint}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">
                      <div>{log.summary}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate max-w-md">
                        {log.payloadPreview}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono text-right tabular-nums font-medium ${
                        log.statusCode >= 400 ? 'text-red-700' : 'text-emerald-800'
                      }`}
                    >
                      {log.statusCode}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
