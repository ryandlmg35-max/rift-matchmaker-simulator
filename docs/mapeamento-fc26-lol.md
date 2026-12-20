# Mapeamento EA SPORTS FC 26 → League of Legends Competitivo (Fase 2)

> **Base:** [docs/pesquisa-fc26-negociacoes.md](./pesquisa-fc26-negociacoes.md)  
> **Regra de precedência:** Onde FC 26 e simulador conflitarem, vence o padrão do FC 26 — **exceto** quando isso violar regras estruturais já existentes do simulador (limite de imports `getEffectiveImportCap`, teto FFP da Série B `SERIE_B_FFP_CAP_K`, escudo OVR 83+ da Série A e decretos da Riot Global como `bannedClubs` e `taxMultiplier`).

---

## 1. Ajustes Estruturais de Escala (Futebol → LoL Competitivo)

O futebol tem elencos de 25–30 jogadores, 11 titulares, temporadas anuais longas e carreiras de ~15–20 anos. O LoL competitivo opera em outra escala:

| Dimensão | EA SPORTS FC 26 (Futebol) | Adaptação no Simulador (LoL) | Justificativa |
|---|---|---|---|
| Posições | 11 titulares, papéis flexíveis | **5 funções fixas** (`top`, `jungle`, `mid`, `adc`, `support`) + reservas | Uma vaga titular única por rota torna a profundidade de posição muito mais sensível: vender o único titular sem reserva/reposição no meio do split desmantela o time. |
| Janela e duração | Temporadas anuais; contratos de 1 a 5 anos | **Splits curtos** (2 por ano); contratos de **1 a 4 splits** | Em LoL a renovação de elenco é bienal; 1 a 4 splits (0,5 a 2 anos) reproduz o ciclo real do competitivo. |
| Pré-contrato (Bosman) | `≤ 6 meses` restantes e `idade ≥ 23` | **`contractSplits === 1`** (último split) e **`age >= 20`** | No LoL o auge competitivo ocorre entre 18 e 24 anos (vs. 24–30 no futebol); exigir 23+ deixaria quase todo o mercado fora do pré-contrato, enquanto `≥ 20` preserva a proteção aos jovens de 17–19 anos (academy/rookies). |
| Carreira / Idade de valorização | Prêmio `< 23`, queda `> 30` | Prêmio `≤ 21` (potencial alto), auge `22–25`, queda `≥ 27` | Reflete a curva de envelhecimento já usada em `players.ts` e `computePlayerMarketValueK`. |
| Estresse de janela / Deadline | Horas até 00:00 no Deadline Day | **Pressão de janela** (`windowUrgency: 0..1`) nas rodadas finais da janela / meio do split | Sem relógio de horas, a pressão de prazo reduz o limite de rodadas toleradas (de 4 para 2–3) e aumenta o peso de ofertas diretas próximas ao valor pedido. |
| Limite de estrangeiros e decretos | Sem trava global única | **`getEffectiveImportCap(career)`**, **Série B FFP (`SERIE_B_FFP_CAP_K`)**, **Escudo Série A (OVR 83+)** e **`riotGlobal.bannedClubs` / `taxMultiplier`** | Regras nativas do simulador preservadas como bloqueios duros compartilhados entre usuário e IA. |

---

## 2. Tabela Completa de Tradução (FC 26 → Simulador)

