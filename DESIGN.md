# DESIGN.md — Identidade visual do site do Recomeçar

Este arquivo é a fonte da verdade visual. A direção de arte é do **Tuti**; nada aqui é sugestão da IA. Em conflito ou lacuna: **perguntar ao Pedro, nunca improvisar.** Quando uma regra deste arquivo conflitar com um print de referência, **a regra vence** (as regras são posteriores aos esboços).

## A direção (a tese da identidade)

Identidade **mariana e luminosa**. Na home e na página Retiros, o **azul profundo do manto** é o fundo, com **nuvens brancas** como pontuação posicionada sobre ele e o **branco** como cor de luz: texto, ação e logo. Nas páginas de conteúdo o fundo é claro, e o azul do manto vira a tinta: letra, link, botão e seleção (decisões do Pedro e do Tuti de 23 e 24/12/2026; até ali o azul era o chão de tudo). O dourado que aparece nas artes (halo da Nossa Senhora) é **conteúdo da arte, não cor de UI**. Elegante, leve, fiel à paleta — e **nada com cara de mockup feito por IA**. Na dúvida entre duas soluções, vence a mais sóbria; se a dúvida continuar, perguntar.

O conteúdo é o protagonista: as **fotos** dos retiros. A interface é moldura — nunca compete com foto.

A ousadia da identidade mora em lugares definidos: o **hero mariano da home** (fundo azul sólido, nuvens posicionadas, Nossa Senhora central com halo, logo script sobreposto), o **logo script**, os **cards de padroeiro** das edições. Todo o resto (grade, biblioteca, admin, navegação) é quieto e disciplinado. Antes de finalizar qualquer tela, remova um acessório: se um elemento decorativo não serve ao conteúdo, corte.

## Cores — tokens e regras contextuais

Tudo em variáveis CSS desde o primeiro componente. Nenhuma cor de interface fora dos tokens — nem "cor que combina", nem default de biblioteca. Fotos e capas de livros são conteúdo, não contam.

```css
:root {
  /* base */
  --azul:   #002860;
  --branco: #FFFFFF;
  --preto:  #000000;
  --nuvem:  #EAF1F8;

  /* iguais em qualquer fundo */
  --superficie:  var(--branco);          /* área das fotos, painel e janela */
  --linha:       #CFDBE7;
  --aba-solta:   #DAE5F2;                /* e a Tarde, no cronograma do admin */
  --aba-aberta:  #BFD7F1;                /* aba só aberta, que ainda não filtra, e a Noite */
  --fio-da-manha: #DCE5EF;               /* entre um momento e outro, no cronograma do admin */
  --fio-da-tarde: #BCCFE4;
  --fio-da-noite: #9FBFE2;
  --fio-da-foto: rgba(0, 24, 64, 0.12);  /* 1px por dentro da foto */
  --atras-da-janela: rgba(0, 24, 64, 0.5);  /* a página atrás de uma janela aberta */
}
```

O site tem três fundos (decisões do Pedro e do Tuti de 23 e 24/12/2026):

| Fundo | Onde |
|---|---|
| **Claro** | Toda página, menos as de baixo: as públicas de conteúdo, o admin e a página de erro |
| **Azul** | A home e a página Retiros |
| **Preto** | A foto aberta |

Os tokens abaixo têm o mesmo nome nos três e trocam de valor com o fundo: o componente não precisa saber em que fundo está.

| Token | Claro | Azul | Preto | O que pinta |
|---|---|---|---|---|
| `--fundo` | `--nuvem` | `--azul` | `--preto` | A página, a faixa do navegador e a foto aberta |
| `--letra` | `--azul` | `--branco` | `--branco` | Texto, link, ícone, contorno e anel de foco |
| `--letra-secundaria` | `#3E5471` | `--branco` | `--branco` | Texto secundário |
| `--botao-cheio` | `--azul` | sem uso | `--branco` | O botão da ação principal |
| `--letra-no-botao-cheio` | `--branco` | sem uso | `--preto` | A letra do botão da ação principal |
| `--fantasma` | `--azul` | sem uso | `--branco` | O lugar da foto que ainda não chegou, de 8% a 17% de opacidade |

Aba ligada, faixa, opção escolhida e selo de vídeo são peças azuis: `--azul` com letra `--branco`, iguais em qualquer fundo. Os tokens do balão da home (`--balao-fundo`, branco, `--texto-sobre-balao` e `--acao-sobre-balao`, pretos) entram no `app/app.css` com ela. Botão da ação principal sobre o azul ainda não existe: decide-se com a home.

**Regras de emprego (do Tuti — fechadas; paleta atualizada em 28/08/2026):**

