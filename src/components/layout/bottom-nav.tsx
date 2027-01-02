"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ListPlus, Settings, CalendarCheck, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { icon: LayoutDashboard, label: "Home", href: "/" },
  { icon: ListPlus, label: "Logs", href: "/entries" },
  { icon: CalendarCheck, label: "Attendance", href: "/attendance" },
  { icon: Wrench, label: "Vehicle", href: "/maintenance" },
  { icon: Settings, label: "Settings", href: "/settings" },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg h-20 px-2 pb-4 flex items-center justify-around z-50 pointer-events-none">
      <div className="w-full h-full glass rounded-3xl flex items-center justify-around px-1 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)] pointer-events-auto">
        {items.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 h-full transition-all relative rounded-2xl px-0.5",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {isActive && (
                <div className="absolute top-2 w-1 h-1 bg-primary rounded-full shadow-[0_0_10px_hsl(var(--primary))]" />
              )}
              <item.icon className={cn("w-4 h-4 transition-transform", isActive && "scale-110 stroke-[2.5px]")} />
              <span className={cn("text-[9px] min-[390px]:text-[10px] font-bold whitespace-nowrap uppercase tracking-tighter text-center leading-none", isActive && "opacity-100")}>{item.label === "Attendance" ? <><span className="min-[390px]:hidden">Attend.</span><span className="hidden min-[390px]:inline">Attendance</span></> : item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
