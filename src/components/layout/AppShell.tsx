import { useEffect, useState, type ReactNode } from "react";
import { useLocation, Link } from "@tanstack/react-router";
import { Lock, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth, getPrimaryRole } from "@/hooks/useAuth";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { LegalFooter } from "@/components/privacy/LegalFooter";
import { useAppConfigStore, useEnabledModules, useActiveClientId, TA_WORKSPACE_ID, type ModuleKey } from "@/lib/appConfigStore";

const PATH_TO_MODULE: Record<string, ModuleKey> = {
  "/": "dashboard",
  "/diagnostico": "diagnostico",
  "/estrategia": "estrategia",
  "/rfp": "rfp",
  "/analise": "analise",
  "/negociacao": "negociacao",
  "/selecao": "selecao",
  "/implementacao": "implementacao",
  "/monitoramento": "monitoramento",
  "/monetizacao": "monetizacao",
  "/admin": "admin",
};

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const enabled = useEnabledModules();
  const moduleKey = PATH_TO_MODULE[pathname];
  const activeId = useActiveClientId();
  const { roles } = useAuth();
  const role = getPrimaryRole(roles);
  const isTa = role === "ta_master" || role === "ta_staff";
  // In the TA workspace, /implementacao is only a client picker (no client data is read),
  // so TA staff can reach it; inside a real client the module switch still applies.
  const taClientPicker = isTa && pathname === "/implementacao" && activeId === TA_WORKSPACE_ID;
  const blocked = moduleKey && !enabled[moduleKey] && !taClientPicker;
  // Enquanto a configuração salva do contexto ativo carrega, não afirmar "módulo desabilitado".
  const { user } = useAuth();
  const configPending = useAppConfigStore(
    (s) => !!user && !!activeId && !s.hydrated[activeId] && !s.hydrateError[activeId],
  );
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <div className="lg:pl-[260px]">
        <div className="flex h-12 items-center gap-3 border-b border-border bg-card px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menu"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-input text-foreground hover:bg-secondary"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-foreground">SourcingHub</span>
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-[280px] p-0">
            <SheetTitle className="sr-only">Menu de módulos</SheetTitle>
            <Sidebar mobile />
          </SheetContent>
        </Sheet>
        <Header />
        <main className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6">
          {blocked && configPending ? (
            <p role="status" className="mt-20 text-center text-sm text-muted-foreground">
              Carregando configuração…
            </p>
          ) : blocked ? (
            <ModuleDisabled module={moduleKey!} isTa={isTa} />
          ) : (
            children
          )}
        </main>
        <LegalFooter />
      </div>
    </div>
  );
}

function ModuleDisabled({ module, isTa }: { module: ModuleKey; isTa: boolean }) {
  return (
    <div className="mx-auto mt-20 max-w-md rounded-lg border border-border bg-card p-8 text-center shadow-[var(--shadow-card)]">
      <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
      <h1 className="mt-4 text-lg font-semibold text-foreground">Módulo desabilitado</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        O módulo <span className="font-semibold text-foreground">{module}</span> não está habilitado para o cliente atual.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {isTa
          ? "Para liberar, habilite o módulo deste cliente em Admin → Módulos. A liberação vale apenas para este cliente."
          : "Peça ao administrador da sua conta ou à Travel Academy para habilitar este módulo."}
      </p>
      {isTa && (
        <Link
          to="/admin"
          className="mr-2 mt-4 inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-semibold text-foreground hover:bg-secondary"
        >
          Abrir Admin
        </Link>
      )}
      <Link
        to="/"
        className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
      >
        Voltar ao Dashboard
      </Link>
    </div>
  );
}
