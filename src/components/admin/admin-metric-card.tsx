import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type MetricIconTone = "building" | "wallet" | "trending" | "success" | "default";

type AdminMetricCardProps = {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  subtext?: ReactNode;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  accent?: boolean;
  iconTone?: MetricIconTone;
  className?: string;
};

const ICON_TONE: Record<MetricIconTone, string> = {
  building: "bg-primary/[0.06] text-primary",
  wallet: "bg-primary/[0.06] text-primary",
  trending: "bg-brand-lime/40 text-brand-navy",
  success: "bg-success/10 text-success",
  default: "bg-muted text-muted-foreground",
};

export function AdminMetricCard({
  label,
  value,
  sub,
  subtext,
  icon: Icon,
  accent,
  iconTone = "default",
  className,
}: AdminMetricCardProps) {
  const subtitle = sub ?? subtext;

  return (
    <div
      className={cn(
        "admin-metric-card-interactive group relative overflow-hidden",
        accent ? "admin-metric-card-accent" : "admin-metric-card",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2 mb-3 sm:mb-5 min-w-0">
        <span
          className={cn(
            "text-xs sm:text-[13px] font-medium leading-snug line-clamp-2 min-w-0",
            accent ? "text-brand-lavender" : "text-muted-foreground",
          )}
        >
          {label}
        </span>
        {Icon && (
          <div
            className={cn(
              "size-8 sm:size-9 rounded-xl grid place-items-center shrink-0",
              accent ? "bg-white/10 text-brand-lime" : ICON_TONE[iconTone],
            )}
          >
            <Icon className="size-4" strokeWidth={2.2} />
          </div>
        )}
      </div>
      <div className="admin-kpi-value min-w-0">{value}</div>
      {subtitle && <div className="admin-kpi-sub">{subtitle}</div>}
    </div>
  );
}
