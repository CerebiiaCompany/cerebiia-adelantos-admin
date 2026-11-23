import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { estadoLabel } from "@/lib/admin-store";
import { useAdelantoParametros } from "@/hooks/use-adelanto-parametros";
import { useDashboardAdelantos } from "@/hooks/use-dashboard-adelantos";
import { useEmpleadosMetricas } from "@/hooks/use-empleados-metricas";
import { useSolicitudesRecientes } from "@/hooks/use-solicitudes-recientes";
import { empresasToBars, useEmpresasRanking } from "@/hooks/use-empresas-ranking";
import { dashboardToMonthlyTrend } from "@/lib/dashboard-api-data";
import {
  currentMonthKey,
  PERIODO_HISTORICO,
  periodoLabel,
  recentMonthKeys,
} from "@/lib/dashboard-periodo";
import { ESTADO_TEXT_CLASSES } from "@/lib/adelanto-estado";
import { getStoredUser } from "@/lib/auth-storage";
import { AnimatedNumber } from "@/components/admin/animated-number";
import { DashboardEmpresaChart, DashboardTrendChart } from "@/components/admin/dashboard-charts";
import { useDashboardAnimationKey } from "@/hooks/use-dashboard-animation-key";
import { useTimeBasedGreeting } from "@/hooks/use-time-based-greeting";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "Inicio — Panel" }] }),
  component: Dashboard,
});

