import { CheckCircle2, Plus, Search, ShieldOff } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { FaqCategory, ProductItem, WorkspaceState } from '../types/assistant';
import { ProductImage } from './ProductImage';

interface KnowledgeViewProps {
  workspace: WorkspaceState;
  onToggleFaqApproval: (faqId: string, approved: boolean) => Promise<void>;
  onAddFaq: (payload: {
    category: FaqCategory;
    question: string;
    approvedAnswer: string;
    keywords: string[];
    approved: boolean;
  }) => Promise<void>;
  onToggleProductAvailability: (productId: string, available: boolean) => Promise<void>;
  onAddProduct: (payload: Omit<ProductItem, 'id' | 'available'>) => Promise<void>;
}

const FAQ_CATEGORIES: Array<{ id: 'all' | FaqCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'hours', label: 'Hours' },
  { id: 'products', label: 'Products' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'allergens', label: 'Allergens' },
  { id: 'policies', label: 'Policies' },
];

export function KnowledgeView({
  workspace,
  onToggleFaqApproval,
  onAddFaq,
  onToggleProductAvailability,
  onAddProduct,
}: KnowledgeViewProps) {
  const [subTab, setSubTab] = useState<'faqs' | 'catalog'>('faqs');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | FaqCategory>('all');
  const [showAddFaq, setShowAddFaq] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);

  // Add FAQ state
  const [newFaqCat, setNewFaqCat] = useState<FaqCategory | ''>('');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [newFaqKeywords, setNewFaqKeywords] = useState('');
  const [newFaqApproved, setNewFaqApproved] = useState(false);
  const [faqError, setFaqError] = useState<string | null>(null);

  // Add Product state
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<ProductItem['category'] | ''>('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodUnit, setProdUnit] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodLead, setProdLead] = useState('');
  const [prodAllergens, setProdAllergens] = useState('');
  const [productError, setProductError] = useState<string | null>(null);

  const filteredFaqs = workspace.faqs.filter((f) => {
    const matchesCat = catFilter === 'all' || f.category === catFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      f.question.toLowerCase().includes(q) ||
      f.approvedAnswer.toLowerCase().includes(q) ||
      f.keywords.some((k) => k.toLowerCase().includes(q));
    return matchesCat && matchesSearch;
  });

  const handleCreateFaq = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFaqCat || !newFaqQ.trim() || !newFaqA.trim()) return;
    setFaqError(null);
    try {
      await onAddFaq({
        category: newFaqCat,
        question: newFaqQ.trim(),
        approvedAnswer: newFaqA.trim(),
        keywords: newFaqKeywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
        approved: newFaqApproved,
      });
      setNewFaqQ('');
      setNewFaqA('');
      setNewFaqKeywords('');
      setNewFaqCat('');
      setNewFaqApproved(false);
      setShowAddFaq(false);
    } catch (error) {
      setFaqError(error instanceof Error ? error.message : 'Could not save this FAQ.');
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    const numericPrice = parseFloat(prodPrice);
    if (!prodName.trim() || !prodCat || !prodUnit.trim() || Number.isNaN(numericPrice) || numericPrice <= 0) return;
    setProductError(null);
    try {
      await onAddProduct({
        name: prodName.trim(),
        category: prodCat,
        price: numericPrice,
        unit: prodUnit.trim(),
        description: prodDesc.trim(),
        leadTime: prodLead.trim(),
        allergens: prodAllergens.trim(),
      });
      setProdName('');
      setProdCat('');
      setProdPrice('');
      setProdUnit('');
      setProdDesc('');
      setProdLead('');
      setProdAllergens('');
      setShowAddProduct(false);
    } catch (error) {
      setProductError(error instanceof Error ? error.message : 'Could not save this product.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {workspace.business.name} · {workspace.faqs.filter((f) => f.approved).length} Approved FAQs · {workspace.products.length} Catalog Items
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            Approved FAQs &amp; Business Catalog
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('faqs')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'faqs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Approved FAQ Store
            </button>
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'catalog' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Products &amp; Services
            </button>
          </div>
        </div>
      </div>

      {subTab === 'faqs' ? (
        <div className="space-y-5">
          {/* Controls Row */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {FAQ_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    catFilter === c.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter FAQs or keywords..."
                  aria-label="Filter FAQs"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddFaq((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add FAQ
              </button>
            </div>
          </div>

          {/* Add FAQ Form */}
          {showAddFaq && (
            <form
              onSubmit={handleCreateFaq}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">New FAQ Knowledge Entry</h2>
              {faqError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{faqError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={newFaqCat}
                    required
                    onChange={(e) => setNewFaqCat(e.target.value as FaqCategory | '')}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Select a category</option>
                    <option value="hours">Opening Hours</option>
                    <option value="products">Products</option>
                    <option value="delivery">Delivery</option>
                    <option value="bookings">Bookings</option>
                    <option value="allergens">Allergens</option>
                    <option value="policies">Policies</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Trigger Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newFaqKeywords}
                    onChange={(e) => setNewFaqKeywords(e.target.value)}
                    placeholder="Optional terms, separated by commas"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer Question</label>
                <input
                  type="text"
                  required
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="Enter a customer question"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Approved Assistant Reply</label>
                <textarea
                  rows={2}
                  required
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                  placeholder="Exact verified wording sent on WhatsApp..."
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={newFaqApproved}
                    onChange={(e) => setNewFaqApproved(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                  />
                  Approve for immediate automated WhatsApp replies
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddFaq(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
                  >
                    Save FAQ
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* FAQ Table / List */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {filteredFaqs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {workspace.faqs.length === 0
                  ? 'No FAQs have been added. Add a verified question and answer when you are ready.'
                  : 'No FAQs match your search. Clear filters or add a new FAQ.'}
              </div>
            ) : (
              filteredFaqs.map((faq) => (
                <div
                  key={faq.id}
                  className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-3xl">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="capitalize font-medium text-slate-700">{faq.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{faq.keywords.slice(0, 4).join(', ')}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{faq.question}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{faq.approvedAnswer}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleFaqApproval(faq.id, !faq.approved)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        faq.approved
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                          : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      {faq.approved ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved Auto-Reply
                        </>
                      ) : (
                        <>
                          <ShieldOff className="w-3.5 h-3.5" />
                          Draft Only (Escalates)
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-slate-600">
              Only products and services you enter are shown to your customers.
            </p>
            <button
              type="button"
              onClick={() => setShowAddProduct((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>

          {showAddProduct && (
            <form
              onSubmit={handleCreateProduct}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">Add Catalog Product or Service</h2>
              {productError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{productError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Item Name</label>
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Enter a product or service name"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    required
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value as ProductItem['category'] | '')}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Select a category</option>
                    <option value="bakery">Bakery</option>
                    <option value="roastery">Roastery</option>
                    <option value="catering">Catering</option>
                    <option value="experience">Experience</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Price (USD)</label>
                  <input
                    type="number"
                    step="0.50"
                    min="1"
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit <span className="text-red-600">*</span></label>
                  <input
                    type="text"
                    required
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lead Time</label>
                  <input
                    type="text"
                    value={prodLead}
                    onChange={(e) => setProdLead(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allergens</label>
                  <input
                    type="text"
                    value={prodAllergens}
                    onChange={(e) => setProdAllergens(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddProduct(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
                >
                  Save Item
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {workspace.products.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <h2 className="text-base font-semibold text-slate-900">Your catalog is empty</h2>
                <p className="mt-1 text-sm text-slate-600">Add your own products or services to make them available to the assistant.</p>
                <button type="button" onClick={() => setShowAddProduct(true)} className="mt-4 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900">
                  Add product or service
                </button>
              </div>
            ) : workspace.products.map((prod) => (
              <article
                key={prod.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row"
              >
                <ProductImage
                  imageUrl={prod.imageUrl}
                  name={prod.name}
                  category={prod.category}
                  className="w-full sm:w-48 h-48 sm:h-auto shrink-0"
                />
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500 capitalize">
                          {prod.category} · {prod.unit}
                        </p>
                        <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                          {prod.name}
                        </h3>
                      </div>
                      <span className="text-base font-mono font-semibold text-emerald-800 tabular-nums shrink-0">
                        ${prod.price.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">{prod.description}</p>
                    <p className="text-xs text-slate-500 mt-2">
                      Lead time: <span className="text-slate-700">{prod.leadTime}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Allergens: <span className="text-slate-700">{prod.allergens}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <span className="text-xs font-medium text-slate-600">
                      {prod.available ? 'Available in WhatsApp Menu' : 'Paused / Out of Stock'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleProductAvailability(prod.id, !prod.available)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        prod.available
                          ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          : 'bg-emerald-800 border-emerald-800 text-white hover:bg-emerald-900'
                      }`}
                    >
                      {prod.available ? 'Pause Item' : 'Mark Available'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
