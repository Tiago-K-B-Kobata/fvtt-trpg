# Relatório da noite — ficha Tormenta RPG (Foundry v14)

Tudo **local, nada no git**. Regras conferidas no livro (*Tormenta RPG — Módulo Básico*, Jambô 2013); detalhes com página em `docs/regras-do-livro.md`.

## Como ver
1. `cd trpg-preview && node --watch server.mjs` → abrir `http://localhost:3333`.
2. Capturas prontas: `trpg-preview/screenshots/antes/` (como estava) e `trpg-preview/screenshots/depois/` (agora). Arquivos `*-STRESS-*` = ficha lotada; `*-FIM-*` = final da aba rolado; `*-z125/-z150` = zoom do Windows.
3. Parâmetros úteis do preview: `stress=1` (ficha lotada), `header=compact|full`, `scroll=end`, `theme=light`, `idj=1`.

## Validação feita (sem Foundry)
| Verificação | Resultado |
|---|---|
| Testes das regras (`node --test trpg-preview/test/*.mjs`) | **59 de 59 passam** (incluem a revisão externa e os pedidos: metamagias, crítico configurável, PV negativos, NPC espontâneo) — 21 de regras puras + 26 rodando o código REAL de `Actor5e`/`Item5e` com um Foundry falso |
| Auditoria visual (`trpg-preview/audit.sh`): rolagem, sobreposição, corte, vazamento | **86 telas** (inclui Acervo, Forja, menu de condições, PV negativos e metamagias); 82 sem nenhum problema. Restam só textos longos dentro de campo (“Fonte”, “Monstro (Dragão)”), que rolam/mostram dica |
| Auditoria de botões mortos (`trpg-preview/btnaudit.sh`) | **0 botões sem função** em 19 telas (personagem, NPC, itens). Ela pegou um que eu tinha quebrado (Converter) — corrigido |

## Corrigido (estava quebrado)
- **Preview com abas vazias**: erro de JS no `server.mjs` quebrava o script da página.
- **Talentos, Inventário e Grimório não rolavam**: com muitos itens, o fim da lista ficava inalcançável (CSS legado do dnd5e). Agora rolam. Mesmo problema espremia “Níveis Negativos” (8px).
- **Ataque na ficha ≠ ataque rolado**: a ficha somava tamanho e a rolagem não. Agora os dois usam a mesma regra.
- **Tamanhos Ínfimo, Diminuto e Colossal davam 0** (chaves do dnd5e).
- **CD de magia somava ½ nível** (contava 10 + ½ nível + mod + círculo). Agora 10 + círculo + mod da classe da magia (p. 149).
- **Penalidade de armadura** entrava no total da perícia mas não na rolagem.
- **Clique invertido**: clique simples rolava direto. Agora clique abre a janela; Shift rola direto.
- **Converter moedas** transformava ouro em platina; agora junta T$→TP→TO e para no TO (p. 128).
- Barras de rolagem duplas no editor da História (agora só a aba rola).
- Vão vazio na barra do Grimório (a linha de filtros era medida como se quebrasse em duas: 108px → 76px).
- Cabeçalho das seções de Talentos sobreposto; “CA DEF…” cortado; PV de 3 dígitos do NPC; RE cortado; cabeçalho das fichas de item quebrado; ícone da magia esticado; barra de carga vazando.

