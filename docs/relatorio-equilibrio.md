# Relatório de Equilíbrio e Calibração — Rift Matchmaker Simulator

> **Semente determinística usada:** `rift-balance-2026-v1`  
> **Escala da simulação:** `3.000` temporadas completas (8 clubes, turno e returno BO1 + Playoffs MD5 = `168.000` partidas de fase regular + `9.000` séries de playoff MD5) e `3.000` séries independentes por faixa de diferença de OVR (`MD1`, `MD3`, `MD5`).  
> **Motor auditado:** `src/lib/lol/momentum.ts` (`winProbability`) e `src/lib/lol/gameplay/balance-sim.ts` (`runBalanceMonteCarlo`).  
> **Chave de liga/desliga:** `calibratedBalance` (ativa por padrão; quando desligada em `ctx.calibratedBalance = false`, reverte para os valores legados `+2,0pp / +1,0pp / +15%`).

---

## 1. Decisão de calibração dos parâmetros

Antes desta atualização, `src/lib/lol/momentum.ts` divergia dos testes de especificação em três pontos:

| Parâmetro | Valor antigo (descalibrado) | Valor decidido (calibrado) | Motivo da decisão |
|---|---|---|---|
| **Torcida / Mando internacional (`hostRegion`)** | `+2,0 pp` (`0.02`) | **`+3,5 pp` (`0.035`)** | Alinha com `src/test/contracts-venues.test.ts` (tanto LoL quanto CS2 SA/EU) e dá peso visível à sede do torneio em confrontos equilibrados, mantendo `parityScale` para não anular grandes diferenças de elenco. |
| **Vantagem de região Major vs Minor** | `+1,0 pp` (`0.01`) | **`+2,5 pp` (`0.025`)** | Reflete o desnível histórico entre ligas major (`LCK/LPL/LEC/LCS`) e emergentes em torneios internacionais sem tornar zebras impossíveis. |
| **Finais de Elite (Worlds/MSI) — Mentalidade & Clutch** | `peso 0.045`, `finalMult 1.3`, `eliteBoost 1.15` | **`peso 0.08`, `finalMult 1.4`, `eliteBoost 1.25` (+25%)** | Restaura exatamente a amplificação de `+25%` (`+0.0112` em diferença de `+20` de mentalidade/clutch) validada por `src/test/elite-events.test.ts`, mantendo redução automática por `parityScale` em confrontos desiguais. |

### Verificações exatas de calibração (medidas em teste)

| Teste de calibração | Esperado | Medido | Status |
|---|---|---|---|
| `LCK` vs `CBLOL` (internacional, mesmo OVR) | `0.5250` | **`0.5250`** | Passou (`contracts-venues.test.ts`) |
| `LCK` (sede) vs `CBLOL` (internacional, mesmo OVR) | `0.5600` | **`0.5600`** | Passou (`contracts-venues.test.ts`) |
| CS2 `SA` (sede) vs `EU` (internacional, mesmo OVR) | `0.5350` | **`0.5350`** | Passou (`contracts-venues.test.ts`) |
| Amplificação de final de elite (+20 mental/clutch) | `+0.0112` | **`+0.0112`** | Passou (`elite-events.test.ts`) |

---

## 2. Resultado Monte Carlo — 3.000 Temporadas Completas

- **Total de partidas de fase regular simuladas:** `168.000`
- **Taxa de zebras na fase regular (BO1, diferença ≥ 5 OVR):** **`19,12%`** (equilíbrio saudável: favoritos vencem ~4 em cada 5 jogos, mas o calendário BO1 gera surpresas reais).
- **Taxa de vitória do favorito nos Playoffs (MD5):** **`81,37%`** (a melhor de 5 protege a consistência dos elencos superiores sem eliminar viradas).

### Distribuição de títulos e playoffs por força do clube (3.000 temporadas)

