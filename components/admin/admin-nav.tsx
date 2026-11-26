"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Customers", exact: true },
  { href: "/admin/customers/new", label: "New workspace" },
  { href: "/admin/demo-requests", label: "Demo requests" },
  { href: "/admin/requests", label: "Data & takedowns" },
  { href: "/admin/audit", label: "Admin audit" },
];
export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-1">
      {ITEMS.map((i) => {
        const active = i.exact ? path === i.href : path.startsWith(i.href);
        return <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={cn("rounded-[5px] px-3 py-2 text-sm font-semibold", active ? "bg-ink text-paper" : "hover:bg-wash")}>{i.label}</Link>;
      })}
    </nav>
  );
}