## Novo
- **Cabeçalho compacto**: em janela baixa (notebook/zoom) cai de ~250px para ~120px sozinho; botão ▴/▾ força o modo e a ficha lembra.
- **Rótulos Temp / Máx ±** nos campos de PV/PM (antes eram inputs “secos”); barra de PV/PM considera o máximo temporário.
- **Antecedente removido**.
- **Condições** (23 do livro, p. 239) no cabeçalho: ligar/desligar, ícone no token, penalidades automáticas (ataque, CA, resistências, perícias, For/Des…). Também no NPC.
- **Manobras** (Agarrar, Atropelar, Derrubar, Desarmar, Empurrar, Separar + Fintar/Enganação): atributo trocável, tamanho ±4/categoria, bônus geral e próprio. Também no NPC.
- **Condicionais**: lista na aba Combate (nome, valor, alvo, “sempre”); aparecem como caixas na janela de rolagem do teste certo.
- **Rolagens personalizadas** (fim de Perícias): tipo perícia ou fórmula livre com `@for @des @con @int @sab @car @nivel @meionivel @bba`.
- **Recursos com +**; poderes podem gastar um recurso (consumo “Recurso da ficha”); descanso recupera os marcados com ↻.
- **Grimório sem espaços de magia**: classe da magia (atributo e modo), custo em PM com metamagia, cópias preparadas − n +, filtro Todas/Prontas/Não preparadas, busca. **Preparar cobra PM; lançar preparada gasta 1 cópia; espontânea paga PM ao lançar; nível 0 grátis** (p. 145–146). Descanso pergunta “repreparar as mesmas”.
- **Dano de arma automático**: dado + ½ nível + For (corpo a corpo/arremesso) ou + ½ nível (disparo) (p. 223). Se a fórmula já tem `@mod`/½ nível, não soma de novo (e a ficha avisa). Desligável no ajuste do sistema e por arma.
- **Lixeiras pedem confirmação** (Shift+clique apaga direto) — itens, efeitos, notas, condicionais, rolagens, recursos.
- **Acervo de Magias** (botão “Acervo” no Grimório): **838 magias** (Módulo Básico, Manual do Arcano, Manual do Devoto, Mundo dos Deuses…) com busca por nome/descritor/texto, filtros Arcanas/Divinas, círculo, descritor e livro. Clique abre o texto completo; “Adicionar” cria a magia no grimório com círculo, lista, descritor, execução, alcance, duração, resistência e texto. Magias das duas listas têm “+ Arc N” / “+ Div N”. Marca “✓ Na ficha” no que o personagem já tem. Dados: `data/acervo-magias.json`, gerado por `trpg-preview/tools/build-acervo.mjs` a partir de github.com/RoenMidnight/grimorio-trpg (MIT; texto © Jambô — uso na mesa). Capturas `screenshots/depois/acervo-*`.
- **Forja** (botão “Forja” na barra de moedas do Inventário): arma ou armadura/escudo → item base (115 armas, 25 armaduras/escudos), material (efeito e preço mudam com a categoria da armadura; partes de monstro), bônus +0 a +5, aprimoramentos e poderes especiais. Mostra preço com a soma detalhada, estatísticas (ataque/dano/crítico ou CA/RD/penalidade/Des. máx.) e quanto custa fabricar (materiais, CD ou XP, tempo). Regras do livro: p. 88 (⅓ do preço, 1 semana/100 TO, CD 15/20/25) e p. 252 (preço + obra-prima + tabela do bônus; máx. +5 e +10 no total; poder exige +1; obra-prima automática em item mágico). **Histórico por personagem** (planejando / forjado), abrir de novo no formulário, apagar com confirmação, e **Criar na ficha** (vira arma ou armadura no inventário com preço, dano, crítico, CA e penalidade). Dados: `data/forja.json`, gerado por `trpg-preview/tools/build-forja.mjs` das tabelas de trpg.orcnroll.com. Capturas `screenshots/depois/forja-*`.
- **Janela de rolagem**: sem Vantagem/Desvantagem (não existe em Tormenta), um botão “Rolar”.

