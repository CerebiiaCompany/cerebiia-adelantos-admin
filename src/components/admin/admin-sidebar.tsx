import { Link } from "@tanstack/react-router";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import type { LucideIcon } from "lucide-react";
import { LogOut } from "lucide-react";
import { DASHBOARD_REFRESH_EVENT } from "@/hooks/use-dashboard-animation-key";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

export type AdminNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

type AdminSidebarProps = {
  nav: AdminNavItem[];
  pathname: string;
  onLogout: () => void;
  loggingOut: boolean;
  onNavigate?: () => void;
};

export function AdminSidebar({
  nav,
  pathname,
  onLogout,
  loggingOut,
  onNavigate,
}: AdminSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar();
  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <Sidebar
      collapsible="icon"
      className="border-r border-sidebar-border transition-all duration-300 flex flex-col justify-between"
    >
      <SidebarHeader className="px-5 pt-6 pb-5 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:pt-4 shrink-0">
        <Link
          to="/admin"
          aria-label={`${APP_NAME} — inicio`}
          className="flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime group-data-[collapsible=icon]:justify-center"
        >
          {/* El logo oficial comparte el azul noche del sidebar: solo se ve el wordmark lima. */}
          <img
            src="/zupa-logo.png"
            alt={APP_NAME}
            className="h-14 w-auto -ml-2.5 group-data-[collapsible=icon]:hidden"
          />
          <img
            src="/favicon.png"
            alt={APP_NAME}
            className="hidden size-10 rounded-xl group-data-[collapsible=icon]:block"
          />
          <span className="admin-sidebar-role group-data-[collapsible=icon]:hidden">
            Super admin
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-3 py-2 group-data-[collapsible=icon]:px-2 flex-1 flex flex-col justify-start">
        <SidebarGroup className="p-0">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1 group-data-[collapsible=icon]:gap-2">
              {nav.map((item) => {
                const active = isActive(item.to, item.exact);
                const IconComponent = item.icon;

                return (
                  <SidebarMenuItem
                    key={item.to}
                    className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center"
                  >
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.label}
                      className={cn(
                        "relative h-11 w-full rounded-xl px-3.5 text-[15px] transition-colors duration-200",
                        "text-sidebar-foreground hover:bg-white/[0.06] hover:text-white",
                        "data-[active=true]:bg-brand-lime data-[active=true]:text-brand-navy data-[active=true]:font-bold",
                        "data-[active=true]:hover:bg-brand-lime data-[active=true]:hover:text-brand-navy",
                        "focus-visible:ring-2 focus-visible:ring-brand-lime",
                        "group-data-[collapsible=icon]:size-11 group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:justify-center",
                      )}
                    >
                      <Link
                        to={item.to}
                        className="flex items-center gap-3 w-full group-data-[collapsible=icon]:justify-center"
                        onClick={() => {
                          if (active && item.to === "/admin") {
                            window.dispatchEvent(new CustomEvent(DASHBOARD_REFRESH_EVENT));
                          }
                          if (isMobile) {
                            setOpenMobile(false);
                            onNavigate?.();
                          }
                        }}
                      >
                        <IconComponent
                          className="size-5 shrink-0"
                          strokeWidth={active ? 2.4 : 2}
                        />
                        <span className="leading-none truncate group-data-[collapsible=icon]:hidden">
                          {item.label}
                        </span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 pb-5 group-data-[collapsible=icon]:p-2 shrink-0">
        <p className="admin-sidebar-tagline group-data-[collapsible=icon]:hidden">
          {APP_TAGLINE}
        </p>
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton
              onClick={onLogout}
              disabled={loggingOut}
              tooltip={loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
              className="h-11 w-full rounded-xl px-3.5 text-[15px] font-medium text-sidebar-foreground hover:bg-rose-500/15 hover:text-rose-200 transition-colors group-data-[collapsible=icon]:size-11 group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:justify-center"
            >
              <LogOut className="size-5 shrink-0" strokeWidth={2} />
              <span className="group-data-[collapsible=icon]:hidden">
                {loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
