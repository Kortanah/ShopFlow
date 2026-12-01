#!/usr/bin/env python3
"""Batch 8 part 2: AiTab rewrite (no built-in, fetch-models inline with model input)
+ filters on admin tables + agent-brain copy tweak."""
import sys

FAILS = []

def rep(path, old, new, count=1):
    with open(path) as fh:
        s = fh.read()
    n = s.count(old)
    if n != count:
        FAILS.append(f"{path}: anchor found {n}x (expected {count}): {old[:80]!r}")
        return
    s = s.replace(old, new)
    with open(path, "w") as fh:
        fh.write(s)
    print(f"ok  {path}: {old.strip().splitlines()[0][:60]!r}")

P = "src/components/views/admin.tsx"

# ── icon import + shared filter helpers ──
rep(P, 'Activity, AppWindow, Bot, CheckCircle2, CreditCard, KeyRound, LayoutDashboard, Loader2, LockKeyhole, Menu, MessageSquare, MessageSquareText, Package, Pencil, Plus, RefreshCw, RotateCcw, Settings, ShieldCheck, Store, Trash2, TriangleAlert, Users, X, XCircle, Banknote } from "lucide-react";',
      'Activity, AppWindow, Bot, CheckCircle2, CreditCard, KeyRound, LayoutDashboard, Loader2, LockKeyhole, Menu, MessageSquare, MessageSquareText, Package, Pencil, Plus, RefreshCw, RotateCcw, Search, Settings, ShieldCheck, Store, Trash2, TriangleAlert, Users, X, XCircle, Banknote } from "lucide-react";')

rep(P, 'function UsersTab() {',
'''/** Text filter shared by the admin tables — one search box, client-side matching. */
function TableFilter({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="relative block w-full max-w-xs">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="h-9 pl-9" />
    </label>
  );
}

/** Status chips shared by the admin tables — "all" plus one chip per value. */
function ChipFilter({ options, value, onChange, label }: { options: string[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {["all", ...options].map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
            value === o ? "border-canopy bg-canopy text-canopy-foreground" : "bg-background text-muted-foreground hover:text-foreground"
          }`}
        >
          {o === "all" ? "All" : o.replace("_", " ")}
        </button>
      ))}
    </div>
  );
}

function UsersTab() {''')

# ── ShopsTab filter ──
rep(P, '''  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [renaming, setRenaming] = useState<AdminShop | null>(null);''',
'''  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [renaming, setRenaming] = useState<AdminShop | null>(null);
  const [q, setQ] = useState("");''')

rep(P, '''  return (
    <div className="rounded-3xl border-2 bg-card shadow-chunky">
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3 sm:pl-5">Shop</TableHead>''',
'''  const f = q.trim().toLowerCase();
  const shopRows = (shops ?? []).filter((s) => !f || [s.name, s.slug, ...s.members.map((m) => m.user.email)].join(" ").toLowerCase().includes(f));

  return (
    <div className="rounded-3xl border-2 bg-card shadow-chunky">
      <div className="border-b p-4">
        <TableFilter value={q} onChange={setQ} placeholder="Filter by shop, web address or owner…" label="Filter shops" />
      </div>
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3 sm:pl-5">Shop</TableHead>''')

rep(P, '''          {(shops ?? []).map((s) => (
            <TableRow key={s.id}>''',
'''          {shopRows.map((s) => (
            <TableRow key={s.id}>''')

rep(P, '''          {shops !== null && shops.length === 0 && (
            <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No shops yet.</TableCell></TableRow>
          )}''',
'''          {shops !== null && shopRows.length === 0 && (
            <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">{f ? "No shops match the filter." : "No shops yet."}</TableCell></TableRow>
          )}''')

