# DESIGN.md — Identidade visual do site do Recomeçar

Este arquivo é a fonte da verdade visual. A direção de arte é do **Tuti**; nada aqui é sugestão da IA. Em conflito ou lacuna: **perguntar ao Pedro, nunca improvisar.** Quando uma regra deste arquivo conflitar com um print de referência, **a regra vence** (as regras são posteriores aos esboços).

## A direção (a tese da identidade)

Identidade **mariana e luminosa**: o **azul profundo do manto** como chão de tudo, **nuvens brancas** como pontuação posicionada sobre ele, o **branco** como cor de luz — texto, ação, logo. O dourado que aparece nas artes (halo da Nossa Senhora) é **conteúdo da arte, não cor de UI**. Elegante, leve, fiel à paleta — e **nada com cara de mockup feito por IA**. Na dúvida entre duas soluções, vence a mais sóbria; se a dúvida continuar, perguntar.

O conteúdo é o protagonista: as **fotos** dos retiros. A interface é moldura — nunca compete com foto.

A ousadia da identidade mora em lugares definidos: o **hero mariano da home** (fundo azul sólido, nuvens posicionadas, Nossa Senhora central com halo, logo script sobreposto), o **logo script**, os **cards de padroeiro** das edições. Todo o resto (grade, biblioteca, admin, navegação) é quieto e disciplinado. Antes de finalizar qualquer tela, remova um acessório: se um elemento decorativo não serve ao conteúdo, corte.

## Cores — tokens e regras contextuais

Tudo em variáveis CSS desde o primeiro componente. Nenhuma cor de interface fora dos tokens — nem "cor que combina", nem default de biblioteca. Fotos e capas de livros são conteúdo, não contam.

```css
:root {
  /* base */
  --azul:   #002860;  /* exclusivamente fundo — nunca texto ou ação */
  --branco: #FFFFFF;
  --preto:  #000000;

  /* semânticos */
  --pagina-fundo:       var(--azul);
  --balao-fundo:        var(--branco);  /* balão: texto sobre nuvem/área clara */
  --texto-sobre-azul:   var(--branco);
  --texto-sobre-balao:  var(--preto);
  --acao-sobre-azul:    var(--branco);  /* botões e links em contexto azul */
  --acao-sobre-balao:   var(--preto);
}
```

Tokens da superfície geral, decididos em 18/12/2026, e o do fantasma da grade, de 21/12/2026. Estão no `app/app.css` desde a fatia 1 da skin. As primeiras superfícies brancas do site são o chip ligado e o botão cheio.

```css
:root {
  --superficie-fundo:        var(--branco);  /* chip ligado, botão cheio, cartões e painéis que não são balão */
  --texto-sobre-superficie:  var(--preto);
  --acao-sobre-superficie:   var(--preto);
  --foto-espera:             var(--branco);  /* fantasma da foto que ainda não chegou: de 8% a 17% de opacidade */
}
```

**Regras de emprego (do Tuti — fechadas; paleta atualizada em 28/08/2026):**

- **Azul é exclusivamente cor de fundo** — nunca texto, botão ou link.
- Fundo azul ⇒ texto, botões e links em **branco**. O branco assume todos os usos que eram do creme; caiu a antiga restrição "branco só em logo e títulos".
- Fundo branco (**balão** ou **superfície**) ⇒ texto, botões e links em **preto**.
- **Balão × scrim — divisão explícita:** texto sobre **nuvem ou área clara de imagem** entra em **balão branco com texto preto**; texto sobre **foto de retiro** (hero da capa) usa **scrim** — a foto é protagonista e um balão a taparia. A foto aberta não tem texto em cima da foto. Exceção, só na miniatura da grade: a marca de vídeo é um **selo azul** (`--azul`) com texto branco. Com degradê, a duração ficava com 3,4:1 de contraste sobre foto clara; o selo tem 14:1 em qualquer foto.
- **Elemento branco nunca sobre nuvem, a não ser dentro de balão** (substitui a antiga "nunca branco encostado no creme").
- **Superfície geral: branco com texto preto, como o balão** (decisão do Tuti em 18/12/2026, entre três amostras em PDF: branco, azul com contorno branco ou outra cor). Vale para cartões, painéis do admin e toda superfície que não é balão. Não vale para o card de edição, que tem cor própria. Os tokens estão no segundo bloco, acima.
- Descartes (não usar, não reintroduzir): `#FFFFEA` (preterido já na escolha original) e `#F8E2C5` (**creme — descartado em 28/08/2026** junto com o conceito de céu-textura; o branco assumiu todos os seus papéis).
- **Preto = `#000000`** e **balão = branco `#FFFFFF`**. O Tuti escolheu o branco em 18/12/2026, entre duas amostras em PDF com texto preto em Baloo 2: o branco e o cinza-claro `#E5E9E8`, que é a cor do balão na referência 04. Pendência: o carimbo dele no balão branco com texto preto numa tela real. Sendo o cartão institucional um bloco de texto longo, ele pode querer revisar o valor ao ver a tela.
- Precisou de uma cor que não existe aqui? **Parar e perguntar** — o Tuti pensa numa terceira cor se for o caso.
- Contraste (WCAG 2.x, calculado em 28/08/2026): **branco sobre azul 14,26:1 (AAA)**; **preto sobre branco 21:1 (AAA)**. Qualquer cor de tema de edição futura passa por checagem de contraste antes de entrar (mínimo AA 4,5:1 para texto).