| Conceito no FC 26 | Equivalente no Simulador | Decisão de Implementação no Motor Único (`src/lib/lol/negotiation-engine/`) |
|---|---|---|
| **Fluxo em 2 mesas (Clube → Jogador)** | Compra em `team-profile-drawer.tsx` e `NegotiationModal.tsx` | Máquina de estados determinística com `stage: "club" \| "player" \| "completed" \| "failed"`. A mesa `player` só abre após `clubAgreed === true`, `isFreeAgent === true`, `isPreContract === true` ou pagamento integral da cláusula de rescisão. |
| **Cláusula de Rescisão (Release Clause)** | `getPlayerBuyout` (Simulador) + `releaseClauseK` opcional no contrato | **Seguindo o FC 26 confirmado:** pagar integralmente a cláusula de rescisão (`feeK >= releaseClauseK` quando ativa) **obriga o clube vendedor a aceitar** e pula direto para a mesa do jogador — salvo embargo/decreto da Riot Global ou trava de clube rival em modo estrito. O jogador ainda pode recusar o contrato pessoal. Ao assinar, o jogador pode exigir/negociar sua própria multa (`low` 1.4x, `standard` 2.0x, `high` 2.8x ou sem multa mediante salário maior). |
| **Intransferível / "Não está à venda"** | Inexistente hoje no clube vendedor | Bloqueio duro avaliado antes de qualquer dinheiro: (1) jogador marcado `untransferable` / `notForSale`; (2) **titular essencial no meio do split** (`windowType === "mid_split" && !isSub && (ovr >= 82 || isOnlyPlayerInRole)`); (3) **recém-contratado** (`recentlyJoined === true`); (4) **One-Club / ídolo leal** com alta moral e contrato longo (`contractSplits >= 2 && loyalty === "one_club"`). Uma oferta de 3× o valor de mercado continua sendo **recusada com motivo explícito** (a menos que exista cláusula de rescisão pública paga integralmente). |
| **Valor de Mercado & Valor Pedido** | `computePlayerMarketValueK` (Carreira) + `getPlayerBuyout` (Simulador) | Unificados em `valuation.ts` (`computeUnifiedMarketValueK` e `computeUnifiedFairSalaryK`), usando **OVR, potencial, idade, splits restantes, prestígio da liga, função (Mid/ADC têm leve prêmio de carry) e prestígio do clube**. O `askingPriceK` do clube ajusta esse valor pela importância no elenco, falta de reposição na rota, hostilidade rival e `transferListed` (desconto de 15–25%). |
| **Orçamento de Transferências** | `cashK` (Carreira) e `controlledClub.cash` / `Team.budget` (Simulador) + `SERIE_B_FFP_CAP_K` | Mantido para taxas de transferência, luvas, comissão de agente e rescisões. |
| **Orçamento de Salários (Wage Budget)** | Hoje só existe gasto calculado (`getUserPayrollPerRoundK`) | **Novo bolso separado:** `wageBudgetPerSplitK` (Simulador) e `wageBudgetPerRoundK` (Carreira), derivado da receita da liga/clube e com possibilidade de ajuste/realocação parcial do caixa de transferências (slider estilo FC 26). Estourar o teto de folha gera **bloqueio duro** (não assina nem para usuário nem para IA). |
| **5 Papéis no Elenco (Squad Roles)** | `PromisedRole` (`franchise`, `starter`, `rotation`) + Carreira (`franchise_star`, `starter`, `sub`) | Unificados em 5 níveis: `crucial` (**Estrela**), `important` (**Titular**), `rotation` (**Rotação**), `sporadic` (**Reserva**), `prospect` (**Promessa**). Compara o OVR do jogador com o titular atual da posição e média do elenco: **estrelas de OVR alto (`≥ 85` ou acima do titular da vaga + 4) rejeitam `rotation`/`sporadic`/`prospect` como bloqueio duro, qualquer que seja o salário**. |
| **Salário, Luvas, Bônus, Comissão e Duração** | `salary`, `contractSplits`, luvas fixas de 50% na Carreira | Salário com **retorno decrescente com teto** acima do valor justo (estendido a todo o motor: taxa ao clube, salário e luvas); **luvas** editáveis pagas à vista; **bônus por título** (`titleBonusK` / `%`); **comissão do agente** (`agentFeePct`, 5%–15% do pacote — extensão solicitada na Fase 3 além do FC 26); duração de **1 a 4 splits** (veteranos ≥27 preferem 1–2 splits; jovens preferem 2–3 com multa acessível ou 3–4 com titularidade). |
| **Empréstimo com Opção de Compra** | Inexistente | `dealType: "loan"`: empréstimo válido até o fim do split atual (`loanRemainingSplits = 1`), com divisão salarial (`wageSplitPct`, 50%–100%), taxa de empréstimo opcional e **opção de compra futura (`loanOptionBuyFeeK`)** que pode ser exercida ou expirada no fim do split. |
| **Troca (Swap + Cash)** | Inexistente na mesa manual | `swapPlayer` incluído na oferta ao clube: o clube vendedor valida se o jogador ofertado **não viola limite de imports**, **melhora ou cobre carência real na rota** e **aceita ir para o vendedor**; só então abate o valor avaliado da taxa em dinheiro. Ambos os jogadores ficam travados na janela (`AGENTS.md`). |
| **Cláusula de Revenda (Sell-On)** | Existia apenas em `negotiations.ts` | Mantida e integrada ao motor único (`0%`, `10%`, `15%`, `20%`): abate parte do pedido à vista na compra e aumenta o risco de irritação/walk-out quando exigida acima de 20% na venda (fiel ao FC 26). |
| **Paciência, Humor, Rodadas e Cooldown** | `patience` 0–100 em `negotiations.ts`, `refusalUntilStep` na Carreira | Paciência separada por parte (**Clube**, **Jogador**, **Agente**), limite de **3 a 4 rodadas** por mesa (reduzido no fim da janela/Deadline), perda severa em ofertas insultuosas (`< 65%` da pedida ou papel ofensivo) e **cooldown determinístico por alvo** após encerramento (`cooldownSteps` / bloqueio na janela). |
| **Bloqueios Duros do Jogador** | `evaluatePlayerTransferInterest` (Simulador) + `prestigeDiff` (Carreira) | Reaproveita integralmente `evaluatePlayerTransferInterest` + regras FC 26: Série B para OVR 83+, queda brusca de prestígio de liga para estrelas, vestiário em crise, papel incompatível, limite de imports, embargo Riot Global e teto salarial estourado. |
| **Olheiro e Incerteza (Fog of War)** | `STAFF_ROLE_META.scout` (Carreira) + tier/estrutura (Simulador) | `computeScoutReport` gera leitura determinística de OVR e Potencial com margem de erro `±err` inversamente proporcional à nota do olheiro (ex.: olheiro 90+ → `±0–1`; sem olheiro → `±5–7`), além das tags de potencial estilo FC 26 (*Grande Potencial*, *Promessa Empolgante*, *Talento Geracional*). |
| **Promessas como Obrigações** | Não cobradas após assinar | `ContractPromise` salva papel prometido, garantia de titularidade e bônus por título no jogador. Na virada de rodada/split (`evaluatePromises`), descumprir derruba moral (`-10` a `-22`), reduz reputação do manager e pode disparar **pedido de transferência (`transferRequested`)**. |
| **Concorrência Multi-Clube (Bidding Wars)** | Inexistente (e falha conhecida do FC 26) | `resolveCompetingOffers` recebe propostas simultâneas de múltiplos clubes (IA + usuário) pelo mesmo alvo; o jogador pontua o **pacote total** (papel, projeto esportivo, prestígio da liga, salário com retorno decrescente, cláusulas e afinidade regional) e escolhe o melhor projeto global, não apenas a maior cifra. Exibido no `transfer-window-feed.tsx`. |
| **Propostas Recebidas com Contraproposta** | `IncomingTransferOffer` só aceitava ou recusava | Passa a abrir sessão de venda no mesmo motor único (`evaluateIncomingOffer` / mesa multi-rodadas), permitindo aceitar, recusar (com ou sem bônus de retenção) ou **contra-propor** (subir taxa, pedir % de revenda, bônus ou troca) e fechar contrato com duração real (1–4 splits). |
| **IA no Mesmo Motor do Usuário** | `runAutonomousMarket` e `runAiMarketTransfers` tinham regras paralelas | Ambos passam a validar e executar negociações pelo núcleo puro (`negotiateAiTransfer` / `resolveCompetingOffers`), garantindo **paridade absoluta**: a IA enfrenta os mesmos bloqueios de intransferível, papel, folha salarial, limite de imports, escudo Série A e trava de janela. |
| **Personalidades (5 perfis)** | `PlayerPersonalityId` em `negotiations.ts` | Preservados integralmente (`title_hunter`, `franchise_ego`, `rising_ambition`, `loyal_veteran`, `money_driven`), ponderando salário vs. projeto vs. papel vs. cláusulas em ambos os modos. |