- Fundo claro ⇒ texto, botões e links em **azul**. Dentro de uma peça azul (aba ligada, faixa, opção escolhida, selo de vídeo, botão principal), a letra é **branca**. A regra anterior, "azul é exclusivamente cor de fundo", caiu com as decisões de 23 e 24/12/2026.
- Fundo azul ou preto ⇒ texto, botões e links em **branco**. Na foto aberta, o botão principal é branco com letra preta. O branco assume todos os usos que eram do creme; caiu a antiga restrição "branco só em logo e títulos".
- Fundo branco: no **balão** da home, texto, botões e links em **preto**; na **superfície** das páginas claras (área das fotos, painel e janela), em **azul**, como no resto da página.
- **Balão × scrim — divisão explícita:** texto sobre **nuvem ou área clara de imagem** entra em **balão branco com texto preto**; texto sobre **foto de retiro** (hero da capa) usa **scrim** — a foto é protagonista e um balão a taparia. A foto aberta não tem texto em cima da foto. Exceção, só na miniatura da grade: a marca de vídeo é um **selo azul** (`--azul`) com texto branco. Com degradê, a duração ficava com 3,4:1 de contraste sobre foto clara; o selo tem 14:1 em qualquer foto.
- **Elemento branco nunca sobre nuvem, a não ser dentro de balão** (substitui a antiga "nunca branco encostado no creme").
- **Superfície geral: branco com texto azul.** O branco é decisão do Tuti em 18/12/2026, entre três amostras em PDF (branco, azul com contorno branco ou outra cor). A letra era preta, como a do balão, e passou a azul com as páginas claras, nas decisões de 23 e 24/12/2026. Vale para a área das fotos, cartões, painéis e janelas do admin e toda superfície que não é balão. Não vale para o card de edição, que tem cor própria. O token é `--superficie`.
- Descartes (não usar, não reintroduzir): `#FFFFEA` (preterido já na escolha original) e `#F8E2C5` (**creme — descartado em 28/08/2026** junto com o conceito de céu-textura; o branco assumiu todos os seus papéis).
- **Preto = `#000000`** e **balão = branco `#FFFFFF`**. O Tuti escolheu o branco em 18/12/2026, entre duas amostras em PDF com texto preto em Baloo 2: o branco e o cinza-claro `#E5E9E8`, que é a cor do balão na referência 04. Pendência: o carimbo dele no balão branco com texto preto numa tela real. Sendo o cartão institucional um bloco de texto longo, ele pode querer revisar o valor ao ver a tela.
- Precisou de uma cor que não existe aqui? **Parar e perguntar** — o Tuti pensa numa terceira cor se for o caso.
- Contraste (WCAG 2.x): **branco sobre azul 14,3:1**; **preto sobre branco 21:1**; `#002860` com 12,5:1 sobre `#EAF1F8`, 14,3:1 sobre branco, 11,2:1 sobre a aba solta e 9,6:1 sobre a só aberta; `#3E5471` com 6,8:1 sobre `#EAF1F8`, 7,7:1 sobre branco e 6,1:1 sobre `#DAE5F2`, que é a letra do botão cheio desligado. Qualquer cor de tema de edição futura passa por checagem de contraste antes de entrar (mínimo AA 4,5:1 para texto).

**Scrim (única exceção à proibição de gradiente):** texto sobre **foto de retiro** exige um degradê/escurecimento de legibilidade por trás (ex.: transparente → azul), menos a duração do vídeo na miniatura, que vai num selo azul (ver "Marca de vídeo", em "Componentes canônicos"). É regra funcional, não decoração. Para nuvem e área clara de imagem a solução é o **balão**, não o scrim.

## Tipografia

- **Baloo 2** (Google Fonts) é a fonte única do site, admin incluído, de vez (decisão do Pedro em 18/12/2026): títulos em 700 ou 800, corpo em 500. Sem versalete, sem all-caps (proibido abaixo). Está carregada desde a fatia 1 da skin, de um arquivo variável só, com os pesos de 400 a 800 (33 KB): `app/fontes/baloo-2-latin-variavel.woff2`, com a licença ao lado. O próprio site serve o arquivo, pré-carregado e com `font-display: swap`, sem pacote npm e sem pedido a terceiro.
- **Sinais que a Baloo 2 não tem:** `←`, `→`, `✕`, `▶` e `✓`. Em tela pública e na tela de upload, no lugar deles entra ícone. No resto do admin, as setas em texto continuam, na fonte do sistema.
- **More Sugar: descartada** pelo Pedro em 18/12/2026, pelo custo da licença de uso em site. É a fonte dos esboços; na implementação, todo texto sai em Baloo 2 (regra vence referência). Não repropor.
- Hierarquia entre texto principal e secundário: por **tamanho e peso**, nunca por cinza (proibição abaixo). Nas páginas claras, o texto secundário pode ir também em `#3E5471` (`--letra-secundaria`), um azul acinzentado com 6,8:1 de contraste sobre o fundo claro e 7,7:1 sobre o branco. Na página de fotos, é a linha "e 7 vídeos" do título.

## Modelo de página — apresentação vs. conteúdo (fechado)

