# Plano de Melhorias de Jogabilidade — Rift Matchmaker Simulator

> **Ordem final de implementação:** #1 → #2 → #3 → #4 → #5 → #6 → #7 → #8 → #9 (um commit por melhoria).  
> **Núcleo compartilhado:** `src/lib/lol/gameplay/` (módulos puros e determinísticos usando `createSeededRng` / `hashSeed`, zero `Math.random()` novo, zero vazamento para CS2).  
> **Chaves de ligar/desligar:** `GameplayFeatureFlags` (`boardPressure`, `interactivePress`, `liveTacticalDecisions`, `difficultyModes`, `livingNarratives`, `squadLifeEvents`, `legacyAndSeasonRecap`, `guidedOnboarding`, `calibratedBalance`), todas editáveis pelo jogador na UI e com fallback limpo quando desligadas.  
> **Ponto de integração com o motor de negociações (sem reimplementá-lo):** `src/lib/lol/negotiation-engine/` não é reescrito; a Melhoria #6 apenas lê/reage a campos já persistidos de contrato/promessa (`promisedRole`, `starterGuarantee`, `transferRequested`, `morale`).

---

## Melhoria #1 — Consequência e pressão da diretoria (`boardPressure`)
- **Problema:** Terminar na lanterna e falhar metas de patrocinador só tira dinheiro (anulado pelo caixa infinito) e alguns pontos de torcida, sem risco real de perder o cargo nem valor prático para a reputação do manager.
- **Regra nova:** A diretoria define metas variadas por split (`regional`, `international`, `profit`, `youth_development`, `playstyle`) e mantém um medidor de pressão (`0–100`) atualizado por resultados, caixa e aprovação da torcida; cruzar limiares dispara `estável → aviso (≥55) → ultimato (≥75) → demissão (≥92 ou falha no ultimato)`, e um manager demitido recebe 3 propostas de outros clubes escaladas pela sua `reputation` (boas campanhas também abrem convites de clubes maiores).
- **O que muda na tela:** Novo painel **Diretoria & Pressão** no `ManagerDashboard` com barra de pressão, lista de metas ativas e status de aviso/ultimato, além de um modal de **Demissão / Ofertas de Clube** para assumir uma nova organização sem perder o histórico da carreira, mais o controle da chave `boardPressure`.
- **O que muda nos saves:** Novo bloco opcional `boardState` (`pressure`, `status`, `objectives`, `ultimatum`, `fired`, `jobOffers`, `history`) e `featureFlags` em `ManagerCareerState`, populados automaticamente via migração determinística em `migrateGameplaySave()` para saves antigos.
- **Como será testada:** `src/test/gameplay-board-pressure.test.ts` — verifica que uma campanha ruim sobe a pressão até aviso, ultimato e demissão, gera ofertas de clubes proporcionais à reputação, permite aceitar nova oferta e que desligar `boardPressure` bloqueia a demissão.

---

## Melhoria #2 — Coletiva com escolhas e memória do mundo (`interactivePress`)
- **Problema:** A coletiva (`press-conference-modal.tsx`) é texto fixo somente leitura e no Modo Carreira não existe coletiva interativa, desperdiçando um momento clássico de decisão narrativa.
- **Regra nova:** Cada pergunta oferece 3 a 4 respostas com tons distintos (`humble`, `confident`, `provoke_rival`, `protect_player`, `blame_meta`) cujos efeitos em `morale`, `fanApproval`, `boardPressure`, `rivalryHeat` e `sponsorMood` dependem do `managerStyle` e das personalidades do elenco; cada resposta é salva em `pressMemory` e coletivas futuras citam declarações anteriores (ex.: provocar um rival e perder depois gera cobrança direta do jornalista).
- **O que muda na tela:** Botões clicáveis de resposta com prévia clara de risco/estilo tanto no `press-conference-modal.tsx` (Simulador) quanto na nova **Coletiva Pós-Jogo** do `ManagerDashboard`, exibindo os deltas aplicados na hora e um selo *"Memória da Imprensa"* quando um repórter retoma uma fala antiga.
- **O que muda nos saves:** Novo campo opcional `pressMemory: PressMemoryEntry[]` e `pendingPressConference` em `ManagerCareerState` (e histórico leve em `Championship.pressMemory` no Simulador), inicializados como listas vazias em saves antigos.
- **Como será testada:** `src/test/gameplay-press-choices.test.ts` — verifica que duas respostas diferentes à mesma pergunta produzem estados distintos de moral, torcida e diretoria, que o `managerStyle` altera o resultado e que uma coletiva posterior cita explicitamente a escolha gravada na memória.