| Seed | Arquétipo | OVR | Títulos | % de Títulos | % de Playoffs |
|---:|---|---:|---:|---:|---:|
| #1 | Titan #1 | 86 | 2.049 | **68,30%** | 99,6% |
| #2 | Contender #2 | 83 | 742 | **24,73%** | 96,9% |
| #3 | Contender #3 | 80 | 181 | **6,03%** | 87,8% |
| #4 | Playoff #4 | 77 | 24 | **0,80%** | 63,4% |
| #5 | Mid-Table #5 | 75 | 4 | **0,13%** | 36,9% |
| #6 | Mid-Table #6 | 72 | 0 | **0,00%** | 12,2% |
| #7 | Underdog #7 | 69 | 0 | **0,00%** | 2,8% |
| #8 | Rebuilder #8 | 66 | 0 | **0,00%** | 0,4% |

---

## 3. Curva de Séries por Diferença de OVR (3.000 séries por faixa)

Inclui a adaptação de seleção de lado pós-derrota (`+4,5%` por mapa após perder o jogo anterior), prevenindo excesso artificial de placares `3×0`.

| Diferença OVR | Prob. 1 Mapa | Vitória MD1 | Vitória MD3 | Vitória MD5 | Taxa de `3×0` em MD5 |
|---:|---:|---:|---:|---:|---:|
| **+0 OVR** | 50,00% | 49,9% | 50,3% | 49,1% | 9,7% |
| **+3 OVR** | 61,31% | 62,7% | 67,5% | 71,0% | 20,3% |
| **+6 OVR** | 71,53% | 72,3% | 80,5% | 85,3% | 32,6% |
| **+10 OVR** | 82,27% | 82,3% | 91,6% | 95,5% | 48,8% |
| **+15 OVR** | 90,91% | 91,4% | 97,6% | 99,0% | 67,7% |

**Leitura prática:** em confrontos `+6 OVR` (favorito claro contra time de meio de tabela), o favorito vence **`85,3%`** das MD5, mas **`67,4%`** dessas séries vão a 4 ou 5 mapas (`3×1` ou `3×2`), mantendo tensão sem "3×0 robótico".

---

## 4. Impacto das 4 Dificuldades na Carreira (`src/lib/lol/gameplay/difficulty.ts`)

| Dificuldade | Caixa Inicial | Orçamento Rivais | Exigência Diretoria | Velocidade Pressão | Agressividade Mercado IA | Receita Rodada |
|---|---:|---:|---:|---:|---:|---:|
| **Fácil** | `×1.35` | `×0.78` | `×0.75` | `×0.72` | `×0.65` | `×1.20` |
| **Normal** | `×1.00` | `×1.00` | `×1.00` | `×1.00` | `×1.00` | `×1.00` |
| **Difícil** | `×0.80` | `×1.22` | `×1.20` | `×1.25` | `×1.35` | `×0.90` |
| **Lendário** | `×0.62` | `×1.45` | `×1.40` | `×1.50` | `×1.65` | `×0.80` |

---

## 5. Roteiro de Verificação — Primeira Experiência (< 2 minutos)

Com `guidedOnboarding` ativo em armazenamento limpo (`localStorage` vazio):
1. Abrir `http://localhost:8080/` (`0s`) — após a hidratação de montagem (`useEffect`, SSR idêntico ao cliente), a tela principal de LoL já exibe o banner **Início Rápido** e o card **`CBLOL 2026`** com 8 clubes reais, elencos completos e 56 partidas de fase regular sorteadas.
2. Clicar em **"Jogar 1ª Partida Agora (CBLOL 2026)"** (`~5s`, 1 clique) — abre diretamente a tabela e os confrontos da Rodada 1.
3. Clicar em **"Próxima rodada"** ou **"Ao Vivo"** (`~10s`, 2º clique) — a primeira partida já é simulada com placar, MVP e atualização automática da tabela.
4. Opcional: clicar em **"Entender Ranking & Regras"** no banner de boas-vindas para ler o resumo de Ranking Global, limite de imports e diferenças entre Simulador e Modo Carreira, ou clicar em **"Entrar no Modo Carreira"** para iniciar sua gestão executiva.

**Tempo total medido até a primeira partida:** `< 15 segundos` (meta: `< 2 minutos`).
