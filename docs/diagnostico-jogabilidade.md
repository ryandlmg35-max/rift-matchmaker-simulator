# Diagnóstico de Jogabilidade — Rift Matchmaker Simulator

> **Data da verificação:** 2026-12-20  
> **Ambiente testado:** `http://localhost:8080/` (`npm.cmd run dev`, Vite `8.1.5`) com `localStorage` e `sessionStorage` zerados antes do início.  
> **Escopo jogado ao vivo:**
> 1. **Primeira tela limpa (LoL)** e criação + simulação completa de um campeonato no **Modo Simulador** (formato CBLOL de 6 times, 10 rodadas de pontos corridos + playoffs em eliminação dupla + Grande Final Ao Vivo + Coletiva Pós-Título).
> 2. **Modo Carreira Manager (`/manager`)** assumindo a **RED Canids (CBLOL)** por duas temporadas completas (`2026 Split 1`, `2026 Split 2` e transição para `2027 Split 1`), enfraquecendo propositalmente o elenco e a comissão técnica e assinando metas de patrocinador agressivas (`Top 2`).

---

## 1. Verificação da tabela de diagnóstico inicial

| Problema previsto | Veredito após jogar | O que foi observado na prática e no código |
|---|---|---|
| **Ir mal não tem consequência** | **Confirmado (e agravado pelo caixa infinito)** | Na Carreira com a RED Canids, após dispensar titulares (`fNb`, `JoJo`), dispensar toda a comissão técnica (`0/5`), ficar fora dos playoffs em 2 splits seguidos (`#5` 8–6 no Split 1 e `#13` de 15 com 5–9 no Split 2) e falhar duas metas de patrocinador `Top 2`, as únicas consequências foram `Caixa -$180k`, `Reputação -3` e `Torcida -6` (para 48%). Em `2027 Split 1` o manager continuou no cargo com novos patrocinadores oferecidos normalmente. **Zero aviso, zero ultimato, zero demissão e zero propostas de outros clubes.** Pior: `src/lib/lol/manager-career.ts:1080` fixa `startingCashK = 999999999` (`$1000000.00M` na tela), anulando qualquer impacto de multas ou prêmios em dinheiro. |
| **A coletiva não tem escolhas** | **Confirmado** | No Simulador, a `Coletiva Pós-Título` (`Sala de Imprensa Oficial`) só apareceu depois da Grande Final. Exibe 5 perguntas e respostas fixas por lado (`Campeão` e `Vice`), 100% somente leitura (`src/lib/lol/press-conference.ts`, `src/components/lol/press-conference-modal.tsx`). Não há escolhas do jogador nem efeito sobre moral, torcida, diretoria ou rivalidade. No Modo Carreira, não existe coletiva interativa pós-partida. |
| **A partida ao vivo da Carreira não tem decisões táticas** | **Confirmado (e parcialmente diferente no Simulador)** | Em `src/components/manager/LiveCareerMatchModal.tsx`, o modal pré-jogo só oferece `Jogar Mapa 1` e `Simular Ao Vivo`. Clicar em `Jogar Mapa 1` resolve o mapa instantaneamente com uma única linha de texto e um botão `Confirmar Resultado e Avançar Rodada`, usando uma fórmula logística simples com `Math.random()`. **Não usa `simulateMapByPlayers`, `TacticalCall`, `psychBonusA/B`, substituições entre mapas nem comissão técnica.** Já no Simulador (`src/components/lol/live-final-modal.tsx`), `TacticalCall` e `psychBonus` existem no código (`linhas 887–1052`), mas só aparecem quando o jogador controla um clube específico (`userSide`); como espectador (padrão), só existem controles de reprodução (`Pausar`, `1x/2x/4x`, `Pular`, `Ocultar TAB 5v5`). |
| **Não há dificuldade** | **Confirmado** | Inspecionados os passos 1 e 2 de `src/components/manager/ManagerSetupWizard.tsx` e o painel da Carreira: não existe seletor de dificuldade (`Fácil`/`Normal`/`Difícil`/`Lendário`) nem modo (`Padrão`/`Sandbox`/`Hardcore`). |
| **Os textos se repetem** | **Confirmado em ambos os modos** | No Simulador, `Mídia & Drama -> Feed Social (X) [Modo Local]` gerou nas Rodadas 1 e 5 exatamente os mesmos 3 posts (`Sheep Esports`, `Torcedor Pistola`, `Memes da Rodada`) com curtidas e retweets idênticos (`1840/420`, `920/145`, `2310/610`). Na Carreira, a `Linha do Tempo de Decisões & Acontecimentos` repete os mesmos templates palavra por palavra em toda vitória, derrota, proposta recebida, transferência da IA e abertura de split. |
| **A primeira experiência pode ser vazia** | **Confirmado (mais severo que o previsto)** | Com armazenamento limpo em `http://localhost:8080/`, a home de LoL mostra 4 torneios internacionais (`Copa Intercontinental 2026`, `First Stand Tournament 2026`, `MSI 2026`, `Mundial 2026`) e `Copa do Mundo de Seleções 2026`, **todos com `Sem times` (0 equipes)**, e **0 ligas regionais**. Abrir qualquer torneio pré-carregado não permite jogar (`Sortear confrontos` não faz nada com 0 times). Um jogador novo precisa de ~8 a 10 cliques no assistente (`Novo Campeonato` → preset → importar times → etapas 4 e 5 → criar) só para conseguir simular a primeira partida, sem nenhum tutorial ou explicação das regras. |
| **O equilíbrio pode estar instável** | **Confirmado** | Em `src/lib/lol/momentum.ts:178–199`, os pesos atuais divergem dos testes de calibração: mando de casa (`hostRegion`) aplica `+0,02` (testes esperam `+0,035`), região major aplica `+0,01` (testes esperam `+0,025`) e o multiplicador de evento de elite (`eliteBoost`) está em `1.15` (+15%), enquanto `src/test/elite-events.test.ts` testa amplificação de `+25%` (`1.25`). |

