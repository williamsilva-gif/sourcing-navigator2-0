import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PORTAL_ADAPTERS, getAdapter } from "@/lib/rateLoading/adapters";
import {
  DEFAULT_CONNECTION_FORM,
  MOCK_ADAPTER_HINT,
  validateConnectionForm,
  type ConnectionForm,
} from "@/lib/rateLoading/connectionForm";
import {
  describeConnectionState,
  type ConnectionTestResult,
} from "@/lib/rateLoading/connectionTest";
import { usePortalConnections, useRateLoadingMutations } from "@/lib/rateLoadingHooks";

export function PortalConnectionsPanel({ tenantId }: { tenantId: string }) {
  const { data: connections = [], isLoading } = usePortalConnections(tenantId);
  const m = useRateLoadingMutations(tenantId);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ConnectionTestResult>>({});

  const runCheck = async (connectionId: string) => {
    if (testingId) return; // one verification at a time; ignores double clicks
    setTestingId(connectionId);
    try {
      const r = await m.testConnection.mutateAsync({ connectionId, tenantId });
      setResults((prev) => ({ ...prev, [connectionId]: r }));
      toast.info(`${r.title}. Nenhum login foi tentado.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTestingId(null);
    }
  };
  const [form, setForm] = useState<ConnectionForm>(DEFAULT_CONNECTION_FORM);
  const formError = validateConnectionForm(form);
  const isMock = getAdapter(form.portalAdapterKey)?.testOnly === true;

  const [credFor, setCredFor] = useState<string | null>(null);
  const [cred, setCred] = useState({
    username: "",
    password: "",
    readOnly: false,
    authorized: false,
  });

  const submitConnection = async () => {
    if (formError) {
      toast.error(formError);
      return;
    }
    try {
      await m.saveConnection.mutateAsync({
        tenantId,
        ...form,
        baseUrl: form.baseUrl.trim(),
        ...(editId ? { id: editId } : {}),
      });
      setForm(DEFAULT_CONNECTION_FORM);
      toast.success(
        editId
          ? "Conexão atualizada. A credencial armazenada foi mantida."
          : "Conexão de portal salva. Defina a credencial autorizada em seguida.",
      );
      setEditId(null);
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const submitCredential = async () => {
    if (!credFor) return;
    try {
      await m.setCredential.mutateAsync({
        connectionId: credFor,
        tenantId,
        username: cred.username,
        password: cred.password,
        readOnlyConfirmed: cred.readOnly,
        authorizationConfirmed: cred.authorized,
      });
      toast.success("Credencial armazenada de forma criptografada.");
      setCredFor(null);
      setCred({ username: "", password: "", readOnly: false, authorized: false });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Conexões de portal</CardTitle>
          <CardDescription>
            A verificação é somente leitura: o robô consulta a tarifa e registra evidência. Nenhuma
            reserva é feita.
          </CardDescription>
        </div>
        <Button
          onClick={() => {
            setForm(DEFAULT_CONNECTION_FORM);
            setEditId(null);
            setEditNote(null);
            setOpen(true);
          }}
        >
          Nova conexão
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {!isLoading && connections.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma conexão configurada. Cadastre o portal/OBT do cliente em “Nova conexão” e depois
            defina a credencial autorizada.
          </p>
        )}
        {connections.map((c) => {
          const view = describeConnectionState(c);
          const result = results[c.id];
          const busy = testingId === c.id;
          return (
            <div key={c.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.displayName}</span>
                    {c.status === "disabled" && <Badge variant="secondary">Desativada</Badge>}
                    <Badge variant={view.credential.ok ? "outline" : "secondary"}>
                      {view.credential.label}
                    </Badge>
                    <Badge variant={view.portal.ok ? "outline" : "destructive"}>
                      {view.portal.label}
                    </Badge>
                    <Badge variant={view.login.ok ? "default" : "secondary"}>
                      {view.login.label}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {c.baseUrl} · {c.usernameMasked ?? "sem usuário definido"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Última verificação: {view.lastTest}
                    {c.lastTestAt ? ` · ${new Date(c.lastTestAt).toLocaleString("pt-BR")}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setForm({
                        displayName: c.displayName,
                        portalName: c.portalName,
                        portalAdapterKey: c.portalAdapterKey,
                        baseUrl: c.baseUrl.startsWith("http") ? c.baseUrl : "",
                        authType: c.authType,
                        mfaMode: c.mfaMode,
                      });
                      setEditId(c.id);
                      setEditNote(
                        c.urlNeedsReplacement
                          ? "O endereço salvo era um link temporário de login, que expira. Confira e salve o endereço estável do portal (apenas https://dominio). A credencial armazenada é mantida."
                          : "A credencial armazenada é mantida ao salvar.",
                      );
                      setOpen(true);
                    }}
                  >
                    Editar
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setCredFor(c.id)}>
                    {c.hasCredential ? "Rotacionar credencial" : "Definir credencial"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={testingId !== null || c.status === "disabled"}
                    onClick={() => runCheck(c.id)}
                  >
                    {busy ? "Verificando…" : "Verificar conexão"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={c.status === "disabled"}
                    onClick={() =>
                      m.disableConnection
                        .mutateAsync({ connectionId: c.id, tenantId })
                        .then(() => toast.success("Conexão desativada."))
                        .catch((e) => toast.error((e as Error).message))
                    }
                  >
                    Desativar
                  </Button>
                </div>
              </div>
              {c.urlNeedsReplacement && (
                <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                  O endereço salvo é um link temporário de login e não serve para autenticar. Use
                  “Editar” para informar o endereço estável do portal.
                </p>
              )}
              {!result && view.stalePending && (
                <p className="rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
                  Um teste foi pedido antes, mas nunca chegou a ser executado. Clique em “Verificar
                  conexão” para ver a situação real.
                </p>
              )}
              {result && (
                <div role="status" className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
                  <p className="font-medium">
                    {result.title} — verificação de configuração, sem tentativa de login
                  </p>
                  <p className="text-muted-foreground">{result.message}</p>
                  {result.warnings.map((w) => (
                    <p key={w} className="text-destructive">
                      {w}
                    </p>
                  ))}
                  {result.nextSteps.length > 0 && (
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {result.nextSteps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editId ? "Editar conexão de portal" : "Nova conexão de portal"}
            </DialogTitle>
            <DialogDescription>
              {editId && editNote
                ? editNote
                : "Informe o endereço estável do portal, sem links temporários de login."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Nome interno</Label>
              <Input
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              />
            </div>
            <div>
              <Label>Portal / OBT</Label>
              <Input
                value={form.portalName}
                onChange={(e) => setForm({ ...form, portalName: e.target.value })}
              />
            </div>
            <div>
              <Label>Adaptador</Label>
              <Select
                value={form.portalAdapterKey}
                onValueChange={(v) => setForm({ ...form, portalAdapterKey: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PORTAL_ADAPTERS.map((a) => (
                    <SelectItem key={a.key} value={a.key}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                {isMock
                  ? MOCK_ADAPTER_HINT
                  : "Use para o portal/OBT real do cliente. O portal de testes serve apenas para ensaiar o fluxo."}
              </p>
            </div>
            <div>
              <Label htmlFor="rl-base-url">Endereço do portal (obrigatório)</Label>
              <Input
                id="rl-base-url"
                type="url"
                required
                autoComplete="off"
                placeholder={isMock ? "http://127.0.0.1:4599" : "https://portal-do-cliente.com.br"}
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              />
              {form.baseUrl.trim() !== "" && formError && (
                <p className="mt-1 text-xs text-destructive">{formError}</p>
              )}
            </div>
            <div>
              <Label>Autenticação com verificação em duas etapas</Label>
              <Select value={form.mfaMode} onValueChange={(v) => setForm({ ...form, mfaMode: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não usa</SelectItem>
                  <SelectItem value="manual">Sim — exige ação humana</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitConnection} disabled={m.saveConnection.isPending || !!formError}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!credFor} onOpenChange={(o) => !o && setCredFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Credencial do portal</DialogTitle>
            <DialogDescription>
              A senha é criptografada e nunca é exibida novamente, nem para a Travel Academy.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Usuário</Label>
              <Input
                autoComplete="off"
                value={cred.username}
                onChange={(e) => setCred({ ...cred, username: e.target.value })}
              />
            </div>
            <div>
              <Label>Senha</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={cred.password}
                onChange={(e) => setCred({ ...cred, password: e.target.value })}
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={cred.readOnly}
                onCheckedChange={(v) => setCred({ ...cred, readOnly: v === true })}
              />
              <span>
                Confirmo que o acesso será usado apenas para consulta, sem realizar reservas.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={cred.authorized}
                onCheckedChange={(v) => setCred({ ...cred, authorized: v === true })}
              />
              <span>Confirmo que o cliente autorizou este acesso automatizado ao portal.</span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCredFor(null)}>
              Cancelar
            </Button>
            <Button onClick={submitCredential} disabled={m.setCredential.isPending}>
              Salvar credencial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