# ── DataTab filters (products / orders / conversations) ──
rep(P, '''  const [data, setData] = useState<{ products: AdminProduct[]; orders: AdminOrder[]; conversations: AdminConversation[] } | null>(null);
  const [edits, setEdits] = useState<Record<string, { price: string; stock: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);''',
'''  const [data, setData] = useState<{ products: AdminProduct[]; orders: AdminOrder[]; conversations: AdminConversation[] } | null>(null);
  const [edits, setEdits] = useState<Record<string, { price: string; stock: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [qP, setQP] = useState("");
  const [qO, setQO] = useState("");
  const [qC, setQC] = useState("");
  const [productStatus, setProductStatus] = useState("all");
  const [orderStatus, setOrderStatus] = useState("all");
  const [convStatus, setConvStatus] = useState("all");''')

rep(P, '''  if (!data) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-5">
      {/* Products */}
      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Products — every shop ({data.products.length})</p>
        <div className="thin-scroll max-h-96 overflow-auto">
          <Table>''',
'''  if (!data) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const fP = qP.trim().toLowerCase();
  const fO = qO.trim().toLowerCase();
  const fC = qC.trim().toLowerCase();
  const productRows = data.products.filter((p) => (productStatus === "all" || (productStatus === "active") === p.active) && (!fP || [p.name, p.shop.name].join(" ").toLowerCase().includes(fP)));
  const orderRows = data.orders.filter((o) => (orderStatus === "all" || o.status === orderStatus) && (!fO || [o.customerName, o.shop.name, o.source].join(" ").toLowerCase().includes(fO)));
  const convRows = data.conversations.filter((c) => (convStatus === "all" || c.status === convStatus) && (!fC || [c.customerName, c.customerPhone, c.shop.name, c.channel].join(" ").toLowerCase().includes(fC)));
  const convStatuses = [...new Set(data.conversations.map((c) => c.status))];

  return (
    <div className="space-y-5">
      {/* Products */}
      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Products — every shop ({data.products.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qP} onChange={setQP} placeholder="Filter by product or shop…" label="Filter products" />
          <ChipFilter options={["active", "inactive"]} value={productStatus} onChange={setProductStatus} label="Filter products by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">
          <Table>''')

rep(P, '''              {data.products.map((p) => (
                <TableRow key={p.id}>''',
'''              {productRows.map((p) => (
                <TableRow key={p.id}>''')

rep(P, '''              {data.products.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No products yet.</TableCell></TableRow>
              )}''',
'''              {productRows.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{fP || productStatus !== "all" ? "Nothing matches the filter." : "No products yet."}</TableCell></TableRow>
              )}''')

rep(P, '''        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Orders — every shop ({data.orders.length})</p>
        <div className="thin-scroll max-h-96 overflow-auto">''',
'''        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Orders — every shop ({data.orders.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qO} onChange={setQO} placeholder="Filter by customer, shop or source…" label="Filter orders" />
          <ChipFilter options={[...ORDER_STATUSES]} value={orderStatus} onChange={setOrderStatus} label="Filter orders by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">''')

rep(P, '''              {data.orders.map((o) => (
                <TableRow key={o.id}>''',
'''              {orderRows.map((o) => (
                <TableRow key={o.id}>''')

rep(P, '''              {data.orders.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No orders yet.</TableCell></TableRow>
              )}''',
'''              {orderRows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{fO || orderStatus !== "all" ? "Nothing matches the filter." : "No orders yet."}</TableCell></TableRow>
              )}''')

rep(P, '''        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Conversations — every shop ({data.conversations.length})</p>
        <div className="thin-scroll max-h-96 overflow-auto">''',
'''        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Conversations — every shop ({data.conversations.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qC} onChange={setQC} placeholder="Filter by customer, phone or shop…" label="Filter conversations" />
          <ChipFilter options={convStatuses} value={convStatus} onChange={setConvStatus} label="Filter conversations by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">''')

rep(P, '''              {data.conversations.map((c) => (
                <TableRow key={c.id}>''',
'''              {convRows.map((c) => (
                <TableRow key={c.id}>''')

rep(P, '''              {data.conversations.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No conversations yet.</TableCell></TableRow>
              )}''',
'''              {convRows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{fC || convStatus !== "all" ? "Nothing matches the filter." : "No conversations yet."}</TableCell></TableRow>
              )}''')

if FAILS:
    print("\\nFAILED anchors:")
    for x in FAILS:
        print(" -", x)
    sys.exit(1)
print("part 2 done")