---

## 3. Decisões para Lacunas "Não Confirmadas" do FC 26

Para os itens marcados como *não confirmados* na Fase 1, adotamos parâmetros explícitos, determinísticos e testáveis:
1. **Oferta insultuosa:** `< 65%` da pedida do clube ou `< 72%` do salário justo do jogador → penalidade severa de paciência (`-45` a `-60`, podendo encerrar a mesa imediatamente se `< 55%`).
2. **Retorno decrescente de dinheiro:** acima de `1.15×` o salário justo (ou taxa justa), o ganho marginal segue curva logarítmica/côncava com **teto absoluto de bônus financeiro** (ex.: oferecer `3×` ou `5×` o salário justo gera apenas pequeno ganho adicional acima de `1.3×` e **nunca** supera um bloqueio duro).
3. **Cooldown pós-walkout:** `3` rodadas no modo Carreira (`refusalUntilStep = step + 3`) e trava na janela atual no modo Simulador (registrada por jogador/clube).
4. **Comissão do agente:** `5%` a `12%` do valor total do contrato (salário × splits + luvas), escalando com OVR e perfil do agente; paga do orçamento de transferências no ato da assinatura.

---

## 4. Plano Curto de Arquivos (Antes da Implementação — Fase 3)

### Arquivos novos a criar
- `src/lib/lol/negotiation-engine/rng.ts` — PRNG determinístico com semente (Mulberry32 + hash FNV-1a; zero `Math.random`).
- `src/lib/lol/negotiation-engine/types.ts` — Tipos puros do motor (papéis unificados, ofertas de clube/jogador, empréstimo, troca, paciência por parte, motivos ponderados `reasons`, promessas, concorrência, relatórios de olheiro, janelas).
- `src/lib/lol/negotiation-engine/valuation.ts` — Fonte única de valor de mercado, salário justo, valor pedido pelo clube, relatório de olheiro com margem de erro e tags de potencial.
- `src/lib/lol/negotiation-engine/rules.ts` — Bloqueios duros (clube e jogador), curva de retorno decrescente com teto, cláusula de rescisão FC 26, personalidades, pressão de Deadline e verificação de promessas.
- `src/lib/lol/negotiation-engine/engine.ts` — Núcleo puro e determinístico: `startNegotiation`, `submitOffer`, `advanceNegotiation`, `evaluateSellRound`, `resolveCompetingOffers`, `evaluatePromises`, `negotiateAiTransfer`.
- `src/lib/lol/negotiation-engine/adapters.ts` — Adaptadores finos entre o núcleo puro e os dois modelos de dados (`Player`/`Team`/`Championship` do Simulador e `CareerPlayer`/`CareerTeam`/`ManagerCareerState` da Carreira), além de funções de **migração de saves antigos**.
- `src/lib/lol/negotiation-engine/index.ts` — Barrel de exportação pública do motor.
- `scripts/tests/negotiation-engine.test.ts` — Suíte completa de testes cobrindo todos os 9 critérios de aceite, determinismo por semente, paridade IA/usuário e migração de saves antigos.

