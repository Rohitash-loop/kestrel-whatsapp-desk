import { ArrowUpRight, Search, Star, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CustomerProfile, WorkspaceState } from '../types/assistant';

interface CustomersViewProps {
  workspace: WorkspaceState;
  onSaveProfile: (phone: string, note: string, tags: string[]) => Promise<void>;
  onOpenConversation: (threadId: string) => void;
  onOpenSimulator: () => void;
}

export function CustomersView({ workspace, onSaveProfile, onOpenConversation, onOpenSimulator }: CustomersViewProps) {
  const [query, setQuery] = useState('');
  const [selectedPhone, setSelectedPhone] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customers = useMemo(() => {
    const byPhone = new Map<string, CustomerProfile>();
    for (const thread of workspace.threads) {
      const saved = workspace.customerProfiles.find((profile) => profile.phone === thread.customerPhone);
      const current = byPhone.get(thread.customerPhone);
      byPhone.set(thread.customerPhone, {
        phone: thread.customerPhone,
        customerName: thread.customerName || current?.customerName || '',
        note: saved?.note || current?.note || '',
        tags: saved?.tags || current?.tags || [],
        updatedAt: saved?.updatedAt || current?.updatedAt || thread.lastCustomerMessageAt,
      });
    }
    return [...byPhone.values()].sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [workspace.customerProfiles, workspace.threads]);

  const filtered = customers.filter((customer) => {
    const search = query.trim().toLowerCase();
    if (!search) return true;
    return customer.customerName.toLowerCase().includes(search) ||
      customer.phone.toLowerCase().includes(search) ||
      customer.note.toLowerCase().includes(search) ||
      customer.tags.some((tag) => tag.toLowerCase().includes(search));
  });

  useEffect(() => {
    if (!selectedPhone && filtered[0]) setSelectedPhone(filtered[0].phone);
    if (selectedPhone && !customers.some((customer) => customer.phone === selectedPhone)) {
      setSelectedPhone(filtered[0]?.phone || '');
    }
  }, [customers, filtered, selectedPhone]);

  const selected = customers.find((customer) => customer.phone === selectedPhone);
  const threads = selected
    ? workspace.threads
        .filter((thread) => thread.customerPhone === selected.phone)
        .sort((a, b) => new Date(b.lastCustomerMessageAt).getTime() - new Date(a.lastCustomerMessageAt).getTime())
    : [];
  const orders = selected
    ? workspace.requests
        .filter((request) => request.customerPhone === selected.phone)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];

  useEffect(() => {
    setNoteDraft(selected?.note || '');
    setTagsDraft(selected?.tags || []);
    setTagInput('');
    setError(null);
  }, [selected?.phone, selected?.note, selected?.tags]);

  const saveProfile = async () => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveProfile(selected.phone, noteDraft, tagsDraft);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save this customer profile.');
    } finally {
      setSaving(false);
    }
  };

  const toggleVip = () => {
    setTagsDraft((tags) => tags.includes('VIP') ? tags.filter((tag) => tag !== 'VIP') : [...tags, 'VIP']);
  };

  const addTag = () => {
    const tag = tagInput.trim();
    if (!tag || tag.length > 32 || tagsDraft.length >= 8 || tagsDraft.some((item) => item.toLowerCase() === tag.toLowerCase())) return;
    setTagsDraft((tags) => [...tags, tag]);
    setTagInput('');
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">Customer relationships</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Customer CRM</h1>
        <p className="mt-1 text-sm text-slate-500">Profiles are compiled from saved conversations and request history.</p>
      </header>

      <div className="grid min-h-[620px] grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-4">
          <div className="border-b border-slate-100 p-4">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, VIP, notes..." aria-label="Search customers" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-emerald-700 focus:bg-white focus:ring-2 focus:ring-emerald-100" />
            </label>
            <p className="mt-3 text-xs text-slate-500">{filtered.length} customer{filtered.length === 1 ? '' : 's'}</p>
          </div>
          <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
            {filtered.map((customer) => {
              const isSelected = customer.phone === selectedPhone;
              const customerThreads = workspace.threads.filter((thread) => thread.customerPhone === customer.phone);
              return (
                <button key={customer.phone} type="button" onClick={() => setSelectedPhone(customer.phone)} className={`flex w-full items-center gap-3 p-4 text-left transition ${isSelected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">{customer.customerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">{customer.customerName || 'Name not provided'}{customer.tags.includes('VIP') && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" aria-label="VIP customer" />}</span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">{customer.phone} · {customerThreads.length} conversation{customerThreads.length === 1 ? '' : 's'}</span>
                  </span>
                </button>
              );
            })}
            {!filtered.length && <p className="p-8 text-center text-sm text-slate-500">No customers match your search.</p>}
          </div>
        </section>

        {selected ? (
          <section className="space-y-5 lg:col-span-8">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-bold text-emerald-900">{selected.customerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'}</span>
                  <div>
                    <h2 className="text-xl font-bold text-slate-950">{selected.customerName || 'Name not provided'}</h2>
                    <p className="mt-1 text-sm text-slate-500">{selected.phone}</p>
                  </div>
                </div>
                <button type="button" onClick={toggleVip} aria-pressed={tagsDraft.includes('VIP')} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${tagsDraft.includes('VIP') ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  <Star className={`h-4 w-4 ${tagsDraft.includes('VIP') ? 'fill-amber-400 text-amber-500' : ''}`} /> {tagsDraft.includes('VIP') ? 'VIP customer' : 'Mark VIP'}
                </button>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Conversations</p><p className="mt-1 text-lg font-bold text-slate-900">{threads.length}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Orders / bookings</p><p className="mt-1 text-lg font-bold text-slate-900">{orders.length}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Confirmed</p><p className="mt-1 text-lg font-bold text-slate-900">{orders.filter((order) => order.status === 'confirmed').length}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Tags</p><p className="mt-1 truncate text-sm font-semibold text-slate-900">{tagsDraft.filter((tag) => tag !== 'VIP').join(', ') || 'No tags'}</p></div>
              </div>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div><h3 className="text-sm font-semibold text-slate-900">Private customer notes</h3><p className="mt-1 text-xs text-slate-500">Visible to your workspace team only.</p></div>
                <button type="button" onClick={saveProfile} disabled={saving} className="rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50">{saving ? 'Saving…' : 'Save profile'}</button>
              </div>
              <textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} maxLength={1000} rows={3} placeholder="Add preferences, context, or follow-up notes…" className="mt-4 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {tagsDraft.map((tag) => <span key={tag} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">{tag}</span>)}
                <input value={tagInput} onChange={(event) => setTagInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } }} maxLength={32} placeholder="Add a customer tag" aria-label="Add customer tag" className="min-w-36 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-700" />
                <button type="button" onClick={addTag} disabled={!tagInput.trim() || tagsDraft.length >= 8} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40">Add tag</button>
              </div>
              {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
            </article>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <article className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">Conversation history</h3></div>
                <div className="divide-y divide-slate-100">
                  {threads.length ? threads.map((thread) => {
                    const latest = thread.messages[thread.messages.length - 1];
                    return (
                      <button key={thread.id} type="button" onClick={() => onOpenConversation(thread.id)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-slate-50">
                        <UserRound className="h-4 w-4 shrink-0 text-emerald-800" />
                        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold capitalize text-slate-800">{thread.status.replaceAll('_', ' ')}</span><span className="mt-1 block truncate text-xs text-slate-500">{latest?.text || 'No messages'}</span></span>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    );
                  }) : <p className="p-5 text-xs text-slate-500">No conversation history.</p>}
                </div>
              </article>
              <article className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">Order & booking history</h3></div>
                <div className="divide-y divide-slate-100">
                  {orders.length ? orders.map((order) => (
                    <div key={order.id} className="p-4">
                      <div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold text-slate-900">{order.summary}</p><span className={`rounded-full px-2 py-1 text-[10px] font-semibold capitalize ${order.status === 'confirmed' ? 'bg-emerald-50 text-emerald-800' : order.status === 'declined' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{order.status.replaceAll('_', ' ')}</span></div>
                      <p className="mt-1 text-[11px] text-slate-500">{order.type} · {order.requestedDate} · {order.quantityOrGuests}</p>
                      {order.estimatedTotal !== undefined && <p className="mt-2 text-xs font-semibold text-slate-700">${order.estimatedTotal.toFixed(2)}</p>}
                    </div>
                  )) : <p className="p-5 text-xs text-slate-500">No order or booking requests recorded.</p>}
                </div>
              </article>
            </div>
          </section>
        ) : (
          <section className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white lg:col-span-8">
            <div className="max-w-sm p-6 text-center">
              <UserRound className="mx-auto h-8 w-8 text-slate-300" />
              <h2 className="mt-3 text-base font-semibold text-slate-900">{customers.length ? 'Select a customer' : 'No customer profiles yet'}</h2>
              <p className="mt-2 text-sm text-slate-500">{customers.length ? 'Select a customer to view their profile.' : 'Customer profiles appear when a customer messages your WhatsApp business or when you start a test conversation.'}</p>
              {!customers.length && <button type="button" onClick={onOpenSimulator} className="mt-4 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900">Start a test conversation</button>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