---

## 2. Problemas adicionais encontrados ao jogar

Ordenados por impacto na jogabilidade e imersão:

1. **Caixa inicial infinito hardcoded na Carreira (`src/lib/lol/manager-career.ts:1080`):**
   - `const startingCashK = 999999999;` ignora `LEAGUE_META[targetLeague].baseCashK` (e o bônus `+35%` de `tycoon` prometido no wizard!). O painel exibe `$1000000.00M`, tornando irrelevantes receitas de rodada, prêmios e multas de patrocinador.
   - **Ação planejada:** Restaurar o caixa realista por liga + estilo na dificuldade/modo padrão e hardcore (melhoria #4), reservando caixa farto/ilimitado explicitamente ao modo `Sandbox`.
2. **Duplicação visual e erros de chave React (`ConsoleErrors`) na transmissão ao vivo e no Mercado Global:**
   - Na `Transmissão ao vivo`, entradas do feed minuto a minuto e placares por mapa aparecem duplicados com chaves repetidas (`1-3-0`, `1-3-1`, etc.); no `Mercado Global` da Carreira, IDs de jogadores se repetem entre elencos (`cody`, `Zdz`, `Crisp`).
3. **Divergência de MVP entre a Grande Final Ao Vivo e o modal de celebração:**
   - No playtest, a Grande Final Ao Vivo indicou `MVP: Inspired`, mas `Confirmar Título & Celebrar` exibiu `MVP da Grande Final: Massu`.
4. **Nome de jogador duplicado na coletiva:**
   - Uma resposta da Cloud9 imprimiu `em torno de Berserker e Berserker` por escolher o mesmo destaque duas vezes.
5. **Sobreposição do botão flutuante `Configurar IA`:**
   - O botão no canto inferior direito cobre controles importantes (`Janela de Transferências`, `Ver Playoffs →`, `Contratar`) em telas menores.
6. **Seção irrelevante em torneio internacional:**
   - `First Stand Tournament 2026` exibe bloco de texto `Promoção & Rebaixamento` mesmo sendo torneio internacional.

*(Os itens 2–6 fora do escopo direto das 9 melhorias serão corrigidos quando tocarmos nos respectivos arquivos ou registrados como follow-ups explícitos.)*

---

## 3. Baseline real da suíte de testes antes das mudanças

Comando executado em `2026-12-20`:
```powershell
$env:NODE_OPTIONS="--no-experimental-webstorage"; npm.cmd test
```
Observação de ambiente: no Node `v26.13.1`, a WebStorage experimental sombreia o `localStorage` do `jsdom` sem `--no-experimental-webstorage`. Um fallback seguro de `localStorage` em memória foi adicionado em `src/test/setup.ts` (ativo apenas quando `localStorage.setItem` não é função) para que `npm.cmd test` rode limpo em qualquer versão do Node.

**Resultado baseline:** `15 arquivos` | `82 testes` | **`73 passaram`** | **`9 falhas pré-existentes`** (nenhuma causada por este trabalho; `scripts/tests/negotiation-engine.test.ts` passa `10/10` porque `vitest.config.ts` já inclui `scripts/tests/`).

| Arquivo | Falhas pré-existentes | Causa observada |
|---|---|---|
| `src/test/contracts-venues.test.ts` | 3 falhas | (1) `não transfere novamente um jogador já travado na mesma janela`: `ensureFullFiveStarters` completa o elenco de 1 jogador com free agents; (2) `aplica 3,5 pontos percentuais de torcida e 2,5 de região major`: `winProbability` dá `0.51` vs esperado `0.525`; (3) `mantém a torcida de SA no CS2`: `winProbability` dá `0.52` vs esperado `0.535`. |
| `src/test/elite-events.test.ts` | 1 falha | `amplifica em 25% a vantagem mental nas finais de elite`: `momentum.ts` usa `eliteBoost = 1.15` em vez de `1.25`. |
| `src/test/manual-roster.test.tsx` | 1 falha | `contrata e remove o jogador do vendedor sem alterar CS2`: elenco do vendedor foi repopulado automaticamente para 5 jogadores em vez de permanecer `[]`. |
| `src/test/manual-market.test.tsx` | 4 falhas | Os testes procuram o botão `"Controlar elenco"`, que foi renomeado na UI de `team-profile-drawer.tsx`. |

*(As 3 falhas de calibração em `contracts-venues.test.ts` e `elite-events.test.ts` serão decididas e corrigidas na Melhoria #9; as falhas legadas de UI/mercado ficam isoladas e documentadas separadamente dos novos testes em `src/test/`.)*

---

## 4. Evidência do playtest

- Origem verificada pelo host: `http://localhost:8080` (nenhuma origem bloqueada).
- Captura final verificada pelo host: `browser_evidence/e5f299a7-b469-425c-b20a-c47f9ea77873/final_step_108.png` (início de `2027 Split 1` com a RED Canids em `#15`, reputação `52`, caixa `$1000003.21M`, sem aviso/ultimato/demissão após dois splits ruins).
