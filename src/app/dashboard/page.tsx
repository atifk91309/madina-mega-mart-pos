"use client";
import { useEffect, useState } from "react";
import { getDb, checkpointDb, restoreBackup, getTodayCategorySales } from "@/lib/db";
import { invoke } from "@tauri-apps/api/core";
import Link from "next/link";

type Stats = { products: number; stockValue: number; stockSellValue: number; todaySale: number; todayProfit: number; monthSale: number; monthProfit: number; yearSale: number; yearProfit: number; lowStock: number; udhar: number; todayBills: number; monthBills: number; yearBills: number };
type CatSale = { category: string; amount: number; qty: number };

const CAT_COLORS = ["#7c3aed", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#06b6d4", "#84cc16", "#f97316", "#6366f1", "#14b8a6", "#eab308", "#d946ef", "#3b82f6", "#22c55e", "#a855f7", "#fb7185", "#2dd4bf", "#facc15", "#94a3b8"];

export default function Dashboard() {
  const [s, setS] = useState<Stats>({ products: 0, stockValue: 0, stockSellValue: 0, todaySale: 0, todayProfit: 0, monthSale: 0, monthProfit: 0, yearSale: 0, yearProfit: 0, lowStock: 0, udhar: 0, todayBills: 0, monthBills: 0, yearBills: 0 });
  const [catSales, setCatSales] = useState<CatSale[]>([]);
  const [hoverCat, setHoverCat] = useState<number | null>(null);
  const [tip, setTip] = useState({ x: 0, y: 0 });
  const [backupMsg, setBackupMsg] = useState("");
  const [lastBackup, setLastBackup] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);

  async function load() {
    const db = await getDb();

    const stats = await db.select<{
      products: number; stockValue: number; stockSellValue: number;
      todaySale: number; todayProfit: number; todayBills: number;
      monthSale: number; monthProfit: number; monthBills: number;
      yearSale: number; yearProfit: number; yearBills: number;
      lowStock: number; udhar: number;
    }[]>(`
      SELECT
        (SELECT COUNT(*) FROM products) as products,
        (SELECT COALESCE(SUM(cost * MAX(stock, 0)), 0) FROM products) as stockValue,
        (SELECT COALESCE(SUM(price * MAX(stock, 0)), 0) FROM products) as stockSellValue,
        (SELECT COALESCE(SUM(total), 0) FROM sales WHERE date(created_at) = date('now','localtime')) as todaySale,
        (SELECT COALESCE(SUM(profit), 0) FROM sales WHERE date(created_at) = date('now','localtime')) as todayProfit,
        (SELECT COUNT(*) FROM sales WHERE date(created_at) = date('now','localtime')) as todayBills,
        (SELECT COALESCE(SUM(total), 0) FROM sales WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m','now','localtime')) as monthSale,
        (SELECT COALESCE(SUM(profit), 0) FROM sales WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m','now','localtime')) as monthProfit,
        (SELECT COUNT(*) FROM sales WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m','now','localtime')) as monthBills,
        (SELECT COALESCE(SUM(total), 0) FROM sales WHERE strftime('%Y', created_at) = strftime('%Y','now','localtime')) as yearSale,
        (SELECT COALESCE(SUM(profit), 0) FROM sales WHERE strftime('%Y', created_at) = strftime('%Y','now','localtime')) as yearProfit,
        (SELECT COUNT(*) FROM sales WHERE strftime('%Y', created_at) = strftime('%Y','now','localtime')) as yearBills,
        (SELECT COUNT(*) FROM products WHERE stock <= 5) as lowStock,
        (SELECT COALESCE(SUM(total_udhar), 0) FROM customers) as udhar
    `);

    const row = stats[0];
    setS({
      products: row.products,
      stockValue: row.stockValue,
      stockSellValue: row.stockSellValue,
      todaySale: row.todaySale,
      todayProfit: row.todayProfit,
      monthSale: row.monthSale,
      monthProfit: row.monthProfit,
      yearSale: row.yearSale,
      yearProfit: row.yearProfit,
      lowStock: row.lowStock,
      udhar: row.udhar,
      todayBills: row.todayBills,
      monthBills: row.monthBills,
      yearBills: row.yearBills,
    });

    setCatSales(await getTodayCategorySales());
  }

  function markBackupDone(label: string) {
    const now = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    setLastBackup(now);
    try { localStorage.setItem("madina-last-backup", now); } catch { /* ignore */ }
    setBackupMsg(`✅ ${label} — Sambhal ke rakho`);
    setTimeout(() => setBackupMsg(""), 5000);
  }

  async function handleNativeBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      await checkpointDb();
      await new Promise(r => setTimeout(r, 500));
      await checkpointDb();
      await new Promise(r => setTimeout(r, 500));
      const path = await invoke<string>("backup_db");
      markBackupDone(`DB Backup ho gaya: ${path}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? "");
      if (!msg.includes("Cancelled")) {
        alert("DB Backup failed: " + msg);
      }
    } finally {
      setBackupBusy(false);
    }
  }

  async function exportBackupJSON() {
    try {
      await checkpointDb();
      const db = await getDb();
      const products = await db.select("SELECT * FROM products ORDER BY id");
      const customers = await db.select("SELECT * FROM customers ORDER BY id");
      const sales = await db.select("SELECT * FROM sales ORDER BY id");
      const sale_items = await db.select("SELECT * FROM sale_items ORDER BY id");
      const khata = await db.select("SELECT * FROM khata ORDER BY id");
      const backup = { app: "Madina Mega Mart", version: 1, exportedAt: new Date().toISOString(), products, customers, sales, sale_items, khata };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `madina-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      markBackupDone("JSON Backup Download ho gaya");
    } catch (err) { alert("Backup failed: " + String(err)); }
  }

  async function handleBackupRestore(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm("⚠️ RESTORE: Backup ka data merge hoga. Jo pehle se hai wo dobara nahi aayega, Udhar overwrite nahi hoga. Continue?")) { e.target.value = ""; return; }
    try {
      const data = JSON.parse(await file.text());
      const res = await restoreBackup(data);
      alert(`✅ Restore ho gaya!\nProducts checked: ${res.pCount}\nSales nayi aayi: ${res.sCount} (baaki pehle se thi)\nKhata nayi aayi: ${res.kCount}, Duplicate skip ki: ${res.skippedKhata}\n\nUdhar Khata se dobara calculate kar diya hai.`);
      window.location.reload();
    } catch (err) { alert("Restore failed: " + String(err)); }
    e.target.value = "";
  }

  // ✅ Ab Gate layout.tsx me hai, yahan seedha data load hoga
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setLastBackup(localStorage.getItem("madina-last-backup") || ""); } catch {}
    void load();
  }, []);

    const card = "p-5 rounded-2xl border shadow-sm";
  const cards = [
    { label: "Today Sale", value: `Rs ${s.todaySale.toLocaleString()}`, sub: `${s.todayBills} bills today`, icon: "💰", color: "text-emerald-700 bg-emerald-200", bg: "bg-emerald-50 border-emerald-200", valueColor: "text-emerald-800" },
    { label: "Today Profit", value: `Rs ${s.todayProfit.toLocaleString()}`, sub: "Profit on today's sales", icon: "📈", color: "text-sky-700 bg-sky-200", bg: "bg-sky-50 border-sky-200", valueColor: "text-sky-800" },
    { label: "Month Sale", value: `Rs ${s.monthSale.toLocaleString()}`, sub: `${s.monthBills} bills • Profit Rs ${s.monthProfit.toLocaleString()}`, icon: "📅", color: "text-indigo-700 bg-indigo-200", bg: "bg-indigo-50 border-indigo-200", valueColor: "text-indigo-800" },
    { label: "This Year Sale", value: `Rs ${s.yearSale.toLocaleString()}`, sub: `${s.yearBills} bills • Profit Rs ${s.yearProfit.toLocaleString()}`, icon: "🏆", color: "text-violet-700 bg-violet-200", bg: "bg-violet-50 border-violet-200", valueColor: "text-violet-800" },
    { label: "Total Udhar", value: `Rs ${s.udhar.toLocaleString()}`, sub: "Pending from customers", icon: "📒", color: "text-rose-700 bg-rose-200", bg: "bg-rose-50 border-rose-200", valueColor: "text-rose-800" },
    { label: "Total Products", value: `${s.products}`, sub: `${s.lowStock} low stock items`, icon: "📦", color: "text-cyan-700 bg-cyan-200", bg: "bg-cyan-50 border-cyan-200", valueColor: "text-cyan-800" },
    { label: "Stock Value (Buy)", value: `Rs ${s.stockValue.toLocaleString()}`, sub: `Sell Rs ${s.stockSellValue.toLocaleString()} • Profit Rs ${(s.stockSellValue - s.stockValue).toLocaleString()}`, icon: "🏪", color: "text-purple-700 bg-purple-200", bg: "bg-purple-50 border-purple-200", valueColor: "text-purple-800" },
    { label: "Low Stock Alert", value: `${s.lowStock} items`, sub: "Stock 5 or less", icon: "⚠️", color: "text-amber-700 bg-amber-200", bg: "bg-amber-50 border-amber-200", valueColor: "text-amber-800" },
  ];

  const yearSaleCost = Math.max(0, s.yearSale - s.yearProfit);
  const saleProfitPct = s.yearSale > 0 ? Math.round((s.yearProfit / s.yearSale) * 100) : 0;
  const saleCostPct = 100 - saleProfitPct;
  const stockProfit = Math.max(0, s.stockSellValue - s.stockValue);
  const stockBuyPct = s.stockSellValue > 0 ? Math.round((s.stockValue / s.stockSellValue) * 100) : 0;
  const stockProfitPct = 100 - stockBuyPct;

  // 🍩 Category Donut - Aaj ki sale
  const catTotal = catSales.reduce((sum, c) => sum + c.amount, 0);
  let catStart = 0;
  const catGradient = catTotal > 0
    ? catSales.map((c, i) => {
        const pct = (c.amount / catTotal) * 100;
        const color = CAT_COLORS[i % CAT_COLORS.length] + (hoverCat === null || hoverCat === i ? "" : "40");
        const part = `${color} ${catStart}% ${catStart + pct}%`;
        catStart += pct;
        return part;
      }).join(", ")
    : "#e2e8f0 0% 100%";

  function onDonutMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    const dist = Math.hypot(dx, dy);
    setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (dist < rect.width * 0.30 || dist > rect.width / 2 || catTotal <= 0) { setHoverCat(null); return; }
    const pct = (((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360) / 3.6;
    let acc = 0;
    for (let i = 0; i < catSales.length; i++) {
      acc += (catSales[i].amount / catTotal) * 100;
      if (pct <= acc) { setHoverCat(i); return; }
    }
    setHoverCat(catSales.length - 1);
  }

  return (
    <div className="p-7">
      <div className="flex justify-between items-end">
        <div><h2 className="text-3xl font-black tracking-tight">Dashboard</h2><p className="text-slate-500 mt-1">Madina Mega Mart • Shewa — Today Overview • {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p></div>
        <Link href="/dashboard/sales" className="bg-slate-900 text-white px-5 py-3 rounded-xl font-bold">+ New Sale →</Link>
      </div>
      <div className="grid grid-cols-3 gap-4 mt-6">
        {cards.map((c) => (
          <div key={c.label} className={`${card} ${c.bg}`}>
            <div className="flex justify-between"><p className="text-slate-600 text-sm font-bold">{c.label}</p><span className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.color}`}>{c.icon}</span></div>
            <p className={`text-3xl font-black mt-2 tracking-tight ${c.valueColor}`}>{c.value}</p>
            <p className="text-slate-500 text-xs mt-1 font-medium">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="bg-slate-900 text-white p-5 rounded-2xl mt-4 flex justify-between items-center gap-4 flex-wrap">
        <div>
          <h3 className="font-black text-lg">💾 Data Backup — Safe Rakho</h3>
          <p className="text-slate-400 text-sm mt-1">Har hafte Backup le lo — PC kharab / Windows dobara ho to bhi data wapis aa jayega</p>
          <p className="text-emerald-400 text-xs font-bold mt-1">Backup me: Products + Customers + Sales + Khata — Sab kuch {lastBackup ? `• Last Backup: ${lastBackup}` : ""}</p>
          {backupMsg && <p className="text-emerald-400 font-bold text-sm mt-1">{backupMsg}</p>}
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap">
          <button onClick={() => void handleNativeBackup()} disabled={backupBusy} className="bg-blue-500 disabled:opacity-50 px-5 py-3 rounded-xl font-bold text-sm">{backupBusy ? "⏳ Backup ho raha..." : "💾 DB Backup (.db)"}</button>
          <button onClick={() => void exportBackupJSON()} className="bg-emerald-500 px-5 py-3 rounded-xl font-bold text-sm">📄 JSON Backup</button>
          <label className="bg-amber-500 text-black px-5 py-3 rounded-xl font-bold text-sm cursor-pointer">♻️ Restore Backup
            <input type="file" accept=".json" className="hidden" onChange={handleBackupRestore} />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mt-4">
        <div className="bg-white rounded-2xl border p-5 flex items-center gap-5">
          <div
            className="w-28 h-28 rounded-full shrink-0 flex items-center justify-center"
            style={{ background: `conic-gradient(#10b981 0% ${saleProfitPct}%, #0f172a ${saleProfitPct}% 100%)` }}
          >
            <div className="w-16 h-16 bg-white rounded-full flex flex-col items-center justify-center text-center px-1">
              <b className="text-xs leading-tight">Rs {s.yearSale.toLocaleString()}</b>
              <span className="text-[10px] text-slate-400">Year Sale</span>
            </div>
          </div>
          <div className="flex-1">
            <h3 className="font-black">🍩 Sales Breakdown</h3>
            <p className="text-xs text-slate-400">Is saal ki total sale ka %</p>
            <p className="text-xs mt-2 flex items-center gap-2"><span className="w-3 h-3 bg-emerald-500 rounded-full inline-block shrink-0"></span> Profit — Rs {s.yearProfit.toLocaleString()} ({saleProfitPct}%)</p>
            <p className="text-xs mt-1 flex items-center gap-2"><span className="w-3 h-3 bg-slate-900 rounded-full inline-block shrink-0"></span> Cost — Rs {yearSaleCost.toLocaleString()} ({saleCostPct}%)</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-5 flex items-center gap-5">
          <div
            className="w-28 h-28 rounded-full shrink-0 flex items-center justify-center"
            style={{ background: `conic-gradient(#22c55e 0% ${stockProfitPct}%, #7c3aed ${stockProfitPct}% 100%)` }}
          >
            <div className="w-16 h-16 bg-white rounded-full flex flex-col items-center justify-center text-center px-1">
              <b className="text-xs leading-tight">Rs {s.stockSellValue.toLocaleString()}</b>
              <span className="text-[10px] text-slate-400">Sell Value</span>
            </div>
          </div>
          <div className="flex-1">
            <h3 className="font-black">🍩 Stock Breakdown</h3>
            <p className="text-xs text-slate-400">Poore stock ka % — Kitna laga, kitna bachega</p>
            <p className="text-xs mt-2 flex items-center gap-2"><span className="w-3 h-3 bg-purple-600 rounded-full inline-block shrink-0"></span> Buy Cost — Rs {s.stockValue.toLocaleString()} ({stockBuyPct}%)</p>
            <p className="text-xs mt-1 flex items-center gap-2"><span className="w-3 h-3 bg-green-500 rounded-full inline-block shrink-0"></span> Profit — Rs {stockProfit.toLocaleString()} ({stockProfitPct}%)</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mt-4">
        <Link href="/dashboard/sales" className="bg-emerald-600 hover:bg-emerald-700 text-white p-7 rounded-2xl flex items-center gap-4 transition"><span className="text-5xl">🛒</span><span><span className="block text-2xl font-black">Start New Sale</span><span className="text-emerald-100 text-sm">Cash & Udhar • Print Receipt</span></span></Link>
        <Link href="/dashboard/products" className="bg-slate-900 hover:bg-slate-800 text-white p-7 rounded-2xl flex items-center gap-4 transition"><span className="text-5xl">📦</span><span><span className="block text-2xl font-black">Manage Products</span><span className="text-slate-400 text-sm">Add • Edit • Stock • Barcode</span></span></Link>
      </div>

      <div className="bg-white rounded-2xl border p-6 mt-4">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-black text-xl">🍩 Today Category Sales</h3>
            <p className="text-xs text-slate-400 mt-0.5">Aaj har category ki sale aur % — sab se bari category sab se upar • Donut pe mouse ghumao</p>
          </div>
          <span className="bg-purple-100 text-purple-700 px-3 py-1 rounded-full text-xs font-bold">{catSales.length} categories</span>
        </div>

        <div className="flex items-center gap-8 mt-5">
          <div className="relative shrink-0">
            <div
              className="w-72 h-72 rounded-full flex items-center justify-center cursor-pointer transition-all"
              style={{ background: `conic-gradient(${catGradient})` }}
              onMouseMove={onDonutMove}
              onMouseLeave={() => setHoverCat(null)}
            >
              <div className="w-44 h-44 bg-white rounded-full flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                {hoverCat !== null && catSales[hoverCat] ? (
                  <>
                    <span className="text-[11px] font-black" style={{ color: CAT_COLORS[hoverCat % CAT_COLORS.length] }}>{catSales[hoverCat].category}</span>
                    <b className="text-2xl leading-tight">Rs {catSales[hoverCat].amount.toLocaleString()}</b>
                    <span className="text-[11px] text-slate-400">{catSales[hoverCat].qty} pcs • {((catSales[hoverCat].amount / catTotal) * 100).toFixed(1)}%</span>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-slate-400 font-bold">TODAY SALE</span>
                    <b className="text-2xl leading-tight">Rs {catTotal.toLocaleString()}</b>
                    <span className="text-[11px] text-slate-400">{s.todayBills} bills</span>
                  </>
                )}
              </div>
            </div>
            {hoverCat !== null && catSales[hoverCat] && (
              <div
                className="absolute z-10 bg-slate-900 text-white px-3 py-2 rounded-xl text-xs font-bold pointer-events-none whitespace-nowrap shadow-lg"
                style={{ left: tip.x + 14, top: tip.y + 14 }}
              >
                <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: CAT_COLORS[hoverCat % CAT_COLORS.length] }}></span>
                {catSales[hoverCat].category} — Rs {catSales[hoverCat].amount.toLocaleString()} • {catSales[hoverCat].qty} pcs • {((catSales[hoverCat].amount / catTotal) * 100).toFixed(1)}%
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            {catSales.length === 0 ? (
              <p className="text-slate-400 py-8 text-center">Aaj abhi koi sale nahi hui</p>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 max-h-72 overflow-y-auto pr-1">
                {catSales.map((c, i) => (
                  <div key={c.category} onMouseEnter={() => setHoverCat(i)} onMouseLeave={() => setHoverCat(null)} className={`flex items-center gap-2 text-sm border-b border-slate-100 pb-2 px-2 rounded-lg cursor-pointer ${hoverCat === i ? "bg-purple-50" : ""}`}>
                    <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ background: CAT_COLORS[i % CAT_COLORS.length] }}></span>
                    <span className="font-bold truncate flex-1">{c.category}</span>
                    <span className="text-slate-400 text-xs shrink-0">{c.qty} pcs</span>
                    <b className="shrink-0">Rs {c.amount.toLocaleString()}</b>
                    <span className="bg-slate-100 px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 w-14 text-center">
                      {catTotal > 0 ? ((c.amount / catTotal) * 100).toFixed(1) : "0.0"}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}