# Rate Audit — verificação de conexão de portal

## O que o botão “Verificar conexão” faz hoje
- Verificação **de configuração**, síncrona. Não abre navegador, não tenta login, não cria job.
- Responde `{ status: "NOT_EXECUTED", code, title, message, warnings, nextSteps, canRetry, authActuallyTested: false, jobCreated: false }`.
- Grava apenas `last_connection_test_status = code` e `last_connection_test_at`. Nunca grava `PENDING` e nunca promove a conexão a `verified`.
- Linhas antigas com `PENDING` aparecem como “Sem execução confirmada”: nenhum job existiu para elas.

| Código | Quando |
| --- | --- |
| `CONNECTION_DISABLED` | conexão desativada |
| `INVALID_URL` | endereço salvo inválido |
| `CREDENTIAL_MISSING` | sem credencial armazenada |
| `TEST_PORTAL_ONLY` | adaptador de testes (simulador) |
| `PORTAL_NOT_SUPPORTED` | Booking.com — não há adaptador operacional |
| `PORTAL_COMPATIBILITY_UNKNOWN` | `generic-obt` em domínio que não é Infotravel |
| `AUTOMATION_NOT_CONFIGURED` | Infotravel — não existe teste isolado de login |

## Limites reais
- `generic-obt` no worker (`workers/rate-loading/src/browser/browserbase.js`) é o adaptador piloto da **Infotravel**. Não é um OBT universal.
- O worker só consome `rate_loading_jobs` ligados a verificações de campanha. Não existe job, claim ou retorno para teste de login.
- Campanhas são fail-closed: só o simulador e hosts do catálogo `INFOTRAVEL_HOMOLOGATED_HOSTS` passam (servidor e seletor da campanha). Booking.com e qualquer portal não homologado são recusados.
- O catálogo usa correspondência exata e hoje contém apenas `integrador.infotravel.com.br`, o único host onde o fluxo piloto foi executado. Nenhum outro domínio Infotravel ou white-label foi verificado; incluir um host exige uma execução supervisionada nele.

## Endereços
- Novos endereços com parâmetros de autenticação (`op_token`, `token`, `code`, `session`, …) ou `usuario:senha@` são recusados no formulário e no servidor.
- A listagem devolve só a origem (`https://dominio`) quando o endereço salvo é um link temporário; query e fragmento nunca chegam ao navegador.
- “Editar” regrava o endereço mantendo a credencial. O valor bruto salvo continua indo apenas ao worker autenticado.

## Para ter teste real de login (inclusive Booking.com)
1. Confirmar com o cliente que o portal é o canal corporativo e obter autorização para acesso automatizado somente leitura.
2. Criar adaptador login-only no worker, com allowlist fechada nos domínios oficiais de login do portal; abortar com `NEEDS_HUMAN_ACTION` em MFA/CAPTCHA, sem contornar.
3. Criar tipo de job próprio para teste de conexão (migration + claim + result), separado dos jobs de campanha, com prazo e reaper.
4. Só então trocar `loginTestAvailable` em `classifyConnection`, ligar o polling na tela e permitir `verified` a partir de um retorno real do worker.
5. Implantar o worker com `BROWSERBASE_API_KEY` e `RATE_LOADING_WORKER_TOKEN`; cada teste consome sessão Browserbase paga.

## Entrega de jobs ao robô (fail-closed)

- `claim.ts` avalia `claimGuard.ts` antes de descriptografar a credencial e antes de montar a resposta: conexão ausente, de outro cliente, desativada ou de portal fora do catálogo homologado nunca recebe endereço nem credencial. A avaliação usa o estado atual da conexão, então jobs antigos cuja conexão foi alterada também são barrados.
- Somente o job reivindicado é encerrado (`failed`), com tentativa `AUTOMATION_ERROR` (falha técnica, não "tarifa ausente") e a unidade reservada é devolvida por `finalize_feature_usage` com `_billable=false`, o mesmo caminho do retorno do robô.
- Pendência conhecida: encerramento do job e devolução da franquia não são uma única transação. Se a devolução falhar, o job continua encerrado, nada é cobrado como consumido e a unidade fica como reservada até ajuste manual; o servidor registra "quota release pending" com o id do job.
- O robô (`browserbase.js`) repete a regra com `assertHomologatedPortal` antes de abrir sessão. A lista do robô espelha o catálogo do servidor e um teste garante que as duas são iguais.
