# Pesquisa Profunda — Negociações de Transferência e Contrato no EA SPORTS FC 26 (Modo Carreira)

> **Fase 1** do redesenho do sistema de negociações do `rift-matchmaker-simulator`.  
> **Escopo:** Modo Carreira de Manager do **EA SPORTS FC 26** (anteriormente FIFA), considerando o lançamento oficial e as atualizações até **Title Update v1.5.4** (ciclo 2025/2026), incluindo o *October Feedback Update*, *Holiday Update*, *TU v1.4.0 / v1.4.2* e *TU v1.5.0*.  
> **Política de rigor:** Nenhuma mecânica foi inventada. Cada item indica explicitamente o grau de confiança (**confirmada**, **comunitária** ou **inferida**) e a fonte consultada; lacunas sem evidência pública estão listadas na seção **Não confirmado**.

---

## 0. Versão Atual e Histórico de Atualizações Relevantes (FC 26)

- **EA SPORTS FC 26 — Career Mode Deep Dive Pitch Notes (Lançamento):** introduziu *Manager Live Challenges*, *Manager Market*, *Unexpected Events* e *Deeper Simulation* (até 5 ligas simuladas com estatísticas históricas para scouting orientado a dados).  
  Fonte: [EA SPORTS FC 26 Pitch Notes — Career Mode Deep Dive (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGFIccA8Uc_8wE4uEDNKcUqZOhoG3FoUb_MqRZoJzjNxsk72erBSvuHIrAlfMtaQdd46ByLWjaDKxkfXEQxh0ygxeKkBwrbrf-SMwemaQislslHKyyit_zBGpN1ci9tPSo3PlpeXnGzc9EWHYDYS210uVCBBZes9oHeqqc704GfXuQKMfkXNoGRj3Xyv7M-)
- **October Feedback Update (EA):** ajustes diretos em bugs de negociação de contratos/transferências na Carreira de Manager após feedback inicial da comunidade.  
  Fonte: [EA SPORTS FC 26 — October Feedback Update (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHi4LrLCcLNUf61Mx3g2ZhM5utavg1uRJgrGZs8OyaqI69NGCoMULpKounkovFvWrjwDiqJiS0sPfZWhlWyUZWUMKSqFQCsby0zOplSq1-GaMTeUaaBYl0NWtefrPTLHDlE6gOnvoCn3w-trua3J-SwYstbjvoiSNN5QmWqgZHejXTCzDnwpDyoy0sVws2ZGQ-)
- **Title Update v1.4.0 / v1.4.2 & Holiday Update:** adicionou a configuração dedicada **Contract Extension** no menu *Transfer & Scouting*, a opção **Dismiss Contract Renewal** no Squad Hub e correções para jogadores com pedido de transferência que ficavam travados para novos contratos.  
  Fontes: [EA Title Update Notes (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQETIeDffoXw5J041eQSZd1DsnY2HtlEBRjMFjpbISUk-jrhVKUR77EqmV8sB0SVLkL1Ut7la2mUAh6JEXa2VKYpviMx8dtwLZhgFKN-RMY9dCF5AAVKr9p_ZbzmPKML9dkF-G3wtEJHRgj7ofitmZA1cYmsBHIsfi65l4GDzaqxzkmgqKeabDO2DONxZZ8POVQ8n-4xHrSsUE2zPp3JB6Va0-o=), [EA Contract Extension Patch Notes (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFZGkmgkp5iu7CT13ITtlkLsCb-Y7pv_vgui61hZG6X9db7Oze8kZz1GibrXo9rF66kjPEw8HS7Zt6lKT_OYAWII3QeoJUc2gojkCHQw4GwNoxR-3BO6dYUraGApXhvWmAm6gxp_FWbJIvAfVY76nshGwdTOlfMkQD0glY7CHhe-l8vdVoyt7WIJiG1vj7NCgXTr4euWE0uq43Q_asHHPSfcE8=), [Athlon Sports — TU v1.4.2](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFeA71Y3RKZiviUyiHjysUpNArhY9ep_Tsptq-jJBkrKW8_4Mx3XP0J_l1_lGNnIMtTpA13Es0-Q7jXraIsXXOF4yJtyW9ZSG_WCteP6_WvunlZNINWYZ-pg1Gvs07mqoaz37jzvNcbnTSQ6RO4Yxk_YnvbVD8wqmcf4oQmajt3otgsyO0=)
- **Title Update v1.5.0 e v1.5.4:** refinou a abertura de contratos expirando no modo *Normal* (~50% dos jogadores no último ano abertos à renovação no início da temporada; jogadores com menos de 1 ano abertos ao assumir novo clube), adicionou *Dynamic Development Plans* alinhados ao papel tático e corrigiu geração de altura na base e reset de sliders.  
  Fontes: [EA TU v1.5.0 Pitch Notes (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHfH1bfaWcZW9IU-SvCQY0R4oQHAvGPbIyKrwcAgB0II_wV_XFZwfJ1pR7qvHZRCqMf__3PzezhPnxW5eWKIW-CduNdzvTEdO_Dhr6JhqOcuwkXtoZqg0H2agLwTnbuVARwFHN9EiRKI_8iGJ3eRkF1ZnBSZDORaHe7sRVrBLle3ESJ5qVri8S74Yd_XBM=), [Operation Sports — TU v1.5.4](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF5sm1e8Aw4PFusloZLzw071KuoF2mvcZ88gvDNaNPgXYpWSpaQHqC5fR01-YBNpedd2lKINeFo-chv9dW1bzKuevBeh-r_OIFKyZpQF1g6gsdBlrpUi4eCEIvllm3LDZZDo8NmOaZKgzNMatognh3DlwTCZ_UOCb4avSopNwjgwoCwyu4AQV-vc1kW8O9cyJHYYGa3XsPPE3NUH3Q=)

---

## 1. Fluxo Geral de Negociação e Deadline Day

1. **Duas mesas sequenciais obrigatórias (clube → jogador):**
   - Para jogadores sob contrato, o manager negocia primeiro a **taxa de transferência / empréstimo / troca** diretamente com o representante do clube vendedor (ou delega ao assistente com teto de valor). Só depois de o clube aceitar o acordo é liberada a **mesa de contrato com o jogador e seu agente**.
   - Jogadores **sem clube (Free Agents)** e jogadores cuja **cláusula de rescisão (Release Clause)** foi paga integralmente **pulam a mesa do clube** e vão direto à mesa de contrato pessoal.
   - Fontes: [GamesRadar — FC 26 Negotiation Guide](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa72-CfdSdHICoLsGIdCi1SFz6_QInz-8E5q1MLMZx_1VOHe2h5GJCgxDRAkGZFIGCH9Kc1_z38tfN_JplKkru_qOrbjwe9jxEFb2rYzKl05umJcD-Gvlb00Gt6TZHGiCA0KJMx_50et4WV3fAHjbv2_rMziaR4c08wMRz), [Reddit r/FIFACareers — Release Clause bypass](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGgxmfHzE2biT-ADeYIJScAo1GP0PkxlbV4kd00O0zhJ7pQ8olsKRsGcHHegdN6J6_rTrudF5sOFBoOI295bQGieKK78tpFQtpc4U4C-TdPgfrNytiYXMMC8-jtcogID_taFvENO8Z1nJtHk0CWw9Q3-pSRmAtmaBVXwfA=).
2. **Rodadas de contraproposta e paciência (Walk-out):**
   - O sistema é baseado em turnos dentro da sala de reunião: proposta inicial → contraproposta da IA → ajustes do usuário. Normalmente a contraparte tolera cerca de **3 rodadas substantivas** de idas e vindas antes de a paciência esgotar.
   - Ofertas consideradas **insultuosas** (muito abaixo da pedida interna ou cortando drasticamente salário/papel) causam queda brusca de paciência ou **encerramento imediato (walk-out)** na primeira rodada.
   - Fontes: [Reddit — Insulting offers & breakdown](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGeEmhKUMBPyvM02NBGc3TUkR1tAjxo5b54kKtxZJfsiD9GQSRjLRnBvvCsUtTAcMOsKQbxQwnDPitrwI0LctYbk-GRdIBZ3JqFRSXlWJRKkEEKyPXGY2WKIW3uWjg8Sl1E6GPtz9utFeYWtHMgIuZCmcHeMI5YVFeoj5syawi7_8TOx3DaxMJFg2GNGUXgXT7xegYJ5XVPLH8=), [FIFA/EA FC Fandom Wiki — Breakdown](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_Ce_4OKEKv5Rn8XLuA94rd_sFIYw_1tzwnXBy9PR3wZaAHJnNzIFs66b3NFei55mgjtyqeitAz5uqxTzVHUG8FDZpWkUglaAoMsLYMeR_y3roI9rfiuX_Wi8rfjgviAJr8A==).
3. **Cooldown após encerramento:**
   - Quando o clube ou agente abandona a mesa por falta de acordo, a conversa é encerrada e impõe bloqueio temporário para reabordar o mesmo alvo (na comunidade há relatos de bloqueio que se estende até a janela seguinte ou período longo, além de trava de ~180 dias em renovações de atletas próprios).
   - Fontes: [Fandom Wiki — Walkout Cooldown](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_Ce_4OKEKv5Rn8XLuA94rd_sFIYw_1tzwnXBy9PR3wZaAHJnNzIFs66b3NFei55mgjtyqeitAz5uqxTzVHUG8FDZpWkUglaAoMsLYMeR_y3roI9rfiuX_Wi8rfjgviAJr8A==), [YouTube — Renewal Cooldown (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGDMPcUmK_BZiN5_tGU_Gk6ge6Ixvea2utmubV7xoYJmsr-Zgrjvi8qJsxl8u006H_IyXhlfqxqqbc0QZqqFIfE4niO02l1dshCLPsVaWN-_w_BsjuX6u7Dftx9MvWFC6g=).
4. **Janelas de Transferência e Deadline Day:**
   - Duas janelas principais por temporada (Verão/Offseason e Inverno/Meio de Temporada). Fora da janela, negociações concluídas ficam agendadas para a abertura da próxima janela (com exceção de Free Agents).
   - No **Deadline Day**, o tempo corre em horas regressivas até a meia-noite; cada ida e volta consome tempo de relógio e qualquer negócio inacabado às 00:00 colapsa automaticamente, forçando ofertas mais próximas do valor pedido para evitar perder o prazo.
   - Fontes: [EA Pitch Notes — Live Transfer Window Scenarios](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGldtJAJAYsIWClRb9sAQELHVNDG8JazybsEg5W9uT_cY1wkyx7QxDCN7ERW9poypfHvOU0n_K_9PN18oXi3OinMxb5lD04wlSnfSudbUeIjV2OVXoVAaBPuDg4OfvCE_0vDmUAnkfBzM1_n9yx0nwxyn3MZUjDtZtR5geB-SnAxUykAKhp-f2X6hyRh8R_UVg=), [Fandom Wiki — Transfer Window & Deadline Day](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQElmE0nsW86HwwZ2b88SKi10vhmwvZ0RP-sRqPA2yvs9b6rwEH-FCG3bxd4yQwBS5e48ZkQQ9PvtbYV-UmQNkMscmpMLyfFSyubeEHDrbtYyN-_ve8GbeOJDLklRkDZODRFpA==).

---

## 2. Proposta ao Clube Vendedor

1. **Cálculo de Valor de Mercado e Valor Pedido (Asking Price):**
   - O **Valor de Mercado** base é função de 4 pilares: **OVR atual**, **Idade** (prêmio forte para ≤23 anos; queda acentuada acima de 30), **Potencial** (jovens com potencial alto custam bem acima do OVR atual) e **Posição** (atacantes/meias ofensivos valem mais que defensores/goleiros no mesmo OVR).
   - O **Valor Pedido** pelo clube vendedor diverge do valor de mercado por: **tempo restante de contrato** (≤12 meses derruba o preço), **importância no elenco** (*Crucial* / *Important* adiciona ágio elevado), **profundidade na posição** (clube sem reposição pede muito mais ou recusa) e **status de lista de transferências** (jogador listado perde poder de barganha).
   - Fontes: [FCRadar — Value & Potential Calculator](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbzdy0PWMp8JDljsG0NHOvsmI7qB7CGG-Ic6ElgswlcGCATZlAJCoC0iOrv1tu_XnPaAUuXkhrlSQKsq29xFLy0hh9YuITZvLMjjV2N_fNkLuSCs7aUvJ2-1ckdgvhjA==), [FIFACM — Valuation Engine](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHiPdhS8SMFS6oWRd4YeMnpMMLBZRwC39Y2dTNf7vrUm0CyI7YGNCaRRQegE0TfMH1BAwRdXbGB5l7nVrkttxGIkxGU9Dfk-ixvxsE6wP7LCHNo6a00LnCgtMqIr7Q=), [Reddit r/FIFACareers — Valuation vs Asking Price (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHm21LRRF2Yd2LqnYws8JJ9nxziSHoEMuGrVKHo8Wr4y-lTLEqOpYiY8zpLdkaxk1z75TVuopIG-Fbl5LX7HFX5-ax5OXNQ1IMv1iTIQvhwCm9t7xOh_YMBdZB1DW27mOLN2w4g3GfPBdU4hpzzJY4Nj8z094Scy2RK40jNsAQDJHW6).
2. **Intransferível, "Não está à venda" e Lista de Transferências:**
   - **Block Transfer Offers / Não está à venda:** bloqueia abordagem quando o clube considera o jogador insubstituível ("too important to sell" / falta de profundidade na posição), quando o jogador acabou de chegar (**regra dos 12 meses / Recently Joined**), quando possui traço **One Club Player**, ou no modo **Strict** contra **clubes rivais**.
   - **Transfer Listed:** sinaliza disponibilidade e reduz o valor exigido pelo clube vendedor.
   - Fontes: [Reddit r/FIFACareers — Strict blocks & Recently Joined (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGSwsPQXoGuhK4Yyy6fodRiPVs1ovGVa8Y7edplkJ8jsYvfyrx0RkyXY1iLiQ3R353U7rAcGzQRDJujZmtxfBydeDqA8N0Y-7L1xQddnPrLMHGf_q1zlGHfrTkuys40s2xyO4ZO3Jmr6UqSEL5IRHn53rR9hpJGab-7kjngeZPTDEdM_nVf8cYg_1VtT3rSDe-0v1Am7atwgtQG-w==), [Reddit — Rival Dealbreaker (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH6-xB_VvfuQ2cUCLMbGYW_mTBYVOtRoISvjcNmLpdUMX7pVlRcfkcuyupdqWY4wTF1oBv5DhoGGS0DQnhpm3_zYq-oKA7ZJ9w5HfTqXZv6nE4dNdFFy8nmsEGtPGaZ96S2iMNFdiTMM0N113tUj9fjSHU9mN0s7J_j-NDa0MqEffWKfX14086phzJEmfo2Nw_VAYgD8hWEapLeGJPy).
3. **Cláusula de Rescisão (Release Clause):**
   - **Pagar a multa OBRIGA o clube vendedor a aceitar** e pula totalmente a mesa de negociação entre clubes, abrindo imediatamente a mesa de contrato com o jogador — o comprador ainda precisa convencer o jogador a assinar.
   - *Exceção conhecida (comunidade):* no modo **Strict**, rivalidades históricas podem travar até o acionamento de multa; quando um rival aciona a multa de um jogador seu, você só pode segurá-lo oferecendo uma renovação imediata antes que ele assine com o comprador.
   - Fontes: [Reddit — Release Clause mechanics](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGgxmfHzE2biT-ADeYIJScAo1GP0PkxlbV4kd00O0zhJ7pQ8olsKRsGcHHegdN6J6_rTrudF5sOFBoOI295bQGieKK78tpFQtpc4U4C-TdPgfrNytiYXMMC8-jtcogID_taFvENO8Z1nJtHk0CWw9Q3-pSRmAtmaBVXwfA=), [FIFPlay — FC 26 Release Clauses](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_dSTYSRvlxWJOqSRfpQFAlgkd7fbvvIk3T_hQHYEMP2a_xNGe0mRumnCSyAKoOVJpvRFEa3_gZDhC_m4MwGV5waJsxFwzuhWIX4VVgeAwt50epgyET814W1Fwk_dAZeQ1PQrNJ_eMkZMRotlLmShBKM4rzAM=).
4. **Modalidades de negócio com o clube:**
   - **Pagamento à vista (lump sum):** **CONFIRMADO.** Todas as taxas de transferência no EA FC são pagas integralmente à vista do orçamento de transferências.
   - **Pagamento parcelado (installments):** **NÃO EXISTE** no FC 25/FC 26.
   - **Cláusula de recompra (buy-back clause):** **NÃO EXISTE** nativamente no FC 25/FC 26.
   - **Troca de jogadores (Swap Deal + dinheiro):** **CONFIRMADO.** Permite oferecer 1 jogador do elenco + dinheiro (ou troca pura); a IA só valoriza a troca se precisar daquela posição e o OVR do atleta ofertado fizer sentido para o elenco dela.
   - **Empréstimo com opção ou obrigação de compra (Loan / Loan-to-Buy):** **CONFIRMADO.** Empréstimo por 1 temporada (ou curto prazo) com taxa futura pré-acordada — *Option to Buy* (facultativa) ou *Obligation to Buy* (execução obrigatória ao fim do empréstimo) + divisão percentual de salário.
   - **Cláusula de revenda (Sell-On Clause):** **CONFIRMADO.** Percentual sobre venda futura; pedir percentuais muito altos irrita o GM comprador e gera walk-out.
   - **Bônus por desempenho entre clubes (add-ons de taxa):** **NÃO CONFIRMADO / AUSENTE** como cláusula de taxa ao clube vendedor (bônus por gols/jogos existem na mesa do **jogador**, não em parcelas futuras ao clube vendedor).
   - Fontes: [Fandom Wiki — Swap Deals](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGOH4qI_gC3i94ziiBBnkn3DAZNcRUlZRE60U4ZfxcEjwJCVtZ9ftD5jNB1rAacppUypa-smgNEW1pOzzBLjUddV1KnESCJkPETrArq2MZliNOHBE0sGTHv8Ol3qieQ8xzdsQ==), [Reddit — No Buy-back / No Installments (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHSNkNOu3x6NCEqpmdUfn41ER22ySuuytQ3lbu1H30tW8TOhEUBhHPj8Agy8FB_l5WGEvn9zxhdC8Xxk0JTv8XUnMenMOptou4fRV2y-47RI3XNkHuK3mZJIYFLrBYBMJroaCvIx1AanyX5lNMgYdfWAIf2GRwsI_euUwxU), [Reddit — Loan-to-Buy](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFB_hUj2WVH1tMpgpVbAiJihHfIilKRw8S55NC1Xn7S8jLS4-qy0Y2skD3MfUXFbvJ-ZokOa1e5PfH2BQ-zzJyPEYF_29JXDfa9nGqlnUdWIOfhFy7NmQOn7s6cqvVwUfA6yx10VBbiqKTJRtLuqSaQk3HbO56NolPB4wLwrQ571qZW-50itUV4MuC9K2-gyuVQ99xyrvCIlvgpLXCl), [Reddit — Sell-on Clause](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFfYTqA1eqmcwfV90P31wv9_l2WH-V00J397zZCMSb91g8s3srRpWb2A9MAUF2UshJlSV5eYsXV7xFcTCWJMQZzZTQ70b71JZIzLj4Z56CxXLdSJ5gFjd3ggxTHzYfLbp2AlYsstLbDHcOgO5EDfy_tAX6GFI2X5s1DXhd0).

---

## 3. Contrato do Jogador (Mesa Pessoal)

A mesa pessoal acontece em etapas sequenciais controladas pelo agente do jogador:

1. **Papel no Elenco (Squad Role) — 5 níveis oficiais:**
   - **Crucial (Estrela):** exige ser titular absoluto em quase todas as partidas importantes; ficar no banco derruba a moral rapidamente e gera pedido de transferência.
   - **Important (Importante / Titular):** titular frequente com alta participação nas competições.
   - **Rotation (Rotação):** alterna entre titularidade e banco sem crise de moral.
   - **Sporadic (Reserva / Esporádico):** entra pontualmente em jogos menores ou emergências.
   - **Prospect (Promessa):** reservado a jovens/academia; expectativa mínima de jogos, ideal para desenvolvimento sem desgaste de moral.
   - *Regra de exigência:* o papel exigido depende do **OVR do jogador comparado aos titulares da mesma posição no clube comprador**. Tentar forçar papel inferior ao exigido gera forte perda de paciência e encerramento das conversas.
   - Fontes: [GamesRadar — Contract Negotiations](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-M2hUDIIAX8pB44_MgNbJvmzaHtDrmF4kYjwtnD0FQcbVdcJ1UgV2mmF_dIJH4hKzOQFfUMndZaHwu-nJ6obbK3CyK_TuCs_n2j0wTVKKwemoGrqA2aOp89fY6GEdGPxmD7OE6uwTK5QG4-ugGzrSps6Be6UtbkhTQshq), [Reddit r/FIFACareers — Squad Roles (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF0-_LE-ztzVLfKq1YrI8kTWvxWdu9Yph4AyP5H-6AAqO1VwgTkqi6J1ffROcWFHZ0gqxQWLf2njqSdLEg93Iak2P0uCyKLxLgSUHOh7qhXK9y3pJT2EnxleNiulWvOB9tzrNQeat2L301Z4De-DxRuh5YjoD41IyKCkX3cuHZ8G0jU1E5TwZ2H-ONHUWnvZnq5TUviKIBq).
2. **Duração do Contrato:**
   - De **1 a 5 anos**. Jovens aceitam 4–5 anos; veteranos (30+) tendem a recusar contratos longos e exigir 1–2 anos.
   - Fonte: [Fandom Wiki — Contract Length](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHQLjt5lcx9oyinpfeKqv6nsDWkJRPRadrJliQm77Q_NQst6KtuuU1IsjN2XConYbWd92sp_VEwZPUEuwsidvAxGgPqn3PY4iSJZceF64SD8NcrzJQ3UMXq-AR0ytAcVG7K4w==).
3. **Cláusula de Rescisão Própria (Release Clause):**
   - O agente pode propor (ou abrir mão de) uma multa rescisória para o novo contrato.
   - O manager pode removê-la (em geral pagando salário ou luvas maiores) ou negociá-la para cima (**2x a 3x o valor de mercado** é a faixa recomendada). Definir uma multa baixa demais gera alerta formal da diretoria no FC 26.
   - Fontes: [EA FC 26 Board Warnings & Clauses (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEyidQ5TloH_1tICJogSghAlg0dDxL1K8r8P-sfO1_J8hDbd7O2cfyJ-TIAXkennZgxsUUOOQSlU606noyxFadnpLGQeNfjF0STzKWbLb0sbk6WT_T6yJjDVBQKxDB0SzG-dfCCHroux9cvE98lMZO303xwia-LJV3WHFFtnfnanMOFLgEYL0Xt6c86R0vuiXE=), [FIFPlay — FC 26 Negotiation Guide](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_dSTYSRvlxWJOqSRfpQFAlgkd7fbvvIk3T_hQHYEMP2a_xNGe0mRumnCSyAKoOVJpvRFEa3_gZDhC_m4MwGV5waJsxFwzuhWIX4VVgeAwt50epgyET814W1Fwk_dAZeQ1PQrNJ_eMkZMRotlLmShBKM4rzAM=).
4. **Salário, Luvas e Bônus de Desempenho:**
   - **Salário semanal (Weekly Wage):** deduzido do orçamento de salários; escala com OVR, papel no elenco e prestígio da liga de origem.
   - **Luvas (Signing Bonus):** valor único pago do **orçamento de transferências** no ato da assinatura; pode compensar salário base um pouco menor.
   - **Bônus por desempenho:** bônus por metas de **jogos (appearances)**, **gols/assistências** ou **jogos sem sofrer gol (clean sheets)**, usados para fechar acordo sem inflar permanentemente a folha.
   - **Comissão separada do agente (Agent Fee):** no EA FC 26 **não existe** uma barra isolada de comissão de agente (o agente negocia luvas e salário em bloco dentro da mesma tela).
   - Fontes: [GamesRadar — Contract Bonuses](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-M2hUDIIAX8pB44_MgNbJvmzaHtDrmF4kYjwtnD0FQcbVdcJ1UgV2mmF_dIJH4hKzOQFfUMndZaHwu-nJ6obbK3CyK_TuCs_n2j0wTVKKwemoGrqA2aOp89fY6GEdGPxmD7OE6uwTK5QG4-ugGzrSps6Be6UtbkhTQshq), [Fandom Wiki — Agent & Signing Bonus](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE4UOSKhoo4LwDIv4js-STBJIL3CAZdf0dMAjkZSpSvNjpsXPhIYbG6EoceQdf9Y4LIleq_EoibfqsQTSeqR5f0oxrhFvvlRT8-whR-q79P3XC2TViU5tWbYyNy8LMK3XEhOg==).

---

## 4. Decisão do Jogador e Bloqueios Duros ("Dealbreakers")

Os fatores que pesam na decisão do jogador incluem: **prestígio da liga e do clube**, **competitividade / competições disputadas**, **papel prometido / tempo de jogo previsto**, **salário + luvas + bônus**, **moral atual** e **configuração de rigidez (Strict vs. Loose)**.

**Bloqueios duros que dinheiro sozinho não vence no FC (especialmente em Strict):**
1. **Diferença extrema de reputação/liga:** estrelas de topo recusam descer para ligas/clubes de reputação muito inferior mesmo com clubes de acordo e oferta alta.
2. **Papel no elenco incompatível:** craques recusam *Rotation*/*Sporadic* mesmo com dinheiro alto; insistir derruba a paciência e encerra a reunião.
3. **One Club Player:** jogadores marcados com lealdade absoluta recusam sair.
4. **Rival histórico (modo Strict):** bloqueio rígido de negociação entre rivais diretos.
5. **Recently Joined (< 12 meses):** impede abordagem a recém-contratados/renovados no primeiro ano.
6. **Personalidades ocultas de negociação:** o EA FC 26 **não documenta** perfis psicológicos explícitos de negociação como no Football Manager (o sistema usa traços como *One Club Player*, OVR, idade, moral e *Unexpected Events* como saudade de casa/homesickness).

Fontes: [Reddit r/FIFACareers — Strict Dealbreakers (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFYzo5yW9qrXzSOHi3KMrk-JkBB6HtCmH-HiUgjudv8IzdP9RhqdxozKbX0uQI9rhT0jpoA2KeuKyUDHA00NJiNMjKRmBr02b0uFuAgwXwCQ2II0IdZ5xxXjcKeF9mxYUSM6PNp6yGGcjg-9osfGc--cnkQOw4_QMtaD4V8dwhIEiNnjoK5xlWsx9v488YR_1LdbQHxHI9rY7YnyJE=), [EA Pitch Notes — Unexpected Events (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFrHiirdBj4YRNzpCgIiPk-QLXzjgJh2zGd1PBdIlU1s63ZhCCkzrGbchLW_HuRynCSJlGGuwuffKqYL4yov3YxqHdplQf17Td5yl5JNsYiLGEXoGpJK6ZGJmyEkXAqZt-BeNiBewPAD1EfT3BlVVi4hKMAYN7gfxB2of-1J5aZzxqmYU8ouOepJa52UYM=).

---

## 5. Orçamento de Transferências vs. Orçamento de Salários

- **Dois bolsos separados com realocação (Slider):** o clube mantém **Transfer Budget** (taxas de compra + luvas + rescisões) separado do **Wage Budget** (salários recorrentes). O slider na aba *Finances* permite remanejar parte do caixa entre os dois bolsos (com conversão automática de folha disponível), mas o manager não pode assinar se o bolso correspondente estiver estourado.
- **Consequências de estourar / desequilibrar a folha:**
  - Bloqueio imediato para concluir contratações ou renovações quando não há margem salarial.
  - **Inflação salarial interna (efeito cascata):** pagar a um recém-chegado muito acima do teto atual faz outros titulares exigirem aumento nas renovações seguintes.
  - **Avisos da diretoria e demissão:** no FC 26, estourar a estrutura salarial, ignorar objetivos financeiros ou aceitar cláusulas baixas gera alertas formais do board e derruba o *Manager Rating* até a demissão.
- **Relação com receitas e vendas:** receitas de bilheteria, premiações, patrocínios e vendas de atletas abastecem o caixa; parte do valor das vendas retorna ao orçamento de transferências conforme a política da diretoria.
- Fontes: [FIFPlay — Transfer & Wage Budget](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGHCmTGWXTgpuS3YBkOSfJD2FfmOWZSoO4X7Rl3yyb0z95gI1N7nSJXB8ND--xXW0Zb5vgWjyzjCHPqif07mlN8KWQouJl1CU_8fRnKr8mDw_Z-GL7HIJri__Rmn6DGqXZzIFIwLskTss2wxz1mlBM=), [EA FC 26 Board Warnings (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEyidQ5TloH_1tICJogSghAlg0dDxL1K8r8P-sfO1_J8hDbd7O2cfyJ-TIAXkennZgxsUUOOQSlU606noyxFadnpLGQeNfjF0STzKWbLb0sbk6WT_T6yJjDVBQKxDB0SzG-dfCCHroux9cvE98lMZO303xwia-LJV3WHFFtnfnanMOFLgEYL0Xt6c86R0vuiXE=), [Reddit — Budget Slider Mechanics (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGaI7DL8Akp5w_OA8Q56Qv3rKQjGNSfkF0gorG7mQqd3vJWxiGVIhYPQNIp2pGkik02Tgdj4HXRJMZknhcBiJOS9XPO-rrU8eYfesN1S3x26BuTSBSIXBt15yEg8PkJk5lK6FZdt8Kd3BD-4IW5yQo733eV8jE12n9LTc7TLmXskyrHgXuG-Zhe5BZ1s-ml_Dn7ke4yT8O3IPLdyQ==).

---

## 6. Comportamento da IA, Propostas Recebidas e Concorrência

- **Contrapropostas da IA:** clubes da IA raramente aceitam a 1ª oferta abaixo da avaliação interna; contra-propõem com taxa maior ou pedem % de revenda / jogador em troca, e encerram a mesa se o usuário insistir muito abaixo do piso.
- **Propostas recebidas pelos jogadores do usuário:** clubes da IA enviam propostas por destaques, jovens com alto potencial ou jogadores listados. O usuário pode **Aceitar**, **Recusar**, **Negociar contraproposta** (subir taxa, pedir % de revenda ou troca) ou **Delegar**.
- **Concorrência / Leilão entre clubes (Bidding Wars):** no FC 26, a comunidade aponta como uma das maiores lacunas que **leilões dinâmicos entre vários clubes da IA quase não acontecem** — ofertas são estáticas e isoladas (um defeito explícito que nosso simulador **vai corrigir**, implementando disputa multi-clube real).
- **Transferências IA-para-IA:** clubes da IA compram e vendem entre si na janela, mas historicamente sofrem com empilhamento de jogadores na mesma posição (ex.: 8 atacantes) e falta de aderência às travas do usuário (*Recently Joined*, por exemplo, não trava a IA).
- Fontes: [YouTube / Comunidade — AI Squad Building & Static Offers (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHS_lEMRJUj1A1eUH2om3zSHt531ctxPMH3TKp8yLZf2TljcI8ywgU9sjSTMT85DsW0UA4Rm700XBJ4Pd6Q-A8lQ3lGiDHYc3iR8uDjC7PV8PtDuGJLc3atAA3oqLkZoPjW), [Reddit r/FIFACareers — Lack of Bidding Wars (relato da comunidade)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF9VZdoaVGO2H5SmOUR19Gu6Y7SJpWZN3rMISn5F-o-qX2CN8W66JWJJ915I99EBjDksmbLzbz8hwLU_50Cngh22XjwvJ-lTR4NHILbNQT3-PdPDylVBdW1VlIS1gvEA7rjJuQXcWNmUfVZgvN3D85pOrqswJlczmYaZDcf633IADDCvGmRF2W8bXiWkqKQEY7tWm-IC8Lfv9YGfio=).

---

## 7. Renovações, Pedidos de Saída, Pré-Contrato e Rescisão

- **Renovação e aumento salarial:** jogadores insatisfeitos com salário abaixo do papel/OVR enviam mensagem pedindo revisão; no FC 26 (após TU v1.4.2 / v1.5.0), a abertura para renovar depende da configuração *Contract Extension* (Normal / Lenient), moral, tempo de jogo e meses restantes (~50% dos contratos expirando abrem conversa no início da temporada no modo Normal).
- **Pedido de transferência (Transfer Request):** descumprir o papel prometido (deixar *Crucial*/*Important* no banco), moral baixa prolongada ou recusar renovação/venda após promessa quebrada faz o atleta pedir saída; se não for resolvido, a diretoria pode intervir.
- **Último ano e Pré-Contrato (Regra Bosman):**
  - Jogador com **≤ 6 meses de contrato restante** E **idade ≥ 23 anos** pode assinar **pré-contrato gratuito** com outro clube para se transferir no fim do vínculo, sem taxa ao clube atual.
  - Jogadores com **menos de 23 anos** NÃO podem receber proposta de pré-contrato no EA FC (precisam virar Free Agents ou ser comprados).
- **Rescisão unilateral (Release Player):** o clube pode dispensar um atleta a qualquer momento pagando multa rescisória proporcional ao restante do contrato (deduzida do caixa de transferências), tornando-o Free Agent imediatamente.
- Fontes: [EA TU v1.5.0 Pitch Notes (ea.com)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHfH1bfaWcZW9IU-SvCQY0R4oQHAvGPbIyKrwcAgB0II_wV_XFZwfJ1pR7qvHZRCqMf__3PzezhPnxW5eWKIW-CduNdzvTEdO_Dhr6JhqOcuwkXtoZqg0H2agLwTnbuVARwFHN9EiRKI_8iGJ3eRkF1ZnBSZDORaHe7sRVrBLle3ESJ5qVri8S74Yd_XBM=), [Reddit r/FIFACareers — Bosman Age 23 & 6 Months](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHMj0_uFa3ztn5vQ6KK6K_UnK8-fY2HxTZp-KWfiuuHqBVHgosHCrjboBnBd1zcDQpRHKeClPv_oVLOo2mffXk_b6m5Hv5pX3AhurDO2--T5s1nJGW3U9o6BzIudIOHK8yC15ozTnfjzYWC3zVZM2b51lf_keOIRsIsLPA34xbaQWTvFTFzDE1_VNfy-sbiW01LpM6_ctbNxkCesh4=), [GamesRadar — Release Player Termination](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa72-CfdSdHICoLsGIdCi1SFz6_QInz-8E5q1MLMZx_1VOHe2h5GJCgxDRAkGZFIGCH9Kc1_z38tfN_JplKkru_qOrbjwe9jxEFb2rYzKl05umJcD-Gvlb00Gt6TZHGiCA0KJMx_50et4WV3fAHjbv2_rMziaR4c08wMRz).

---

## 8. Informação e Olheiros (GTN Scouting & Fog of War)

- **Fog of War (Névoa de Informação):** jogadores não observados têm OVR, atributos exatos, salário e faixa de valor ocultos ou exibidos em intervalos amplos (ex.: `75–81 OVR`).
- **Qualidade do Olheiro (Experience & Judgment):** olheiros com maior *Judgment* entregam leituras mais precisas e rápidas; o relatório completo elimina a névoa e revela faixa de taxa aceitável pelo clube e expectativa salarial, reduzindo drasticamente o risco de enviar uma oferta "insultuosa" no escuro.
- **Faixas oficiais de Potencial (para atletas ≤ 21–22 anos):**
  - Sem tag especial: potencial `< 80`
  - **Showing Great Potential:** `80–85`
  - **Exciting Prospect:** `86–90`
  - **Has Potential to Be Special:** `91+`
  - *(Dinâmico: o Dynamic Potential ajusta esse teto temporada a temporada conforme desempenho e tempo de jogo.)*
- Fontes: [Dot Esports — Potential Tags](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFormMuC7mdti-ntHM3tZ2UgLTwEJ3gk3nfiv-4d8fzGKawbBXTeCBO4VXoD8UvyqckSeeE97uxnrpz3BXH_wTmLOKxDMl-jKBlXgQVL95W-ToD-I_rsUtDWUcDpqICpEW6I0uB0dZ3UoqOTmhbGEk15Ao6rs0vbGX7tEtfo9h7BtDxFicX2JrOfp5Rotm0Prc6NBqZtuFbxg3eCqHDsBEUT_neePR3AQ==), [GamesRadar — FC 26 Scouting & Fog of War](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa72-CfdSdHICoLsGIdCi1SFz6_QInz-8E5q1MLMZx_1VOHe2h5GJCgxDRAkGZFIGCH9Kc1_z38tfN_JplKkru_qOrbjwe9jxEFb2rYzKl05umJcD-Gvlb00Gt6TZHGiCA0KJMx_50et4WV3fAHjbv2_rMziaR4c08wMRz).

---

## 9. Novidades do FC 26 vs. FC 25 e Erros Conhecidos a Evitar

### O que mudou no FC 26
1. **Manager Market:** técnicos da IA são demitidos, contratados ou saem voluntariamente, mudando a filosofia tática e demanda de elenco dos clubes rivais ao longo das temporadas.
2. **Unexpected Events:** eventos narrativos inesperados (lesões súbitas, saudade de casa, rumores de saída, pressão financeira) que exigem decisão imediata.
3. **Deeper Simulation:** até 5 ligas simuladas com estatísticas completas para recrutamento baseado em desempenho real.
4. **Contract Extension Setting & Dismiss Renewal (TU v1.4.2 / v1.5.0):** controle explícito da abertura de atletas para renovar contrato e limpeza de alertas no Squad Hub.
5. **Alertas formais da diretoria:** penalização explícita para multas rescisórias baixas demais e inflação irresponsável de folha.

### Erros e reclamações da comunidade do FC 26 que nosso simulador NÃO deve repetir
1. **Loop bugado de renovação ("Do not want to renew"):** no lançamento do FC 26, jogadores felizes recusavam renovar em massa ou ignoravam contratos recém-assinados e pediam transferência; no nosso motor, toda recusa terá motivo determinístico claro e toda renovação/contrato aplicado atualizará imediatamente o estado e o moral.
2. **IA empilhando jogadores na mesma posição / ignorando regras do usuário:** no FC 26 a IA ignora *Recently Joined* e compra 8 atacantes; no nosso simulador, **a IA passará pelo mesmo motor puro que o usuário**, respeitando limite de imports, folha, necessidades por rota e travas de janela.
3. **Ausência de concorrência/leilão real:** no FC 26 as ofertas são isoladas; implementaremos disputa real de múltiplos clubes pelo mesmo alvo, com o jogador escolhendo o melhor pacote total (não apenas o maior salário).
4. **Exploit de pré-contrato sem disputa e walkout opaco:** pré-contratos terão competição de clubes e critérios de projeto/papel, e todo walkout/recusa informará exatamente os pesos e o que precisaria mudar.
5. **Exploit de "trocar craque de posição para enganar o papel exigido":** no nosso motor, o papel esperado compara o OVR do alvo contra o OVR real dos titulares na posição e a média do elenco (sem depender de gambiarra de escalação).

---

## Tabela Consolidada de Mecânicas (FC 26)

| Mecânica | Como funciona no EA SPORTS FC 26 | Confiança | Fonte |
|---|---|---|---|
| Fluxo em duas mesas (Clube → Jogador) | Primeiro acorda taxa/troca/empréstimo com o clube vendedor; só depois negocia contrato pessoal. Free agents e multas pagas pulam a mesa do clube. | **confirmada** | [GamesRadar](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa72-CfdSdHICoLsGIdCi1SFz6_QInz-8E5q1MLMZx_1VOHe2h5GJCgxDRAkGZFIGCH9Kc1_z38tfN_JplKkru_qOrbjwe9jxEFb2rYzKl05umJcD-Gvlb00Gt6TZHGiCA0KJMx_50et4WV3fAHjbv2_rMziaR4c08wMRz), [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGgxmfHzE2biT-ADeYIJScAo1GP0PkxlbV4kd00O0zhJ7pQ8olsKRsGcHHegdN6J6_rTrudF5sOFBoOI295bQGieKK78tpFQtpc4U4C-TdPgfrNytiYXMMC8-jtcogID_taFvENO8Z1nJtHk0CWw9Q3-pSRmAtmaBVXwfA=) |
| Rodadas de contraproposta e paciência (Walk-out) | Até ~3 rodadas substantivas de contraproposta; ofertas muito baixas ou papel insultuoso derrubam a paciência e geram abandono imediato da mesa. | **comunitária** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGeEmhKUMBPyvM02NBGc3TUkR1tAjxo5b54kKtxZJfsiD9GQSRjLRnBvvCsUtTAcMOsKQbxQwnDPitrwI0LctYbk-GRdIBZ3JqFRSXlWJRKkEEKyPXGY2WKIW3uWjg8Sl1E6GPtz9utFeYWtHMgIuZCmcHeMI5YVFeoj5syawi7_8TOx3DaxMJFg2GNGUXgXT7xegYJ5XVPLH8=), [Fandom Wiki](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_Ce_4OKEKv5Rn8XLuA94rd_sFIYw_1tzwnXBy9PR3wZaAHJnNzIFs66b3NFei55mgjtyqeitAz5uqxTzVHUG8FDZpWkUglaAoMsLYMeR_y3roI9rfiuX_Wi8rfjgviAJr8A==) |
| Cooldown pós-breakdown | Após walk-out, nova abordagem ao mesmo alvo fica bloqueada temporariamente (na janela ou até a próxima); renovações próprias têm trava de ~180 dias. | **comunitária** | [Fandom Wiki](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_Ce_4OKEKv5Rn8XLuA94rd_sFIYw_1tzwnXBy9PR3wZaAHJnNzIFs66b3NFei55mgjtyqeitAz5uqxTzVHUG8FDZpWkUglaAoMsLYMeR_y3roI9rfiuX_Wi8rfjgviAJr8A==) |
| Deadline Day | Contagem regressiva em horas; negociações inacabadas às 00:00 colapsam automaticamente, elevando a urgência por ofertas diretas. | **confirmada** | [EA Pitch Notes](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGldtJAJAYsIWClRb9sAQELHVNDG8JazybsEg5W9uT_cY1wkyx7QxDCN7ERW9poypfHvOU0n_K_9PN18oXi3OinMxb5lD04wlSnfSudbUeIjV2OVXoVAaBPuDg4OfvCE_0vDmUAnkfBzM1_n9yx0nwxyn3MZUjDtZtR5geB-SnAxUykAKhp-f2X6hyRh8R_UVg=) |
| Cláusula de Rescisão (Release Clause) | Pagar a multa obriga o clube vendedor a aceitar e abre negociação direta com o jogador (que ainda pode recusar o contrato). Multas novas costumam girar em 2x–3x o valor de mercado. | **confirmada** | [FIFPlay](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_dSTYSRvlxWJOqSRfpQFAlgkd7fbvvIk3T_hQHYEMP2a_xNGe0mRumnCSyAKoOVJpvRFEa3_gZDhC_m4MwGV5waJsxFwzuhWIX4VVgeAwt50epgyET814W1Fwk_dAZeQ1PQrNJ_eMkZMRotlLmShBKM4rzAM=), [EA Board Warnings](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEyidQ5TloH_1tICJogSghAlg0dDxL1K8r8P-sfO1_J8hDbd7O2cfyJ-TIAXkennZgxsUUOOQSlU606noyxFadnpLGQeNfjF0STzKWbLb0sbk6WT_T6yJjDVBQKxDB0SzG-dfCCHroux9cvE98lMZO303xwia-LJV3WHFFtnfnanMOFLgEYL0Xt6c86R0vuiXE=) |
| Intransferível / Não está à venda / Strict Blocks | Bloqueia venda para atleta "muito importante / sem reposição", *One Club Player*, *Recently Joined* (<12 meses) e rivais históricos (em Strict). | **comunitária** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGSwsPQXoGuhK4Yyy6fodRiPVs1ovGVa8Y7edplkJ8jsYvfyrx0RkyXY1iLiQ3R353U7rAcGzQRDJujZmtxfBydeDqA8N0Y-7L1xQddnPrLMHGf_q1zlGHfrTkuys40s2xyO4ZO3Jmr6UqSEL5IRHn53rR9hpJGab-7kjngeZPTDEdM_nVf8cYg_1VtT3rSDe-0v1Am7atwgtQG-w==) |
| Troca de jogadores (Swap + Cash) | Clube vendedor avalia necessidade real da posição e OVR do jogador ofertado antes de aceitar abater a taxa. | **confirmada** | [Fandom Wiki](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGOH4qI_gC3i94ziiBBnkn3DAZNcRUlZRE60U4ZfxcEjwJCVtZ9ftD5jNB1rAacppUypa-smgNEW1pOzzBLjUddV1KnESCJkPETrArq2MZliNOHBE0sGTHv8Ol3qieQ8xzdsQ==) |
| Empréstimo com Opção / Obrigação de Compra | Empréstimo temporário com divisão de salário e taxa futura facultativa (Option) ou compulsória (Obligation). | **confirmada** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFB_hUj2WVH1tMpgpVbAiJihHfIilKRw8S55NC1Xn7S8jLS4-qy0Y2skD3MfUXFbvJ-ZokOa1e5PfH2BQ-zzJyPEYF_29JXDfa9nGqlnUdWIOfhFy7NmQOn7s6cqvVwUfA6yx10VBbiqKTJRtLuqSaQk3HbO56NolPB4wLwrQ571qZW-50itUV4MuC9K2-gyuVQ99xyrvCIlvgpLXCl) |
| Cláusula de Revenda (Sell-On) | Percentual pago ao vendedor em transferência futura; percentuais excessivos causam walk-out. | **confirmada** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFfYTqA1eqmcwfV90P31wv9_l2WH-V00J397zZCMSb91g8s3srRpWb2A9MAUF2UshJlSV5eYsXV7xFcTCWJMQZzZTQ70b71JZIzLj4Z56CxXLdSJ5gFjd3ggxTHzYfLbp2AlYsstLbDHcOgO5EDfy_tAX6GFI2X5s1DXhd0) |
| Parcelamento e Cláusula de Recompra | **Ausentes** no EA FC 25/26 — transferências são sempre à vista (lump sum) e sem buy-back contratual. | **confirmada** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHSNkNOu3x6NCEqpmdUfn41ER22ySuuytQ3lbu1H30tW8TOhEUBhHPj8Agy8FB_l5WGEvn9zxhdC8Xxk0JTv8XUnMenMOptou4fRV2y-47RI3XNkHuK3mZJIYFLrBYBMJroaCvIx1AanyX5lNMgYdfWAIf2GRwsI_euUwxU) |
| 5 Papéis no Elenco | Crucial, Important, Rotation, Sporadic, Prospect — definem exigência de jogos e impacto na moral. | **confirmada** | [GamesRadar](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-M2hUDIIAX8pB44_MgNbJvmzaHtDrmF4kYjwtnD0FQcbVdcJ1UgV2mmF_dIJH4hKzOQFfUMndZaHwu-nJ6obbK3CyK_TuCs_n2j0wTVKKwemoGrqA2aOp89fY6GEdGPxmD7OE6uwTK5QG4-ugGzrSps6Be6UtbkhTQshq) |
| Salário, Luvas, Bônus e Duração (1–5 anos) | Salário semanal sai do Wage Budget; luvas saem do Transfer Budget; bônus por metas (jogos/gols/clean sheets) reduzem pressão no salário fixo. Sem taxa separada de agente. | **confirmada** | [GamesRadar](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-M2hUDIIAX8pB44_MgNbJvmzaHtDrmF4kYjwtnD0FQcbVdcJ1UgV2mmF_dIJH4hKzOQFfUMndZaHwu-nJ6obbK3CyK_TuCs_n2j0wTVKKwemoGrqA2aOp89fY6GEdGPxmD7OE6uwTK5QG4-ugGzrSps6Be6UtbkhTQshq), [Fandom Wiki](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE4UOSKhoo4LwDIv4js-STBJIL3CAZdf0dMAjkZSpSvNjpsXPhIYbG6EoceQdf9Y4LIleq_EoibfqsQTSeqR5f0oxrhFvvlRT8-whR-q79P3XC2TViU5tWbYyNy8LMK3XEhOg==) |
| Orçamento de Transferências vs. Salários | Dois bolsos distintos com slider de realocação; estourar bloqueia contratações/renovações e inflacionar folha dispara alertas da diretoria. | **confirmada** | [FIFPlay](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGHCmTGWXTgpuS3YBkOSfJD2FfmOWZSoO4X7Rl3yyb0z95gI1N7nSJXB8ND--xXW0Zb5vgWjyzjCHPqif07mlN8KWQouJl1CU_8fRnKr8mDw_Z-GL7HIJri__Rmn6DGqXZzIFIwLskTss2wxz1mlBM=), [EA](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEyidQ5TloH_1tICJogSghAlg0dDxL1K8r8P-sfO1_J8hDbd7O2cfyJ-TIAXkennZgxsUUOOQSlU606noyxFadnpLGQeNfjF0STzKWbLb0sbk6WT_T6yJjDVBQKxDB0SzG-dfCCHroux9cvE98lMZO303xwia-LJV3WHFFtnfnanMOFLgEYL0Xt6c86R0vuiXE=) |
| Pré-contrato (Regra Bosman) | Liberado nos últimos 6 meses de contrato apenas para jogadores com **idade ≥ 23 anos**. | **confirmada** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHMj0_uFa3ztn5vQ6KK6K_UnK8-fY2HxTZp-KWfiuuHqBVHgosHCrjboBnBd1zcDQpRHKeClPv_oVLOo2mffXk_b6m5Hv5pX3AhurDO2--T5s1nJGW3U9o6BzIudIOHK8yC15ozTnfjzYWC3zVZM2b51lf_keOIRsIsLPA34xbaQWTvFTFzDE1_VNfy-sbiW01LpM6_ctbNxkCesh4=), [Fandom Wiki](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHnU6z5ZVDziL9XxwiSmIzMEKS5OUpyvo6amCH__NKLjlFEGnP0lX3VE3Vo2eSYvC0sqgNxJq2tjnY0Gr2CNzWNRiTuMTMQbpQhv37AlsoLL5lRuIp1KS4ZxHuZ5g_vBFOP6w==) |
| GTN Scouting, Fog of War e Tags de Potencial | Atributos e OVR ocultos/em faixas até relatório completo; tags para jovens: 80–85 (*Showing Great Potential*), 86–90 (*Exciting Prospect*), 91+ (*Has Potential to Be Special*). | **confirmada** | [Dot Esports](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFormMuC7mdti-ntHM3tZ2UgLTwEJ3gk3nfiv-4d8fzGKawbBXTeCBO4VXoD8UvyqckSeeE97uxnrpz3BXH_wTmLOKxDMl-jKBlXgQVL95W-ToD-I_rsUtDWUcDpqICpEW6I0uB0dZ3UoqOTmhbGEk15Ao6rs0vbGX7tEtfo9h7BtDxFicX2JrOfp5Rotm0Prc6NBqZtuFbxg3eCqHDsBEUT_neePR3AQ==), [GamesRadar](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa72-CfdSdHICoLsGIdCi1SFz6_QInz-8E5q1MLMZx_1VOHe2h5GJCgxDRAkGZFIGCH9Kc1_z38tfN_JplKkru_qOrbjwe9jxEFb2rYzKl05umJcD-Gvlb00Gt6TZHGiCA0KJMx_50et4WV3fAHjbv2_rMziaR4c08wMRz) |
| Contract Extension Setting (FC 26 TU 1.4.2 / 1.5.0) | Configuração *Normal* / mais aberta controla disposição a renovar; ~50% dos contratos expirando abrem conversa no início da temporada em *Normal*. | **confirmada** | [EA TU 1.5.0](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHfH1bfaWcZW9IU-SvCQY0R4oQHAvGPbIyKrwcAgB0II_wV_XFZwfJ1pR7qvHZRCqMf__3PzezhPnxW5eWKIW-CduNdzvTEdO_Dhr6JhqOcuwkXtoZqg0H2agLwTnbuVARwFHN9EiRKI_8iGJ3eRkF1ZnBSZDORaHe7sRVrBLle3ESJ5qVri8S74Yd_XBM=) |
| Curva exata de retorno decrescente no salário | A EA não publica equação oficial; sabe-se pela comunidade que acima de certo nível de bloqueio (papel/liga/estrito), dinheiro extra não reverte a recusa. | **inferida** | [Reddit r/FIFACareers](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFYzo5yW9qrXzSOHi3KMrk-JkBB6HtCmH-HiUgjudv8IzdP9RhqdxozKbX0uQI9rhT0jpoA2KeuKyUDHA00NJiNMjKRmBr02b0uFuAgwXwCQ2II0IdZ5xxXjcKeF9mxYUSM6PNp6yGGcjg-9osfGc--cnkQOw4_QMtaD4V8dwhIEiNnjoK5xlWsx9v488YR_1LdbQHxHI9rY7YnyJE=) |

---

## Fórmulas e Limiares Numéricos Documentados

- **Faixas de Potencial GTN (idade < 23):** `<80` (sem tag) · `80–85` (*Showing Great Potential*) · `86–90` (*Exciting Prospect*) · `91+` (*Has Potential to Be Special*).
- **Regra de Pré-Contrato (Bosman no FC):** `mesesRestantes <= 6` e `idade >= 23`.
- **Duração de contrato:** `1` a `5` anos (veteranos 30+ tendem a 1–2 anos).
- **Trava de Recém-Contratado (*Recently Joined*):** `12 meses` (1 temporada) no modo *Strict*.
- **Trava de Re-renovação:** `~180 dias` (6 meses) para renegociar vínculo recém-assinado.
- **Cláusula de Rescisão recomendada ao renovar/contratar:** `2.0x` a `3.0x` o valor de mercado.
- **Abertura de renovação no início de temporada (FC 26 TU 1.5.0, modo *Normal*):** `~50%` dos jogadores no último ano de contrato abertos imediatamente.
- **Rodadas típicas antes do walk-out:** até `3` rodadas substantivas de contraproposta (ou encerramento imediato em oferta insultuosa).

---

## Não Confirmado (Lacunas Sem Fonte Oficial Pública)

Os itens abaixo **não possuem especificação oficial publicada pela EA** e ficam registrados como lacunas abertas (na Fase 2 serão parametrizados de forma explícita e documentada para o equilíbrio de LoL):

1. **Equação fechada interna de Valor de Mercado e Salário da EA:** a EA nunca divulgou os coeficientes exatos de OVR × idade × potencial × posição (existem apenas aproximações da comunidade via engenharia reversa em sites como FCRadar/FIFACM).
2. **Limiar percentual exato que dispara "oferta insultuosa" instantânea:** não há número oficial documentado (ex.: `<65%` ou `<70%` da pedida interna); relatos confirmam apenas que oferecer substancialmente abaixo do *asking price* interno encerra a mesa imediatamente.
3. **Fórmula exata de queda de paciência por rodada:** a barra de paciência não é exibida numericamente no FC 26 (é comunicada por linguagem corporal e falas), logo a taxa exata de perda por rodada não é pública.
4. **Percentual exato de retorno das vendas ao orçamento de transferências:** varia dinamicamente por clube/diretoria no FC, sem tabela pública oficial.
5. **Regras internas exatas de negociação IA-para-IA:** a EA não publica o algoritmo que a IA usa para fechar transferências entre clubes não controlados pelo jogador.
6. **Taxa de comissão isolada do agente:** ausente no FC 26 (diferente do Football Manager); será introduzida no simulador de LoL porque foi solicitada explicitamente na especificação da Fase 3, com aviso claro no documento de mapeamento.
