import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Minus, Plus, Search, UtensilsCrossed, X } from 'lucide-react';
import { INITIAL_BITE_MENU, SUITE_IMAGES, type BiteMenuItem } from '../shared/catalog';
import { formatCurrency, menuItemFormSchema, slugifySafeId, stripDangerousHtml } from '../shared/security';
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

const COURSES = ['All', 'Tasting', 'Starters', 'Mains', 'Desserts', 'Beverages'] as const;
const DIETS = ['All', 'Standard', 'Vegan', 'Gluten-Free', 'Pescatarian'] as const;
const ORDER_STEPS = ['pending', 'confirmed', 'preparing', 'delivered'] as const;

export function BiteApp({ activeTab }: { activeTab: 'explore' | 'dashboard' | 'admin' }) {
  const { user, isAdmin, emailVerified, openAuthModal } = useAuth();
  const [menu, setMenu] = useState<BiteMenuItem[]>(INITIAL_BITE_MENU);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [courseFilter, setCourseFilter] = useState<string>('All');
  const [dietFilter, setDietFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [bag, setBag] = useState<{ item: BiteMenuItem; quantity: number }[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [kitchenNote, setKitchenNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const [form, setForm] = useState({
    name: '',
    course: 'Mains' as BiteMenuItem['course'],
    priceDollars: '32',
    dietary: 'Standard' as BiteMenuItem['dietary'],
    description: '',
    available: true,
  });

  useEffect(() => {
    fetchCatalogOrFallback<BiteMenuItem>('bite_menu', INITIAL_BITE_MENU).then(({ items }) =>
      setMenu(items),
    );
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchOrders('bite', isAdmin)
      .then(setOrders)
      .catch(() => setOrders([]));
  }, [user, isAdmin, activeTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menu.filter((m) => {
      const cOk = courseFilter === 'All' || m.course === courseFilter;
      const dOk = dietFilter === 'All' || m.dietary === dietFilter;
      const qOk =
        !q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);
      return cOk && dOk && qOk;
    });
  }, [menu, courseFilter, dietFilter, search]);

  const bagCount = bag.reduce((a, b) => a + b.quantity, 0);
  const bagSubtotal = bag.reduce((a, b) => a + b.item.priceCents * b.quantity, 0);

  const groupedCourses = useMemo(() => {
    const order = ['Tasting', 'Starters', 'Mains', 'Desserts', 'Beverages'] as const;
    return order
      .map((course) => ({
        course,
        items: filtered.filter((d) => d.course === course),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const addDish = (item: BiteMenuItem) => {
    setBag((prev) => {
      const existing = prev.find((x) => x.item.id === item.id);
      if (existing) {
        return prev.map((x) => (x.item.id === item.id ? { ...x, quantity: Math.min(10, x.quantity + 1) } : x));
      }
      return [...prev, { item, quantity: 1 }];
    });
    setNotice({ msg: `Added ${item.name} to tray.`, tone: 'info' });
  };

  const handleCheckout = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!emailVerified) {
      setNotice({ msg: 'Verify your email before submitting a kitchen order.', tone: 'error' });
      return;
    }
    if (bag.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/checkout/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: 'bite',
          paymentMode: 'simulated_card',
          items: bag.map((b) => ({ id: b.item.id, quantity: b.quantity })),
          notes: stripDangerousHtml(kitchenNote).slice(0, 300),
        }),
      });
      const verified = await res.json();
      if (!res.ok || !verified.verified) {
        throw new Error(verified.error || 'Could not verify order total.');
      }
      await createOrder({
        app: 'bite',
        ownerId: user.uid,
        itemCount: verified.itemCount,
        itemsSummary: verified.itemsSummary,
        subtotalCents: verified.subtotalCents,
        taxCents: verified.taxCents,
        shippingCents: verified.shippingCents,
        totalCents: verified.totalCents,
        status: 'preparing',
        paymentMode: 'simulated_card',
        notes: stripDangerousHtml(kitchenNote).slice(0, 300),
        verificationHash: verified.verificationHash,
      });
      setBag([]);
      setKitchenNote('');
      setBagOpen(false);
      setNotice({ msg: `Kitchen order placed (${formatCurrency(verified.totalCents)}, simulated payment).`, tone: 'success' });
      const next = await fetchOrders('bite', isAdmin);
      setOrders(next);
    } catch (err) {
      setNotice({ msg: err instanceof Error ? err.message : 'Order failed.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDish = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const parsed = menuItemFormSchema.safeParse({
      name: form.name,
      course: form.course,
      priceDollars: Number(form.priceDollars),
      dietary: form.dietary,
      description: form.description,
    });
    if (!parsed.success) {
      setNotice({ msg: 'Please check menu item fields.', tone: 'error' });
      return;
    }
    const id = editingId ?? `bt-${slugifySafeId(parsed.data.name)}`;
    const item: BiteMenuItem = {
      id,
      name: parsed.data.name,
      course: parsed.data.course,
      priceCents: Math.round(parsed.data.priceDollars * 100),
      dietary: parsed.data.dietary,
      description: parsed.data.description,
      available: form.available,
    };
    try {
      await upsertCatalogItem('bite_menu', item, !editingId, 'bite');
      setMenu((prev) => (editingId ? prev.map((m) => (m.id === id ? item : m)) : [item, ...prev]));
      setEditingId(null);
      setForm({ name: '', course: 'Mains', priceDollars: '32', dietary: 'Standard', description: '', available: true });
      setNotice({ msg: `Saved ${item.name}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Permission denied saving dish.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-10 animate-enter">
      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      {activeTab === 'explore' && (
        <div className="bg-ember-vignette rounded-[32px] border border-orange-400/15 px-4 sm:px-8 lg:px-12 py-8 sm:py-12 space-y-14">
          {/* Dramatic Centered Tasting Theater Hero */}
          <section className="max-w-4xl mx-auto text-center space-y-7">
            <div className="space-y-3">
              <p className="text-xs tracking-[0.22em] uppercase text-orange-300/90">
                Volcanic Hearth · Seasonal Tasting Theater
              </p>
              <h1 className="font-serif-luxury text-5xl sm:text-7xl font-semibold leading-[0.98] text-white tracking-tight">
                Fire, Stone &amp; Silence.
              </h1>
              <p className="text-sm sm:text-base text-slate-400 max-w-xl mx-auto leading-relaxed">
                A chaptered evening tasting menu composed from ember-kissed coastal produce, served with server-verified pricing and private kitchen notes.
              </p>
            </div>

            <div className="relative rounded-[28px] overflow-hidden border border-orange-300/20 shadow-[0_32px_90px_-30px_rgba(240,132,78,0.35)]">
              <div className="h-[280px] sm:h-[400px] w-full">
                <SafeImage
                  src={SUITE_IMAGES.biteHero}
                  alt="BITE ember-seared scallop served on matte volcanic stoneware"
                  fallbackTitle="BITE Tasting Plate"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#0c0706] via-[#0c0706]/25 to-transparent" />
              <div className="absolute bottom-6 inset-x-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-left">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-orange-300">First Act · Featured Course</p>
                  <p className="font-serif-luxury text-3xl sm:text-4xl font-semibold text-white mt-0.5">
                    Ember-Seared Diver Scallop
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => document.getElementById('bite-menu')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-5 py-2.5 rounded-full bg-[#f0844e] text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    Read the Menu
                  </button>
                  <button
                    type="button"
                    onClick={() => setBagOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-white/20 bg-black/45 backdrop-blur-md text-xs text-white hover:bg-white/10 transition-colors whitespace-nowrap"
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5 text-orange-300" />
                    <span>Tray ({bagCount})</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Filter Strip */}
          <section id="bite-menu" className="max-w-4xl mx-auto space-y-10">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-orange-300/15">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10 overflow-x-auto">
                  {COURSES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCourseFilter(c)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap shrink-0 transition-colors ${
                        courseFilter === c ? 'bg-[#f0844e] text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <select
                  value={dietFilter}
                  onChange={(e) => setDietFilter(e.target.value)}
                  aria-label="Filter by dietary preference"
                  className="px-3.5 py-2 rounded-full bg-[#160e0b] border border-white/15 text-xs text-slate-200 focus:border-[#f0844e] focus:outline-none"
                >
                  {DIETS.map((d) => <option key={d} value={d}>{d === 'All' ? 'All Diets' : d}</option>)}
                </select>
              </div>
              <div className="relative w-full md:w-56">
                <Search className="w-4 h-4 text-orange-300/70 absolute left-3.5 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search courses..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-full bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#f0844e] focus:outline-none"
                />
              </div>
            </div>

            {/* Chaptered Dotted-Leader Tasting Menu */}
            {groupedCourses.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No dishes match your current course or dietary selection.
              </div>
            ) : (
              <div className="space-y-12">
                {groupedCourses.map((group, gIdx) => (
                  <div key={group.course} className="space-y-6">
                    <div className="flex items-baseline justify-between border-b border-orange-300/20 pb-2.5">
                      <div className="flex items-baseline gap-3">
                        <span className="text-xs font-mono text-orange-300/80">0{gIdx + 1}</span>
                        <h2 className="font-serif-luxury text-3xl sm:text-4xl font-semibold text-white tracking-tight">
                          {group.course}
                        </h2>
                      </div>
                      <span className="text-xs text-slate-500">{group.items.length} selections</span>
                    </div>

                    <div className="space-y-6">
                      {group.items.map((dish) => {
                        const qtyInBag = bag.find((b) => b.item.id === dish.id)?.quantity ?? 0;
                        return (
                          <article key={dish.id} className="group flex flex-col sm:flex-row sm:items-end gap-4">
                            <div className="flex-1 space-y-1">
                              <div className="flex items-baseline">
                                <h3 className="font-serif-luxury text-2xl font-medium text-white group-hover:text-orange-200 transition-colors">
                                  {dish.name}
                                </h3>
                                <span className="menu-leader hidden sm:block" aria-hidden="true" />
                                <span className="hidden sm:inline font-tabular text-lg font-medium text-orange-200 shrink-0">
                                  {formatCurrency(dish.priceCents)}
                                </span>
                              </div>
                              <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
                                {dish.description}
                                <span className="ml-2 text-xs text-orange-300/75">· {dish.dietary}</span>
                              </p>
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <span className="sm:hidden font-tabular text-base font-medium text-orange-200">
                                {formatCurrency(dish.priceCents)}
                              </span>
                              <button
                                type="button"
                                disabled={!dish.available}
                                onClick={() => addDish(dish)}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-orange-300/30 text-xs font-medium text-orange-100 hover:bg-[#f0844e] hover:text-slate-950 hover:border-[#f0844e] transition-colors disabled:opacity-40 whitespace-nowrap"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{!dish.available ? 'Sold Out' : qtyInBag > 0 ? `Add (${qtyInBag})` : 'Add'}</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Floating Bottom-Right Tasting Tray Dock */}
          {bagCount > 0 && (
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-4 px-5 py-3.5 rounded-full bg-[#f0844e] text-slate-950 shadow-[0_20px_50px_-10px_rgba(240,132,78,0.65)] hover:scale-[1.03] active:scale-[0.98] transition-transform"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                <UtensilsCrossed className="w-4 h-4" />
                <span>Tasting Tray ({bagCount})</span>
              </span>
              <span className="h-4 w-px bg-slate-950/25" aria-hidden="true" />
              <span className="text-sm font-bold font-tabular">{formatCurrency(bagSubtotal)}</span>
            </button>
          )}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-white">Your Dining Orders</h2>
            <p className="text-sm text-slate-400">Live kitchen progress tracking for simulated restaurant orders.</p>
          </div>
          {user && <AccountProfilePanel />}
          {!user ? (
            <EmptyState
              title="Sign in to track your orders"
              description="Dining orders are scoped exclusively to your account."
              action={<button type="button" onClick={openAuthModal} className="px-5 py-2.5 rounded-lg bg-[#eb7c4b] text-slate-950 text-sm font-medium">Sign In</button>}
            />
          ) : orders.length === 0 ? (
            <EmptyState title="No dining orders yet" description="Add courses from the tasting menu to send a simulated ticket to the kitchen." />
          ) : (
            <div className="space-y-4">
              {orders.map((o) => {
                const activeIdx = ORDER_STEPS.indexOf(o.status as (typeof ORDER_STEPS)[number]);
                return (
                  <div key={o.id} className="rounded-2xl border border-white/10 bg-[#16110e] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono text-slate-400">Ticket {o.id.slice(0, 8)}</p>
                        <p className="text-sm font-medium text-white mt-0.5">{o.itemsSummary}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-base font-semibold font-tabular text-white">{formatCurrency(o.totalCents)}</span>
                        <StatusText label={o.status} tone={o.status === 'delivered' ? 'positive' : o.status === 'cancelled' ? 'danger' : 'warning'} />
                        {o.status !== 'delivered' && o.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateOrderStatus(o.id, 'cancelled', 'bite');
                              setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, status: 'cancelled' } : x)));
                            }}
                            className="text-xs text-rose-300 hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                    {o.status !== 'cancelled' && (
                      <div className="grid grid-cols-4 gap-2 pt-1">
                        {ORDER_STEPS.map((step, i) => (
                          <div key={step} className="space-y-1.5">
                            <div className={`h-1.5 rounded-full ${i <= activeIdx ? 'bg-[#eb7c4b]' : 'bg-white/10'}`} />
                            <span className={`block text-[11px] capitalize ${i <= activeIdx ? 'text-orange-200' : 'text-slate-500'}`}>
                              {step}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'admin' && (
        <section className="space-y-8">
          {!isAdmin ? (
            <EmptyState
              title="Administrator access required"
              description="Kitchen ticket routing and menu curation are locked to verified administrators."
            />
          ) : (
            <>
              <form onSubmit={handleSaveDish} className="rounded-2xl border border-white/10 bg-[#16110e] p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  {editingId ? 'Edit Menu Dish' : 'Add Menu Dish'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <input required maxLength={100} placeholder="Dish name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white lg:col-span-2" />
                  <select value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value as BiteMenuItem['course'] })} className="px-3.5 py-2 rounded-lg bg-[#16110e] border border-white/10 text-sm text-white">
                    {COURSES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={form.dietary} onChange={(e) => setForm({ ...form, dietary: e.target.value as BiteMenuItem['dietary'] })} className="px-3.5 py-2 rounded-lg bg-[#16110e] border border-white/10 text-sm text-white">
                    {DIETS.filter((d) => d !== 'All').map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <input required type="number" min="1" placeholder="Price USD" value={form.priceDollars} onChange={(e) => setForm({ ...form, priceDollars: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular" />
                </div>
                <textarea required rows={2} maxLength={400} placeholder="Dish description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.available}
                      onChange={(e) => setForm({ ...form, available: e.target.checked })}
                      className="rounded border-white/20"
                    />
                    <span>Available to order</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#eb7c4b] text-slate-950 text-xs font-medium">
                      {editingId ? 'Save Changes' : 'Add Dish'}
                    </button>
                    {editingId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setForm({ name: '', course: 'Mains', priceDollars: '32', dietary: 'Standard', description: '', available: true });
                        }}
                        className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-white/10">
                <table className="w-full text-sm text-left">
                  <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-3 px-4 font-medium">Dish</th>
                      <th className="py-3 px-4 font-medium">Course</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Price</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {menu.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 px-4 text-white font-medium">{m.name}</td>
                        <td className="py-3 px-4 text-slate-400">{m.course} · {m.dietary}</td>
                        <td className="py-3 px-4">
                          <StatusText label={m.available ? 'Available' : 'Sold out'} tone={m.available ? 'positive' : 'warning'} />
                        </td>
                        <td className="py-3 px-4 text-right font-tabular text-slate-200">{formatCurrency(m.priceCents)}</td>
                        <td className="py-3 px-4 text-right space-x-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(m.id);
                              setForm({
                                name: m.name,
                                course: m.course,
                                priceDollars: String(m.priceCents / 100),
                                dietary: m.dietary,
                                description: m.description,
                                available: m.available,
                              });
                            }}
                            className="text-xs text-orange-300 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeCatalogItem('bite_menu', m.id, 'bite');
                              setMenu((prev) => prev.filter((x) => x.id !== m.id));
                            }}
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
                  <h3 className="text-base font-semibold text-white">Kitchen Ticket Queue</h3>
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-4 font-medium">Ticket</th>
                          <th className="py-3 px-4 font-medium">Dishes</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td className="py-3 px-4 font-mono text-xs text-slate-300">{o.id.slice(0, 8)}</td>
                            <td className="py-3 px-4 text-slate-200">{o.itemsSummary}</td>
                            <td className="py-3 px-4">
                              <select
                                value={o.status}
                                onChange={async (e) => {
                                  const next = e.target.value as OrderRecord['status'];
                                  await updateOrderStatus(o.id, next, 'bite');
                                  setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, status: next } : x)));
                                }}
                                className="px-2.5 py-1 rounded bg-[#16110e] border border-white/15 text-xs text-white"
                              >
                                {['pending', 'confirmed', 'preparing', 'delivered', 'cancelled'].map((s) => (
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

      {bagOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md h-full bg-[#120d0a] border-l border-white/10 p-6 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <h3 className="text-lg font-semibold text-white">Order Tray ({bagCount})</h3>
              <button type="button" onClick={() => setBagOpen(false)} aria-label="Close tray" className="p-2 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {bag.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">No dishes selected yet.</p>
              ) : (
                bag.map(({ item, quantity }) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 border-b border-white/5 pb-4">
                    <div>
                      <p className="text-sm font-medium text-white">{item.name}</p>
                      <p className="text-xs text-slate-400 font-tabular">{formatCurrency(item.priceCents)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setBag((prev) => prev.map((x) => x.item.id === item.id ? { ...x, quantity: x.quantity - 1 } : x).filter((x) => x.quantity > 0))} className="p-1 rounded bg-white/5"><Minus className="w-3.5 h-3.5" /></button>
                      <span className="text-xs font-tabular w-5 text-center">{quantity}</span>
                      <button type="button" onClick={() => setBag((prev) => prev.map((x) => x.item.id === item.id ? { ...x, quantity: Math.min(10, x.quantity + 1) } : x))} className="p-1 rounded bg-white/5"><Plus className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                ))
              )}
              {bag.length > 0 && (
                <textarea
                  rows={2}
                  maxLength={300}
                  value={kitchenNote}
                  onChange={(e) => setKitchenNote(e.target.value)}
                  placeholder="Allergy or dietary instructions (sanitized)..."
                  className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
                />
              )}
            </div>
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Subtotal</span>
                <span className="font-semibold font-tabular text-white">{formatCurrency(bagSubtotal)}</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Simulated kitchen checkout. Exact tax, delivery fee, and total are recalculated on the server.
              </p>
              <button
                type="button"
                disabled={bag.length === 0 || busy}
                onClick={handleCheckout}
                className="w-full py-2.5 rounded-lg bg-[#eb7c4b] text-slate-950 text-sm font-medium disabled:opacity-50"
              >
                {busy ? 'Verifying price...' : user ? 'Place Simulated Order' : 'Sign In to Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
