import { useEffect, useState } from "react";
import { useClientsStore } from "@/lib/clientsStore";
import { useAppConfigStore, TA_WORKSPACE_ID } from "@/lib/appConfigStore";
import { useAuth, getPrimaryRole } from "@/hooks/useAuth";

/** Escolhe um editId válido: o escolhido se ainda existir, senão o contexto ativo, senão o padrão. */
export function resolveEditId(input: {
  picked: string | null;
  impersonating: string | null;
  isTa: boolean;
  clientIds: string[];
}): string {
  const valid = (id: string | null): id is string =>
    !!id && (id === TA_WORKSPACE_ID ? input.isTa : input.clientIds.includes(id));
  if (valid(input.picked)) return input.picked;
  if (valid(input.impersonating)) return input.impersonating;
  return input.isTa ? TA_WORKSPACE_ID : (input.clientIds[0] ?? "");
}

/**
 * Contexto "Configurando" dos painéis do Admin: mantém o seletor válido, carrega do banco
 * a configuração do contexto escolhido (Workspace TA ou cliente real) e informa o estado.
 */
export function useEditContext() {
  const { roles, ready, user } = useAuth();
  const primary = getPrimaryRole(roles);
  const isTa = primary === "ta_master" || primary === "ta_staff";
  const clients = useClientsStore((s) => s.clients);
  const impersonating = useAppConfigStore((s) => s.impersonatingClientId);
  const hydrate = useAppConfigStore((s) => s.hydrateFromDb);
  const [picked, setPicked] = useState<string | null>(null);

  const authed = ready && !!user;
  const editId = authed
    ? resolveEditId({ picked, impersonating, isTa, clientIds: clients.map((c) => c.id) })
    : "";

  const hydrated = useAppConfigStore((s) => !!s.hydrated[editId]);
  const loadError = useAppConfigStore((s) => s.hydrateError[editId]);
  const saveStatus = useAppConfigStore((s) => s.saveStatus[editId]);
  const saving = useAppConfigStore((s) => s.saving);
  const cfg = useAppConfigStore((s) => s.configByClient[editId]);

  const userId = user?.id;
  useEffect(() => {
    // hydrateFromDb é idempotente (ignora se já carregado ou em andamento): sem cascata.
    if (authed && editId) void hydrate(editId);
  }, [authed, userId, editId, hydrate]);

  return {
    isTa,
    clients,
    editId,
    setEditId: setPicked,
    cfg: hydrated ? cfg : undefined,
    ready: hydrated && !!cfg,
    loading: !loadError && !(hydrated && !!cfg),
    loadError,
    retry: () => void hydrate(editId),
    saveStatus,
    saving,
  };
}