## ✅ Decidido pelo usuário (2026-11-29)
1. **Raio Ardente** fica como no livro: ataque = BBA + Des (toque à distância); o ½ nível entra **no dano** (p. 148 e 222–223).
2. **Dano de arma automático** fica como no livro: dado + ½ nível + For (p. 223). Não soma de novo se a fórmula já tem `@mod`/½ nível, e pode ser desligado no ajuste do sistema e por arma.
3. **PM do Império de Jade**: 6º–9º círculo custam 15, igual ao 5º (`module/config.js` → `TRPG.idjSpellCost`).
4. **½ nível no dano de magia em multiclasse**: usa o **nível total do personagem** (soma de todas as classes), não só o da classe conjuradora. Um Guerreiro 4 / Mago 2 soma +3, não +1. Já funcionava assim (`actor/entity.js` → `details.halfLevel`).
5. **PM que sobra depois de preparar fica disponível** (não é zerado). Já funcionava assim.
6. **Ícones das condições**: ficam os provisórios do Foundry (trocar em `trpg.js` se quiser).
7. **Fabricar item mágico na Forja**: segue a calculadora do site (trpg.orcnroll.com). O Módulo Básico não tem essa regra; ela é de suplemento. Conferi o código do site linha por linha:
   - Item mágico: materiais = ½ do preço, XP = 1/25 do preço, 1 semana por 1.000 TO. Já estava igual.
   - Item comum: ⅓ do preço, 1 semana por 100 TO, CD 15/20/25 + aprimoramentos. Já estava igual.
   - **Novo: “Níveis de Artífice”**, como no site, no cartão “Fabricar você mesmo”. A ficha lembra o nível de cada personagem (`flags.trpg.forgeArtifice`).
     - Item comum: preço ÷4 (1–4 níveis), ÷6 (5–9), ÷8 (10–15) ou ÷10 (16+); 1 dia por 100 TO; com 20 níveis, 1 dia e sem teste.
     - Item mágico: ½ do preço, sem XP; tempo de 2d6+1 dias (1–5 níveis), 1d10+1 (6–9), 1d8+1 (10–13), 1d6+1 (14–17) ou 1d4+1 dias (18+).
     - Capturas: `screenshots/depois/forja-artifice-*`.
   - Os poderes (ex.: Flamejante +1d6 fogo) entram na descrição do item, não na fórmula de dano.
8. **Travas da Forja** (pedido do usuário; conferidas no código da calculadora e no livro):
   - **Precisa × Maciça** não acumulam: marcar uma desmarca a outra, e as duas juntas dão erro.
   - **Obra-prima × Magistral**: Magistral substitui a obra-prima (custa 900 TO no total e dá +2 no ataque). Marcar uma desmarca a outra.
   - **Katana, wakizashi e armas tecnológicas** já são obra-prima. **Corrigido: a Forja não cobrava os 300 TO dela.** Agora a katana sai por 400 TO e a wakizashi por 350, como no livro (p. 133–134: "seu custo já inclui esta qualidade"). A caixa Obra-prima vem marcada e travada.
   - **Itens com material próprio** (arcos, bestas, armas de fogo, couro cristalino, veste de teia, escudos de ente…) não aceitam material especial: o seletor fica travado.
   - **Materiais que não existem na categoria** não aparecem mais. **Corrigido: antes eles apareciam custando −1 TO** (ex.: madeira de Tollon em armadura).
   - **Selada** só em armadura pesada. A armadura de couro dracônico cristalino não aceita aprimoramentos.
   - **Partes de monstro** só em couro batido, gibão de peles, couraça e cota de talas; **Warg** só em couro batido.
     - O texto usa o nível do item (Kraken: +1/+2/+3 em Constituição).
     - Gárgula soma RD 2 e Verme púrpura soma +1 na CA. **Corrigido: antes não somavam.**
   - Opções bloqueadas aparecem apagadas; passar o mouse mostra o motivo. Capturas: `screenshots/depois/forja-{katana,precisa,arco-material-proprio,couro-warg}-*`.


