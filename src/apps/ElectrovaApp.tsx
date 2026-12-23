import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Heart, Minus, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  INITIAL_ELECTROVA_PRODUCTS,
  SUITE_IMAGES,
  type ElectrovaProduct,
} from '../shared/catalog';
import {
  formatCurrency,
  productFormSchema,
  sanitizeDisplayUrl,
  slugifySafeId,
} from '../shared/security';
import {
  createOrder,
  fetchCatalogOrFallback,
  fetchOrders,
  removeCatalogItem,
  updateOrderStatus,
  upsertCatalogItem,
  type OrderRecord,
} from '../lib/dataService';
import { useAuth } from '../context/AuthContext';
import { EmptyState, NoticeBanner, SafeImage, StatusText } from '../components/ui/Primitives';
import { AccountProfilePanel } from '../components/AccountProfilePanel';

interface CartItem {
  product: ElectrovaProduct;
  quantity: number;
}

const CATEGORIES = ['All', 'Compute', 'Optics', 'Audio', 'Power', 'Wearables'] as const;

export function ElectrovaApp({ activeTab }: { activeTab: 'explore' | 'dashboard' | 'admin' }) {
  const { user, isAdmin, emailVerified, openAuthModal } = useAuth();
  const [products, setProducts] = useState<ElectrovaProduct[]>(INITIAL_ELECTROVA_PRODUCTS);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'firestore' | 'preview'>('preview');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [selectedProduct, setSelectedProduct] = useState<ElectrovaProduct | null>(null);
  const [spotlightId, setSpotlightId] = useState<string>(INITIAL_ELECTROVA_PRODUCTS[0].id);
  const [lensMode, setLensMode] = useState<'design' | 'specs'>('design');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'simulated_card' | 'simulated_credits'>('simulated_card');
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [onlySaved, setOnlySaved] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);

  // Admin form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'Compute' as ElectrovaProduct['category'],
    priceDollars: '999',
    stock: '10',
    summary: '',
  });

  useEffect(() => {
    let active = true;
    fetchCatalogOrFallback<ElectrovaProduct>('electrova_products', INITIAL_ELECTROVA_PRODUCTS).then(
      ({ items, source: src }) => {
        if (!active) return;
        setProducts(items);
        setSource(src);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user || (activeTab === 'explore' && !cartOpen)) return;
    fetchOrders('electrova', isAdmin)
      .then(setOrders)
      .catch(() => setOrders([]));
  }, [user, isAdmin, activeTab, cartOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = category === 'All' || p.category === category;
      const savedOk = !onlySaved || wishlist.includes(p.id);
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q);
      return catOk && savedOk && qOk;
    });
  }, [products, category, search, onlySaved, wishlist]);

  const toggleWishlist = (id: string) => {
    setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const cartCount = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartSubtotal = cart.reduce((acc, c) => acc + c.product.priceCents * c.quantity, 0);

  const addToCart = (product: ElectrovaProduct) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: Math.min(10, c.quantity + 1) } : c,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setNotice({ msg: `Added ${product.name} to bag.`, tone: 'info' });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product.id === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    );
  };

  const handleCheckout = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!emailVerified) {
      setNotice({ msg: 'Please verify your email address before placing an order.', tone: 'error' });
      return;
    }
    if (cart.length === 0) return;

    setCheckoutBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/checkout/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: 'electrova',
          paymentMode,
          items: cart.map((c) => ({ id: c.product.id, quantity: c.quantity })),
        }),
      });
      const verified = await res.json();
      if (!res.ok || !verified.verified) {
        throw new Error(verified.error || 'Checkout verification failed.');
      }
      const orderId = await createOrder({
        app: 'electrova',
        ownerId: user.uid,
        itemCount: verified.itemCount,
        itemsSummary: verified.itemsSummary,
        subtotalCents: verified.subtotalCents,
        taxCents: verified.taxCents,
        shippingCents: verified.shippingCents,
        totalCents: verified.totalCents,
        status: 'confirmed',
        paymentMode,
        notes: `Simulated ${paymentMode === 'simulated_card' ? 'card' : 'store credit'} checkout verified by server pricing engine.`,
        verificationHash: verified.verificationHash,
      });
      setCart([]);
      setCartOpen(false);
      setNotice({
        msg: `Simulated order ${orderId.slice(0, 8)} confirmed for ${formatCurrency(verified.totalCents)}.`,
        tone: 'success',
      });
      const nextOrders = await fetchOrders('electrova', isAdmin);
      setOrders(nextOrders);
    } catch (err) {
      setNotice({
        msg: err instanceof Error ? err.message : 'Unable to complete simulated checkout.',
        tone: 'error',
      });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const parsed = productFormSchema.safeParse({
      name: form.name,
      category: form.category,
      priceDollars: Number(form.priceDollars),
      stock: Number(form.stock),
      summary: form.summary,
    });
    if (!parsed.success) {
      setNotice({ msg: 'Please enter valid product details.', tone: 'error' });
      return;
    }
    const id = editingId ?? `el-${slugifySafeId(parsed.data.name)}`;
    const record: ElectrovaProduct = {
      id,
      name: parsed.data.name,
      category: parsed.data.category,
      priceCents: Math.round(parsed.data.priceDollars * 100),
      stock: parsed.data.stock,
      summary: parsed.data.summary,
      specs: ['Modular Architecture', 'Hardware Security Enclave'],
      imageUrl: SUITE_IMAGES.electrovaDevice,
      featured: false,
    };
    try {
      await upsertCatalogItem('electrova_products', record, !editingId, 'electrova');
      setProducts((prev) =>
        editingId ? prev.map((p) => (p.id === id ? record : p)) : [record, ...prev],
      );
      setEditingId(null);
      setForm({ name: '', category: 'Compute', priceDollars: '999', stock: '10', summary: '' });
      setNotice({ msg: `Saved ${record.name}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Failed to save product. Confirm admin privileges and verified email.', tone: 'error' });
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!isAdmin) return;
    try {
      await removeCatalogItem('electrova_products', id, 'electrova');
      setProducts((prev) => prev.filter((p) => p.id !== id));
      setNotice({ msg: 'Product removed from catalog.', tone: 'info' });
    } catch {
      setNotice({ msg: 'Permission denied deleting product.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-10 animate-enter">
      {notice && (
        <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />
      )}

      {activeTab === 'explore' && (() => {
        const spotlight = products.find((p) => p.id === spotlightId) ?? products[0];
        return (
          <div className="space-y-12 rounded-none bg-lab-grid p-4 sm:p-8 border border-cyan-400/20">
            {/* Sharp Industrial Hardware Inspection Lab Stage */}
            <section className="grid lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <p className="font-mono text-xs uppercase tracking-[0.22em] text-cyan-300">
                    Hardware Lab · Precision Series
                  </p>
                  <h1 className="font-display text-4xl xl:text-6xl font-semibold leading-[0.98] tracking-tight text-white">
                    {spotlight.name}
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed max-w-md">
                    {spotlight.summary}
                  </p>
                </div>

                {/* Interactive Design / Specs Lens Switcher */}
                <div className="space-y-4">
                  <div className="inline-flex border border-cyan-400/30 bg-[#040a10]">
                    <button
                      type="button"
                      onClick={() => setLensMode('design')}
                      className={`px-4 py-2 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        lensMode === 'design' ? 'bg-cyan-400 text-slate-950 font-semibold' : 'text-cyan-200 hover:bg-cyan-400/10'
                      }`}
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => setLensMode('specs')}
                      className={`px-4 py-2 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        lensMode === 'specs' ? 'bg-cyan-400 text-slate-950 font-semibold' : 'text-cyan-200 hover:bg-cyan-400/10'
                      }`}
                    >
                      Technical Specs
                    </button>
                  </div>

                  {lensMode === 'specs' ? (
                    <div className="divide-y divide-cyan-400/15 border border-cyan-400/20 bg-[#050d15]/90">
                      {spotlight.specs.map((spec, idx) => (
                        <div key={spec} className="px-4 py-2.5 flex items-center justify-between text-xs font-mono">
                          <span className="text-cyan-400/80">SPEC_0{idx + 1}</span>
                          <span className="text-slate-100">{spec}</span>
                        </div>
                      ))}
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs font-mono">
                        <span className="text-cyan-400/80">INVENTORY</span>
                        <span className="text-emerald-300 font-tabular">{spotlight.stock} UNITS</span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-4 border-t border-cyan-400/20 pt-4 font-mono">
                      <div>
                        <div className="text-2xl font-semibold font-tabular text-cyan-300">{formatCurrency(spotlight.priceCents)}</div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">Unit Price</div>
                      </div>
                      <div>
                        <div className="text-2xl font-semibold font-tabular text-white">{spotlight.stock}</div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">In Vault</div>
                      </div>
                      <div>
                        <div className="text-2xl font-semibold text-white">{source === 'firestore' ? 'LIVE' : 'DEMO'}</div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">Catalog</div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => addToCart(spotlight)}
                    className="chamfer-card px-6 py-3 bg-cyan-400 text-slate-950 font-mono text-xs font-semibold uppercase tracking-wider hover:bg-cyan-300 transition-colors"
                  >
                    Add Unit to Bag
                  </button>
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-3 border border-cyan-400/35 font-mono text-xs uppercase tracking-wider text-cyan-200 hover:bg-cyan-400/10 transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Bag [{cartCount}]</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 relative chamfer-card border border-cyan-400/30 bg-[#050d15] overflow-hidden min-h-[340px] lg:min-h-[440px]">
                <SafeImage
                  key={spotlight.id}
                  src={sanitizeDisplayUrl(spotlight.imageUrl, SUITE_IMAGES.electrovaHero)}
                  alt={spotlight.name}
                  fallbackTitle={spotlight.name}
                  className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#03070b] via-transparent to-cyan-500/5" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 font-mono">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-300">{spotlight.category}</p>
                    <p className="text-lg text-white font-semibold">{spotlight.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(spotlight)}
                    className="px-3 py-1.5 border border-cyan-300/40 bg-black/50 backdrop-blur-md text-[11px] uppercase tracking-wider text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 transition-colors"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            </section>

            {/* Horizontal Hardware Selector Rail */}
            <div className="flex items-stretch gap-3 overflow-x-auto pb-2">
              {products.map((p, idx) => {
                const active = p.id === spotlight.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSpotlightId(p.id)}
                    className={`min-w-[190px] text-left p-3.5 border transition-all shrink-0 ${
                      active
                        ? 'border-cyan-400 bg-cyan-400/12'
                        : 'border-white/10 bg-[#050d15]/80 hover:border-cyan-400/40'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] text-cyan-300/80 mb-1">
                      <span>0{idx + 1}</span>
                      <span>{p.category.toUpperCase()}</span>
                    </div>
                    <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                    <p className="text-[11px] font-mono font-tabular text-slate-400 mt-0.5">{formatCurrency(p.priceCents)}</p>
                  </button>
                );
              })}
            </div>

            <section id="electrova-catalog" className="space-y-6 pt-2">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyan-400/15 pb-4">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition-colors whitespace-nowrap shrink-0 ${
                        category === cat
                          ? 'bg-cyan-400 border-cyan-400 text-slate-950 font-semibold'
                          : 'border-white/10 text-slate-400 hover:border-cyan-400/40 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 w-full md:w-auto">
                  <button
                    type="button"
                    onClick={() => setOnlySaved((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 border font-mono text-[11px] uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
                      onlySaved
                        ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                        : 'border-white/10 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${onlySaved ? 'fill-cyan-300 text-cyan-300' : ''}`} />
                    <span>Saved [{wishlist.length}]</span>
                  </button>
                  <div className="relative flex-1 md:w-64">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter modules..."
                      aria-label="Search hardware catalog"
                      className="w-full pl-9 pr-3.5 py-2 bg-[#040a10] border border-cyan-400/20 font-mono text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-80 chamfer-card bg-white/[0.03] border border-white/10 animate-pulse" />
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <EmptyState
                  title="No hardware matches your filter"
                  description="Try clearing the search query or selecting a different hardware category."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setCategory('All');
                      }}
                      className="px-4 py-2 border border-cyan-400/30 text-sm text-white hover:bg-cyan-400/10"
                    >
                      Reset Filters
                    </button>
                  }
                />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filtered.map((item) => (
                    <article
                      key={item.id}
                      onMouseEnter={() => setSpotlightId(item.id)}
                      className="group chamfer-card border border-cyan-400/20 bg-[#06111a] overflow-hidden flex flex-col transition-all duration-200 hover:border-cyan-300/60"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(item)}
                        className="block aspect-[4/3] w-full overflow-hidden bg-slate-950 text-left"
                      >
                        <SafeImage
                          src={sanitizeDisplayUrl(item.imageUrl, SUITE_IMAGES.electrovaDevice)}
                          alt={item.name}
                          fallbackTitle={item.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                        />
                      </button>
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-cyan-300/80 mb-1.5">
                          <span>{item.category.toUpperCase()} · {item.stock > 0 ? `${item.stock} LEFT` : 'OUT'}</span>
                          <button
                            type="button"
                            onClick={() => toggleWishlist(item.id)}
                            aria-label={wishlist.includes(item.id) ? 'Remove from saved' : 'Save product'}
                            className="p-1 text-slate-400 hover:text-cyan-300 transition-colors"
                          >
                            <Heart className={`w-4 h-4 ${wishlist.includes(item.id) ? 'fill-cyan-400 text-cyan-400' : ''}`} />
                          </button>
                        </div>
                        <h3 className="text-base font-semibold text-white mb-1">{item.name}</h3>
                        <p className="text-xs text-slate-400 line-clamp-2 mb-5 flex-1">{item.summary}</p>
                        <div className="flex items-center justify-between gap-3 pt-4 border-t border-cyan-400/15">
                          <span className="font-mono text-base font-semibold font-tabular text-cyan-200">
                            {formatCurrency(item.priceCents)}
                          </span>
                          <button
                            type="button"
                            disabled={item.stock === 0}
                            onClick={() => addToCart(item)}
                            className="px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider border border-cyan-400/35 text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                          >
                            Add Unit
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {activeTab === 'dashboard' && (
        <section className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold text-white">Order History</h2>
              <p className="text-sm text-slate-400">Your server-verified simulated hardware purchases.</p>
            </div>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 text-xs font-medium whitespace-nowrap shrink-0"
            >
              Open Bag ({cartCount})
            </button>
          </div>

          {user && <AccountProfilePanel />}
          {!user ? (
            <EmptyState
              title="Sign in to view your orders"
              description="Order records are isolated per user ID in Firestore security rules."
              action={
                <button type="button" onClick={openAuthModal} className="px-5 py-2.5 rounded-lg bg-cyan-400 text-slate-950 text-sm font-medium">
                  Sign In
                </button>
              }
            />
          ) : orders.length === 0 ? (
            <EmptyState
              title="No hardware orders yet"
              description="Add an item from the catalog and run simulated checkout to verify server-side pricing."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-sm text-left">
                <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-3 px-4 font-medium">Order ID</th>
                    <th className="py-3 px-4 font-medium">Items</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono text-xs text-slate-300">{ord.id.slice(0, 10)}</td>
                      <td className="py-3 px-4 text-slate-200">{ord.itemsSummary}</td>
                      <td className="py-3 px-4 text-right font-tabular text-white">{formatCurrency(ord.totalCents)}</td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={ord.status}
                          tone={ord.status === 'cancelled' ? 'danger' : ord.status === 'delivered' ? 'positive' : 'neutral'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {ord.status !== 'cancelled' && ord.status !== 'delivered' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await updateOrderStatus(ord.id, 'cancelled', 'electrova');
                                setOrders((prev) => prev.map((x) => (x.id === ord.id ? { ...x, status: 'cancelled' } : x)));
                                setNotice({ msg: 'Order cancelled and locked.', tone: 'info' });
                              } catch {
                                setNotice({ msg: 'Unable to cancel this order.', tone: 'error' });
                              }
                            }}
                            className="text-xs text-rose-300 hover:underline"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">Locked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'admin' && (
        <section className="space-y-8">
          {!isAdmin ? (
            <EmptyState
              title="Administrator access required"
              description="Catalog mutations and cross-customer order views are locked to verified administrators in Firestore rules."
            />
          ) : (
            <>
              <form onSubmit={handleSaveProduct} className="rounded-2xl border border-white/10 bg-[#0d131c] p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  {editingId ? 'Edit Product' : 'Add Hardware Product'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <input
                    required
                    maxLength={100}
                    placeholder="Product name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
                  />
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ElectrovaProduct['category'] })}
                    className="px-3.5 py-2 rounded-lg bg-[#0d131c] border border-white/10 text-sm text-white"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="Price USD"
                    value={form.priceDollars}
                    onChange={(e) => setForm({ ...form, priceDollars: e.target.value })}
                    className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular"
                  />
                  <input
                    required
                    type="number"
                    min="0"
                    placeholder="Stock"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular"
                  />
                </div>
                <textarea
                  required
                  rows={2}
                  maxLength={400}
                  placeholder="Concise technical description..."
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
                />
                <div className="flex items-center gap-3">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 text-xs font-medium">
                    {editingId ? 'Save Changes' : 'Create Product'}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setForm({ name: '', category: 'Compute', priceDollars: '999', stock: '10', summary: '' });
                      }}
                      className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-white/10">
                <table className="w-full text-sm text-left">
                  <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-3 px-4 font-medium">Name</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium text-right">Price</th>
                      <th className="py-3 px-4 font-medium text-right">Stock</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 text-white font-medium">{p.name}</td>
                        <td className="py-3 px-4 text-slate-400">{p.category}</td>
                        <td className="py-3 px-4 text-right font-tabular text-slate-200">{formatCurrency(p.priceCents)}</td>
                        <td className="py-3 px-4 text-right font-tabular text-slate-200">{p.stock}</td>
                        <td className="py-3 px-4 text-right space-x-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(p.id);
                              setForm({
                                name: p.name,
                                category: p.category,
                                priceDollars: String(p.priceCents / 100),
                                stock: String(p.stock),
                                summary: p.summary,
                              });
                            }}
                            className="text-xs text-cyan-300 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            className="text-xs text-rose-300 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {orders.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-base font-semibold text-white">Order Fulfillment Queue</h3>
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-4 font-medium">Order</th>
                          <th className="py-3 px-4 font-medium">Summary</th>
                          <th className="py-3 px-4 font-medium text-right">Total</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {orders.map((ord) => (
                          <tr key={ord.id}>
                            <td className="py-3 px-4 font-mono text-xs text-slate-300">{ord.id.slice(0, 8)}</td>
                            <td className="py-3 px-4 text-slate-200">{ord.itemsSummary}</td>
                            <td className="py-3 px-4 text-right font-tabular text-white">{formatCurrency(ord.totalCents)}</td>
                            <td className="py-3 px-4">
                              <select
                                value={ord.status}
                                onChange={async (e) => {
                                  const next = e.target.value as OrderRecord['status'];
                                  await updateOrderStatus(ord.id, next, 'electrova');
                                  setOrders((prev) => prev.map((o) => (o.id === ord.id ? { ...o, status: next } : o)));
                                }}
                                className="px-2.5 py-1 rounded bg-[#0d131c] border border-white/15 text-xs text-white"
                              >
                                {['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'].map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0d131c] overflow-hidden grid md:grid-cols-2">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              aria-label="Close product details"
              className="absolute top-3 right-3 z-10 p-2 rounded-lg bg-black/50 text-white hover:bg-black/80"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="aspect-[4/3] md:aspect-auto bg-slate-950">
              <SafeImage
                src={sanitizeDisplayUrl(selectedProduct.imageUrl, SUITE_IMAGES.electrovaDevice)}
                alt={selectedProduct.name}
                fallbackTitle={selectedProduct.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <p className="text-xs text-cyan-300">{selectedProduct.category} · {selectedProduct.stock} in stock</p>
                <h3 className="text-2xl font-semibold text-white">{selectedProduct.name}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{selectedProduct.summary}</p>
                <ul className="space-y-1.5 pt-2 text-xs text-slate-300">
                  {selectedProduct.specs.map((s) => (
                    <li key={s} className="border-b border-white/5 pb-1.5">{s}</li>
                  ))}
                </ul>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xl font-semibold font-tabular text-white">{formatCurrency(selectedProduct.priceCents)}</span>
                <button
                  type="button"
                  onClick={() => {
                    addToCart(selectedProduct);
                    setSelectedProduct(null);
                    setCartOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-lg bg-cyan-400 text-slate-950 text-xs font-medium hover:bg-cyan-300"
                >
                  Add to Bag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md h-full bg-[#0b1018] border-l border-white/10 p-6 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <h3 className="text-lg font-semibold text-white">Hardware Bag ({cartCount})</h3>
              <button type="button" onClick={() => setCartOpen(false)} aria-label="Close bag" className="p-2 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">Your bag is currently empty.</p>
              ) : (
                cart.map(({ product, quantity }) => (
                  <div key={product.id} className="flex items-center justify-between gap-3 border-b border-white/5 pb-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{product.name}</p>
                      <p className="text-xs text-slate-400 font-tabular">{formatCurrency(product.priceCents)} each</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={() => updateQty(product.id, -1)} aria-label="Decrease quantity" className="p-1 rounded bg-white/5 hover:bg-white/10">
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-tabular w-5 text-center">{quantity}</span>
                      <button type="button" onClick={() => updateQty(product.id, 1)} aria-label="Increase quantity" className="p-1 rounded bg-white/5 hover:bg-white/10">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => updateQty(product.id, -quantity)} aria-label="Remove item" className="p-1 text-slate-500 hover:text-rose-300">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPaymentMode('simulated_card')}
                  className={`flex-1 py-1.5 rounded-md border transition-colors ${
                    paymentMode === 'simulated_card'
                      ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                      : 'border-white/10 text-slate-400'
                  }`}
                >
                  Simulated Card
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('simulated_credits')}
                  className={`flex-1 py-1.5 rounded-md border transition-colors ${
                    paymentMode === 'simulated_credits'
                      ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                      : 'border-white/10 text-slate-400'
                  }`}
                >
                  Demo Credits
                </button>
              </div>
              <div className="space-y-1 text-xs text-slate-400">
                <div className="flex justify-between">
                  <span>Estimated subtotal</span>
                  <span className="font-tabular text-white">{formatCurrency(cartSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Shipping (free over $1,000)</span>
                  <span className="font-tabular">{cartSubtotal >= 100000 ? 'Free' : '$25'}</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Simulated payment only. Exact tax, shipping, and total are recalculated on the server.
              </p>
              <button
                type="button"
                disabled={cart.length === 0 || checkoutBusy}
                onClick={handleCheckout}
                className="w-full py-2.5 rounded-lg bg-cyan-400 text-slate-950 text-sm font-medium hover:bg-cyan-300 disabled:opacity-50"
              >
                {checkoutBusy ? 'Verifying on server...' : user ? 'Confirm Simulated Order' : 'Sign In to Checkout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
