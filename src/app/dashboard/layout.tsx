"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import LicenseScreen from "@/components/LicenseScreen";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: "📦" },
  { href: "/dashboard/sales", label: "POS Sale", icon: "🛒" },
  { href: "/dashboard/products", label: "Products", icon: "📦" },
  { href: "/dashboard/customers", label: "Khata / Udhar", icon: "📒" },
  { href: "/dashboard/history", label: "Sales History", icon: "📜" },
  { href: "/dashboard/top-selling", label: "Top Selling", icon: "🏆" },
  { href: "/dashboard/barcodes", label: "Barcode Print", icon: "🏷️" },
];

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const searchParams = useSearchParams();

  // 🔒 LICENSE GATE - Poore dashboard ke liye
  const [licenseOk, setLicenseOk] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const check = async () => {
      const saved = localStorage.getItem("license_key");
      if (!saved) { setChecking(false); return; }
      try {
        await invoke("verify_license", { key: saved });
        setLicenseOk(true);
      } catch {
        setLicenseOk(false);
      }
      setChecking(false);
    };
    check();
  }, []);

  // ✅ CLEAN POS: /dashboard/sales?clean=1 ho to sidebar gayab
  const isCleanPOS = path === "/dashboard/sales" && searchParams.get("clean") === "1";

  // ✅ FIX: Click pe active link ka background rahega
  const isActive = (href: string) => {
    if (href === "/dashboard") return path === "/dashboard" || path === "/dashboard/";
    return path === href || path.startsWith(href + "/");
  };

  const linkCls = (href: string) =>
    `flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm transition ${
      isActive(href) ? "bg-purple-600 text-white" : "text-slate-700 hover:bg-purple-50 hover:text-purple-700"
    }`;

  // 🔒 Checking ho rahi hai to kuch mat dikhao
  if (checking) {
        return <div className="min-h-screen flex items-center justify-center bg-[#dff3fd] font-bold">Loading Madina Mart...</div>;
  }

  // 🔒 License nahi hai to Sidebar bhi mat dikhao, sirf License Screen
  if (!licenseOk) {
    return <LicenseScreen onUnlock={() => setLicenseOk(true)} />;
  }

  return (
    <div className="flex min-h-screen bg-slate-100">
      {!isCleanPOS && (
        <aside className="w-60 shrink-0 bg-[#4dbefb] text-slate-900 border-r border-sky-300 p-4 flex flex-col sticky top-0 h-screen">
          <div className="px-2 pb-4 border-b border-white/10">
            <p className="font-black text-lg leading-tight">🛒 Madina Mart</p>
            <p className="text-[11px] text-slate-600">Madina Mega Mart • Shewa • Offline</p>
          </div>
          <nav className="space-y-1 mt-4">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={linkCls(l.href)} aria-current={isActive(l.href) ? "page" : undefined}>
                <span>{l.icon}</span> {l.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto pt-4 border-t border-slate-300">
            <p className="text-[11px] text-slate-500 px-2">Madina Mega Mart Shewa<br />Ghulam Khel Chowk</p>
          </div>
        </aside>
      )}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex min-h-screen bg-slate-100"><div className="flex-1 min-w-0">{children}</div></div>}>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </Suspense>
  );
}