**Scrim (única exceção à proibição de gradiente):** texto sobre **foto de retiro** exige um degradê/escurecimento de legibilidade por trás (ex.: transparente → azul), menos a duração do vídeo na miniatura, que vai num selo azul (ver "Marca de vídeo", em "Componentes canônicos"). É regra funcional, não decoração. Para nuvem e área clara de imagem a solução é o **balão**, não o scrim.

## Tipografia

- **Baloo 2** (Google Fonts) é a fonte única do site, admin incluído, de vez (decisão do Pedro em 18/12/2026): títulos em 700 ou 800, corpo em 500. Sem versalete, sem all-caps (proibido abaixo). Está carregada desde a fatia 1 da skin, de um arquivo variável só, com os pesos de 400 a 800 (33 KB): `app/fontes/baloo-2-latin-variavel.woff2`, com a licença ao lado. O próprio site serve o arquivo, pré-carregado e com `font-display: swap`, sem pacote npm e sem pedido a terceiro.
- **Sinais que a Baloo 2 não tem:** `←`, `→`, `✕`, `▶` e `✓`. Em tela pública, no lugar deles entra ícone. No admin, as setas em texto continuam, na fonte do sistema.
- **More Sugar: descartada** pelo Pedro em 18/12/2026, pelo custo da licença de uso em site. É a fonte dos esboços; na implementação, todo texto sai em Baloo 2 (regra vence referência). Não repropor.
- Hierarquia entre texto principal e secundário: por **tamanho e peso**, nunca por cinza (proibição abaixo).

## Modelo de página — apresentação vs. conteúdo (fechado)

| Tipo | Fundo | Exemplos |
|---|---|---|
| **Apresentação** | `--azul` sólido + peças de produção posicionadas (nuvens, Nossa Senhora, logo — `design/assets/`) | Home |
| **Conteúdo** | `--azul` neutro | Grade da galeria, índice de retiros, biblioteca, admin |

Não existe mais fundo de imagem de céu em tela inteira — o conceito de céu-textura foi **descartado em 28/08/2026** (referências 02/03 removidas). A página do retiro (`/retiros/:edicao`) é **híbrida**: hero de apresentação no topo (**foto de retiro** com scrim — título, datas, padroeiro — compacto: as fotos aparecem no primeiro scroll) → transição via scrim → grade sobre azul. A cor de fundo existe por baixo de toda imagem (aparece no carregamento e no scroll além dela).

## Tema por edição

- Toda a superfície visual referencia tokens desde o dia 1 — é isso que torna o tema por edição barato no futuro.
- Superfície tematizável **pequena**: cor do card/capa da edição (e futuramente acento e degradê de capa). Texto e fundos-base ficam sob controle do site.
- **Na v1**, o tema por edição se manifesta apenas como **cor própria de cada card** no índice (como no esboço: marrom do 9°, vinho do 8° Recomeçar, amarelo do 7° Renascer...). Página inteira tematizada = extra pós-v1, decidido pelo time.
- Cores por edição vêm do banco (campo `tema` de `retiros`), nunca hardcoded.

## Componentes canônicos (dos esboços do Tuti)

