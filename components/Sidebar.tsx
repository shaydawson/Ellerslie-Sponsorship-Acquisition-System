"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { LayoutDashboard, Users, Kanban, Mail, Globe, FileText, Settings, ChevronLeft, ChevronRight, MapPin, AtSign } from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/pipeline", label: "Pipeline", icon: Kanban },
  { href: "/outreach", label: "Email", icon: Mail },
  { href: "/scraper", label: "Scraper", icon: MapPin },
  { href: "/email-finder", label: "Email Finder", icon: AtSign },
  { href: "/proposals", label: "Proposals", icon: FileText },
];

const WEBSITE_BUILDER_ITEM = { href: "/website-builder", label: "Website Builder", icon: Globe };

export default function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [showWebsiteBuilder, setShowWebsiteBuilder] = useState(false);

  useEffect(() => {
    const sync = () => setShowWebsiteBuilder(localStorage.getItem("show_website_builder") === "true");
    sync();
    window.addEventListener("sidebar-prefs-changed", sync);
    return () => window.removeEventListener("sidebar-prefs-changed", sync);
  }, []);

  const navItems = showWebsiteBuilder
    ? [...NAV, WEBSITE_BUILDER_ITEM]
    : NAV;

  return (
    <aside
      className={`${collapsed ? "w-14 px-2" : "w-52 px-4"} h-full bg-card border-r flex flex-col py-6 gap-1 shrink-0 transition-all duration-300 overflow-hidden`}
    >
      {/* Logo */}
      <div className={`mb-6 flex items-center ${collapsed ? "justify-center" : "gap-[5px]"}`}>
        <Image src="/chook-logo.png" alt="ChookCRM logo" width={28} height={28} className="shrink-0 -translate-y-px" />
        {!collapsed && <h1 className="text-base font-bold text-primary whitespace-nowrap">ChookCRM</h1>}
      </div>

      {/* Nav items */}
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          title={collapsed ? item.label : undefined}
          className={`flex items-center gap-2 text-sm py-2 rounded-md hover:bg-accent transition-colors
            ${collapsed ? "justify-center px-0" : "px-3"}
            ${pathname === item.href ? "bg-accent font-medium" : "text-foreground/80 hover:text-foreground"}`}
        >
          <item.icon size={15} className="shrink-0" />
          {!collapsed && <span className="whitespace-nowrap">{item.label}</span>}
        </Link>
      ))}

      {/* Settings + Collapse at bottom */}
      <div className="mt-auto flex flex-col gap-1">
        <Link
          href="/settings"
          title={collapsed ? "Settings" : undefined}
          className={`flex items-center gap-2 text-sm py-2 rounded-md hover:bg-accent transition-colors
            ${collapsed ? "justify-center px-0" : "px-3"}
            ${pathname === "/settings" ? "bg-accent font-medium" : "text-foreground/80 hover:text-foreground"}`}
        >
          <Settings size={15} className="shrink-0" />
          {!collapsed && <span className="whitespace-nowrap">Settings</span>}
        </Link>

        <button
          onClick={() => setCollapsed(c => !c)}
          title={collapsed ? "Expand sidebar" : undefined}
          className={`w-full flex items-center gap-2 py-2 rounded-md hover:bg-accent transition-colors text-muted-foreground hover:text-foreground text-sm
            ${collapsed ? "justify-center px-0" : "px-3"}`}
        >
          {collapsed ? <ChevronRight size={15} /> : (
            <>
              <ChevronLeft size={15} />
              <span className="whitespace-nowrap">Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
