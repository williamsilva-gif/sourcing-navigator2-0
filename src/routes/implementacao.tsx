import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeft, Building2, Check, ChevronRight, Loader2, Shield } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { CampaignsPanel } from "@/components/implementacao/CampaignsPanel";
import { PortalConnectionsPanel } from "@/components/implementacao/PortalConnectionsPanel";
import { useActiveClientId, useAppConfigStore, TA_WORKSPACE_ID } from "@/lib/appConfigStore";
import { useClientsStore } from "@/lib/clientsStore";
import { useAuth, getPrimaryRole } from "@/hooks/useAuth";
import { formatCount, formatPct, NO_DATA, summarizeOverview } from "@/lib/rateLoading/overviewView";
import {
  useEligibleHotels,
  useEntitlement,
  useRateLoadingMutations,
  useRateLoadingOverview,
} from "@/lib/rateLoadingHooks";

type HubTab = "overview" | "checks" | "connections" | "pending";

function useIsTa() {
  const { roles, ready } = useAuth();
  const role = getPrimaryRole(roles);
  return ready && (role === "ta_master" || role === "ta_staff");
}

function Kpi({
  label,
  value,
  hint,
  loading,
}: {
  label: string;
  value: string;
  hint?: string;
  loading?: boolean;
}) {
  const empty = value === NO_DATA;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle
          className={empty || loading ? "text-base font-medium text-muted-foreground" : "text-2xl"}
        >
          {loading ? "Carregando…" : value}
        </CardTitle>
      </CardHeader>
      {hint && !loading && (
        <CardContent className="pt-0 text-xs text-muted-foreground">{hint}</CardContent>
      )}
    </Card>
  );
}

const TA_STEPS = [
  "Escolha o cliente que será auditado.",
  "Confira os acordos finais (tarifa, moeda, vigência e base tarifária).",
  "Cadastre o portal/OBT do cliente e a credencial autorizada.",
  "Crie uma campanha de verificação e acompanhe as evidências por hotel.",
];