## 🔎 Revisão geral (2026-11-29, fim do dia)
- **Corrigido: armas exóticas à distância** (pistola, mosquete, besta de repetição, chokonu…) **atacavam com Força**. A regra só olhava simples/marcial à distância. Agora usam Destreza (`item/entity.js`; teste novo com o código real da ficha).
- **Corrigido: arma criada pela Forja ficava como “simples corpo a corpo”**. Agora recebe o tipo certo (simples/marcial/exótica, corpo a corpo ou à distância), o que acerta a proficiência e o atributo do ataque. Armas que podem ser arremessadas (adaga, lança, machadinha…) vêm com “Arremesso” marcado.
- **Textos em inglês traduzidos**:
  - Ficha de arma: “Weapon Details/Type/Status/Properties/Usage”.
  - Janela de usar habilidade/poder, que aparece quando o poder gasta recurso ou usos: tinha título cru “TRPG.AbilityUseConfig” e frases em inglês.
  - Dados de vida, descanso, sintonia, usos limitados, ações lendárias e mais 13 chaves que não existiam e apareceriam como código.
- **Raridade**: o seletor vazio no cabeçalho dos itens agora mostra “Raridade”.
- **Propriedades da arma** em grade alinhada (“Arma de Fogo” quebrava em duas linhas).
- Rodapé da Forja cita a regra de item mágico/Artífice do site.
- Verificado sem achar problema: sintaxe de todos os módulos, JSON, blocos dos templates, caracteres de controle, chaves de tradução usadas (todas existem), 50/50 testes, 80 telas na auditoria visual, 19 telas sem botão morto. Capturas: `screenshots/revisao/`.

## 🧪 Revisão externa final (Codex, Qwen, agy) — 2026-11-29
Três revisores leram o código (só leitura); conferi cada achado antes de mexer. Detalhes, descartes e motivos em `docs/revisao-externa/triagem.md`.
- **Regras que estavam erradas e o livro confirma**:
  - Crítico de arma: agora multiplica todos os bônus, mas não os dados extras (p. 223).
  - Paralisado: Força e Destreza efetivas 0. Lento, caído e outras condições cortam o deslocamento à metade (p. 239).
  - CD: magia = 10 + círculo + mod; habilidade = 10 + ½ nível + mod, e os condicionais de CD somam.
  - Iniciativa do combate = mesmo total da ficha. Fintar = total de Enganação.
- **Bugs que apareceriam na mesa**:
  - A busca do Grimório e dos Talentos não escondia as linhas.
  - Cancelar o ataque gastava munição, e a munição não somava bônus nem dano.
  - Arrastar magia para o Inventário dava erro; arrastar para outra ficha levava as cópias pagas.
  - Cliques rápidos gastavam PM duas vezes.
  - O seletor "Somar Força" perdia a escolha.
  - O painel de condições era cortado.
  - Ficha de item: "Não equipado" sempre, "[object Object]", campos de talento duplicados.
  - Raio e toque não eram configuráveis.
- **Forja**:
  - A penalidade de armadura tinha o sinal invertido.
  - Poderes escondidos continuavam cobrando ao trocar a arma.
  - Adamante agora dá +1 categoria de dano, Distância dobra o alcance e Arremesso dá 3 m.
  - O dano dos poderes (+1d6) entra na fórmula.
  - Poderes de armadura com efeito (Leveza) e com a trava armadura × escudo.
  - Arco composto, funda e armas de arremesso somam Força.
  - Clique duplo não cria dois itens, e reabrir a janela não zera o formulário.
- **Acervo**:
  - A busca procura no texto inteiro.
  - A magia já vem com o tipo de ataque: raio usa BBA + Des, e magia com teste usa resistência.
  - O dano fixo vem do texto.
  - O círculo do filtro segue a lista escolhida.
  - A magia só aparece como "✓ Na ficha" se foi mesmo criada.
- **Verificação**: 57 testes (antes 50), 82 telas na auditoria visual (só os 4 textos longos antigos), nenhum botão sem função, autoteste de cliques da Forja passando. Capturas novas em `screenshots/revisao/`.
- **Para o mestre decidir** (em `triagem.md`):
  - A ficha limitada deve mostrar só uma biografia pública?
  - Magia de NPC deve nascer espontânea?
  - Qual a regra de PV abaixo de 0?

