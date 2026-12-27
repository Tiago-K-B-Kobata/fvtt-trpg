# Tormenta RPG e Império de Jade para Foundry VTT 14

Esta é a versão de teste do sistema de jogo para **Foundry VTT 14**. Jogadores podem montar personagens com os compêndios, preparar magias e criar equipamentos na Forja. Durante o combate, o sistema compara ataques com a defesa de cada alvo e calcula o dano após as resistências. O mestre acompanha o grupo inteiro em uma única janela.

## Instalação

1. No Foundry VTT 14, abra **Sistemas de Jogo** e escolha **Instalar Sistema**.
2. Cole o endereço abaixo no campo de URL do manifesto e clique em **Instalar**.

   ```text
   https://raw.githubusercontent.com/Tiago-K-B-Kobata/fvtt-trpg/foundry-v14-preview-assets/system.json
   ```

3. Crie um mundo com o sistema **Tormenta RPG e Império de Jade**.

Para jogar **Império de Jade**, ative o **Modo IDJ** nas configurações do sistema. Essa opção acrescenta o atributo **Honra** às fichas do mundo.

## Personagens e equipamentos

- **Criação e evolução.** Em uma ficha de jogador vazia, clique em **Criar passo a passo**. O assistente guia a escolha de raça, atributos, classe, talentos e compras iniciais. Ao subir de nível, use o mesmo assistente para registrar as novas escolhas.
- **Compêndios.** Arraste classes, habilidades de classe e talentos dos compêndios do seu jogo para a ficha. Império de Jade também inclui um compêndio de mercadorias.
- **Perícias e resistências.** Faça testes pela ficha. Com a opção **Customizar Perícias e Resistências**, você pode trocar o atributo de uma perícia e ajustar os bônus de Fortitude, Reflexos e Vontade.
- **Forja.** Abra a **Forja** no **Inventário** e escolha uma arma, armadura ou escudo. Combine materiais, aprimoramentos e poderes especiais para conferir os atributos, o preço e o custo de fabricação antes de criar o item na ficha.

## Magias

No **Grimório**, abra o **Acervo** para pesquisar entre mais de 800 magias. Filtre por círculo, lista arcana ou divina, descritor ou livro e adicione a magia escolhida à ficha.

O gasto de pontos de magia (PM) depende da forma de conjuração.

- **Preparada.** Cada cópia custa PM ao ser preparada. Lançar a magia consome uma cópia.
- **Espontânea.** O personagem gasta os PM ao lançar a magia.

## Combate

- **Ataques e dano.** Marque os alvos antes de atacar. O chat mostra quais alvos o ataque acertou. Ao aplicar o dano pelo chat, o sistema considera a redução de dano e a resistência ao tipo de energia.
- **Manobras e condições.** Role manobras pela ficha e marque condições para aplicar seus modificadores. Por exemplo, a condição **Caído** reduz a defesa contra ataques corpo a corpo e aumenta a defesa contra ataques à distância.

## Ferramentas do mestre

Na aba **Atores**, o mestre pode preparar encontros e acompanhar o grupo durante a sessão.

| Ferramenta | O que você pode fazer |
| --- | --- |
| Resumo do grupo | Acompanhar pontos de vida, PM, defesas e condições do grupo e dos demais combatentes. |
| Bestiário | Consultar fichas de criaturas e colocá-las no mapa. |
| Perigos | Resolver armadilhas, venenos, doenças e quedas. |
| Tesouro | Sortear e dividir recompensas ou guardá-las no baú do grupo. |
| Jornada | Planejar viagens, definir o clima e gerar eventos pelo caminho. |

Na aba **Itens**, use a **Oficina do mestre** para criar raças, classes, talentos, itens e criaturas da sua campanha.

## Licença e créditos

O código é distribuído sob a [GNU GPL v3](LICENSE.txt). O repositório também inclui a [Open Game License v1.0a](OGL.txt).

- Este projeto deriva do [sistema de Tormenta RPG de Matheus Clemente](https://github.com/mclemente/fvtt-trpg), baseado no [DnD5e](https://gitlab.com/foundrynet/dnd5e).
- A personalização de perícias usa código do módulo [Skill Customization for D&D5E](https://github.com/schultzcole/FVTT-Skill-Customization-5e).
- A classe Gueixa foi criada pelo [Blog Mais de Mil Dados](http://maisdemildados.blogspot.com/2020/05/nova-classe-imperio-de-jade-gueixa-com.html).
- O Acervo usa dados do [Grimório TRPG](https://github.com/RoenMidnight/grimorio-trpg) (MIT). Textos das magias © Jambô Editora.
- A Forja usa tabelas das calculadoras de [armas](https://trpg.orcnroll.com/forjadearmas) e [armaduras](https://trpg.orcnroll.com/forjadearmaduras) do Orc & Roll.