function Dashboard() {
  const [periodoKey, setPeriodoKey] = useState(currentMonthKey);
  const [periodoAnimTick, setPeriodoAnimTick] = useState(0);
  const monthOptions = useMemo(() => recentMonthKeys(12), []);
  const isHistorico = periodoKey === PERIODO_HISTORICO;

  useEffect(() => {
    setPeriodoAnimTick((t) => t + 1);
  }, [periodoKey]);

  const { valorComision } = useAdelantoParametros();
  const { data: dashboardApi, loading: loadingDashboard } = useDashboardAdelantos(periodoKey);
  const { data: empleadosMetricas } = useEmpleadosMetricas();
  const { adelantos: recientes, loading: loadingRecientes } = useSolicitudesRecientes(6, periodoKey);
  const { empresas, loading: loadingEmpresas } = useEmpresasRanking(periodoKey);
  const routeAnimationKey = useDashboardAnimationKey();
  const animationKey = routeAnimationKey + periodoAnimTick;
  const displayName = getStoredUser()?.full_name ?? "Administrador";
  const greeting = useTimeBasedGreeting(displayName);

  const trendData = useMemo(
    () => (dashboardApi ? dashboardToMonthlyTrend(dashboardApi) : undefined),
    [dashboardApi],
  );

  const empresaBars = useMemo(() => empresasToBars(empresas), [empresas]);

  const periodoSub = isHistorico ? "histórico (toda la vida)" : periodoLabel(periodoKey);

  const stats = useMemo(() => {
    const totalAdelantos = dashboardApi?.total_solicitudes ?? 0;
    const montoAdelantado = dashboardApi ? Number(dashboardApi.monto_total_solicitado) : 0;
    const pagado = dashboardApi ? Number(dashboardApi.monto_total_aprobado) : 0;
    const tarifa = Number(valorComision) || 0;
    const cuotasPromedio = dashboardApi?.cuotas_mas_frecuente ?? 1;
    const pagadasApprox = dashboardApi?.conteo_por_estado?.pagado ?? 0;
    const comisionEstimada = tarifa * cuotasPromedio * pagadasApprox;

    return {
      empleadosActivos: empleadosMetricas?.activos ?? 0,
      totalEmpleados: empleadosMetricas?.total_empleados ?? 0,
      totalAdelantos,
      montoAdelantado,
      pagado,
      comisionEstimada,
      tasaAprobacion: dashboardApi?.tasa_aprobacion_por_mes.at(-1)?.tasa,
    };
  }, [dashboardApi, empleadosMetricas, valorComision]);

  const loading = loadingDashboard || loadingRecientes || loadingEmpresas;

  return (
    <div className="admin-page animate-fade-in">
      <section className="admin-hero" aria-labelledby="dashboard-greeting">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1
              id="dashboard-greeting"
              className="font-display text-2xl sm:text-[32px] font-extrabold leading-tight tracking-[-0.035em]"
            >
              {greeting.title}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-brand-lavender">
              {greeting.description}
            </p>
          </div>
          <div className="w-full sm:w-[240px] space-y-1.5">
            <Label htmlFor="dashboard-periodo" className="text-xs text-brand-lavender">
              Periodo
            </Label>
            <Select value={periodoKey} onValueChange={setPeriodoKey}>
              <SelectTrigger
                id="dashboard-periodo"
                className="w-full border-white/15 bg-white/[0.08] text-white focus:ring-brand-lime [&>svg]:text-brand-lavender"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={PERIODO_HISTORICO}>Histórico (toda la vida)</SelectItem>
                {monthOptions.map((m) => (
                  <SelectItem key={m} value={m} className="capitalize">
                    {periodoLabel(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="relative mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] lg:items-end">
          <div className="min-w-0">
            <p className="text-sm font-medium text-brand-lavender">
              Monto adelantado
            </p>
            <p className="admin-hero-figure mt-2 text-[40px] sm:text-6xl text-brand-lime break-words">
              <AnimatedNumber
                value={stats.montoAdelantado}
                format="currency"
                animationKey={animationKey}
                delay={120}
              />
            </p>
            {loading && (
              <p className="mt-3 flex items-center gap-2 text-xs text-brand-lavender">
                <Loader2 className="size-3.5 animate-spin" />
                Actualizando cifras…
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4 sm:gap-0">
            <HeroStat
              label="Pagado a empleados"
              value={
                <AnimatedNumber value={stats.pagado} format="currency" animationKey={animationKey} delay={200} />
              }
              sub="Desembolsos confirmados"
            />
            <HeroStat
              label="Comisión"
              value={
                <AnimatedNumber
                  value={stats.comisionEstimada}
                  format="currency"
                  animationKey={animationKey}
                  delay={260}
                />
              }
              sub={
                stats.tasaAprobacion != null
                  ? `Aprobación ${stats.tasaAprobacion.toFixed(0)}%`
                  : "Estimada por tarifa"
              }
            />
            <HeroStat
              label="Adelantos"
              value={<AnimatedNumber value={stats.totalAdelantos} animationKey={animationKey} delay={320} />}
              sub="Solicitudes del periodo"
            />
            <HeroStat
              label="Empleados activos"
              value={<AnimatedNumber value={stats.empleadosActivos} animationKey={animationKey} delay={380} />}
              sub={
                <>
                  de <AnimatedNumber value={stats.totalEmpleados} animationKey={animationKey} delay={420} />{" "}
                  registrados
                </>
              }
            />
          </dl>
        </div>
      </section>

      <DashboardTrendChart adelantos={[]} trendData={trendData} animationKey={animationKey} />

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2">
          <DashboardEmpresaChart
            adelantos={[]}
            empresas={[]}
            empresaBars={empresaBars}
            animationKey={animationKey}
          />
        </div>

        <div className="admin-panel-card">
          <h2 className="admin-section-title text-lg mb-1">Solicitudes recientes</h2>
          <p className="admin-section-subtitle text-base mb-5">
            Las 6 más nuevas del periodo
          </p>
          <div className="divide-y divide-border">
            {recientes.map((a, index) => (
              <div key={a.id} className="py-3 sm:py-4 flex items-center gap-3 sm:gap-4">
                <div className="size-9 sm:size-10 rounded-xl bg-primary/[0.06] text-primary grid place-items-center text-xs sm:text-sm font-bold shrink-0">
                  {a.empleadoNombre.split(" ").map((n) => n[0]).slice(0, 2).join("")}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold truncate">{a.empleadoNombre}</div>
                  <div className="text-sm text-muted-foreground truncate mt-0.5">
                    {a.empresaNombre ?? "—"}
                  </div>
                </div>
                <div className="text-right shrink-0 max-w-[45%] sm:max-w-none">
                  <div className="admin-panel-amount">
                    <AnimatedNumber
                      value={a.monto}
                      format="currency"
                      animationKey={animationKey}
                      delay={280 + index * 50}
                    />
                  </div>
                  <div
                    className={`text-xs uppercase tracking-wider font-semibold mt-1 ${ESTADO_TEXT_CLASSES[a.estado]}`}
                  >
                    {estadoLabel[a.estado]}
                  </div>
                </div>
              </div>
            ))}
            {recientes.length === 0 && !loading && (
              <p className="text-sm text-muted-foreground py-6 text-center">
                Sin solicitudes en este periodo.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function HeroStat({ label, value, sub }: { label: string; value: ReactNode; sub: ReactNode }) {
  return (
    <div className="admin-hero-stat">
      <dt className="text-xs sm:text-[13px] font-medium text-brand-lavender">{label}</dt>
      <dd className="mt-1.5 font-display text-xl sm:text-2xl font-extrabold tracking-[-0.03em] tabular-nums break-words">
        {value}
      </dd>
      <dd className="mt-1 text-xs text-brand-lavender/80 line-clamp-1">{sub}</dd>
    </div>
  );
}