## 🎯 Pedidos do usuário depois da revisão (2026-11-29)
- **Várias metamagias por magia**: lista na ficha da magia (nome + PM de cada uma, botão “+ Metamagia”, lixeira com confirmação). Custo = círculo + soma das metamagias. Magias com a metamagia antiga continuam valendo; viram a primeira linha. O Grimório mostra “Magia Ampliada +2, Magia Maximizada +3 PM”.
- **Crítico configurável**: ajuste do mundo **“Dano crítico”**, padrão **multiplicar tudo** (dados e bônus), como a mesa usa. A outra opção é “Como o livro” (p. 223: os dados extras não multiplicam).
- **Descrição pública**: bloco novo na aba História (personagem) e Notas (NPC). A **ficha limitada** (quem não é dono) mostra **só** esse texto, nunca a biografia nem as anotações. Cabeçalho da ficha limitada refeito no tema, só leitura.
- **NPC sem classe** (ex.: dragão): magia paga PM ao lançar, sem preparar. Se o mestre marcar “Preparada” na própria magia, vale a escolha.
- **PV negativos** (regra da mesa): o dano passa de 0 e a cura sobe a partir do negativo, até o máximo. Morre ao chegar a **−metade dos PV máximos** (30 de PV e 45 de dano → −15 = morto; máximo ímpar arredonda para cima: 25 → −13).
  - A ficha troca a barra de PV por “Morre em −15” ou “Morto”.
  - O chat avisa quando o personagem fica negativo e quando morre.
- Verificação: 59 testes, 86 telas na auditoria visual (só os 4 textos longos antigos), nenhum botão sem função.

## 🔎 2ª revisão externa + CD condicional (2026-11-29)
- Triagem em `revisao-externa/rodada2/triagem.md`.
- **CD condicional**: em Condicionais, “Vale para” ganhou CD de habilidades, de todas as magias, de arcanas/divinas e de cada escola/elemento. Ex.: Elfo +1 em magias arcanas; classe +2 em magias de Fogo. Valem sempre.
- 62 testes; 87 telas (só os 4 textos longos antigos); botões e autoteste da Forja ok.

## 🔎 3ª revisão externa (2026-11-29)
- Triagem em `revisao-externa/rodada3/triagem.md` (corrigidos, descartados e o que ficou para a próxima).
- 63 testes; 87 telas (só os 4 textos longos antigos); botões e autoteste da Forja ok.

## 🔎 4ª e 5ª revisões externas (2026-11-29)
- Triagens em `revisao-externa/rodada4/triagem.md` e `rodada5/triagem.md`. agy sem cota nessas rodadas.
- 64 testes; 87 telas (só os 4 textos longos antigos); botões e autoteste da Forja ok.

## 🎯 Alvos, acerto, resistência e RD/RE (2026-11-29)
- **Ataque com alvos marcados (T):** cartão “acertou/errou/crítico” por alvo, com o total e o d20 rolados; a CA só o mestre vê. Livro Cap. 9: 1 natural erra, 20 natural acerta, crítico = margem de ameaça + acerto (sem confirmação).
- **Teste de Resistência com alvos:** o botão do cartão rola o teste de cada alvo contra a CD e mostra fórmula, d20, total, CD e passou/falhou (1 natural falha, 20 passa).
- **Aplicar dano** (clique direito no dano): vai para os alvos marcados (ou selecionados). Desconta a **RD** só do dano físico (livro: corte/esmagamento/perfuração), uma vez por ataque; a exceção da barra fura (mágica, adamante, prata, tipo de dano). Desconta a **RE** por tipo de energia. Metade para quem passou no teste daquele item. O cartão mostra o cálculo (números de RD/RE só para o mestre).
- Exceção que o sistema não entende (ex.: “5 / Tormenta”): a RD é aplicada e o mestre tem o botão “Devolver a RD”.
- Regras em `module/combat-rules.js` (6 testes); cartão em `templates/chat/target-results.html` (preview `?view=alvos&card=attack|save|damage`).