### Arquivos existentes a alterar (cirurgicamente, preservando CS2, SSR e saves)
- `src/lib/lol/types.ts` — Novos campos opcionais de contrato/empréstimo/promessa/folha/cláusulas em `Player`, `Team`, `TransferNews` e `ControlledClubState` (100% retrocompatíveis).
- `src/lib/lol/negotiations.ts` — Delegar para `negotiation-engine` mantendo compatibilidade de exports consumidos pelo restante do app.
- `src/lib/lol/transfers.ts` — Integrar `evaluatePlayerTransferInterest`, `runAutonomousMarket`, `runMidSplitMarketTick` e `runGlobalTransferWindow` ao núcleo único com concorrência multi-clube, respeito à folha/imports/intransferíveis e trava de ambos os atletas em trocas.
- `src/lib/lol/manager-career.ts` — Adicionar orçamento de salários separado (`wageBudgetPerRoundK` + slider de realocação), migração automática de saves antigos em `loadManagerCareer`, sessões multi-rodadas, empréstimos, trocas, contraproposta em `IncomingTransferOffer`, cobrança de promessas em `startNextCareerSplit` e IA via núcleo único.
- `src/lib/lol/store.tsx` — Migração transparente na hidratação de saves antigos do simulador (sem mudar chaves de storage nem sincronização em nuvem; preservando `manualRoster` e isolamento LoL/CS2) e suporte a orçamento de salários, empréstimos, cláusula de revenda e promessas.
- `src/components/manager/NegotiationModal.tsx` — Reescrita sobre o núcleo: 2 abas (Clube / Jogador), medidores de paciência, histórico de falas, painel "o que cada lado quer", empréstimo/troca/luvas/bônus/multa/1–4 splits, atalhos (aceitar contraproposta / pagar multa) e estados claros de bloqueio/recusa (tema escuro, vermelho e dourado, responsivo para celular).
- `src/components/manager/ManagerDashboard.tsx` — Exibir orçamento de salários separado + slider de realocação, suporte a contraproposta nas `incomingOffers` e ligação com o novo `NegotiationModal`.
- `src/components/lol/sell-negotiation-modal.tsx` — Reescrita sobre o núcleo único (com empréstimo, troca, revenda, bônus, orçamento real do comprador, paciência e histórico).
- `src/components/lol/team-profile-drawer.tsx` — Reescrita do fluxo de compra sobre o núcleo único (2 abas Clube/Jogador, paciência separada, empréstimo/troca/cláusulas, painel de desejos, atalhos e estado de bloqueio/cooldown).
- `src/components/lol/transfer-window-feed.tsx` — Exibir disputas multi-clube (clubes concorrentes e por que o jogador escolheu o pacote vencedor), empréstimos e status da janela.
- `vitest.config.ts` e `tsconfig.test.json` — Incluir `scripts/tests/**/*.test.ts` (ou espelho compatível) para que `npm test` execute todos os novos testes do motor junto com a suíte existente.
- **NÃO serão tocados:** `drizzle/`, `supabase/migrations/`, arquivos gerados (`src/routeTree.gen.ts`) e código de CS2.