- **Navegação**: pills de **contorno fino branco, fundo transparente, rótulo branco sublinhado**, cantos bem arredondados — rótulos **Retiros · Biblioteca · RecomeMusic**. No celular: **linha única** (confirmado pela referência 06). Posicionados **fora das nuvens** (regra do branco sobre nuvem). Fato verificado em 28/08/2026 por amostragem de pixel nas referências 01 e 06: o interior dos pills é `#002860` (o fundo passando por dentro) — não existe versão preenchida. **Em revisão desde 18/12/2026:** o Pedro vai decidir um header novo e conferir com o Tuti. O que está descrito aqui vem das referências 01 e 06 e vale até essa decisão; não implemente header nem menu sem ela. Os três rótulos e o path `/retiros` continuam sendo contrato do `CLAUDE.md`.
- **Card de edição**: vertical, cantos generosos, cor própria da edição, arte do padroeiro, nome "N° Série" — **com cedilha** ("9° Recomeçar"; o "Recomecar" dos esboços foi pressa, confirmado).
- **Cartão de texto** (institucional da home): **balão branco com texto preto**, cor escolhida pelo Tuti em 18/12/2026 numa amostra em PDF. Falta o carimbo dele numa tela real. O texto institucional da referência 04 é **conteúdo real aprovado**: usar verbatim.
- **Link**: branco sobre o azul, com sublinhado de 1px, afastado 4px do texto. O link de voltar é o ícone ArrowLeft e o nome do destino sublinhado. Com o mouse por cima, só onde há mouse, o sublinhado passa a 2px, sem troca de cor e sem transição.
- **Botão**: 48px de altura, cantos totalmente redondos, contorno branco de 1px, fundo transparente, texto de 16px em 700. O **botão cheio** (fundo branco, texto preto) é só da ação principal, no máximo um por tela. Com o mouse por cima, o contorno passa a 2px, sem mudar o tamanho.
- **Chip de filtro**: 36px de altura, com 44px de área de toque, contorno branco de 1px, texto de 15px em 600. Ligado: fundo branco, texto preto e o ícone X. Dias, turnos e momentos têm uma linha cada; sem dia ligado, o "Geral" entra no fim da linha dos dias. Álbuns, Preparação e Música são três botões numa linha só, com um aberto por vez e os chips dele embaixo. No celular cada linha rola de lado, sem barra; a partir de 768px ela quebra.
- **Grade de fotos**: fileiras de altura igual, só com CSS, com 4px entre as fotos. Cada fileira cheia encosta nas duas bordas, e a última não estica. Com até 3 fotos é sempre uma fileira só, e cada foto cresce até um limite. A foto entra inteira e na ordem: só a mais estreita que 2:3 e a mais larga que 16:9 são aparadas. No celular a grade vai de borda a borda; a partir de 768px, margem de 32px e conteúdo de até 1280px. Sem legenda nem botão embaixo da foto: os dois ficam na foto aberta. `loading="lazy"` e lugar reservado pela proporção. O blur-up é pendência decidida pelo Pedro, para depois do site pronto.
- **Marca de vídeo**: selo `--azul` no canto inferior esquerdo da miniatura, com 22px de altura, o ícone Play e a duração em 13px, 600, com algarismos de largura fixa. Vídeo sem duração gravada mostra só o Play.
- **Fantasma**: enquanto a foto não chega, o lugar dela mostra `--foto-espera` sobre o azul, o retângulo inteiro por igual, que clareia e escurece de 8% a 17% de opacidade em 2,4 s (`ease-in-out`), todos no mesmo ritmo. Vale na grade e na foto aberta, enquanto nem a miniatura chegou. A foto entra de uma vez, sem transição, e o fantasma para. Foto que falhou: o fantasma para e o texto alternativo aparece.
- **Foto aberta**: fundo `--azul` opaco. Em cima, à esquerda, o ícone X e "Fechar". Embaixo, a legenda em 18px, 700, e uma linha de até 480px com a seta, o botão cheio "Baixar foto" (ou "Baixar vídeo") e a outra seta; na primeira e na última foto, o lugar da seta que falta continua reservado. O download entrega o arquivo original. A miniatura aparece ampliada no lugar da foto até a versão grande chegar. Um dedo troca de foto; dois dedos, ou a página ampliada, não. No celular deitado (até 500px de altura), os controles vão para os lados, só com ícone, e a foto usa a altura toda.
- **Ícones**: **Phosphor Icons**, biblioteca única, com o desenho de cada ícone colado no código (`app/componentes/icones.tsx`), sem o pacote. Peso bold nos ícones de ação, fill no Play e no coração. Sem o ícone certo? Perguntar.
- **Coração de álbum**: ícone de coração da Phosphor pintado na cor gravada no álbum. A cor é dado, não token de interface, como a cor do card de edição. O seletor do admin tem 30 cores, em cinco famílias de seis (decisão do Pedro em dezembro de 2026), que moram em `app/lib/coracoes.ts`; cor antiga, fora da paleta, continua valendo. Sobre o azul, a cor com menos de 3:1 de contraste ganha contorno branco. Sobre o branco, a cor com menos de 4,5:1 ganha contorno num tom mais escuro dela mesma. O contorno fica para dentro, e por isso nenhum coração é maior que os outros. Álbum sem cor: só o contorno do ícone, na cor do texto.