## ⏳ Condições com duração em rodadas (2026-11-29)
- Menu de condições: campo **Duração (rodadas)**; vazio = até tirar. A etiqueta mostra quantas faltam (“Abalado ②”).
- No combate, sai sozinha no mesmo ponto da iniciativa N rodadas depois e avisa no chat (só o mestre ativo remove). Aplicada fora do combate, começa a contar quando o combate andar.
- Regra em `combat-rules.roundsStatus` (teste). Preview: as barras de PV/PM agora usam a mesma conta da ficha (antes eram 91%/75% fixos só no preview).

## 👥 Resumo do grupo (2026-11-29)
- Botão **“Resumo do grupo”** na aba Atores (só o mestre) ou a macro `game.trpg.openPartySummary()`.
- Personagens dos jogadores + (com combate) os outros combatentes: PV (temporários, “Morre em −15”), PM, CA, Fort/Ref/Von, RD/RE e condições com rodadas que faltam. Clicar no nome abre a ficha. Atualiza sozinho.
- Montagem da linha em `module/party-summary.js` (teste); preview `?view=grupo`. 90 telas na auditoria.

## ♿ Acessibilidade (2026-11-29)
- **Tamanho do texto** (Configurações → “Tamanho de Fonte nas Fichas”, vale só no computador de cada um): 100%, 115%, 130%. Antes só mudava 2 regras; agora cresce tudo junto (zoom no conteúdo) e a janela abre proporcionalmente mais larga.
- **Contraste (WCAG AA)** medido em 17 telas × 2 temas com `?a11y=1` no preview: corrigidos o “/” dos PV/PM no escuro, a barra de carga, o cabeçalho do Inventário e o botão Forja no claro. Resta só o “Criar na ficha” desabilitado (controle desabilitado não conta).
- **Teclado/leitor de tela** (`module/a11y.js`, em todas as janelas do sistema): rolagens, links-botão e retrato entram no Tab e respondem a Enter/Espaço (de até 46 fora do Tab por tela para 0); ícones sem texto ganham nome (lixeira = “Apagar”…); foco visível; respeita “reduzir animações”.
- 92 telas na auditoria visual (inclui 115% e 130%).

## 🗂️ Painéis em acordeão (2026-11-29)
- Abrem/fecham pela barra e a ficha lembra o estado neste computador: **Manobras** (começa fechado; “Bônus geral” foi para dentro), **Condicionais** (fechado; mostra quantos), **Recursos** (aberto), **Rolagens personalizadas** (aberto). “Novo” na barra não fecha o painel e o abre para mostrar o item criado.
- **Inventário**: cada categoria abre/fecha (mostra quantos itens; vazia começa fechada). **Talentos** e **Conhecimentos/Ofícios** passaram a lembrar o estado. Botão **“Abrir/recolher tudo”** no Inventário, Talentos e Perícias.

## ⚡ Otimização (2026-11-29) — medido antes de mexer
| O que | Antes | Depois |
|---|---|---|
| Preparar personagem pesado (76 itens, 30 condicionais) | 0,04 ms | — (já leve) |
| Estilo+layout da ficha (qualquer aba) | 3–4 ms | — (já leve) |
| Estilo+layout do Acervo (838 magias; repete a cada letra da busca) | **28,8 ms** | **6,7–7,1 ms** |
- Acervo: `content-visibility` nas linhas (fora da tela não são desenhadas). Ferramentas: `tools/bench-actor.mjs`, `tools/perf.mjs` (Chrome em tempo real; `?perf=1`, `?nocv=1` no preview).
- Rótulo de dano de cada item (refeito a cada atualização do personagem): cache por fórmula já resolvida (`dice.js simplifyRollFormula`). Ganho só mensurável no Foundry.
- Condição com duração: uma gravação em vez de duas (um redesenho a menos).
- Medido e deixado como está: ficha (~2,5 mil elementos, normal), CSS (170 KB carregado uma vez), JSON da Forja/Acervo (só ao abrir a janela).

## 🔎 6ª revisão externa (2026-11-29)
- Codex + Qwen nas partes novas (alvos, RD/RE, durações, resumo, acessibilidade, acordeões, otimização): 18 correções, 8 descartes; 7ª rodada (Codex conferindo): mais 8 correções — ver `revisao-externa/rodada6/triagem.md`. 75 testes, 92 telas.