| Tipo | Fundo | Exemplos |
|---|---|---|
| **Apresentação** | `--azul` sólido + peças de produção posicionadas (nuvens, Nossa Senhora, logo — `design/assets/`) | Home |
| **Retiros** | `--azul` sólido | Página Retiros |
| **Conteúdo** | `--nuvem`, com a área das fotos em branco | Página de fotos, página do retiro, linha do tempo, pastas, Biblioteca, RecomeMusic, admin |

Não existe mais fundo de imagem de céu em tela inteira: o conceito de céu-textura foi **descartado em 28/08/2026** (referências 02/03 removidas). A exceção é o fim da página de fotos, onde o branco se desfaz em nuvens e vira o azul da home (ver "Céu no fim da página", em "Componentes canônicos"). A página do retiro (`/retiros/:edicao`) é **híbrida**: hero de apresentação no topo (**foto de retiro** com scrim — título, datas, padroeiro — compacto: as fotos aparecem no primeiro scroll) → transição via scrim → grade sobre o fundo claro. A cor de fundo existe por baixo de toda imagem (aparece no carregamento e no scroll além dela).

## Tema por edição

- Toda a superfície visual referencia tokens desde o dia 1 — é isso que torna o tema por edição barato no futuro.
- Superfície tematizável **pequena**: cor do card/capa da edição (e futuramente acento e degradê de capa). Texto e fundos-base ficam sob controle do site.
- **Na v1**, o tema por edição se manifesta apenas como **cor própria de cada card** no índice (como no esboço: marrom do 9°, vinho do 8° Recomeçar, amarelo do 7° Renascer...). Página inteira tematizada = extra pós-v1, decidido pelo time.
- Cores por edição vêm do banco (campo `tema` de `retiros`), nunca hardcoded.

## Componentes canônicos (dos esboços do Tuti)