## Copy e microtexto

pt-BR, sentence case, voz ativa. Botão nomeia exatamente a ação ("Baixar foto", não "OK") e mantém o nome ao longo do fluxo. Erros dizem o que houve e como resolver, sem drama e sem se desculpar. Tela vazia convida à ação. Nomear as coisas pelo vocabulário do grupo (retiro, edição, momento, equipe), nunca pelo jargão do sistema.

Texto explicativo de tela não leva enchimento (regra do Pedro, 17/12/2026): toda frase traz um fato, com o nome e a hora quando houver, e nenhuma frase repete o rótulo do botão ou da opção. Recusado: "Os dois ficam valendo, cada um com o seu horário." Aprovado: "Momento A passa a terminar 10:05, quando o Momento B começa."

## Acessibilidade (piso de qualidade — sem anunciar)

- Foco de teclado visível, só para quem está usando o teclado: anel branco de 2px, afastado 2px. Em cima de foto, anel branco de 3px com um azul de 3px por dentro, para aparecer em qualquer foto. Dentro de janela branca do admin, o anel é preto.
- Áreas de toque ≥ 44px; testar primeiro em 390px de largura.
- **Alt text automático das fotos derivado das tags do motor**: "Foto: [momento], [dia], [edição]". Acessibilidade de graça a partir do cronograma.
- `prefers-reduced-motion` respeitado. A única animação decorativa do site é o mascote do modal de envio do admin (ver Proibições); com `reduce` ligado ele não anima: aparece só a pose final, parada. O fantasma da grade é carregamento, não decoração; com `reduce` ligado ele fica parado, com 12% de opacidade.

## Proibições (fechadas pelo time — valem em toda tela)

**O espírito (Tuti):** elegante, leve, fiel à paleta — e NADA com cara de mockup feito por IA. A lista abaixo é a tradução disso em regra concreta.

Nunca usar:

- Paleta neon (cores saturadas artificiais)
- Gradiente roxo — e gradiente decorativo em geral. Única exceção: o scrim de legibilidade sobre foto de retiro
- Glassmorphism (vidro fosco/blur atrás de painéis e barras)
- Glow colorido e sombra colorida (box-shadow colorido, brilho ao redor de botões e cards) — incluindo "dark mode glow-up"
- Sombra pesada e dura (drop shadow forte, elemento "flutuando" com peso)
- Textura rústica: papel envelhecido, madeira, grunge, kraft, borda rasgada, efeito artesanal (não confundir com o estilo manuscrito do logo — tipografia não é textura)
- Dark mode como decisão da IA — o tema do site vem da paleta do Tuti
- Texto de corpo em cinza médio de baixo contraste, em qualquer tema
- Rótulos e títulos de seção em CAIXA ALTA espaçada
- Status dots (bolinhas coloridas de status) — o site não tem status de nada
- Ícone dentro de quadradinho arredondado (clichê de card de features)
- Emoji na interface, em qualquer texto do site
- Elemento branco solto sobre nuvem (texto, logo, contorno): branco vive sobre azul; sobre nuvem ou área clara, só dentro de balão
- **Animação decorativa: nenhuma** (fade-in ao rolar, parallax, stagger etc.). Se um dia houver alguma animação, será decidida pelo time caso a caso — e não será essas. **Exceção única, decidida pelo Pedro em 20/12/2026:** o mascote em pixel art de são Carlo Acutis, que caminha sobre a barra de progresso enquanto o lote sobe. Vale só para ele, só no modal de envio do admin, só a partir de 768 px de largura de tela e só enquanto o modal está aberto. Não se estende a nenhuma outra tela, nem ao site público, e não reabre a proibição: qualquer outra animação continua sendo decisão caso a caso do time. A respiração do fantasma da grade não entra aqui: é animação de carregamento, decidida pelo Pedro em 21/12/2026 (ver "Fantasma", em "Componentes canônicos").