---

## Melhoria #3 — Decisões táticas na partida ao vivo da Carreira (`liveTacticalDecisions`)
- **Problema:** O `LiveCareerMatchModal.tsx` resolve cada mapa em um clique com uma fórmula simples e `Math.random()`, sem usar `TacticalCall`, `psychBonusA/B`, substituições nem comissão técnica.
- **Regra nova:** Antes de cada mapa o jogador escolhe uma `TacticalCall` (`neutral`, `early`, `scaling`, `star`, `mental`) e pode fazer substituições entre mapas usando reservas do elenco; durante o mapa surgem momentos de decisão (pausa tática, chamada de objetivo/Barão) com custo real (`mentalFatigue` acumulada na série e variância de risco), e a comissão técnica (`head_coach`, `analyst`, `psychologist`) desbloqueia opções avançadas e amplia a eficácia dentro de limites calibrados (`±0.08` por mapa), tudo com RNG com semente.
- **O que muda na tela:** Reescrita do `LiveCareerMatchModal.tsx` mantendo o tema escuro/vermelho/dourado e mobile: seletor de chamada tática pré-mapa com preview de ganho/custo, painel de substituições entre mapas, barra de desgaste mental, feed de eventos do mapa com parada interativa de decisão e indicadores do bônus da comissão técnica.
- **O que muda nos saves:** Novo registro opcional `lastMatchTacticalSummary` no histórico da partida/timeline e compatibilidade total com `CareerMatch` antigo (sem exigir novos campos obrigatórios nos jogos já salvos).
- **Como será testada:** `src/test/gameplay-live-tactics.test.ts` — valida determinismo por semente, comprova que chamadas táticas deslocam a probabilidade de vitória do mapa dentro dos limites definidos (`maxDelta`), que desgaste mental penaliza chamadas abusivas, que substituições alteram a força ativa e que staff qualificado melhora as opções disponíveis.

---

## Melhoria #4 — Dificuldade e modos de jogo (`difficultyModes`)
- **Problema:** Não existe escolha de dificuldade nem de modo na Carreira, e o caixa inicial estava travado em `$1000000.00M` (`startingCashK = 999999999`), removendo a tensão financeira e a rejogabilidade.
- **Regra nova:** Quatro níveis de dificuldade (`easy`, `normal`, `hard`, `legendary`) com tabelas numéricas reais que alteram caixa inicial (restaurando `LEAGUE_META.baseCashK` fora do sandbox), exigência da diretoria, orçamento dos rivais, agressividade da IA no mercado e margem de erro econômica/tática; três modos (`standard`, `sandbox` sem demissão e com caixa livre, `hardcore` com demissão ativa e selo de tentativa única sem reset).
- **O que muda na tela:** Seletor de **Dificuldade** e **Modo** no `ManagerSetupWizard.tsx` com números explícitos de cada modificador, badge visível no cabeçalho do `ManagerDashboard` e painel de **Chaves de Jogabilidade** (ligar/desligar cada melhoria).
- **O que muda nos saves:** Novos campos opcionais `difficulty` (padrão `"normal"`) e `gameMode` (padrão `"standard"`) em `ManagerCareerState`; saves antigos migram para `normal` + `standard` preservando o caixa existente sem punir carreiras em andamento.
- **Como será testada:** `src/test/gameplay-difficulty.test.ts` — simula métricas reais em `easy`, `normal`, `hard` e `legendary` comprovando que caixa inicial, orçamento dos rivais, limiar de pressão da diretoria e agressividade de mercado mudam numericamente, e que `sandbox` bloqueia demissão enquanto `hardcore` a impõe.