- **Navegação**: pills de **contorno fino branco, fundo transparente, rótulo branco sublinhado**, cantos bem arredondados — rótulos **Retiros · Biblioteca · RecomeMusic**. No celular: **linha única** (confirmado pela referência 06). Posicionados **fora das nuvens** (regra do branco sobre nuvem). Fato verificado em 28/08/2026 por amostragem de pixel nas referências 01 e 06: o interior dos pills é `#002860` (o fundo passando por dentro) — não existe versão preenchida. **Em revisão desde 18/12/2026:** o Pedro vai decidir um header novo e conferir com o Tuti. O que está descrito aqui vem das referências 01 e 06 e vale até essa decisão; não implemente header nem menu sem ela. Os três rótulos e o path `/retiros` continuam sendo contrato do `CLAUDE.md`.
- **Card de edição**: vertical, cantos generosos, cor própria da edição, arte do padroeiro, nome "N° Série" — **com cedilha** ("9° Recomeçar"; o "Recomecar" dos esboços foi pressa, confirmado).
- **Cartão de texto** (institucional da home): **balão branco com texto preto**, cor escolhida pelo Tuti em 18/12/2026 numa amostra em PDF. Falta o carimbo dele numa tela real. O texto institucional da referência 04 é **conteúdo real aprovado**: usar verbatim.
- **Link**: na cor da letra do fundo em que está, com sublinhado de 1px, afastado 4px do texto. O link de voltar é o ícone ArrowLeft e o nome do destino sublinhado, em 600, com 8px entre os dois. Com o mouse por cima, só onde há mouse, o sublinhado passa a 2px, sem troca de cor e sem transição.
- **Botão**: redondo é ação. 48px de altura, cantos totalmente redondos, contorno de 1,5px na cor da letra, fundo transparente, texto em 700: de 16px, com 18px de respiro de cada lado, no celular, e de 17px, com 20px, a partir de 768px. Na tela de trabalho do admin e nas janelas, 16px de letra, 20 de respiro e fundo branco em qualquer largura. O **botão cheio** é só da ação principal, no máximo um por tela, fora o da janela aberta: azul com letra branca nas páginas claras, branco com letra preta na foto aberta, onde fica em 16px em qualquer largura. Com o mouse por cima, o contorno passa a 2,5px, sem mudar o tamanho. Desligado: contorno `--linha`, letra `--letra-secundaria` e fundo transparente; no cheio, contorno e fundo `--aba-solta`. A **ação leve** ("Limpar seleção", "Tirar o lugar") é só o texto sublinhado, de 16px em 600, com 44px de toque; com o mouse por cima, o sublinhado passa a 2px; desligada, perde o sublinhado e vai em `--letra-secundaria`.
- **Campo de escolher**: canto de 10px é campo. O `<select>` do navegador, com 48px de altura, contorno de 1,5px em `--letra-secundaria`, fundo branco, letra de 16px em 600 e o ícone CaretDown. Com o mouse por cima, o contorno engrossa 1px por dentro. O nome fica ao lado do campo no computador e, no celular, em cima dele ou só para o leitor de tela. Não tem desligado: nenhuma tela usa. A **caixa de marcar** tem 24px, contorno de 2px em `--letra-secundaria` e cantos de 6px; marcada, é azul com o Check branco.
- **Campo de texto**: a mesma caixa do campo de escolher (48px, contorno de 1,5px, canto de 10px, fundo branco, letra de 16px em 600), com o nome em cima, em 15px e `--letra-secundaria`. Com o foco, o contorno vai para a cor da letra e engrossa 1px por dentro. O nome do momento cresce com o texto e nunca é cortado; Enter salva, em vez de quebrar a linha.
- **Campo de hora**: o `<input type="time">` do navegador, sem o relógio, na mesma caixa de 48px, entre um botão de menos e um de mais, que andam 5 minutos e passam da meia-noite. A hora vai em 17px, 700, com algarismos de largura fixa. No computador, uma hora por linha, com o nome ao lado, numa coluna de 56px, e botões de 46px. No celular, Início e Fim lado a lado, com o nome em cima e botões de 44px, enquanto a hora couber inteira; se não couber, o Fim desce. Quem decide é a largura do texto, e não a da tela: há aparelho que escreve "11:05 AM".
- **Problema**: o ícone WarningCircle e a letra na cor do texto, em 600. O site não tem cor de erro. Com até 3 arquivos, os nomes vêm embaixo; de 4 em diante, a frase termina em "Ver quais", uma ação leve do tamanho da frase, que abre a lista ali mesmo, com até 171px e rolagem por dentro, e vira "Esconder". Quando a frase tem a causa e o que acontece depois, só a causa vai em 600 na cor do texto; o resto vai embaixo, em `--letra-secundaria`. O **aviso**, que não é problema, leva o ícone ArrowBendDownRight e a letra em `--letra-secundaria`.
- **Número como título**: o `h1` da página de fotos é a contagem do que está na tela ("182 fotos e 7 vídeos"), e não repete o que as abas já dizem. O número vai em 800, com no máximo 122px até 999 e 88px de 1.000 em diante. Se o bloco não couber na largura da tela, só o número encolhe, e o servidor já manda o tamanho pronto. Ao lado fica a palavra, em 700, e embaixo dela os vídeos, em 500 e `--letra-secundaria`; a última linha divide a linha de base com o número. O bloco tem sempre 94px de altura: as abas não pulam quando o número muda.
- **Abas**: os filtros da página de fotos, uma dentro da outra. Em cima ficam os dias do retiro e, por último, Extras, que guarda o que não é de um dia. Na faixa ficam os turnos do dia que têm foto ou, com Extras aberta, Álbuns, Preparação e Geral. Embaixo, em texto leve, os momentos, os álbuns com o coração ou os eventos. Azul cheio com X está filtrando; `--aba-aberta` sem X está só aberta; `--aba-solta` é a solta, em 600. A aba ligada tem 52px, 6px a mais que a solta, e pés côncavos de 12px que a juntam à faixa. Na faixa, de 54px, a opção ligada é uma aba branca de 44px, com pés de 10px, que se junta à área das fotos. Embaixo, o escolhido é uma pílula azul de 36px, com 44px de área de toque; nome que não cabe ganha reticências, com o X à vista. Dia com foto num turno só não tem faixa: um fio azul de 6px liga a aba ao que vem embaixo. O X desliga aquele nível e o que está dentro dele. No celular, até quatro abas dividem a largura, e cinco rolam de lado, sem barra, como a linha de baixo; o escolhido vai para o meio. A exceção é o retiro com pré-retiro e nada em Extras: são quatro abas, e a linha pode rolar. A partir de 768px, as abas começam na linha das fotos, a faixa vai de ponta a ponta da janela e os momentos quebram de linha. Num filtro de poucas fotos, a área branca cresce, para as abas não mudarem de lugar na tela.
- **Espera da troca de aba**: a aba muda na hora do toque, e o número e as fotos de antes ficam até os novos chegarem. Se passar de 300 ms, o número, as fotos e a linha de Anterior e Próxima vão a 40% de opacidade, em 150 ms, e voltam com as fotos novas. Vale só na troca de filtro: abrir e fechar foto e mudar de página não mexem na opacidade de nada. Na segunda aba da tela de upload vale no "Filtrar", no "Anterior" e na "Próxima", e até a resposta "Selecionar todas da página" e "Apagar" ficam desligados.
- **Abas que voltam**: em tela de até 767px de largura e 500px ou mais de altura, depois de 24px subindo, as abas aparecem presas no alto da tela, com 6px de respiro em cima, fundo `--nuvem` e uma linha de 1px `--linha` embaixo. Somem depois de 10px descendo. Entram em 200 ms e saem em 160 ms. Escolher um filtro nelas leva ao começo das fotos novas; só abrir Extras ou um grupo não tira a pessoa do lugar.
- **Página sem foto**: a frase, em 20px e 600, e embaixo dela o botão "Ver todas as fotos". Dia sem foto usa o nome da aba ("Domingo ainda não tem fotos."); os outros dizem "Nenhuma foto aqui.". Retiro sem foto nenhuma não tem abas nem botão, e a frase "Nenhuma foto ainda" é o título, em 50px e 800.
- **Grade de fotos**: sobre branco, em fileiras de altura igual, só com CSS, com 4px entre as fotos. Toda foto tem um fio de 1px por dentro (`--fio-da-foto`), para a foto quase branca não sumir no branco; ele vale também na capa e na linha do tempo, que usam o mesmo componente. Cada fileira cheia encosta nas duas bordas, e a última não estica. Com até 3 fotos é sempre uma fileira só, e cada foto cresce até um limite. A foto entra inteira e na ordem: só a mais estreita que 2:3 e a mais larga que 16:9 são aparadas. No celular a grade vai de borda a borda; a partir de 768px, margem de 32px e conteúdo de até 1280px. Sem legenda nem botão embaixo da foto: os dois ficam na foto aberta. `loading="lazy"` e lugar reservado pela proporção. O blur-up é pendência decidida pelo Pedro, para depois do site pronto.
- **Marca de vídeo**: selo `--azul` no canto inferior esquerdo da miniatura, com 22px de altura, o ícone Play e a duração em 13px, 600, com algarismos de largura fixa. Vídeo sem duração gravada mostra só o Play. É a mesma nos cartões da segunda aba da tela de upload.
- **Fantasma**: enquanto a foto não chega, o lugar dela mostra `--fantasma` (azul nas páginas claras, branco na foto aberta), o retângulo inteiro por igual, que clareia e escurece de 8% a 17% de opacidade em 2,4 s (`ease-in-out`), todos no mesmo ritmo. Vale na grade, na foto aberta, enquanto nem a miniatura chegou, e nos cartões da tela de upload, onde o vídeo e o HEIC têm o nome do tipo escrito no meio enquanto esperam. A foto entra de uma vez, sem transição, e o fantasma para. Foto que falhou: o fantasma para em 12% e o texto alternativo aparece, azul na grade e branco na foto aberta; nos cartões do upload, o texto é "Sem prévia".
- **Foto aberta**: fundo preto opaco, com letra, ícones, setas e anel de foco brancos. Em cima, à esquerda, o ícone X e "Fechar". Embaixo, a legenda em 18px, 700, e uma linha de até 480px com a seta, o botão cheio "Baixar foto" (ou "Baixar vídeo") e a outra seta; na primeira e na última foto, o lugar da seta que falta continua reservado. O download entrega o arquivo original. A miniatura aparece ampliada no lugar da foto até a versão grande chegar. Um dedo troca de foto; dois dedos, ou a página ampliada, não. No celular deitado (até 500px de altura), os controles vão para os lados, só com ícone, e a foto usa a altura toda.
- **Janela**: fundo branco, cantos de 16px e `--atras-da-janela` sobre a página. 480px de largura, 576 na do envio, sempre com no máximo 90% da tela; mais alta que a tela menos 48px, rola por dentro. Título em 800, de 25px com respiro de 24 a partir de 768px, e de 22 com respiro de 20 abaixo disso. Botões à direita, com 12px entre eles, "Cancelar" primeiro e o principal em azul cheio. A barra de progresso do envio tem 16px de altura, `--azul` sobre `--aba-solta`. A linha do arquivo é sempre uma só: o começo do nome encolhe, e os 12 últimos sinais ficam à vista. Na pausa, o título vira "Envio pausado", a barra e o mascote ficam onde estavam, e a causa e o que acontece depois entram no lugar da linha do arquivo, em 16px, com o WarningCircle de 20px; "Parar o envio" é de contorno, porque o caminho normal é esperar, e "Abrir o login", que só existe com ele vencido, é azul cheio. Enquanto a janela do envio está aberta, o nome da aba do navegador é o título dela: é a única tela em que ele muda sozinho. Vale para as quatro do admin: a do envio, a de apagar e as duas do cronograma. **Quando a janela pergunta,** cada resposta é um cartão `--nuvem` de cantos de 12px, inteiro de toque, com um rádio de 22px à esquerda, o nome em 18px, 700, e embaixo, em 500, o que a resposta faz; o marcado passa a `--aba-solta`. O rádio é o `<input type="radio">` do navegador. Nada vem marcado, e o botão principal só liga com uma resposta. A segunda pergunta toma o lugar da primeira na mesma janela, com "Voltar" no lugar de "Cancelar".
- **Tela de trabalho do admin**: a de upload e a do cronograma. O computador vem primeiro (1366x768), porque é nele que se sobem centenas de arquivos. O título fica ao lado do link de voltar, e a área branca ocupa a largura toda, sem largura máxima, até o fim da janela. As abas têm medidas próprias, menores que as da página de fotos: 44px de altura, e 48 na ligada, que é branca e se junta à área de baixo com pés de 12px; a solta é `--aba-solta`; no celular, 42 e 46. De 1.024px em diante, uma coluna de 312px gruda no alto, com o que se escolhe e o que se lê, e a ação principal fica embaixo dela, num pé branco de 81px, sempre à vista. A contagem e a faixa de seleção (`--nuvem`, cantos de 12px) grudam no alto, na frente dos cartões. Quando o site não responde, a lista de antes continua, e quem diz isso é a linha do problema, dentro da faixa de seleção ou, até 1.023px, na barra do pé: em cima dos filtros ela estaria fora da tela para quem toca em "Próxima". Quem rola é a página: nada em volta da coluna e dos cartões leva `overflow`. O que gruda nunca esconde quem está com o foco: a margem (`scroll-margin-block`) vale para todo controle da tela. Até 1.023px é uma coluna só, com a ação principal, ou os botões do que está marcado, numa barra branca no pé da tela.
- **Cronograma do admin**: os turnos do dia em colunas iguais e encostadas, sem largura máxima, até o fim da janela: Manhã em branco, Tarde em `--aba-solta` e Noite em `--aba-aberta`, com o título em 28px, 800. De 1.024 a 1.199px, a Noite vai embaixo das outras duas, na largura toda; até 1.023px, um turno embaixo do outro, de borda a borda. Dia com um turno só tem a lista com até 560px. Cada momento é uma linha de 46px ou mais (52 no celular), inteira de toque: a hora em 700, com algarismos de largura fixa, o nome em 600, que quebra sem corte, a música embaixo e a duração à direita, com um fio de 1px no tom do turno entre uma linha e outra. O momento aberto fica `--azul` com letra branca. O que está acontecendo ganha "Agora, até 15:05" em cima do nome. Horário vago é uma linha com tracejado de 1,5px. O anel de foco vai por dentro da linha, a 3px da borda.
- **Hora nova antes de salvar**: a hora que a mudança vai dar aparece numa pílula `--azul` com letra branca. A folga da pílula já está em toda hora, e por isso só a cor muda, em 180 ms, e nada sai do lugar. Quem só termina em outra hora ganha a pílula na duração.
- **Pé que responde**: no cronograma, o que a tela tem a dizer aparece sempre no mesmo lugar, em cima dos botões: o efeito da mudança, a recusa, a mudança sem salvar e o aviso com "Desfazer". O pé tem 81px sem frase (73 no celular) e cresce com a frase; a área dos campos desconta a altura medida, para o último campo nunca ficar escondido. No celular, os campos entram na barra do pé, que cresce até a altura da janela menos 96px e rola por dentro, com os botões à vista.
- **Bloco do lado**: o momento que acontece ao mesmo tempo que outro é um bloco à direita da lista, com 43% da coluna e cantos de 10px, da linha em que começa até a linha em que termina: branco na Tarde e na Noite, `--aba-solta` na Manhã e `--azul` quando está aberto. Traz a hora, o nome e, no pé, "40 min, até 19:30". Se começa depois da primeira linha, desce 22px; se termina antes da última, sobe 20px. Dois no mesmo horário ficam um embaixo do outro, com 6px entre eles. Nas linhas ao lado, a duração vai para baixo do nome. Onde a coluna do turno é estreita, o nome vai para baixo da hora: até 479px de tela, sempre; de 1024 a 1199px, só nos turnos que ficam lado a lado; de 1200 a 1599px, só em dia com três turnos. A linha que está na mão leva a forma que tinha na lista.
- **Arrastar**: só na lista do cronograma. A alça é o DotsSixVertical de 18px, na margem à esquerda da hora, com 44px de toque (46 no celular) na altura da linha, e só ela segura o dedo. Depois de 4px, a linha vira um cartão branco com contorno de 1,5px, sem sombra, que cresce 3px em cima e embaixo e 5 dos lados, em 200 ms, e segue a mão sem atraso: para qualquer lado no computador, só para cima e para baixo no celular. As outras linhas abrem o lugar no turno da hora nova, com uma mola sem balanço. Ao soltar, tudo desliza até onde fica, em uns 300 ms, ou até 480 se for longe, e o azul das horas novas sai em 1,2 s. Esc devolve o cartão. A 64px do alto ou do pé, a página rola sozinha, até 900px por segundo. Enquanto o site não responde, as alças não pegam e, depois de 300 ms, vão a 40% de opacidade, em 150 ms. Sem arrastar, são as setas do teclado na alça e, no celular, os botões "Subir" e "Descer", de 44px, ao lado do título dos campos.
- **Cartão de arquivo**: a prévia em 4 por 3, com a foto inteira no meio, fundo `--nuvem` e cantos de 4px. A caixa de marcar fica no canto esquerdo e o X no direito, com 24px cada e 44 de toque; tocar em qualquer parte do cartão marca, e o marcado ganha um anel de 3px na cor da letra. Embaixo, o nome, cortado no meio quando não cabe, com os 12 últimos sinais sempre à vista, a data e o lugar, em `--letra-secundaria`; o lugar escolhido à mão vai em 700, na cor da letra. Colunas de pelo menos 170px, e dois cartões por linha até 599px.
- **Céu no fim da página**: só na página de fotos, depois das fotos ou de Anterior e Próxima. O branco se desfaz em nuvens e vira o azul da home, com o logo no meio, que é um link para o início. Até 599px de largura, a imagem do celular, na proporção dela (390 por 560); de 600 a 1366px, a do computador com 600px de altura, cortada só dos lados; acima disso, a do computador na proporção dela. O alto da imagem é branco puro, encosta na área das fotos e nunca é cortado. A página tem pelo menos a altura da tela: com poucas fotos, a área branca cresce e o céu encosta no fim.
- **Faixa do navegador**: no celular, a cor em volta da página acompanha o fundo dela. São duas coisas, na mesma cor: a tag `theme-color`, que o Chrome e o Samsung Internet usam, e o fundo de `html` e `body`, de onde o Safari tira a cor. O fundo de cada página se decide num lugar só (`app/lib/fundos.ts`), já no HTML do servidor. O preto vale só quando a foto abre mesmo.
- **Ícones**: **Phosphor Icons**, biblioteca única, com o desenho de cada ícone colado no código (`app/componentes/icones.tsx`), sem o pacote. Peso bold nos ícones de ação, fill no Play e no coração. Os do cronograma são todos bold: DotsSixVertical (a alça), Plus e Minus (os 5 minutos; o Plus também em "Novo momento"), ArrowUp e ArrowDown ("Subir" e "Descer") e MusicNote (a música). Sem o ícone certo? Perguntar.
- **Coração de álbum**: ícone de coração da Phosphor pintado na cor gravada no álbum. A cor é dado, não token de interface, como a cor do card de edição. O seletor do admin tem 30 cores, em cinco famílias de seis (decisão do Pedro em dezembro de 2026), que moram em `app/lib/coracoes.ts`; cor antiga, fora da paleta, continua valendo. A regra padrão é a do branco, na capa, no admin e nos álbuns soltos das abas: a cor com menos de 4,5:1 de contraste ganha contorno num tom mais escuro dela mesma. A do azul vale só no álbum escolhido, dentro da pílula azul: a cor com menos de 3:1 ganha contorno branco. No seletor do admin, o anel da cor escolhida é azul. O contorno fica para dentro, e por isso nenhum coração é maior que os outros. Álbum sem cor: só o contorno do ícone, na cor do texto.

