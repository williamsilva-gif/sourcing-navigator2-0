// Defaults and validation for the "Nova conexão" form. Pure; holds no credentials.
import { sensitiveUrlError } from "./connectionTest";

export interface ConnectionForm {
  displayName: string;
  portalName: string;
  portalAdapterKey: string;
  baseUrl: string;
  authType: string;
  mfaMode: string;
}

/** Real-use default: generic OBT with an empty address the user must fill in. */
export const DEFAULT_CONNECTION_FORM: ConnectionForm = {
  displayName: "",
  portalName: "",
  portalAdapterKey: "generic-obt",
  baseUrl: "",
  authType: "password",
  mfaMode: "none",
};

export const MOCK_ADAPTER_HINT =
  "Portal de testes: use somente para ensaiar o fluxo com o simulador interno. Não consulta nenhum portal real e não serve como evidência de auditoria.";

export function validateConnectionForm(form: ConnectionForm): string | null {
  if (!form.displayName.trim()) return "Informe um nome interno para a conexão.";
  const raw = form.baseUrl.trim();
  if (!raw) return "Informe o endereço do portal.";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Endereço inválido. Use o endereço completo, começando por https://";
  }
  const sensitive = sensitiveUrlError(raw);
  if (sensitive) return sensitive;
  if (form.portalAdapterKey === "mock") {
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost")
      return "O portal de testes só aceita endereço local (127.0.0.1 ou localhost).";
    return null;
  }
  if (url.protocol !== "https:") return "O endereço de um portal real precisa começar por https://";
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost")
    return "Endereço local só é aceito no portal de testes.";
  return null;
}
