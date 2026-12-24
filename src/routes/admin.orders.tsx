import { useEffect, useMemo, useState } from "react";
import { useSearchQuery } from "@/components/admin/useSearchQuery";
import { PageSizeSelect } from "@/components/admin/PageSizeSelect";
import {
  CalendarCheck,
  Check,
  Copy,
  Download,
  Printer,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { DateRangePicker } from "@/components/admin/DatePickers";
import { Button } from "@/components/ui/button";
import { OrderInvoice, type InvoiceItem } from "@/components/shop/OrderInvoice";
import { apiGet, apiPut, fileUrl, uploadCourierBill } from "@/lib/api";
import { showToast } from "@/lib/toast";
import { confirmAction } from "@/lib/confirm";
import { inr } from "@/lib/mock-data";
import { WhatsAppIcon } from "@/components/shop/WhatsAppIcon";
import { NEW_ORDER_EVENT } from "@/lib/order-alerts";
import { exportOrders, printOrders, statusMessage, whatsappUrl } from "@/lib/order-tools";

// "Pending" filters by payment; the rest are order statuses
const statuses = ["All", "Pending", "Processing", "Shipped", "Delivered", "Cancelled"] as const;
type OrderStatus = Exclude<(typeof statuses)[number], "All" | "Pending">;

const filterStyles: Record<(typeof statuses)[number], { label: string; on: string }> = {
  All: { label: "All", on: "border-[#7b1426] bg-[#7b1426]" },
  Pending: { label: "Payment pending", on: "border-orange-600 bg-orange-600" },
  Processing: { label: "Processing", on: "border-amber-600 bg-amber-600" },
  Shipped: { label: "Shipped", on: "border-blue-700 bg-blue-700" },
  Delivered: { label: "Delivered", on: "border-emerald-700 bg-emerald-700" },
  Cancelled: { label: "Cancelled", on: "border-red-600 bg-red-600" },
};

const matchesFilter = (o: OrderRow, filter: (typeof statuses)[number]) => {
  if (filter === "All") return true;
  if (filter === "Pending")
    return o.PaymentStatus?.toLowerCase() === "pending" && o.Status !== "Cancelled";
  return o.Status === filter;
};
// left edge of each order card shows its status at a glance
const statusEdge: Record<OrderStatus, string> = {
  Processing: "border-l-amber-500",
  Shipped: "border-l-blue-600",
  Delivered: "border-l-emerald-600",
  Cancelled: "border-l-red-600",
};

const editableStatuses: OrderStatus[] = ["Processing", "Shipped", "Delivered", "Cancelled"];

const statusStyles: Record<OrderStatus, string> = {
  Processing: "bg-gold-soft text-primary",
  Shipped: "bg-accent text-accent-foreground",
  Delivered: "bg-success/15 text-success",
  Cancelled: "bg-destructive/10 text-destructive",
};

type OrderRow = {
  Orderkey: string;
  UserKeyRef: string | null;
  OrderNumber: string;
  Status: OrderStatus;
  PaymentMethod: string;
  PaymentStatus: string;
  RazorpayPaymentId: string | null;
  Subtotal: string | number;
  ShippingFee: string | number;
  CourierName: string | null;
  TrackingId: string | null;
  CourierBillPath: string | null;
  ShippingName: string | null;
  ShippingPhone: string | null;
  ShippingAddress: string | null;
  Total: string | number;
  CreatedOn: string;
};

type OrderItemRow = {
  ProductName: string;
  ProductImagePath: string | null;
  Qty: string | number;
  Price: string | number;
};

/** Small copy button that shows a tick for a moment after copying. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      // keep the click from opening or closing the order card
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard
          .writeText(text)
          .then(() => setCopied(true))
          .catch(() => showToast("Couldn't copy", "error"));
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className={`grid h-6 w-6 shrink-0 place-items-center rounded-[3px] border ${
        copied
          ? "border-emerald-600 bg-emerald-600 text-white"
          : "border-border text-muted-foreground hover:bg-accent"
      }`}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export default function AdminOrders({ todayOnly = false }: { todayOnly?: boolean }) {
  const [allOrders, setOrders] = useState<OrderRow[]>([]);
  const orders = useMemo(
    () =>
      todayOnly
        ? allOrders.filter(
            (o) => new Date(o.CreatedOn).toDateString() === new Date().toDateString(),
          )
        : allOrders,
    [allOrders, todayOnly],
  );
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useSearchQuery();
  const [status, setStatus] = useState<(typeof statuses)[number]>("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [items, setItems] = useState<OrderItemRow[]>([]);
  const [draftCourier, setDraftCourier] = useState("");
  const [draftTracking, setDraftTracking] = useState("");
  const [draftBill, setDraftBill] = useState<string | null>(null);
  const [uploadingBill, setUploadingBill] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [savingTracking, setSavingTracking] = useState(false);
  const [invoiceFor, setInvoiceFor] = useState<OrderRow | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);

  const openInvoice = (o: OrderRow) => {
    setInvoiceFor(o);
    setInvoiceItems([]);
    apiGet<{ ProductName: string; Qty: string | number; Price: string | number }[]>(
      `/api/order_items.php?orderKey=${o.Orderkey}`,
    )
      .then((rows) =>
        setInvoiceItems(
          rows.map((r) => ({ name: r.ProductName, qty: Number(r.Qty), price: Number(r.Price) })),
        ),
      )
      .catch(() => setInvoiceItems([]));
  };

  const loadOrders = () => {
    setLoading(true);
    apiGet<OrderRow[]>("/api/orders.php")
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  };

  useEffect(loadOrders, []);

  // reload quietly when the layout spots a new order
  useEffect(() => {
    const reload = () => {
      apiGet<OrderRow[]>("/api/orders.php")
        .then(setOrders)
        .catch(() => {});
    };
    window.addEventListener(NEW_ORDER_EVENT, reload);
    return () => window.removeEventListener(NEW_ORDER_EVENT, reload);
  }, []);

  // orders only carry the customer's key, so look emails up from the user list
  const [emails, setEmails] = useState<Record<string, string>>({});
  useEffect(() => {
    apiGet<{ Userkey: string; Email: string }[]>("/api/users.php")
      .then((users) => setEmails(Object.fromEntries(users.map((u) => [u.Userkey, u.Email]))))
      .catch(() => setEmails({}));
  }, []);

  const todaysOrderCount = useMemo(() => {
    const today = new Date().toDateString();
    return orders.filter((o) => new Date(o.CreatedOn).toDateString() === today).length;
  }, [orders]);

  const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

  // "orders" already holds only today's orders on the Today page
  const revenue = useMemo(
    () => orders.filter((o) => o.Status !== "Cancelled").reduce((s, o) => s + Number(o.Total), 0),
    [orders],
  );

  const countBy = (s: OrderStatus) => orders.filter((o) => o.Status === s).length;

  const pickStatus = (s: (typeof statuses)[number]) => {
    setDateFrom("");
    setDateTo("");
    setStatus((cur) => (cur === s ? "All" : s));
  };

  const orderCards = [
    {
      label: todayOnly ? "Today's Orders" : "Total Orders",
      value: String(todayOnly ? todaysOrderCount : orders.length),
      icon: CalendarCheck,
      active: false,
      // shows every order again
      onClick: () => {
        setStatus("All");
        setDateFrom("");
        setDateTo("");
      },
      color: "bg-[#7b1426]",
    },
    {
      label: todayOnly ? "Today's Revenue" : "Total Revenue",
      value: inr(revenue),
      icon: IndianRupee,
      active: false,
      onClick: () => {},
      color: "bg-emerald-700",
    },
    {
      label: "Processing",
      value: String(countBy("Processing")),
      icon: Clock,
      active: status === "Processing",
      onClick: () => pickStatus("Processing"),
      color: "bg-amber-600",
    },
    {
      label: "Shipped",
      value: String(countBy("Shipped")),
      icon: Truck,
      active: status === "Shipped",
      onClick: () => pickStatus("Shipped"),
      color: "bg-blue-700",
    },
    {
      label: "Delivered",
      value: String(countBy("Delivered")),
      icon: PackageCheck,
      active: status === "Delivered",
      onClick: () => pickStatus("Delivered"),
      color: "bg-violet-700",
    },
    {
      label: "Cancelled",
      value: String(countBy("Cancelled")),
      icon: XCircle,
      active: status === "Cancelled",
      onClick: () => pickStatus("Cancelled"),
      color: "bg-red-600",
    },
  ];

  const list = useMemo(
    () =>
      orders.filter((o) => {
        if (!matchesFilter(o, status)) return false;
        if (query && !o.OrderNumber.toLowerCase().includes(query.toLowerCase())) return false;
        const created = new Date(o.CreatedOn);
        if (dateFrom && created < new Date(dateFrom)) return false;
        if (dateTo && created > new Date(dateTo + "T23:59:59")) return false;
        return true;
      }),
    [orders, query, status, dateFrom, dateTo],
  );

  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [query, status, dateFrom, dateTo]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  useEffect(() => {
    setPage(1);
  }, [pageSize]);

  const paged = useMemo(
    () => list.slice((page - 1) * pageSize, page * pageSize),
    [list, page, pageSize],
  );

  // bulk actions only ever touch ticked orders that the current filters still show
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const tickedOrders = list.filter((o) => ticked.has(o.Orderkey));
  const allTicked = list.length > 0 && tickedOrders.length === list.length;

  const toggleTick = (key: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const bulkStatus = async (next: OrderStatus) => {
    const targets = tickedOrders.filter((o) => o.Status !== next);
    if (!targets.length) {
      showToast(`Selected orders are already ${next}`, "error");
      return;
    }
    const ok = await confirmAction({
      title: "Update order status?",
      message: `Mark ${targets.length} order${targets.length === 1 ? "" : "s"} as ${next}?`,
      confirmText: "Update",
    });
    if (!ok) return;
    setBulkBusy(true);
    let failed = 0;
    for (const order of targets) {
      try {
        const updated = await apiPut<OrderRow>(`/api/orders.php?key=${order.Orderkey}`, {
          Status: next,
        });
        setOrders((all) => all.map((o) => (o.Orderkey === updated.Orderkey ? updated : o)));
      } catch {
        failed++;
      }
    }
    setBulkBusy(false);
    if (failed) showToast(`${failed} of ${targets.length} orders could not be updated`, "error");
    else {
      setTicked(new Set());
      showToast(`${targets.length} marked ${next}`, "success");
    }
  };

  const print = (kind: "slips" | "invoices", targets: OrderRow[]) => {
    printOrders(kind, targets)
      .then((opened) => {
        if (!opened) showToast("Allow pop-ups for this site to print", "error");
      })
      .catch(() => showToast("Couldn't load the order details to print", "error"));
  };

  const toggleOrder = (o: OrderRow) => {
    if (expandedKey === o.Orderkey) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(o.Orderkey);
    setDraftCourier(o.CourierName ?? "");
    setDraftTracking(o.TrackingId ?? "");
    setDraftBill(o.CourierBillPath ?? null);
    setItems([]);
    apiGet<OrderItemRow[]>(`/api/order_items.php?orderKey=${o.Orderkey}`)
      .then(setItems)
      .catch(() => setItems([]));
  };

  // Status changes apply immediately — the reference behavior is "click a status to update."
  const updateStatus = async (order: OrderRow, next: OrderStatus) => {
    if (next === order.Status || updatingStatus) return;
    const ok = await confirmAction({
      title: "Update order status?",
      message: `Mark order ${order.OrderNumber} as ${next}?`,
      confirmText: "Update",
    });
    if (!ok) return;
    setUpdatingStatus(true);
    try {
      const updated = await apiPut<OrderRow>(`/api/orders.php?key=${order.Orderkey}`, {
        Status: next,
      });
      setOrders((list) => list.map((o) => (o.Orderkey === updated.Orderkey ? updated : o)));
      showToast(`Order ${updated.OrderNumber} marked ${next}`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update status", "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const onBillSelected = async (file: File | undefined) => {
    if (!file) return;
    setUploadingBill(true);
    try {
      setDraftBill(await uploadCourierBill(file));
      showToast("Courier bill uploaded — click Save Tracking Info to attach it", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setUploadingBill(false);
    }
  };

  const saveTracking = async (order: OrderRow) => {
    setSavingTracking(true);
    try {
      const updated = await apiPut<OrderRow>(`/api/orders.php?key=${order.Orderkey}`, {
        CourierName: draftCourier || null,
        TrackingId: draftTracking || null,
        CourierBillPath: draftBill,
      });
      setOrders((list) => list.map((o) => (o.Orderkey === updated.Orderkey ? updated : o)));
      showToast("Tracking info saved", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save tracking info", "error");
    } finally {
      setSavingTracking(false);
    }
  };

  return (
    <AdminLayout
      title={todayOnly ? "Today's Orders" : "Orders"}
      subtitle={todayOnly ? "Orders placed today." : "Manage and track all customer orders."}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {orderCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            className={`relative overflow-hidden rounded-[3px] p-3 text-left text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg ${c.color} ${
              c.active ? "ring-4 ring-gold ring-offset-1" : ""
            }`}
          >
            <c.icon className="absolute right-3 top-3 h-5 w-5 opacity-70" />
            <p className="truncate pr-7 text-xs font-bold uppercase tracking-wide">{c.label}</p>
            <p className="truncate font-sans text-3xl font-extrabold leading-tight">{c.value}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="relative w-full lg:w-56 lg:shrink-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by order #..."
            className="w-full rounded-[3px] border border-border bg-card py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring/40"
          />
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-1.5">
          {statuses.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
              className={`flex h-9 items-center gap-1.5 rounded-[3px] border px-3 text-xs font-bold ${
                status === key
                  ? `text-white ${filterStyles[key].on}`
                  : "border-border bg-card text-muted-foreground hover:bg-accent"
              }`}
            >
              {filterStyles[key].label}
              <span
                className={`rounded-full px-1.5 text-[11px] ${status === key ? "bg-white/25" : "bg-muted"}`}
              >
                {orders.filter((o) => matchesFilter(o, key)).length}
              </span>
            </button>
          ))}
        </div>
        {!todayOnly && (
          <DateRangePicker
            from={dateFrom}
            to={dateTo}
            onChange={(f, t) => {
              setDateFrom(f);
              setDateTo(t);
            }}
          />
        )}
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-caption text-muted-foreground">
            {list.length} order{list.length === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            disabled={!list.length}
            onClick={() =>
              exportOrders(list, (o) => emails[(o as OrderRow).UserKeyRef ?? ""] ?? "")
            }
            className="flex h-9 items-center gap-1.5 rounded-[3px] bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Excel
          </button>
          <button
            aria-label="Refresh orders"
            onClick={loadOrders}
            className="grid h-9 w-9 place-items-center rounded-[3px] border border-border text-primary hover:bg-accent"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {list.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[3px] border border-indigo-300 bg-indigo-50 px-3 py-2.5">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-indigo-900">
            <input
              type="checkbox"
              checked={allTicked}
              onChange={() =>
                setTicked(allTicked ? new Set() : new Set(list.map((o) => o.Orderkey)))
              }
              className="h-5 w-5 accent-indigo-900"
            />
            {tickedOrders.length
              ? `${tickedOrders.length} selected`
              : `Select all (${list.length})`}
          </label>
          {tickedOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <select
                value=""
                disabled={bulkBusy}
                aria-label="Change status of selected orders"
                onChange={(e) => void bulkStatus(e.target.value as OrderStatus)}
                className="h-9 rounded-[3px] border border-border bg-card px-2 text-sm font-semibold"
              >
                <option value="" disabled>
                  {bulkBusy ? "Updating…" : "Change status to…"}
                </option>
                {editableStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => print("slips", tickedOrders)}
                className="flex h-9 items-center gap-1.5 rounded-[3px] bg-violet-700 px-3 text-xs font-bold text-white"
              >
                <Printer className="h-4 w-4" /> Packing slips
              </button>
              <button
                type="button"
                onClick={() => print("invoices", tickedOrders)}
                className="flex h-9 items-center gap-1.5 rounded-[3px] bg-indigo-900 px-3 text-xs font-bold text-white"
              >
                <FileText className="h-4 w-4" /> Invoices
              </button>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {!loading && list.length === 0 && (
          <div className="rounded-[3px] border border-border bg-card py-10 text-center text-sm text-muted-foreground">
            {todayOnly && orders.length === 0
              ? "No orders today yet."
              : "No orders match your search."}
          </div>
        )}

        {paged.map((o) => {
          const expanded = expandedKey === o.Orderkey;
          return (
            <div
              key={o.Orderkey}
              className={`overflow-hidden rounded-[3px] border border-l-[6px] border-border bg-card shadow-[var(--shadow-card)] ${statusEdge[o.Status]}`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleOrder(o)}
                onKeyDown={(e) => e.key === "Enter" && toggleOrder(o)}
                className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left"
              >
                <div className="grid w-full grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:w-auto sm:flex-wrap sm:items-start sm:gap-x-7">
                  <div className="col-span-2 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                      Order #
                    </p>
                    <p className="flex items-center gap-1.5 text-[15px] font-bold text-indigo-900">
                      <input
                        type="checkbox"
                        aria-label={`Select order ${o.OrderNumber}`}
                        checked={ticked.has(o.Orderkey)}
                        onChange={() => toggleTick(o.Orderkey)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="h-5 w-5 shrink-0 accent-indigo-900"
                      />
                      {o.OrderNumber}
                      <CopyButton text={o.OrderNumber} label="Copy order number" />
                      {isToday(o.CreatedOn) && (
                        <span className="rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary-foreground">
                          New
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-pink-700">
                      Customer
                    </p>
                    <p className="text-[15px] font-bold">{o.ShippingName ?? "—"}</p>
                  </div>
                  {o.ShippingPhone && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-teal-700">
                        Phone
                      </p>
                      <a
                        href={`https://wa.me/${o.ShippingPhone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 text-[15px] font-bold text-teal-700"
                      >
                        {o.ShippingPhone}
                        <span className="grid h-5 w-5 place-items-center rounded-[3px] bg-[#25D366] text-white">
                          <WhatsAppIcon className="h-3 w-3" />
                        </span>
                      </a>
                    </div>
                  )}
                  {emails[o.UserKeyRef ?? ""] && (
                    <div className="col-span-2 min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                        Email
                      </p>
                      <a
                        href={`mailto:${emails[o.UserKeyRef ?? ""]}`}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="break-all text-[15px] font-bold text-blue-700 hover:underline"
                      >
                        {emails[o.UserKeyRef ?? ""]}
                      </a>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">
                      Amount
                    </p>
                    <p className="text-lg font-extrabold">{inr(Number(o.Total))}</p>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wide text-violet-700">
                      Date
                    </p>
                    <p className="rounded-[3px] bg-violet-100 px-2 text-[15px] font-bold text-violet-900">
                      {new Date(o.CreatedOn).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                      Payment ID
                    </p>
                    {o.RazorpayPaymentId ? (
                      <p className="flex items-center gap-1.5 break-all font-mono text-[15px] font-semibold">
                        {o.RazorpayPaymentId}
                        <CopyButton text={o.RazorpayPaymentId} label="Copy payment ID" />
                      </p>
                    ) : (
                      <p className="text-[15px] text-muted-foreground">Not paid yet</p>
                    )}
                  </div>
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <span
                    className={`rounded-[3px] px-2.5 py-1 text-xs font-bold uppercase ${statusStyles[o.Status]}`}
                  >
                    {o.Status}
                  </span>
                  {o.PaymentStatus && (
                    <span
                      className={`rounded-[3px] px-2.5 py-1 text-xs font-bold uppercase ${
                        o.PaymentStatus.toLowerCase() === "paid"
                          ? "bg-emerald-600 text-white"
                          : "bg-orange-500 text-white"
                      }`}
                    >
                      {o.PaymentStatus}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      print("slips", [o]);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="flex h-9 items-center gap-1.5 rounded-[3px] bg-violet-700 px-3 text-xs font-bold text-white"
                  >
                    <Printer className="h-4 w-4" /> Slip
                  </button>
                  {o.ShippingPhone && (
                    <a
                      href={whatsappUrl(o.ShippingPhone, statusMessage(o))}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="flex h-9 items-center gap-1.5 rounded-[3px] bg-[#128C7E] px-3 text-xs font-bold text-white"
                    >
                      <WhatsAppIcon className="h-4 w-4" /> Send status
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label={`View invoice for ${o.OrderNumber}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openInvoice(o);
                    }}
                    className="grid ml-auto h-9 w-9 shrink-0 sm:ml-0 place-items-center rounded-[3px] bg-indigo-900 text-white hover:bg-indigo-800"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                  <ChevronDown
                    className={`h-4 w-4 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </div>
                {o.ShippingAddress && (
                  <div className="w-full rounded-[3px] border border-amber-300 bg-amber-50 px-3 py-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                      Address
                    </p>
                    <p className="text-[15px] font-medium leading-snug">{o.ShippingAddress}</p>
                  </div>
                )}
              </div>

              {expanded && (
                <div className="border-t border-border p-4">
                  <div>
                    <p className="text-label mb-2 text-emerald-800">Update Order Status</p>
                    <div className="flex flex-wrap gap-2">
                      {editableStatuses.map((s) => (
                        <button
                          key={s}
                          disabled={updatingStatus}
                          onClick={() => updateStatus(o, s)}
                          className={`rounded-[3px] border px-3 py-1.5 text-[11px] font-semibold uppercase disabled:opacity-60 ${
                            o.Status === s
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:border-primary/50"
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    <p className="text-caption mt-1.5 text-muted-foreground">
                      Click a status to update it immediately.
                    </p>
                  </div>

                  {o.ShippingAddress && (
                    <div className="text-caption mt-4 rounded-[3px] border border-amber-300 bg-amber-50 p-3">
                      <p className="font-semibold text-primary">
                        {o.ShippingName} · {o.ShippingPhone}
                      </p>
                      <p className="mt-1">{o.ShippingAddress}</p>
                    </div>
                  )}

                  <div className="mt-4 rounded-[3px] border border-violet-300 bg-violet-50 p-3">
                    <p className="text-label mb-2 text-violet-800">Tracking &amp; Courier</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-caption mb-1 block text-muted-foreground">
                          Courier Name
                        </span>
                        <input
                          value={draftCourier}
                          onChange={(e) => setDraftCourier(e.target.value)}
                          placeholder="e.g. BlueDart"
                          className="w-full rounded-[3px] border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                        />
                      </label>
                      <label className="block">
                        <span className="text-caption mb-1 block text-muted-foreground">
                          Tracking ID
                        </span>
                        <input
                          value={draftTracking}
                          onChange={(e) => setDraftTracking(e.target.value)}
                          placeholder="e.g. SF123456789IN"
                          className="w-full rounded-[3px] border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                        />
                      </label>
                    </div>
                    <div className="mt-3">
                      <span className="text-caption mb-1 block text-muted-foreground">
                        Courier Bill (image or PDF)
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-[3px] border border-dashed border-border px-3 py-2 text-sm font-semibold text-primary hover:bg-accent">
                          <Upload className="h-4 w-4" />
                          {uploadingBill
                            ? "Uploading…"
                            : draftBill
                              ? "Replace file"
                              : "Upload file"}
                          <input
                            type="file"
                            accept="image/*,application/pdf,.pdf"
                            className="hidden"
                            disabled={uploadingBill}
                            onChange={(e) => {
                              void onBillSelected(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {draftBill && (
                          <>
                            {/.pdf$/i.test(draftBill) ? (
                              <a
                                href={fileUrl(draftBill)}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 text-sm font-semibold text-primary underline"
                              >
                                <FileText className="h-4 w-4" /> View PDF
                              </a>
                            ) : (
                              <a href={fileUrl(draftBill)} target="_blank" rel="noreferrer">
                                <img
                                  src={fileUrl(draftBill)}
                                  alt="Courier bill"
                                  className="h-16 w-16 rounded-[3px] border border-border object-cover"
                                />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setDraftBill(null)}
                              className="text-xs font-semibold text-destructive hover:underline"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <Button
                      onClick={() => saveTracking(o)}
                      disabled={savingTracking}
                      variant="brand"
                      size="sm"
                      className="mt-3"
                    >
                      {savingTracking ? "Saving…" : "Save Tracking Info"}
                    </Button>
                  </div>

                  <div className="mt-4">
                    <p className="text-label mb-2 text-emerald-800">Items Ordered</p>
                    <ul className="space-y-2">
                      {items.map((item, i) => (
                        <li
                          key={i}
                          className="flex items-center gap-3 rounded-[3px] border border-emerald-300 bg-emerald-50 p-2.5"
                        >
                          <img
                            src={item.ProductImagePath ?? ""}
                            alt={item.ProductName}
                            className="h-11 w-11 shrink-0 rounded-[3px] object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{item.ProductName}</p>
                            <p className="text-caption text-muted-foreground">
                              {inr(Number(item.Price))} × {item.Qty}
                            </p>
                          </div>
                          <span className="text-sm font-semibold">
                            {inr(Number(item.Price) * Number(item.Qty))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {list.length > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <p className="text-caption text-muted-foreground">
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, list.length)} of{" "}
            {list.length}
          </p>
          <PageSizeSelect value={pageSize} onChange={setPageSize} />
          <div className="flex items-center gap-2">
            <button
              aria-label="Previous page"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="grid h-8 w-8 place-items-center rounded-[3px] border border-border text-primary disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-caption font-semibold">
              Page {page} of {pageCount}
            </span>
            <button
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              disabled={page === pageCount}
              className="grid h-8 w-8 place-items-center rounded-[3px] border border-border text-primary disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {invoiceFor && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-4 print:static print:bg-transparent print:p-0">
          <div className="mx-auto max-w-2xl print:max-w-none">
            <button
              onClick={() => setInvoiceFor(null)}
              className="mb-3 ml-auto flex items-center gap-1.5 rounded-[3px] bg-card px-3 py-1.5 text-xs font-semibold text-primary shadow-[var(--shadow-card)] print:hidden"
            >
              <X className="h-3.5 w-3.5" /> Close
            </button>
            <OrderInvoice
              order={{
                orderNumber: invoiceFor.OrderNumber,
                createdOn: invoiceFor.CreatedOn,
                shippingName: invoiceFor.ShippingName,
                shippingPhone: invoiceFor.ShippingPhone,
                shippingAddress: invoiceFor.ShippingAddress,
                paymentMethod: invoiceFor.PaymentMethod,
                paymentStatus: invoiceFor.PaymentStatus,
                paymentReference: invoiceFor.RazorpayPaymentId,
                subtotal: Number(invoiceFor.Subtotal),
                shippingFee: Number(invoiceFor.ShippingFee),
                total: Number(invoiceFor.Total),
              }}
              items={invoiceItems}
            />
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