## Copy e microtexto

pt-BR, sentence case, voz ativa. Botão nomeia exatamente a ação ("Baixar foto", não "OK") e mantém o nome ao longo do fluxo. Erros dizem o que houve e como resolver, sem drama e sem se desculpar. Tela vazia convida à ação. Nomear as coisas pelo vocabulário do grupo (retiro, edição, momento, equipe), nunca pelo jargão do sistema.

Texto explicativo de tela não leva enchimento (regra do Pedro, 17/12/2026): toda frase traz um fato, com o nome e a hora quando houver, e nenhuma frase repete o rótulo do botão ou da opção. Recusado: "Os dois ficam valendo, cada um com o seu horário." Aprovado: "Momento A passa a terminar 10:05, quando o Momento B começa."

## Acessibilidade (piso de qualidade — sem anunciar)

- Foco de teclado visível, só para quem está usando o teclado: anel de 2px, afastado 2px, na cor da letra do fundo: azul nas páginas claras e nas janelas do admin, branco na home, na página Retiros e na foto aberta. Nas abas e na faixa o anel vai por dentro (`outline-offset: -5px`), na cor da letra de cada uma. Na linha de baixo das abas ele fica em volta da pílula e é sempre azul, porque está sobre o branco mesmo quando a letra é branca. Em cima de foto, anel branco de 3px com um azul de 3px por dentro, para aparecer em qualquer foto.
- Áreas de toque ≥ 44px; testar primeiro em 390px de largura.
- **Alt text automático das fotos derivado das tags do motor**: "Foto: [momento], [dia], [edição]". Acessibilidade de graça a partir do cronograma.
- `prefers-reduced-motion` respeitado. A única animação decorativa do site é o mascote do modal de envio do admin (ver Proibições); com `reduce` ligado ele não anima: aparece só a pose final, parada. O fantasma da grade é carregamento, não decoração; com `reduce` ligado ele fica parado, com 12% de opacidade. Também com `reduce`, as abas que voltam aparecem sem deslizar, a linha vai ao escolhido de uma vez, e a espera da troca de aba muda a opacidade sem transição, mas só depois dos mesmos 300 ms. No cronograma vale o mesmo: a lista troca de lugar de uma vez, no arrastar, nas setas e no "Desfazer", a hora nova muda de cor sem transição, e as alças vão a 40% de uma vez, depois dos 300 ms.