---

## Melhoria #5 — Textos vivos e arcos narrativos multi-split (`livingNarratives`)
- **Problema:** Manchetes da timeline, falas de coletiva e feed social repetem exatamente os mesmos modelos com os mesmos números já na primeira temporada.
- **Regra nova:** Banco estruturado de falas, manchetes e eventos por contexto, humor e personalidade, governado por um seletor determinístico com janela deslizante de não-repetição (`noRepeatWindow`, padrão 18 ocorrências — nenhuma frase/template se repete dentro da janela em 3 splits seguidos), somado a arcos multi-split (`activeStorylines`: rivalidade em ebulição, despedida de veterano, explosão de promessa) que evoluem a cada split.
- **O que muda na tela:** Timeline da Carreira, Feed Social do Simulador e card de **Histórias em Andamento** exibindo arcos ativos com progresso de capítulos e manchetes variadas ligadas ao momento real do clube.
- **O que muda nos saves:** Novos campos opcionais `recentNarrativeIds: string[]` e `activeStorylines: OngoingStoryline[]` em `ManagerCareerState` (e histórico de IDs no Simulador), iniciando vazios na migração de saves antigos.
- **Como será testada:** `src/test/gameplay-living-texts.test.ts` — executa 3 splits completos com semente fixa e comprova zero repetição de IDs de frase dentro da janela configurada, além de verificar a progressão e resolução de arcos multi-split.

---

## Melhoria #6 — Vida do elenco e eventos de vestiário (`squadLifeEvents`)
- **Problema:** Jogadores fora de jogo parecem números estáticos; moral, cultura e promessas feitas na negociação quase não geram dilemas humanos de vestiário.
- **Regra nova:** Gerador causal determinístico cria eventos de vestiário (`conflict`, `mentorship`, `burnout`, `injury`, `homesickness`, `transfer_request`) apenas quando há causa visível (sequência de derrotas, banco prolongado, cultura baixa, excesso de desgaste ou promessa quebrada lida do ponto de integração `promisedRole` / `starterGuarantee` / `transferRequested`), sempre com causa explícita e 2 a 3 reações do manager com trade-offs reais em moral, sinergia, caixa, disponibilidade e diretoria.
- **O que muda na tela:** Card/modal **Vestiário Vivo** no `ManagerDashboard` destacando a causa exata do episódio (ex.: *"Titular prometido ficou no banco"*), o jogador envolvido e botões de decisão com consequências transparentes.
- **O que muda nos saves:** Novo campo opcional `activeSquadEvents: SquadLifeEvent[]` e `resolvedSquadEvents: SquadLifeEvent[]` em `ManagerCareerState`, migrados como arrays vazios em saves antigos.
- **Como será testada:** `src/test/gameplay-squad-life.test.ts` — testa disparo causal para cada tipo de evento (inclusive integração com promessa contratual descumprida), garante ≥2 opções de reação distintas com trade-offs mensuráveis e valida determinismo por semente.

---

## Melhoria #7 — Metas de longo prazo, legado e resumo de temporada (`legacyAndSeasonRecap`)
- **Problema:** Ao concluir um split, o jogador só vê um resumo curto de classificação e pula para o próximo split sem enxergar sua trajetória multi-split, marcos ou qual decisão mais pesou na temporada.
- **Regra nova:** Sistema de metas de carreira de longo prazo (2 a 4 splits), conquistas desbloqueáveis, **Hall da Fama do Manager e dos Jogadores** e um **Resumo de Fim de Temporada** que pontua todas as decisões registradas no split (táticas, coletivas, vestiário, diretoria, mercado) e destaca qual foi a decisão mais decisiva do ano e por quê.
- **O que muda na tela:** Nova aba/seção **Legado & Hall da Fama** no `ManagerDashboard` e modal automático de **Resumo da Temporada** ao encerrar o split, listando momentos marcantes, decisão de maior impacto e progresso das metas de carreira.
- **O que muda nos saves:** Novos campos opcionais `legacyState` (`longTermGoals`, `achievements`, `hallOfFame`, `seasonRecaps`, `decisionLog`) em `ManagerCareerState`, inicializados via migração derivando títulos já conquistados em saves antigos.
- **Como será testada:** `src/test/gameplay-legacy.test.ts` — verifica registro de decisões com impacto, geração do resumo de fim de temporada identificando corretamente a decisão mais pesada, desbloqueio de conquistas e preservação de títulos de saves antigos na migração.

