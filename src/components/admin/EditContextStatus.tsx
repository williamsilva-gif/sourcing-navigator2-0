import { AlertTriangle, Check, Loader2 } from "lucide-react";
import type { SaveStatus } from "@/lib/appConfigStore";

/** Estado real do contexto em edição: carregando, falha ao carregar, salvando, salvo ou erro. */
export function EditContextStatus({
  loading,
  loadError,
  retry,
  saveStatus,
}: {
  loading: boolean;
  loadError: string | undefined;
  retry: () => void;
  saveStatus: SaveStatus | undefined;
}) {
  if (loadError) {
    return (
      <p
        role="alert"
        className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
      >
        <AlertTriangle className="h-4 w-4" />
        {loadError} Os interruptores ficam bloqueados até carregar.
        <button type="button" onClick={retry} className="font-semibold underline">
          Tentar novamente
        </button>
      </p>
    );
  }
  if (loading) {
    return (
      <p role="status" className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando configuração salva…
      </p>
    );
  }
  if (!saveStatus) return null;
  if (saveStatus.status === "saving") {
    return (
      <p role="status" className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Salvando…
      </p>
    );
  }
  if (saveStatus.status === "error") {
    return (
      <p role="alert" className="mt-4 flex items-center gap-2 text-xs text-destructive">
        <AlertTriangle className="h-4 w-4" /> {saveStatus.message}
      </p>
    );
  }
  return (
    <p role="status" className="mt-4 flex items-center gap-2 text-xs text-success">
      <Check className="h-4 w-4" /> Salvo
    </p>
  );
}