Regras de conduta na implementação:

- **Disciplina de tokens**: qualquer cor de UI fora dos tokens ⇒ parar e perguntar.
- **Cards não são o bloco padrão de construção.** Seguir a composição pré-estabelecida de cada página; card não previsto ⇒ perguntar antes de criar.
- **Hierarquia visual é decisão do time** (Pedro/Tuti/Gui), definida nas composições — não inventar níveis. Evitar aninhamento (card dentro de card, borda dentro de borda).
- Referência concreta > adjetivo. Se a instrução for vaga, pedir a referência em vez de interpretar livremente.
- **Ferramentas de frontend (decisão fechada):** a skill frontend-design e o shadcn ficam fora; o react-doctor entra como auditoria depois da skin; o react-scan, só se alguma tela ficar lenta.

## Peças de produção (em `design/assets/`)

As peças finais da home, entregues pelo Tuti em 28/08/2026. **Não entram em código nesta fase** — ficam para a fase de skin; até lá, são referência de composição.

| Arquivo | O que é |
|---|---|
| `nossa-senhora.png` | Figura central da home, fundo transparente, **halo dourado de estrelas já embutido na arte** (o dourado é conteúdo da arte, não token de UI). |
| `nuvem.png` | **Única nuvem do site**: PNG branco semi-transparente. Estratégia de asset fechada: o céu se compõe **reutilizando este arquivo** flipado/escalado/reposicionado — não criar segunda nuvem. |
| `logo-branco.png` | Logo script em branco puro, fundo transparente. Na home, sobreposto à Nossa Senhora. |

O logo existe só em PNG. O SVG que o Tuti enviou é um PNG embutido num SVG, não um vetor, e não entra no repositório.

## Referências (em `design/referencias/`)

| Arquivo | O que extrair |
|---|---|
| `01-home-hero.png` | Composição da home (deitado): fundo `--azul` sólido, nuvens posicionadas nas bordas, Nossa Senhora central com halo, logo script branco sobreposto, nav em pills de contorno branco no topo, fora das nuvens. |
| `04-home-institucional.jpeg` | Composição do cartão institucional e o texto (conteúdo real aprovado: usar verbatim). É a versão na paleta nova, no repositório desde 11/12/2026. O balão da imagem é cinza-claro (`#E5E9E8`); na implementação ele é **branco com texto preto**, por escolha do Tuti em 18/12/2026 (regra vence referência). |
| `05-retiros-cards.jpeg` | Fundo azul confirmado em página de conteúdo; cards por edição com cor própria e padroeiro; título de página em branco sobre azul. |
| `06-home-em-pe.png` | Comportamento mobile da home: pills em **linha única** no topo, fora das nuvens; Nossa Senhora central com halo e logo sobreposto; nuvens nas bordas. |

## Processo anti-slop (obrigatório em toda tela)

1. Implementar contra os tokens e as composições combinadas.
2. Subir o dev server e capturar screenshot via **Playwright** em **390×844** (primário) e **1366×768**.
3. Criticar a própria tela contra o checklist: só cores de token? alguma proibição violada? bate com a referência correspondente? contraste, balão e scrim ok? mobile resolvido primeiro? o que dá para **remover**?
4. Refinar e repetir. **Mínimo duas iterações; a primeira versão nunca é a final.**
5. No resumo para o Pedro: screenshot final anexado — ele julga por imagem, não por descrição.

Conteúdo real onde ele pode estar: o texto institucional aprovado e os nomes reais de edição e de padroeiro. Nada de lorem ipsum, nada de foto de banco de imagem, nenhum nome de edição inventado em texto fixo de tela. Foto real e nome do cronograma real nunca vão para arquivo versionado nem para screenshot anexado a PR (ver "Restrições permanentes" no `CLAUDE.md`): nas telas de galeria, use o retiro sintético do banco local, com momentos como "Momento A".