/** TA workspace: no client data is read here — only the client picker. */
function TaRateAuditCenter() {
  const isTa = useIsTa();
  const clients = useClientsStore((s) => s.clients);
  const loaded = useClientsStore((s) => s.loaded);
  const loading = useClientsStore((s) => s.loading);
  const syncFromDb = useClientsStore((s) => s.syncFromDb);
  const selectClient = useClientsStore((s) => s.selectClient);
  const enterClientMode = useAppConfigStore((s) => s.enterClientMode);

  useEffect(() => {
    if (isTa && !loaded && !loading) void syncFromDb();
  }, [isTa, loaded, loading, syncFromDb]);

  const pick = (id: string) => {
    if (!isTa) return;
    enterClientMode(id);
    selectClient(id);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
          <Shield className="h-3.5 w-3.5" /> Workspace Travel Academy
        </p>
        <h1 className="mt-1 text-2xl font-semibold">Central Rate Audit</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Confere se as tarifas negociadas estão realmente carregadas no portal/OBT de cada cliente,
          com evidência por hotel. A auditoria é sempre feita dentro de um cliente — escolha um
          abaixo para começar.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Como funciona</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {TA_STEPS.map((t, i) => (
                <li key={t} className="flex gap-3 text-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                    {i + 1}
                  </span>
                  <span className="text-muted-foreground">{t}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base">Selecione o cliente</CardTitle>
              <CardDescription>A mesma seleção aparece no topo da tela.</CardDescription>
            </div>
            {isTa && (
              <Button asChild variant="outline" size="sm">
                <Link to="/ta/clients">Gerenciar clientes</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!isTa ? (
              <p className="text-sm text-muted-foreground">
                Apenas a equipe Travel Academy pode trocar de cliente por aqui.
              </p>
            ) : loading || !loaded ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Carregando clientes…
              </p>
            ) : clients.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum cliente cadastrado ainda.{" "}
                <Link
                  to="/ta/clients"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  Cadastrar cliente
                </Link>
              </p>
            ) : (
              <ul className="grid gap-2 2xl:grid-cols-2">
                {clients.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => pick(c.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary-soft"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-sm font-medium">{c.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[10px] uppercase text-muted-foreground">
                        {c.type}
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ClientRateAudit({ tenantId }: { tenantId: string }) {
  const isTa = useIsTa();
  const clientName = useClientsStore((s) => s.clients.find((c) => c.id === tenantId)?.name);
  const enterClientMode = useAppConfigStore((s) => s.enterClientMode);
  const overviewQ = useRateLoadingOverview(tenantId);
  const { data: entitlement } = useEntitlement(tenantId);
  const hotelsQ = useEligibleHotels(tenantId);
  const m = useRateLoadingMutations(tenantId);
  const [tab, setTab] = useState<HubTab>("overview");

  const overview = overviewQ.data;
  const hotels = hotelsQ.data ?? [];
  const pending = hotels.filter((h) => !h.eligible);
  const eligibleCount = hotelsQ.data ? hotels.length - pending.length : null;
  const view = summarizeOverview(overview, eligibleCount);
  const loading = overviewQ.isLoading;

  const quotaText =
    entitlement?.usageMode === "unlimited"
      ? "Ilimitada"
      : entitlement?.usageMode === "limited"
        ? `${entitlement.used} de ${(entitlement.quotaLimit ?? 0) + entitlement.bonusUnits}`
        : entitlement
          ? "Desativada"
          : NO_DATA;

  const steps: { label: string; detail: string; done: boolean; tab: HubTab }[] = [
    {
      label: "Acordos",
      detail:
        eligibleCount === null
          ? "Carregando…"
          : `${eligibleCount} prontos · ${pending.length} com pendência`,
      done: (eligibleCount ?? 0) > 0,
      tab: "pending",
    },
    {
      label: "Portais / OBT",
      detail: overview
        ? `${overview.connections} cadastrados · ${overview.verifiedConnections} com acesso verificado`
        : "—",
      done: (overview?.verifiedConnections ?? 0) > 0,
      tab: "connections",
    },
    {
      label: "Criar campanha",
      detail: overview ? `${overview.totalChecks} verificações criadas` : "—",
      done: (overview?.totalChecks ?? 0) > 0,
      tab: "checks",
    },
    {
      label: "Evidências",
      detail: overview
        ? `${overview.evidenceCount} armazenadas · veja no detalhe da campanha`
        : "—",
      done: (overview?.evidenceCount ?? 0) > 0,
      tab: "checks",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Rate Audit</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            Cliente ativo:
            <Badge variant="secondary" className="gap-1">
              <Building2 className="h-3 w-3" />
              {clientName ?? "—"}
            </Badge>
          </p>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Compara o acordo final com o que o portal realmente exibe e guarda a evidência por
            hotel.
          </p>
        </div>
        {isTa && (
          <Button variant="outline" size="sm" onClick={() => enterClientMode(TA_WORKSPACE_ID)}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Voltar ao Workspace TA
          </Button>
        )}
      </div>

      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.label}>
            <button
              type="button"
              onClick={() => setTab(s.tab)}
              className="flex h-full w-full items-start gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary/40"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  s.done ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"
                }`}
              >
                {s.done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{s.label}</span>
                <span className="block text-xs text-muted-foreground">{s.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <Tabs value={tab} onValueChange={(v) => setTab(v as HubTab)}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="overview">Visão geral</TabsTrigger>
          <TabsTrigger value="checks">Verificações</TabsTrigger>
          <TabsTrigger value="connections">Portais</TabsTrigger>
          <TabsTrigger value="pending">Pendências ({pending.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {overviewQ.isError && (
            <Card className="border-destructive/40">
              <CardHeader className="flex flex-row items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base">
                    Não foi possível carregar os indicadores
                  </CardTitle>
                  <CardDescription>
                    {(overviewQ.error as Error)?.message ?? "Erro desconhecido."}
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => overviewQ.refetch()}>
                  Tentar de novo
                </Button>
              </CardHeader>
            </Card>
          )}
          {!overviewQ.isError && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <Kpi
                  label="Conformidade"
                  loading={loading}
                  value={formatPct(view.compliancePct)}
                  hint={
                    view.compliancePct === null
                      ? "Nenhuma verificação concluída ainda."
                      : `${overview?.loadedCorrectly ?? 0} de ${overview?.completedBusinessChecks ?? 0} verificações concluídas`
                  }
                />
                <Kpi label="Divergências" loading={loading} value={formatCount(view.mismatches)} />
                <Kpi label="Não carregadas" loading={loading} value={formatCount(view.notLoaded)} />
                <Kpi
                  label="Erros técnicos"
                  loading={loading}
                  value={formatCount(view.technicalErrors)}
                  hint={view.technicalErrors ? "Não contam na conformidade." : undefined}
                />
                <Kpi
                  label="Revisão manual"
                  loading={loading}
                  value={formatCount(view.manualReview)}
                />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Cobertura da verificação</CardTitle>
                  <CardDescription>
                    {view.coveragePct === null
                      ? "Sem dados — ainda não há hotéis com acordo final completo."
                      : `${Math.min(view.hotelsVerified, view.eligibleHotels ?? 0)} de ${view.eligibleHotels} hotéis elegíveis já verificados (${formatPct(view.coveragePct)})`}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {view.coveragePct !== null && <Progress value={view.coveragePct} />}
                  <p className="text-xs text-muted-foreground">
                    Franquia: {quotaText}
                    {entitlement?.nextReset
                      ? ` · renova em ${new Date(entitlement.nextReset).toLocaleDateString("pt-BR")}`
                      : ""}
                    {overview?.lastExecution
                      ? ` · última execução em ${new Date(overview.lastExecution).toLocaleString("pt-BR")}`
                      : ""}
                  </p>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="checks">
          <CampaignsPanel tenantId={tenantId} />
        </TabsContent>

        <TabsContent value="connections">
          <PortalConnectionsPanel tenantId={tenantId} />
        </TabsContent>

        <TabsContent value="pending">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>Hotéis sem acordo final completo</CardTitle>
                <CardDescription>
                  A verificação só roda com tarifa, moeda, vigência e base tarifária registradas.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  m.deriveTerms
                    .mutateAsync({ tenantId })
                    .then((r) =>
                      toast.success(`${r.created} acordos gerados a partir do programa fechado.`),
                    )
                    .catch((e) => toast.error((e as Error).message))
                }
              >
                Gerar a partir do programa fechado
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {pending.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Todos os hotéis estão prontos para verificação.
                </p>
              )}
              {pending.map((h) => (
                <div
                  key={h.awardedProgramId}
                  className="flex items-center justify-between rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">{h.hotelName}</p>
                    <p className="text-xs text-muted-foreground">{h.city}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">{h.reasons.join(", ")}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ImplementacaoPage() {
  const tenantId = useActiveClientId();
  return (
    <AppShell>
      {!tenantId || tenantId === TA_WORKSPACE_ID ? (
        <TaRateAuditCenter />
      ) : (
        <ClientRateAudit key={tenantId} tenantId={tenantId} />
      )}
    </AppShell>
  );
}

export const Route = createFileRoute("/implementacao")({
  head: () => ({
    meta: [
      { title: "Implementação — Verificação de carregamento de tarifas | SourcingHub" },
      {
        name: "description",
        content:
          "Verifique se as tarifas negociadas estão carregadas corretamente nos portais, com evidência auditável por hotel.",
      },
      { property: "og:title", content: "Implementação — Verificação de carregamento de tarifas" },
      {
        property: "og:description",
        content:
          "Compare o acordo final com o que o portal exibe e acompanhe a conformidade do programa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImplementacaoPage,
});
