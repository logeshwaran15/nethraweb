/** WhatsApp, Excel export and printing helpers for the admin order pages. */
import { apiGet } from "@/lib/api";
import { inr } from "@/lib/mock-data";
import logo from "@/assets/newlogo.jpeg";

export type ToolOrder = {
  Orderkey: string;
  OrderNumber: string;
  Status: string;
  PaymentStatus: string;
  RazorpayPaymentId: string | null;
  Subtotal: string | number;
  ShippingFee: string | number;
  Total: string | number;
  CourierName: string | null;
  TrackingId: string | null;
  ShippingName: string | null;
  ShippingPhone: string | null;
  ShippingAddress: string | null;
  CreatedOn: string;
};

type Item = { ProductName: string; Qty: string | number; Price: string | number };

export function whatsappUrl(phone: string, text?: string) {
  const digits = phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Ready-made message for the order's current status. */
export function statusMessage(o: ToolOrder) {
  const lines = [`Hi ${o.ShippingName ?? "there"},`];
  if (o.Status === "Shipped") {
    lines.push(`Your Nethra's order ${o.OrderNumber} has been shipped.`);
    if (o.CourierName) lines.push(`Courier: ${o.CourierName}`);
    if (o.TrackingId) lines.push(`Tracking ID: ${o.TrackingId}`);
  } else if (o.Status === "Delivered") {
    lines.push(`Your Nethra's order ${o.OrderNumber} has been delivered.`);
  } else if (o.Status === "Cancelled") {
    lines.push(`Your Nethra's order ${o.OrderNumber} has been cancelled.`);
  } else {
    lines.push(`We have received your Nethra's order ${o.OrderNumber} and it is being packed.`);
  }
  lines.push("Thank you for shopping with us!");
  return lines.join("\n");
}

/** Downloads the orders as a CSV file, which opens in Excel. */
export function exportOrders(orders: ToolOrder[], emailOf: (o: ToolOrder) => string) {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    // customer-typed text must not run as a spreadsheet formula
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = [
    "Order #",
    "Date",
    "Customer",
    "Phone",
    "Email",
    "Address",
    "Status",
    "Payment",
    "Payment ID",
    "Courier",
    "Tracking ID",
    "Subtotal",
    "Shipping",
    "Total",
  ];
  const rows = orders.map((o) => [
    o.OrderNumber,
    new Date(o.CreatedOn).toLocaleString("en-IN"),
    o.ShippingName,
    o.ShippingPhone,
    emailOf(o),
    o.ShippingAddress,
    o.Status,
    o.PaymentStatus,
    o.RazorpayPaymentId,
    o.CourierName,
    o.TrackingId,
    Number(o.Subtotal),
    Number(o.ShippingFee),
    Number(o.Total),
  ]);
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  // the leading BOM makes Excel read ₹ and Tamil text correctly
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `nethras-orders-${new Date().toLocaleDateString("en-CA")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

// 100 × 150 mm thermal label, black only
const slipStyles = `
  @page { size: 100mm 150mm; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; margin: 0; color: #000; }
  .label { width: 100mm; padding: 2mm; break-after: page; }
  .label:last-child { break-after: auto; }
  .box { border: 2px solid #000; }
  .row { display: flex; border-bottom: 1px solid #000; }
  .row > div { padding: 2.5mm; }
  .half { width: 50%; }
  .half + .half { border-left: 1px solid #000; }
  .brand { width: 50%; display: flex; align-items: center; gap: 2mm; font-size: 16px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; white-space: nowrap; }
  .brand img { width: 15mm; height: 15mm; border-radius: 50%; object-fit: cover; filter: grayscale(1) brightness(0.78) contrast(3); }
  .pay { width: 50%; border-left: 1px solid #000; display: flex; flex-direction: column; justify-content: center; text-align: center; font-size: 16px; font-weight: 900; }
  .pay small { display: block; font-size: 9px; letter-spacing: 1px; margin-top: 1mm; }
  .cap { font-size: 9px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 1mm; }
  .text { font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
  .to-name { font-size: 16px; font-weight: 900; margin-bottom: 1mm; overflow-wrap: anywhere; }
  .to-text { font-size: 13px; line-height: 1.35; overflow-wrap: anywhere; }
  .phone { font-size: 14px; font-weight: 700; margin-top: 1.5mm; }
  .pin { border: 2px solid #000; margin-top: 2mm; text-align: center; font-size: 20px; font-weight: 900; letter-spacing: 2px; padding: 1mm; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border-bottom: 1px solid #000; padding: 2mm 2.5mm; text-align: left; vertical-align: top; }
  th { font-size: 9px; letter-spacing: 1.2px; text-transform: uppercase; }
  .qty { width: 16mm; text-align: center; }
  .cont { padding: 2.5mm; border-bottom: 1px solid #000; font-size: 13px; line-height: 1.5; }
  .more { text-align: center; font-size: 11px; font-weight: 700; padding: 2mm; }
  .foot { text-align: center; font-size: 10px; line-height: 1.6; padding: 2mm; }
`;

const printStyles = `
  body { font-family: Arial, sans-serif; margin: 0; padding: 12px; color: #000; }
  .page { border: 2px solid #000; padding: 16px; margin-bottom: 14px; break-inside: avoid; }
  .invoice { break-after: page; }
  .invoice:last-child { break-after: auto; }
  h2 { margin: 0 0 8px; font-size: 18px; }
  .to { font-size: 18px; line-height: 1.45; }
  .small { font-size: 12px; line-height: 1.45; }
  .row { display: flex; justify-content: space-between; gap: 12px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid #ccc; padding: 6px; text-align: left; }
  .num { text-align: right; }
`;

// tallest box that still fits one 150 mm label, in CSS pixels
const LABEL_HEIGHT_PX = (145 * 96) / 25.4;

/**
 * Moves products that don't fit onto continuation labels, so a big order
 * never runs off the label or gets cut in the middle.
 */
function splitLongLabels(doc: Document) {
  // room kept for the "Label 1 of 2" line
  const limit = LABEL_HEIGHT_PX - 32;
  const tooTall = (label: HTMLElement) =>
    label.querySelector<HTMLElement>(".box")!.offsetHeight > limit;
  const productCount = (label: HTMLElement) => label.querySelectorAll("tr.item").length;

  for (const first of Array.from(doc.querySelectorAll<HTMLElement>(".label"))) {
    if (first.querySelector<HTMLElement>(".box")!.offsetHeight <= LABEL_HEIGHT_PX) continue;

    const header = first.querySelector("template")!.innerHTML;
    const footer = first.querySelector(".foot")!;
    const rows = Array.from(first.querySelectorAll("tr.item"));
    rows.forEach((row) => row.remove());
    footer.remove(); // goes on the last label only

    const labels = [first];
    let current = first;
    const startNext = () => {
      const next = doc.createElement("div");
      next.className = "label";
      next.innerHTML = `<div class="box">${header}<table><tbody><tr><th>Product</th><th class="qty">Qty</th></tr></tbody></table></div>`;
      current.after(next);
      current = next;
      labels.push(next);
    };
    const add = (row: Element) => current.querySelector("table")!.tBodies[0]!.appendChild(row);

    for (const row of rows) {
      add(row);
      // always keep at least one product per label
      if (tooTall(current) && productCount(current) > 1) {
        startNext();
        add(row);
      }
    }

    current.querySelector(".box")!.appendChild(footer);
    if (tooTall(current) && productCount(current) > 1) {
      const last = rows[rows.length - 1]!;
      footer.remove();
      startNext();
      add(last);
      current.querySelector(".box")!.appendChild(footer);
    }

    labels.forEach((label, i) => {
      const note = doc.createElement("div");
      note.className = "more";
      note.textContent = `Label ${i + 1} of ${labels.length}`;
      label.querySelector("table")!.after(note);
    });
  }
}

/**
 * Prints packing slips (address labels) or invoices, one per order.
 * Returns false if the browser blocked the print window.
 */
export async function printOrders(kind: "slips" | "invoices", orders: ToolOrder[]) {
  // opened before any await, otherwise the browser treats it as a popup and blocks it
  const win = window.open("", "_blank", "width=800,height=900");
  if (!win) return false;
  win.document.write("<p>Preparing…</p>");

  try {
    const [items, contact] = await Promise.all([
      Promise.all(orders.map((o) => apiGet<Item[]>(`/api/order_items.php?orderKey=${o.Orderkey}`))),
      apiGet<{
        Address: string | null;
        SupportPhone: string | null;
        SupportEmail: string | null;
        WhatsappNumber: string | null;
      }>("/api/contact_settings.php").catch(() => null),
    ]);
    const from = `<b>Nethra's</b><br>${esc(contact?.Address).replace(/\n/g, "<br>")}<br>${esc(contact?.SupportPhone)}`;

    const pages = orders.map((o, i) => {
      const head = `<div class="row small"><div><b>Order ${esc(o.OrderNumber)}</b><br>${esc(
        new Date(o.CreatedOn).toLocaleString("en-IN"),
      )}</div><div>${esc(o.PaymentStatus)}</div></div>`;
      const to = `<div class="to"><b>${esc(o.ShippingName)}</b><br>${esc(o.ShippingAddress)}<br>Phone: <b>${esc(o.ShippingPhone)}</b></div>`;

      if (kind === "slips") {
        const paid = o.PaymentStatus?.toLowerCase() === "paid";
        const pin = o.ShippingAddress?.match(/\b\d{6}\b/g)?.pop();
        const products = items[i]!.map(
          (r) =>
            `<tr class="item"><td>${esc(r.ProductName)}</td><td class="qty">${esc(r.Qty)}</td></tr>`,
        ).join("");
        const logoUrl = new URL(logo, window.location.origin).href;
        return `<div class="label"><div class="box">
          <div class="row">
            <div class="brand"><img src="${esc(logoUrl)}" alt=""><span>Nethra's</span></div>
            <div class="pay">${paid ? "PREPAID<small>DO NOT COLLECT CASH</small>" : "NOT PAID<small>CHECK PAYMENT BEFORE SENDING</small>"}</div>
          </div>
          <div class="row">
            <div class="half"><div class="cap">From (return to)</div><div class="text">${from}</div></div>
            <div class="half"><div class="cap">Deliver to</div><div class="to-name">${esc(o.ShippingName)}</div><div class="to-text">${esc(o.ShippingAddress)}</div><div class="phone">&#128222; ${esc(o.ShippingPhone)}</div>${pin ? `<div class="pin">PIN ${pin}</div>` : ""}</div>
          </div>
          <div class="row">
            <div class="half"><div class="cap">Order no</div><div class="text"><b>#${esc(o.OrderNumber)}</b></div></div>
            <div class="half"><div class="cap">Order date</div><div class="text">${esc(new Date(o.CreatedOn).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }))}</div></div>
          </div>
          <template><div class="cont"><b>Nethra's &middot; Order #${esc(o.OrderNumber)}</b> (continued)<br>${esc(o.ShippingName)}${pin ? ` &middot; PIN ${pin}` : ""}</div></template>
          <table><tr><th>Product</th><th class="qty">Qty</th></tr>${products}</table>
          <div class="foot">Thank you for shopping &middot; www.nethras.in${contact?.WhatsappNumber ? `<br><b>Support (WhatsApp): ${esc(contact.WhatsappNumber)}</b>` : ""}${contact?.SupportEmail ? `<br>${esc(contact.SupportEmail)}` : ""}</div>
        </div></div>`;
      }

      const lines = items[i]!.map(
        (r) =>
          `<tr><td>${esc(r.ProductName)}</td><td class="num">${esc(r.Qty)}</td><td class="num">${esc(inr(Number(r.Price)))}</td><td class="num">${esc(inr(Number(r.Price) * Number(r.Qty)))}</td></tr>`,
      ).join("");
      const total = (label: string, value: string | number) =>
        `<tr><td colspan="3" class="num">${label}</td><td class="num">${esc(inr(Number(value)))}</td></tr>`;
      return `<div class="page invoice"><h2>Invoice</h2><div class="small">${from}</div><hr>${head}<hr><div class="small">BILL TO</div>${to}<hr><table><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>${lines}${total("Subtotal", o.Subtotal)}${total("Shipping", o.ShippingFee)}${total("<b>Total</b>", o.Total)}</table></div>`;
    });

    win.document.open();
    win.document.write(
      `<!doctype html><meta charset="utf-8"><title>${kind === "slips" ? "Packing slips" : "Invoices"}</title><style>${kind === "slips" ? slipStyles : printStyles}</style>${pages.join("")}`,
    );
    win.document.close();
    await Promise.all(Array.from(win.document.images ?? [], (img) => img.decode().catch(() => {})));
    if (kind === "slips") splitLongLabels(win.document);
    win.focus();
    win.print();
  } catch (err) {
    win.close();
    throw err;
  }
  return true;
}