## Proibições (fechadas pelo time — valem em toda tela)

**O espírito (Tuti):** elegante, leve, fiel à paleta — e NADA com cara de mockup feito por IA. A lista abaixo é a tradução disso em regra concreta.

Nunca usar:

- Paleta neon (cores saturadas artificiais)
- Gradiente roxo, e gradiente decorativo em geral. Única exceção: o scrim de legibilidade sobre foto de retiro. O `radial-gradient` de borda dura que recorta os pés das abas não conta como gradiente: é forma, de uma cor só, sem passagem de tom.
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
- **Animação decorativa: nenhuma** (fade-in ao rolar, parallax, stagger etc.). Se um dia houver alguma animação, será decidida pelo time caso a caso — e não será essas. **Exceção única, decidida pelo Pedro em 20/12/2026:** o mascote em pixel art de são Carlo Acutis, que caminha sobre a barra de progresso enquanto o lote sobe. Vale só para ele, só no modal de envio do admin, só a partir de 768 px de largura de tela e só enquanto o modal está aberto. Ele nunca anda para trás: se a pessoa para o envio depois de a barra voltar, ele vira de frente onde está. Não se estende a nenhuma outra tela, nem ao site público, e não reabre a proibição: qualquer outra animação continua sendo decisão caso a caso do time. A respiração do fantasma da grade não entra aqui: é animação de carregamento, decidida pelo Pedro em 21/12/2026 (ver "Fantasma", em "Componentes canônicos"). Também não entram o deslizar das abas que voltam ao alto (200 ms), o da linha até a aba escolhida e a espera da troca de aba (150 ms): são resposta ao toque, não enfeite (decisão do Pedro em 24/12/2026). O arrastar do cronograma é a mesma coisa: o cartão que segue a mão, a lista que abre o lugar e desliza (uns 300 ms, até 480), a cor da hora nova (180 ms) e o azul que sai depois de soltar (1,2 s) respondem ao gesto da pessoa (decisão do Pedro em 26/12/2026; ver "Arrastar", em "Componentes canônicos").