## 🔁 Review do PR #2 (2026-11-29)
- `data/` nos dois workflows (`main.yml` e `preview.yml`); CA e conta de RD/RE só em mensagem sussurrada ao mestre; botão da RD aplica o dano que faltou (antes curava, erro); dano uma vez por ator. Teste novo `test/target-results.test.mjs`.

## Para o mestre testar no Foundry (eu não consegui)
1. Abrir uma ficha de personagem e uma de NPC antigas: conferir se abrem sem erro no console (F12).
2. Ligar “Abalado” pelo cabeçalho → ícone no token; resistências e perícias caem 2.
3. Rolar uma perícia (clique → janela com condicionais; Shift → direto).
4. Grimório: classe Mago marcada como “Prepara magias”; + numa magia de 1º cobra 1 PM; lançar gasta a cópia; Descansar → “repreparar”.
5. Arma corpo a corpo de nível 5 com For +3: dano deve mostrar +2 (½ nível) +3 (For).
6. Apagar um item → confirmação; Shift+lixeira → apaga direto.
7. Ajuste do sistema “Dano de arma automático” aparece nas configurações.
8. Grimório → **Acervo** → buscar “bola de fogo” → Adicionar: a magia aparece no 3º círculo com o texto completo.
9. Inventário → **Forja** → Espada Longa, +1, Flamejante: preço 8.315 TO; “Criar na ficha” cria a arma; o histórico guarda.
10. Na Forja, escolher “Níveis de Artífice: 10 a 13”: custo em XP vira “Nenhum” e tempo “1d8+1 dias”. Fechar e abrir a Forja de novo: o nível continua escolhido.
11. Na Forja, Katana: preço 400 TO; marcar Precisa e depois Maciça → só Maciça fica marcada.
12. Forjar um Arco Longo e “Criar na ficha”: o ataque usa Destreza (e não Força); uma pistola também.
13. Usar um poder que gasta recurso: a janela aparece em português, com o título “<poder>: Como usar”.
14. Arco com flechas: fechar a janela de ataque sem rolar NÃO gasta flecha; crítico de espada 1d8+5 rola 2d8+10.
15. Paralisado: For e Des ficam −5; Lento: deslocamento mostra “4.5 m (½)”.
16. Grimório: digitar na busca esconde as outras magias.
17. Acervo → Raio Ardente → Adicionar: a magia já vem como raio (ataque BBA + Des) com dano 4d6.
18. Ficha da magia → “+ Metamagia” duas vezes (+2 e +3): custo sobe 5 PM; apagar uma pede confirmação.
19. Configurações do sistema → “Dano crítico” = Multiplicar tudo: crítico de 1d8+5+1d6 ×2 rola 2d8+10+2d6.
20. Abrir a ficha de outro jogador com permissão Limitada: só aparece a descrição pública.
21. Personagem com 30 PV leva 45 de dano: fica −15 e aparece “Morto”; com 40 de dano fica −10, “Morre em −15”, e a cura sobe a partir de −10.
22. Dragão sem classe com uma magia: lançar gasta PM direto, sem preparar.
23. Condicional “+2 / CD: magias de Fogo”: a CD de Bola de Fogo sobe 2, a de outras magias não.
24. Preparar uma magia, depois acrescentar metamagia +3: lançar a cópia cobra só os 3 PM de diferença.
25. Arrastar uma magia para o Inventário (pergaminho): a CD é a de magia (10 + círculo + atributo).
26. Personagem → Idiomas (ou Proficiências): marcar e salvar mantém as escolhas.
27. Adicionar uma classe que dá habilidades: a janela de escolha mostra nome e ícone de cada uma.
28. Clicar em perícia/ataque/dano sem Shift: a janela de rolagem aparece com as cores do tema (claro e escuro).
29. Lançar uma magia com teste de resistência: o botão “Teste de Resistência” do cartão no chat funciona.
30. Arco com 1 flecha: dois ataques rápidos → só um sai; fechar a janela de ataque devolve a flecha.
31. Marcar 2 alvos (T) e atacar: aparece o cartão acertou/errou; como jogador, a CA não aparece.
32. Bola de Fogo com 2 alvos marcados → botão Teste de Resistência: cartão passou/falhou com o d20 e a CD.
42. Magia com cópia paga quando era Preparada que virou Espontânea: aparece “1 paga”; lançar gasta a cópia sem cobrar PM; depois do descanso a sobra some e lançar volta a cobrar PM.
41. Forja: Espada Longa com Flamejante e bônus “Nenhum” → aceita; preço 2.315 TO (obra-prima incluída), ataque +1, dano normal + 1d6 de fogo. Com Magistral, ataque +2 e sem cobrar obra-prima.
40. Bardo (classe Espontâneo) ou Feiticeiro: magias novas e do Acervo já vêm Espontâneas, sem mexer na magia; Mago do compêndio vem Preparada. Com duas classes conjuradoras, cada magia escolhe.
39. Rolagem privada/cega com alvo marcado: o cartão de alvos também fica privado; jogador não vê a CA. Magia com “anula”: alvo que passou leva 0. Exceção de RD: o cartão do mestre (sussurrado) tem “Aplicar os N de RD”, que tira os PV que a RD absorveu; recarregar mantém o botão desabilitado. Jogador não recebe CA nem conta de RD/RE. Dois tokens da mesma ficha levam o dano uma vez.
38. Personagem com muitos itens: editar PV várias vezes seguidas — a ficha não deve engasgar; Acervo: digitar na busca deve ser imediato.
37. Aba Combate: fechar Condicionais, clicar em “Novo” → o painel abre com a linha nova; fechar e reabrir a ficha mantém o estado.
36. Configurações → Tamanho de Fonte “Muito grande (130%)”: abrir a ficha — tudo maior e a janela mais larga. Navegar só com Tab e Enter (rolar um teste de atributo).
35. Mestre: aba Atores → “Resumo do grupo”: aparecem os personagens dos jogadores; tirar PV de um muda a janela sozinha; com combate, os NPCs aparecem embaixo.
34. Combate: Abalado com 2 rodadas no turno do goblin → some 2 rodadas depois, no turno dele, com aviso no chat.
33. Espada flamejante num alvo com RD 5 e RE “Fogo 10” → Aplicar dano: corte −5 e fogo −10, cartão com o cálculo. Quem passou no teste da Bola de Fogo leva metade.