---

## Melhoria #8 — Primeira experiência guiada em menos de 2 minutos (`guidedOnboarding`)
- **Problema:** No armazenamento limpo, a home de LoL só mostra torneios internacionais com `Sem times`, exigindo ~8–10 cliques no assistente sem guia nem explicação do ranking ou das regras escondidas.
- **Regra nova:** Em armazenamento limpo (carregado apenas no `useEffect` de montagem para manter SSR e cliente 100% idênticos), o simulador prepara automaticamente uma liga LoL pronta para jogar (**CBLOL — Split Inaugural**, 8 clubes reais completos com elencos e confrontos sorteados) junto com um cartão de **Guia Rápido** dispensável (3 passos claros + botão *"Jogar 1ª Partida Agora"* + explicação curta de ranking, imports e regras), além de estados vazios/erro úteis com CTA direto nos torneios sem times.
- **O que muda na tela:** Na primeira abertura em `/` (LoL), o jogador já vê o CBLOL pronto para simular em 1–2 cliques, um banner de boas-vindas recolhível explicando o simulador e o Modo Carreira, e nos torneios internacionais vazios um botão claro de *"Preencher Times / Configurar"* em vez de um `Sortear confrontos` silencioso.
- **O que muda nos saves:** Uma flag simples em `localStorage` (`lol-esports-sim:onboarding-v1`) e o seed inicial da liga LoL (`lol-esports-sim:lol-starter-seeded-v1`) só atuam quando não há ligas LoL com times no save — nunca sobrescrevem saves existentes nem `manualRoster`.
- **Como será testada:** `src/test/gameplay-onboarding.test.tsx` — testa o fluxo de primeiro acesso em armazenamento limpo comprovando que a liga inicial é criada apenas após montagem (SSR seguro), que há times e partidas prontas sem quebrar CS2, e um roteiro documentado medindo acesso à 1ª partida em menos de 2 minutos.

---

## Melhoria #9 — Calibração e relatório de equilíbrio (`calibratedBalance`)
- **Problema:** Os modificadores de `winProbability` em `src/lib/lol/momentum.ts` (`+2%` mando, `+1%` região major, `+15%` finais de elite) contradizem a especificação testada em `src/test/contracts-venues.test.ts` (`+3,5%` mando, `+2,5%` região major) e `src/test/elite-events.test.ts` (`+25%` finais de elite), deixando 3 testes de calibração falhando e sem medição estatística de longo prazo.
- **Regra nova:** Adotar os valores especificados e testados no contrato do jogo (`+0,035` mando de casa em torneios internacionais, `+0,025` região major, amplificação `1.25` na vantagem mental/clutch em finais de elite, preservando o `parityScale` para não anular abismos de elenco) e validar o modelo com um simulador Monte Carlo determinístico (RNG com semente) de 2.000 temporadas/séries cobrindo distribuição de campeões, taxa de zebras e vitória do favorito em MD1/MD3/MD5.
- **O que muda na tela:** Nenhuma mudança visual intrusiva; os novos parâmetros ficam refletidos automaticamente nas probabilidades exibidas e no relatório salvo em `docs/relatorio-equilibrio.md`.
- **O que muda nos saves:** Nenhuma mudança de schema em saves.
- **Como será testada:** Execução de `src/test/contracts-venues.test.ts` (testes de calibração), `src/test/elite-events.test.ts` (todos passando) e `src/test/gameplay-balance.test.ts` verificando os invariantes estatísticos do simulador Monte Carlo determinístico, mais relatório completo em `docs/relatorio-equilibrio.md`.