Regras de conduta na implementação:

- **Disciplina de tokens**: qualquer cor de UI fora dos tokens ⇒ parar e perguntar.
- **Cards não são o bloco padrão de construção.** Seguir a composição pré-estabelecida de cada página; card não previsto ⇒ perguntar antes de criar.
- **Hierarquia visual é decisão do time** (Pedro/Tuti/Gui), definida nas composições — não inventar níveis. Evitar aninhamento (card dentro de card, borda dentro de borda).
- Referência concreta > adjetivo. Se a instrução for vaga, pedir a referência em vez de interpretar livremente.
- **Ferramentas de frontend (decisão fechada):** a skill frontend-design e o shadcn ficam fora; o react-doctor entra como auditoria depois da skin; o react-scan, só se alguma tela ficar lenta.

## Peças de produção (em `design/assets/`)

As peças finais da home, entregues pelo Tuti em 28/08/2026. Os arquivos desta pasta entram em código com a home; até lá, são referência de composição. O fim da página de fotos já usa imagens feitas com a `nuvem.png`, que continua sendo a única nuvem do site, e com o `logo-branco.png`. Elas ficam em `app/imagens/`, em AVIF e WebP: o céu num arquivo para o celular e noutro para o computador, e o logo.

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
| `05-retiros-cards.jpeg` | Fundo azul da página Retiros; cards por edição com cor própria e padroeiro; título de página em branco sobre azul. |
| `06-home-em-pe.png` | Comportamento mobile da home: pills em **linha única** no topo, fora das nuvens; Nossa Senhora central com halo e logo sobreposto; nuvens nas bordas. |

## Processo anti-slop (obrigatório em toda tela)

1. Implementar contra os tokens e as composições combinadas.
2. Subir o dev server e capturar screenshot via **Playwright** em **390×844** (primário) e **1366×768**.
3. Criticar a própria tela contra o checklist: só cores de token? alguma proibição violada? bate com a referência correspondente? contraste, balão e scrim ok? mobile resolvido primeiro? o que dá para **remover**?
4. Refinar e repetir. **Mínimo duas iterações; a primeira versão nunca é a final.**
5. No resumo para o Pedro: screenshot final anexado — ele julga por imagem, não por descrição.

Conteúdo real onde ele pode estar: o texto institucional aprovado e os nomes reais de edição e de padroeiro. Nada de lorem ipsum, nada de foto de banco de imagem, nenhum nome de edição inventado em texto fixo de tela. Foto real e nome do cronograma real nunca vão para arquivo versionado nem para screenshot anexado a PR (ver "Restrições permanentes" no `CLAUDE.md`): nas telas de galeria, use o retiro sintético do banco local, com momentos como "Momento A".