## Pendências (próximos passos)
- ~~Otimização~~ feita (ver seção ⚡).  Nota original: medir antes de mexer — tempo de abrir/redesenhar a ficha, quantas vezes ela redesenha por clique, tamanho do CSS (tormenta-theme 113 KB + trpg 53 KB), escuta de eventos, Acervo (1,2 MB, carrega só ao abrir) e Forja (126 KB, idem).
- Ícones definitivos das condições, quando quiser trocar.

## Arquivos principais
Novos: `module/rules.js` (regras puras), `module/header-mode.js`, `module/confirm-delete.js`, `templates/actors/parts/actor-{conditions,maneuvers,conditionals,custom-rolls}.html`, `trpg-preview/{audit.js,audit.sh,btn-audit.js,btnaudit.sh,shoot.sh,dbg.sh,debug-chain.js}`, `trpg-preview/test/*.mjs`, `trpg-preview/docs/{plano,regras-do-livro,relatorio}.md`.
Alterados: `module/actor/entity.js`, `module/actor/sheets/{base,character}.js`, `module/item/{entity,sheet}.js`, `module/dice.js`, `module/dice/d20-roll.js`, `module/apps/long-rest.js`, `module/active-effect.js`, `module/config.js`, `module/settings.js`, `module/templates.js`, `trpg.js`, `css/tormenta-theme.css`, `lang/en.json`, templates de ficha e itens, `trpg-preview/server.mjs`.
