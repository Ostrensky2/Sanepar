/**
 * Conteúdo da Ajuda, compartilhado pela página /ajuda e pelo painel lateral
 * aberto pelo botão "?" em cada tela.
 */
import { BookOpen, DatabaseZap, FileText, FlaskConical, LockKeyhole, MapPin, NotebookPen, Target } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type HelpModule = {
  title: string;
  short: string;
  icon: LucideIcon;
  purpose: string;
  whenToUse: string[];
  primaryTasks: Array<{ title: string; steps: string[] }>;
  controls: Array<{ label: string; detail: string }>;
  notes: string[];
  troubleshooting: Array<{ issue: string; action: string }>;
  keywords: string[];
};

/**
 * Regras que valem para toda a equipe. Aparecem em destaque no alto da Ajuda e no
 * painel "?" das telas listadas em `modules`. Regra nova que todos precisam seguir
 * entra aqui, e não só nas notas de um módulo.
 */
export type TeamRule = {
  title: string;
  summary: string;
  steps: string[];
  /** Módulos da Ajuda em cujo painel "?" a regra também aparece. */
  modules: string[];
};

export const teamRules: TeamRule[] = [
  {
    title: "Antes de cada saída a campo, abra o Yva’e com internet",
    summary:
      "Sem sinal, o app só funciona no celular que foi preparado com internet. É assim que ele guarda as telas, os pontos (com as coordenadas, para o GPS achar o ponto mais próximo), a campanha e os parâmetros para usar no campo.",
    steps: [
      "Com internet, abra o Yva’e no celular que vai a campo e entre com a sua conta.",
      "Abra Central de dados › Diário de campo, escolha a campanha e espere a lista carregar.",
      "Instale o app na tela inicial: no Android, menu do Chrome › “Adicionar à tela inicial” ou “Instalar app”; no iPhone, Safari › Compartilhar › “Adicionar à Tela de Início”. No iPhone isso é importante: sem instalar, o Safari pode apagar o que ficou guardado depois de alguns dias sem uso.",
      "Faça isso de novo antes de cada saída, depois de cada atualização do app e sempre que trocar de celular ou de conta.",
    ],
    modules: ["Diário de campo", "Central de dados"],
  },
  {
    title: "Registro feito sem sinal fica só no celular até o sinal voltar",
    summary:
      "Salvar sem sinal guarda o registro, as amostras, as medições e as fotos no próprio celular, com o selo “No aparelho, aguardando sinal”. Eles sobem sozinhos quando o sinal volta.",
    steps: [
      "Com sinal de novo, abra o app: o envio começa sozinho. “Enviar agora” força o envio.",
      "Enquanto houver selo “No aparelho, aguardando sinal”, não saia da conta, não limpe os dados do navegador e não troque de celular: o registro ainda não está na nuvem.",
      "Selo “Precisa de revisão”: a nuvem recusou alguma coisa (por exemplo, código de amostra repetido). Nada se perdeu; abra o registro, corrija e salve de novo.",
    ],
    modules: ["Diário de campo"],
  },
  {
    title: "A etiqueta da amostra leva o código que o app mostra",
    summary:
      "O código é gerado pelo app, nunca digitado: projeto, ponto, dia e hora da coleta, tipo e número da amostra. Exemplo: YVA-0136-071126-0905-AG1 é a 1ª amostra de água do ponto 0136, em 07/11/2026, às 9h05.",
    steps: [
      "Toque em “Iniciar coleta” ao chegar no ponto: o app grava a hora, a data e o GPS e sugere o ponto da campanha mais próximo. Confirme o ponto (ou escolha outro na lista) e confira o SIA antes de escrever a etiqueta, porque o ponto faz parte do código. Sem ponto, data e hora não há código.",
      "O branco (controle negativo) tem código próprio, com BR no lugar de AG: YVA-0136-071126-0905-BR1. Ele não conta como réplica de água.",
      "Se corrigir o ponto, a data ou a hora depois de escrever a etiqueta, o código muda e o app mostra qual era o gravado: refaça a etiqueta.",
      "Escreveu um código à mão no frasco ou no filtro (ex.: 407-R1)? Toque em “Editar” na amostra e anote-o em “Código manual”. Ele fica ligado ao código completo, aparece junto dele e segue para o Biolog. O código manual não substitui o código da etiqueta, e duas amostras do mesmo registro não podem ter o mesmo.",
      "Depois que a amostra sai na planilha para o Biolog, o código não muda mais. Amostras gravadas antes da versão 2.0.7 (13/11/2026) ficam com o código antigo, sem a hora (ex.: YVA-071126-0136-AG1).",
    ],
    modules: ["Diário de campo", "Campanhas e resultados"],
  },
  {
    title: "Confira o volume de cada réplica e marque a filtração",
    summary:
      "O laboratório usa o volume filtrado, o tempo de filtração e a turbidez de cada réplica para entender por que uma amostra não amplifica. Por isso o volume é conferido réplica por réplica: o que ninguém conferiu fica gravado, mas sai marcado como “não conferido” na tela e nas planilhas.",
    steps: [
      "Cada amostra já vem com o volume do padrão (250 mL para água e branco). Filtrou isso mesmo? Toque em “Confirmar 250 mL” no cartão da réplica. Filtrou outro volume (o filtro entupiu, por exemplo)? Digite o volume que passou: quem digita já está conferindo.",
      "Em “Filtração”, toque em “Começou” quando a réplica começar a ser filtrada e em “Terminou” quando acabar. O app grava a hora do celular e mostra quantos minutos levou. Se esqueceu de tocar, toque depois e corrija a hora no campo.",
      "Em “Condição da água no ponto”, marque como a água está a olho (Clara, Pouco turva, Turva ou Muito turva) e se choveu nas últimas 24 horas. Vale para o ponto todo. Com turbidímetro, anote também a Turbidez (NTU) em “Parâmetros medidos”.",
      "Aconteceu algo com uma réplica (filtro entupiu, trocou de filtro, derramou)? Toque em “Editar” na amostra e escreva em “Observação desta réplica”.",
      "O aviso “Falta conferir o volume de N amostras” não impede salvar. Ele some quando todas as réplicas estiverem conferidas.",
    ],
    modules: ["Diário de campo", "Campanhas e resultados"],
  },
  {
    title: "O GPS só sugere o ponto: quem confirma é você",
    summary:
      "Ao iniciar a coleta, o app sugere o ponto da campanha mais próximo do celular, dentro do raio do ponto (2 km, salvo ponto com raio próprio). Ele nunca põe nem troca o ponto sozinho. Coleta registrada fora do raio do ponto só é salva com justificativa.",
    steps: [
      "Toque em “Iniciar coleta”. Se o app mostrar o ponto certo, toque em “Confirmar este ponto”. Se não for, toque em “Escolher outro na lista” e selecione o SIA.",
      "Aviso “Nenhum ponto da campanha a menos de 2 km do celular”: você está longe de todos os pontos planejados. Escolha o ponto na lista.",
      "Se você já tinha escolhido um ponto e o celular está longe dele, o app mostra o mais próximo com os botões “Usar este ponto” e “Manter o ponto escolhido”. Sem o seu toque, nada muda, nem em registro já salvo.",
      "Fora do raio do ponto aparece o quadro “Justificativa da distância”. Se o ponto estiver errado, troque-o. Se a coleta foi mesmo ali, escreva o motivo (ex.: acesso fechado, coleta na ponte mais próxima): sem a justificativa o registro não é salvo. Em ponto marcado como Realocado, o motivo da realocação já vale.",
      "O registro guarda a posição do GPS, a precisão, a distância ao ponto planejado, o raio e como o ponto foi definido. Esses dados saem na aba “Por ponto (SIA)” da planilha do Diário e seguem para o Biolog.",
    ],
    modules: ["Diário de campo", "Campanhas e resultados"],
  },
  {
    title: "Amostra que já está no Biolog não sai do Yva’e",
    summary:
      "Quem importa é o Biolog: um administrador, coordenador ou a supervisora toca em “Importar do Yva’e” lá, e só entra o que ainda não foi importado. Cada amostra leva as coordenadas, a hora e os parâmetros medidos no ponto, e o Biolog devolve um recibo. Com o selo “Já importada pelo Biolog”, o código fica fixo, a amostra não pode ser retirada aqui e as correções dela são feitas no Biolog.",
    steps: [
      "Selo “Já importada pelo Biolog em dd/mm”: o laboratório já tem a entrada da amostra. Não precisa digitar nada no Biolog.",
      "Corrigiu a data, a hora, o ponto, as coordenadas ou um parâmetro depois do selo? O selo passa a dizer “correção pendente de envio”: na próxima importação o Biolog mostra a correção a quem confere lá, sem apagar o que já está lá.",
      "Selo “Aguardando conferência no Biolog”: o Biolog não importou porque achou sinal de que a coleta já pode estar lá (mesmo ponto e data, coordenadas próximas, código repetido) ou porque a campanha ou a data não batem. Leia o motivo. Se o registro estiver errado, corrija aqui e salve; se estiver certo, um coordenador ou a supervisora confirma no Biolog.",
      "Selo “Recusada pelo Biolog”: leia o motivo. Se for algo do registro, corrija e salve; o Biolog tenta de novo na próxima importação.",
      "No Diário de campo, o aviso amarelo no alto lista as amostras aguardando conferência ou recusadas, com o motivo e o atalho para o registro.",
      "Amostra lançada por engano e já no Biolog: peça ao laboratório para tratar lá. Aqui ela não pode ser retirada.",
    ],
    modules: ["Diário de campo", "Campanhas e resultados"],
  },
];

/** Regras para toda a equipe que aparecem no painel "?" deste módulo. */
export function teamRulesForModule(title: string) {
  return teamRules.filter((rule) => rule.modules.includes(title));
}

export const helpModules: HelpModule[] = [
  {
    title: "Início",
    short: "Distribuição por campanha, indicadores e mapa de navegação",
    icon: BookOpen,
    purpose: "Cada gráfico mostra uma campanha: quantos pontos há em cada intervalo do índice, com as linhas de mínimo, média e máximo. As campanhas ficam lado a lado só para consulta; não há média entre campanhas. O mapa serve à navegação cartográfica.",
    whenToUse: ["Compare campanhas no mesmo domínio e confira quantas captações foram medidas."],
    primaryTasks: [
      { title: "Comparar distribuições", steps: [
        "Escolha a categoria no seletor do quadro e leia as colunas de cada campanha na mesma escala.",
        "A média considera as observações com estimativa numérica. O máximo é o maior valor observado e pode refletir um pico.",
        "Abra Ver as contagens em tabela para distinguir uma faixa com zero pontos de uma campanha sem medição.",
      ] },
    ],
    controls: [
      { label: "Categoria", detail: "Alterna a categoria exibida nos gráficos das campanhas: índice geral, ambiental, operacional ou saúde." },
      { label: "Abrir a campanha", detail: "Leva aos resultados daquela campanha, ponto a ponto." },
      { label: "Mapa de navegação", detail: "Abra o mapa para consultar a base cartográfica." },
    ],
    notes: ["A leitura orienta investigação. A capacidade preditiva depende de validação independente."],
    troubleshooting: [
      {
        issue: "Onde consultar a distribuição por campanha?",
        action: "No quadro Índice de captação por campanha, escolha a categoria e leia as colunas da campanha.",
      },
      {
        issue: "Campanha sem colunas no gráfico",
        action: "Verifique se há medições publicadas para o domínio. Uma campanha sem medição não recebe valor zero.",
      },
    ],
    keywords: ["mapa", "inicio", "evolucao", "indice", "painel"],
  },
  {
    title: "Campanhas e resultados",
    short: "Campo e resultados de cada campanha",
    icon: MapPin,
    purpose:
      "Reúne tudo de uma campanha em duas abas: Campo (percurso, calendário e diário) e Resultados (índice de captação, metodologia 3.0, por campanha e por ponto).",
    whenToUse: [
      "Use para ver o que foi coletado, onde e quando.",
      "Use para saber quais pontos da campanha pedem atenção primeiro e por quê.",
      "Use para consultar a nota de um ponto (SIA), as três categorias e os perfis de risco biológico.",
      "Use a aba Campo para baixar o diário da campanha ou gerar a planilha das amostras para o Biolog.",
    ],
    primaryTasks: [
      {
        title: "Achar os pontos que pedem atenção",
        steps: [
          "Na aba Resultados, escolha a campanha (C1, C2 ou C3) e abra Por campanha.",
          "A tabela lista os pontos da campanha do maior para o menor índice geral.",
          "Clique no ponto para abrir a ficha em Por ponto.",
        ],
      },
      {
        title: "Consultar um ponto (SIA)",
        steps: [
          "Abra Por ponto e escolha o SIA.",
          "A ficha mostra o índice geral, as três categorias, os perfis de risco biológico operacional e sanitário e os efeitos documentados na amostra.",
          "O quadro “O mesmo ponto em cada campanha” mostra a nota de cada campanha lado a lado. Cada campanha é calculada à parte; nenhuma nota passa de uma campanha para outra.",
        ],
      },
      {
        title: "Ver os pontos no mapa",
        steps: [
          "Abra Mapa.",
          "A cor indica a faixa do índice. Símbolo vazado indica ponto sem estimativa ou sem medição.",
          "Clique no ponto para ver a nota, as categorias e os perfis de risco.",
        ],
      },
      {
        title: "Exportar os resultados",
        steps: [
          "No rodapé de Resultados, use Exportar para leitura (igual à tela) ou Exportar para auditoria (valores sem arredondar e fichas).",
          "A planilha unificada da campanha fica em Central de dados → Planilhas de resultados. A aba Resultados finais traz a nota de cada SIA.",
        ],
      },
      {
        title: "Consultar o campo",
        steps: [
          "Na aba Campo, clique num dia do calendário para ver os pontos coletados nele.",
          "Clique num ponto do mapa para ver data, manancial, fotos e coordenadas.",
        ],
      },
      {
        title: "Exportar o Diário de campo com o volume de cada réplica",
        steps: [
          "Na aba Campo, escolha a campanha e abra Exportar › Diário desta campanha (.xlsx). Precisa de internet: o app lê as amostras na nuvem.",
          "A aba “Por ponto (SIA)” traz uma linha por ponto coletado: data, hora, coordenadas, distância ao ponto planejado, volume filtrado de R1 a R5 e do branco (em mL), minutos de filtração, turbidez, chuva e observações.",
          "Célula de volume com fundo âmbar = a equipe não conferiu o volume. A coluna “Volume não conferido em” lista essas réplicas.",
          "A aba “Resumo por dia de campanha” (antes “Resumo agregado”) soma os registros de cada dia. A aba “Diário de campo completo” traz todos os campos de cada registro. A aba “Leia-me” explica as outras.",
        ],
      },
      {
        title: "Gerar a planilha das amostras para o Biolog",
        steps: [
          "Na aba Campo, escolha a campanha e abra Exportar › Planilha para o Biolog (.xlsx).",
          "Antes de gerar, o app mostra quantas amostras vão e o que falta: em “O Biolog recusa” ficam os registros sem hora, sem coordenada ou sem ponto; em “Vale conferir”, o que não impede a importação.",
          "Corrija no Diário de campo o que for preciso e toque em Gerar planilha.",
          "No Biolog, importe em Amostras › Curadoria › Importar Excel.",
          "Depois de exportada, a amostra fica com o código que saiu na planilha, mesmo que o registro seja corrigido.",
        ],
      },
    ],
    controls: [
      { label: "Campanha exibida", detail: "Troca todo o conteúdo da tela; a fase aparece ao lado do nome. Nada de uma campanha entra na outra." },
      { label: "Subabas de Resultados", detail: "Visão geral, Por campanha, Mapa, Tipos de efeito, Exóticas e Por ponto." },
      { label: "Faixas de cor", detail: "Escala fixa de 0 a 1 em cinco faixas: até 0,05; de 0,05 a 0,15; de 0,15 a 0,35; de 0,35 a 0,70; e de 0,70 a 1." },
      { label: "Exportar (aba Campo)", detail: "Diário desta campanha ou de todas as campanhas (com a aba “Por ponto (SIA)”, que traz o volume de cada réplica), ou a planilha das amostras para o Biolog." },
    ],
    notes: [
      "O índice vai de 0 a 1 em escala fixa, igual em todas as campanhas. Não é probabilidade de dano nem classe de risco.",
      "A maior das três categorias é o piso do índice geral. Um dano distinto e documentado em outra categoria pode elevá-lo; o índice geral não é a média das três.",
      "Zero é nota calculada. “Sem estimativa” (há leitura, mas a nota não pode ser afirmada) e “sem medição” (sem biblioteca utilizável) não são zero.",
      "A edição de campo fica em Central de dados → Diário de campo.",
      "A planilha para o Biolog leva todas as amostras da campanha, também as que já foram antes: o Biolog ignora a amostra que já importou.",
      "Na planilha, o branco sai como controle negativo (objetivo CONTROLE, origem água ultrapura) e o conservante de cada amostra vai na coluna Conservante.",
    ],
    troubleshooting: [
      {
        issue: "Campanha sem índice na aba Resultados",
        action: "O índice é calculado depois que o laboratório entrega os resultados da campanha. Enquanto isso, a campanha aparece sem nota; não é zero.",
      },
      {
        issue: "Ponto aparece como “sem estimativa”",
        action: "Há leitura no ponto, mas falta um marcador para afirmar a nota. Abra a ficha em Por ponto para ver quais marcadores foram utilizáveis.",
      },
      {
        issue: "Planilha do Diário saiu sem a aba “Por ponto (SIA)”",
        action: "O app não conseguiu ler as amostras na nuvem (sem internet ou sessão expirada); o aviso na tela diz o motivo. Exporte de novo com internet.",
      },
      {
        issue: "Planilha para o Biolog sem amostras",
        action: "A planilha sai das amostras lançadas em “Amostras do ponto”, no registro de campo. Registros sem amostra ficam de fora.",
      },
    ],
    keywords: ["campanha", "resultados", "indice", "sia", "ponto", "mapa", "perfil de risco", "campo", "calendario", "biolog", "exportar", "planilha"],
  },
  {
    title: "Diário de campo",
    short: "Registro de cada ponto no celular, com ou sem sinal",
    icon: NotebookPen,
    purpose:
      "Guarda o registro de cada ponto coletado: hora, local, GPS, situação do ponto, equipe, amostras com o código da etiqueta, parâmetros medidos, fotos e ocorrências. Funciona no celular mesmo sem sinal. Cada campanha tem o seu diário, em Central de dados › Diário de campo.",
    whenToUse: [
      "Use em campo, no celular, para registrar cada ponto na hora da coleta, com ou sem sinal.",
      "Use para conferir o código de cada amostra antes de escrever a etiqueta.",
      "Use para saber o que foi coletado em cada dia e encontrar ocorrências e pendências.",
      "Use Importar planilha para trazer registros feitos fora do app.",
    ],
    primaryTasks: [
      {
        title: "Preparar o celular antes de ir a campo",
        steps: [
          "Com internet, abra o Yva’e no celular que vai a campo e entre com a sua conta.",
          "Abra Central de dados › Diário de campo, escolha a campanha e espere a lista carregar.",
          "Instale na tela inicial (Android: “Adicionar à tela inicial”; iPhone: Compartilhar › “Adicionar à Tela de Início”).",
          "Repita antes de cada saída e depois de cada atualização do app.",
        ],
      },
      {
        title: "Registrar um ponto em campo",
        steps: [
          "Toque em Novo registro (ou em Registrar ponto, no dia escolhido do calendário).",
          "Ao chegar no ponto, toque em “Iniciar coleta”: o app grava a hora e a data do celular, lê o GPS e sugere o ponto da campanha mais próximo. Se for este, toque em “Confirmar este ponto”; se não for, toque em “Escolher outro na lista”.",
          "Se você já tinha escolhido um ponto e o celular está longe dele, o app mostra o ponto mais próximo com o botão “Usar este ponto”. Para ficar com o seu, toque em “Manter o ponto escolhido”.",
          "Abaixo do início da coleta o app mostra a distância até o ponto planejado. Fora do raio do ponto, escreva a “Justificativa da distância” ou troque o ponto.",
          "Confira a Situação do ponto (Realizado, Não realizado, Realocado ou Bloqueado). Ponto realocado pede o motivo.",
          "A Equipe do último registro feito no celular já vem preenchida; confira.",
          "Toque em “Foto do ponto”, logo abaixo de “Iniciar coleta”, para fotografar o local: a foto entra em “Imagens da coleta” com a legenda “Foto do ponto”. Sem sinal, ela fica no celular e sobe com o registro.",
          "Confira as amostras e os parâmetros (veja as rotinas abaixo), acrescente outras fotos e as ocorrências.",
          "Toque em Salvar registro. Com sinal, vai para a nuvem; sem sinal, fica guardado no celular e sobe sozinho depois.",
        ],
      },
      {
        title: "Amostras do ponto: réplicas, branco, conservante e etiqueta",
        steps: [
          "Num registro ainda sem amostras, “Iniciar coleta” já propõe as amostras do padrão da campanha (o padrão do projeto é 5 de água, 1 branco e 1 de plâncton). “Usar o padrão da campanha” faz o mesmo.",
          "Elas já vêm com o que não muda de um ponto para outro: água e branco com 250 mL, plâncton com 1000 L, conservante Longmire e armazenamento em Criobox. Tudo continua editável.",
          "O número de réplicas é livre: use “−” e “+” ao lado de Água, Branco e Plâncton para tirar ou acrescentar uma amostra naquele ponto. Para outro tipo (solo, ar, tecido), escolha o tipo e toque em “+ Amostra”.",
          "O branco é o controle negativo do ponto: tem código próprio (BR1) e não vira a réplica 6 da água. Não leva parâmetro medido.",
          "No cartão de cada amostra, confira o volume: toque em “Confirmar” se for o que está escrito, ou digite o volume filtrado. Nas amostras filtradas (água e branco), toque em “Começou” e “Terminou” na linha “Filtração”.",
          "Toque em Editar numa amostra para mudar profundidade (0 = superfície), conservante, armazenamento, especificação e posição na caixa, anotar o código manual e escrever a observação da réplica.",
          "Conservante é uma lista: Álcool com congelamento, Álcool sem congelamento, Longmire, Sílica ou Outro. Em Outro, escreva qual.",
          "Escreva na etiqueta o código que aparece em cada amostra, por exemplo YVA-0136-071126-0905-AG1.",
        ],
      },
      {
        title: "Parâmetros medidos",
        steps: [
          "Os parâmetros marcados nos padrões da campanha já vêm prontos para preencher no bloco “Parâmetros medidos”.",
          "Cada medição é um número, com unidade, profundidade, hora e equipamento. O app avisa quando o valor sai da faixa esperada, mas grava assim mesmo.",
          "“+ Parâmetro” cria um parâmetro que ainda não está na lista. Ele fica disponível nos próximos pontos, para toda a equipe.",
        ],
      },
      {
        title: "Registrar sem sinal",
        steps: [
          "Use o app normalmente: abra o Diário, crie o registro e salve. O aviso no alto diz que o registro ficou guardado no celular.",
          "Na lista, o registro aparece com o selo “No aparelho, aguardando sinal” e pode ser aberto e corrigido.",
          "Fotos tiradas sem sinal também ficam no celular e sobem antes do registro.",
          "Quando o sinal volta, tudo sobe sozinho, do mais antigo para o mais novo. “Enviar agora” força o envio.",
        ],
      },
      {
        title: "Consultar um dia",
        steps: [
          "Escolha a campanha.",
          "No calendário, D = dia da campanha e pt = pontos registrados; vermelho = dia com ocorrência.",
          "Clique no dia: a tabela ao lado mostra os pontos daquele dia.",
        ],
      },
      {
        title: "Importar uma planilha de campo",
        steps: [
          "Toque em Importar planilha e envie a planilha-síntese da campanha ou a de registros.",
          "A prévia mostra o que muda antes de gravar; nada é gravado antes da confirmação.",
        ],
      },
    ],
    controls: [
      { label: "Iniciar coleta", detail: "Grava hora, data e GPS de uma vez, sugere o ponto mais próximo e propõe as amostras e os parâmetros da campanha." },
      { label: "Ler o GPS de novo", detail: "Atualiza só a posição, sem mexer na hora, e confere de novo o ponto mais próximo." },
      { label: "Foto do ponto", detail: "Abre a câmera do celular e guarda a foto no registro, em “Imagens da coleta”, já com a legenda “Foto do ponto”. A legenda pode ser trocada lá." },
      { label: "Confirmar este ponto", detail: "Põe no registro o ponto que o GPS sugeriu. “Escolher outro na lista” leva à lista de SIA." },
      { label: "Usar este ponto", detail: "Troca o ponto do registro pelo ponto da campanha mais próximo do celular. “Manter o ponto escolhido” deixa como está." },
      { label: "Justificativa da distância", detail: "Aparece quando a coleta está fora do raio do ponto (2 km, salvo ponto com raio próprio). Sem ela o registro não é salvo." },
      { label: "Situação do ponto", detail: "Planejado, Realizado, Não realizado, Realocado ou Bloqueado; aparece também no mapa." },
      { label: "Confirmar (volume)", detail: "Marca que o volume escrito na réplica foi conferido. Digitar outro volume também conta como conferido; “Desfazer” volta a marcar como não conferido." },
      { label: "Filtração: Começou / Terminou", detail: "Gravam a hora do celular no começo e no fim da filtração da réplica. A hora pode ser corrigida no campo que aparece." },
      { label: "Condição da água no ponto", detail: "Turbidez a olho em quatro níveis e chuva nas últimas 24 horas. Vale para todas as réplicas do ponto." },
      { label: "Réplicas − e +", detail: "Tiram ou acrescentam uma amostra de Água, Branco ou Plâncton naquele ponto. O “−” tira a de maior número." },
      { label: "+ Amostra", detail: "Acrescenta uma amostra do tipo escolhido, copiando os dados da última do mesmo tipo." },
      { label: "Conservante", detail: "Lista com as opções da equipe; Longmire já vem marcado. Em Outro, escreva qual. Vai para a planilha do Biolog." },
      { label: "Armazenamento", detail: "Onde a amostra vai guardada; Criobox já vem preenchido." },
      { label: "+ Parâmetro", detail: "Cria um parâmetro novo para toda a equipe." },
      { label: "No aparelho, aguardando sinal", detail: "Registro guardado só no celular; sobe sozinho quando houver sinal." },
      { label: "Precisa de revisão", detail: "A nuvem recusou o envio; abra o registro, corrija e salve de novo." },
      { label: "Enviar agora", detail: "Envia na hora o que está guardado no celular." },
      { label: "Calendário", detail: "Dias com coleta; dias de outro mês têm borda tracejada e levam ao mês deles." },
    ],
    notes: [
      "Antes de cada saída a campo, abra o app com internet no celular que vai a campo (veja “Regras para toda a equipe”).",
      "O código da amostra é projeto, ponto, dia, hora, tipo e número: YVA-0136-071126-0905-AG1. Tipos: AG água, BR branco, PL plâncton, SO solo, AR ar, TE tecido.",
      "O ponto mais próximo é procurado entre os pontos da campanha do registro, pela coordenada planejada, também sem sinal. O app só sugere, dentro do raio do ponto (2 km, salvo ponto com raio próprio): o ponto só entra no registro com o toque em “Confirmar este ponto”, e o que você escolheu nunca é trocado sem você tocar em “Usar este ponto”.",
      "Amostras gravadas até a versão 2.0.8 ficam com a conservação e o preservante que tinham. Ao editar, a opção antiga aparece como “(opção antiga)”; o plâncton antigo, gravado em mL, aparece convertido em L.",
      "Enquanto a amostra não sai na planilha do Biolog, o código acompanha o ponto, a data e a hora do registro. Depois, não muda mais.",
      "Amostras gravadas antes da versão 2.0.7 ficam com o código antigo, sem a hora (YVA-071126-0136-AG1).",
      "Com o GPS com precisão pior que 100 m, o app pede conferência; a mais de 200 m do ponto planejado, avisa e oferece marcar o ponto como realocado; fora do raio do ponto, exige a justificativa da distância.",
      "Sem leitura do GPS, nada do que já está no registro é trocado: entra a coordenada planejada do ponto, com aviso para conferir.",
      "Um registro aceita até 60 amostras. Registro com amostras não pode ser apagado sem antes tirar as amostras.",
      "O diário não substitui relatórios técnicos, laudos ou comunicações formais.",
    ],
    troubleshooting: [
      {
        issue: "Sem sinal, aparece a tela “Sem sinal” ou a lista de pontos vem vazia",
        action: "O celular não foi preparado com internet. Na próxima vez que houver sinal, abra o app logado e entre no Diário de campo. Enquanto isso, anote no papel.",
      },
      {
        issue: "Registro com o selo “No aparelho, aguardando sinal”",
        action: "Normal sem sinal. Ele sobe sozinho quando o sinal voltar; com sinal, toque em “Enviar agora”. Não saia da conta antes disso.",
      },
      {
        issue: "Registro com o selo “Precisa de revisão”",
        action: "Abra o registro e leia o aviso: em geral é código de amostra repetido ou sessão expirada. Corrija e salve de novo; nada foi perdido.",
      },
      {
        issue: "“Iniciar coleta” não escolheu o ponto",
        action: "O GPS precisa ter lido a posição, o celular precisa ter sido preparado com internet (é assim que ele guarda os pontos com coordenada) e o ponto precisa ter coordenada na planilha da campanha. Escolha o ponto na lista.",
      },
      {
        issue: "A amostra não mostra o código",
        action: "Falta o ponto (SIA), a data ou a hora da coleta. Toque em “Iniciar coleta” ou preencha a hora.",
      },
      {
        issue: "O app diz que o código gravado era outro",
        action: "O ponto, a data ou a hora do registro mudaram depois da gravação. Se a etiqueta já foi escrita, refaça a etiqueta com o código novo.",
      },
      {
        issue: "Registro não aparece",
        action: "Clique em Limpar nos filtros e confira a campanha escolhida.",
      },
    ],
    keywords: [
      "diario de campo",
      "ocorrencia",
      "pendencia",
      "calendario",
      "coleta",
      "sem sinal",
      "offline",
      "amostra",
      "replica",
      "preservante",
      "conservante",
      "longmire",
      "criobox",
      "branco",
      "controle negativo",
      "ponto mais proximo",
      "codigo",
      "etiqueta",
      "gps",
      "iniciar coleta",
      "parametro",
      "instalar",
    ],
  },
  {
    title: "Como o índice de risco é calculado",
    short: "O método 3.0 em linguagem simples, passo a passo",
    icon: FlaskConical,
    purpose:
      "O índice responde a uma pergunta: quanto do que vive naquela água é organismo capaz de causar problema, e quão grave é esse problema. É calculado para cada ponto de captação (SIA), em cada campanha, sem misturar campanhas. É um alerta para orientar a atenção, não a medida de um dano ocorrido.",
    whenToUse: [
      "Antes de interpretar a nota de um ponto, a cor no mapa ou a posição de um ponto na lista.",
      "Para explicar o índice a quem não é da área.",
      "A descrição científica completa está em Ciência e método › Como o índice é calculado › Metodologia 3.0.",
    ],
    primaryTasks: [
      {
        title: "O cálculo em seis passos",
        steps: [
          "Leitura do DNA: a água coletada é filtrada e o DNA que ficou no filtro é sequenciado. Cada trecho lido (um read) é atribuído a um organismo, em geral no nível de gênero ou de família.",
          "Consulta às fichas: para cada organismo, o aplicativo procura uma ficha no catálogo, feita a partir da literatura. A ficha diz o tipo de problema (ambiental, operacional ou de saúde), a gravidade, de 1 a 3, e a aplicabilidade. Organismo sem ficha não soma nada.",
          "Peso de cada organismo: a fatia do DNA da amostra que pertence a ele, multiplicada pela gravidade e pela aplicabilidade. Perigoso e abundante pesa muito; perigoso e raro pesa pouco. Achado com pouquíssimo DNA (menos de 10 reads ou menos de 0,01% da amostra) vira só um alerta.",
          "Nota de cada categoria: os pesos são somados e a soma vira uma nota de 0 a 1. A escala é sensível no começo e exigente no topo: uma soma de pesos de 1% já dá 0,15; 4% dá 0,35; a nota 0,70 pede cerca de 24%; a nota 1 pediria a amostra inteira com gravidade e aplicabilidade máximas.",
          "Nota geral: é a maior das três categorias. Sobe um pouco quando outra categoria traz um problema diferente e documentado; repetir o mesmo problema não acrescenta nada. Não é a média das três.",
          "Faixa e cor: a nota cai em uma faixa (Sinal muito baixo, Sinal fraco, Atenção, Prioridade ou Prioridade máxima), que é a cor do ponto no mapa e nos gráficos.",
        ],
      },
      {
        title: "Um exemplo com números",
        steps: [
          "Um organismo ocupa 3% do DNA da amostra, tem gravidade 2 e aplicabilidade 0,5.",
          "O peso dele é 3% × 2 ÷ 3 × 0,5 = 1%.",
          "Se for o único problema daquela categoria, a soma dos pesos (Q) é 0,01 e a nota é ln(1 + 100 × 0,01) ÷ ln(101) = ln(2) ÷ 4,615 = 0,15, no começo da faixa Atenção. ln é o logaritmo natural; o 100 amplia os pesos pequenos; dividir por ln(101) faz a nota máxima ser 1.",
        ],
      },
    ],
    controls: [
      { label: "Gravidade (1 a 3)", detail: "Quão sério é o problema descrito na literatura para aquele organismo: 1 é leve, 3 é grave. Vem da ficha." },
      { label: "Aplicabilidade (1 · 0,5 · 0,1 · 0)", detail: "Quanto do grupo detectado realmente carrega o problema. 1 = todo o grupo; 0,5 = uma parte grande; 0,1 = só uma minoria; 0 = nenhum efeito sustentado, não soma. Exemplo: gênero em que quase todas as espécies produzem toxina = 1; gênero em que só uma ou outra produz = 0,1. É um peso convencionado a partir da literatura, não uma medida feita na amostra." },
      { label: "Categorias", detail: "Danos físicos e ambientais, riscos operacionais e perigo potencial à saúde. Cada uma tem a sua nota; a nota geral parte da maior." },
      { label: "Faixas", detail: "Sinal muito baixo: 0 a <0,05. Sinal fraco: 0,05 a <0,15. Atenção: 0,15 a <0,35. Prioridade: 0,35 a <0,70. Prioridade máxima: 0,70 a 1." },
    ],
    notes: [
      "As notas não são fixas. O índice depende das fichas, e as fichas acompanham o conhecimento científico: quando uma ficha é incluída ou revisada, as notas são recalculadas com o catálogo atualizado, inclusive as das campanhas antigas. A nota de um ponto pode mudar sem que a amostra tenha mudado.",
      "O método é dinâmico de propósito: a cada revisão fica mais completo e explica melhor os fatores que podem levar a problemas no tratamento da água, para a população e para o ambiente. Todas as campanhas são lidas com o mesmo catálogo, o mais atual.",
      "O índice é um alerta, não a medida de um dano ocorrido. Ele diz onde olhar primeiro; não prova que o problema aconteceu nem descreve a água tratada.",
      "Zero quer dizer que nenhum organismo com ficha pontuou. Não prova que não há risco.",
      "“Sem estimativa” e “sem medição” não são zero: faltou leitura suficiente para afirmar uma nota.",
      "A nota não é porcentagem nem probabilidade.",
      "Cada campanha é calculada só com os seus próprios dados.",
    ],
    troubleshooting: [
      { issue: "A nota geral é maior que a maior categoria", action: "É esperado quando outra categoria traz um problema diferente e documentado: ele acrescenta um pouco à maior nota." },
      { issue: "Um organismo perigoso foi detectado e a nota é baixa", action: "Ele ocupa uma fatia pequena do DNA da amostra, ou a aplicabilidade da ficha é baixa. Veja a ficha do ponto em Resultados › Por ponto." },
      { issue: "A nota de uma campanha antiga mudou", action: "É esperado depois de uma revisão das fichas: as campanhas antigas são recalculadas com o catálogo atualizado. A amostra é a mesma; mudou o conhecimento sobre os organismos." },
      { issue: "O ponto aparece sem cor no mapa", action: "É um ponto sem nota (sem estimativa ou sem medição). Não é zero." },
    ],
    keywords: ["indice", "risco", "calculo", "como e calculado", "aplicabilidade", "gravidade", "nota", "faixa", "leigo", "linguagem simples", "metodo 3.0", "peso", "dna", "reads"],
  },
  {
    title: "Ciência e método",
    short: "Como o índice é calculado e o que a literatura diz",
    icon: FlaskConical,
    purpose: "Consulte a metodologia 3.0, usada em todo o aplicativo, e o que a literatura diz.",
    whenToUse: ["Antes de comparar resultados, confira a versão identificada na visualização."],
    primaryTasks: [
      { title: "Conferir o método", steps: ["Abra Ciência e método → Como o índice é calculado.", "Confira a versão, as limitações da evidência e o que foi efetivamente medido."] },
      { title: "Ler a metodologia científica", steps: ["Abra Ciência e método → Metodologia científica.", "As etapas vão da coleta em campo ao laboratório, à identificação dos organismos, às matrizes por ponto, ao catálogo de fichas e ao cálculo. O “?” de cada etapa traz os detalhes."] },
      { title: "Consultar a ficha de um organismo", steps: ["Abra Ciência e método → Impactos potenciais e escolha a categoria e o tipo de efeito.", "Clique no quadrinho do organismo: a ficha mostra os efeitos (gravidade, aplicabilidade, descrição e fontes) e, quando houver, o bloco “O que se sabe sobre o organismo”, com o achado, os limites de interpretação e as fontes.", "Organismos que só têm esse bloco aparecem em “Sem efeito registrado”: não entram na nota."] },
    ],
    controls: [{ label: "Como o índice é calculado", detail: "Documentação de cálculo e interpretação na própria página." }],
    notes: ["Ausência de medição ou de evidência suficiente não equivale a zero."],
    troubleshooting: [{ issue: "Dois números parecem incompatíveis", action: "Confira método, campanha, domínio e denominador antes da comparação." }],
    keywords: ["metodo", "calculo", "indice", "formula", "impactos", "literatura", "referencias"],
  },
  {
    title: "Atividades complementares",
    short: "Demandas específicas com pontos, fotos e documentos",
    icon: Target,
    purpose:
      "Organiza campanhas sob demanda, com pontos vinculados, mapa específico, resultados, fotos e documentos de evidência.",
    whenToUse: [
      "Use para demandas fora do ciclo sazonal normal.",
      "Use quando uma ocorrência precisar de registro próprio e evidências.",
      "Use para consultar fotos, resultados e documento oficial do evento.",
    ],
    primaryTasks: [
      {
        title: "Abrir uma ação registrada",
        steps: [
          "Escolha a ação no seletor superior.",
          "Confira os cards de pontos, resultados e fotos.",
          "Clique em um ponto no mapa para trocar a ficha lateral.",
        ],
      },
      {
        title: "Analisar evidências",
        steps: [
          "Abra a ficha do ponto selecionado.",
          "Leia objetivos e resultados.",
          "Clique nas fotos para ampliar.",
          "Abra o documento do evento quando houver link vinculado.",
        ],
      },
      {
        title: "Cadastrar ou corrigir ação",
        steps: [
          "Abra Atividades complementares › Registrar.",
          "Crie a atividade ou escolha a que vai corrigir.",
          "Salve pontos, resultados, links de fotos e documento vinculado.",
        ],
      },
    ],
    controls: [
      { label: "Ação exibida", detail: "Troca a demanda operacional em análise." },
      { label: "Mapa", detail: "Mostra somente pontos da ação selecionada." },
      { label: "Galeria de fotos", detail: "Amplia evidências associadas ao ponto." },
    ],
    notes: [
      "Fotos e documentos são servidos pelo armazenamento privado do Supabase.",
      "A consistência da ação depende do cadastro completo em Atividades complementares › Registrar.",
    ],
    troubleshooting: [
      {
        issue: "Ação não aparece",
        action: "Confirme se ela foi salva em Atividades complementares › Registrar.",
      },
      {
        issue: "Foto não carrega",
        action: "Atualize a página; se a indisponibilidade persistir, registre a ocorrência para suporte.",
      },
    ],
    keywords: ["acao pontual", "fotos", "evidencias", "demanda", "resultados"],
  },
  {
    title: "Central de dados",
    short: "Checklist, importação, publicação e pendências",
    icon: DatabaseZap,
    purpose:
      "É por aqui que os dados entram no Yva’e: a fase de cada campanha, os registros de campo e as planilhas de resultados. A Visão geral mostra, campanha por campanha, o que já foi feito e o que falta.",
    whenToUse: [
      "Use a Visão geral para saber o que falta em cada campanha.",
      "Use “Tenho uma planilha. Onde importo?” quando não souber a tela certa: o app lê as abas e indica o caminho.",
      "Use Pendências para decidir conflitos entre o que está no app e o que veio da planilha.",
    ],
    primaryTasks: [
      {
        title: "Importar a planilha de campo",
        steps: [
          "Abra Diário de campo e clique em Importar planilha (é o único caminho para dados de campo).",
          "Envie a planilha-síntese da campanha (aba Campanhas) ou a de registros (aba Registros).",
          "Confira a prévia: novos, atualizados, inalterados, conflitos e ausentes. Nada é gravado antes da confirmação.",
          "Confirme. Fotos indicadas por link são copiadas para o app e conflitos vão para Pendências.",
        ],
      },
      {
        title: "Preparar matrizes por SIA sem publicar",
        steps: [
          "Em Planilhas de resultados, use Preparar matrizes por SIA. Selecione o ZIP do laboratório ou os XLSX de famílias/gêneros 16S/COI e clique em Conferir matrizes localmente.",
          "Limites: 32 arquivos, 32 MiB de entrada e 128 MiB expandidos. A leitura fica no navegador. Arquivos com fórmulas, caminhos inseguros, contagens inválidas ou datasets conflitantes são recusados.",
          "Escolha uma das campanhas detectadas e clique em Baixar planilha (.xlsx). Trocar a campanha não relê os arquivos. O Diário é consultado sem gravação; se a resposta estiver incompleta, o download de vínculos é bloqueado.",
          "Confira Pendências no XLSX: coletas ambíguas, ausência de coleta confirmada, datasets ausentes e coletas do Diário sem matriz. Data ou nome do ponto nunca substituem a chave campanha + SIA.",
          "Famílias, gêneros e plataformas/runs permanecem separados. Zero com biblioteca presente não é biblioteca ausente. Rótulos de candidatas e status regional pendente não são convertidos em espécie confirmada.",
          "Se o arquivo foi renomeado, abra Identificação dos arquivos e informe campanha, marcador, nível e corrida. O nome do arquivo não é a identidade do dado.",
          "Em Acervo compartilhado, confirme as corridas e clique em Comparar com acervo. Idênticos não são gravados novamente. Abra cada grupo novo ou alterado para conferir táxon/associação, Antes e Depois; as páginas mostram todo o conteúdo sem somar níveis.",
          "Desmarque grupos que não quer incorporar e use Revisar seleção / saldo. Todos os lotes são comparados antes da confirmação única. Cada lote contém grupos inteiros, até 32 grupos, 16.000 valores e 4 MB; um grupo individual acima do limite é recusado sem divisão taxonômica. Nada exclui grupos omitidos nem altera o Diário ou a publicação científica.",
          "Se um lote falhar, os anteriores permanecem salvos. O envio para na primeira falha: os estados são confirmado, verificar e não enviado. Conflito exige nova prévia e confirmação somente do saldo, sem reenviar confirmados. Resposta indeterminada permite repetir o mesmo UUID, conteúdo e digest para obter o recibo; não reconstrua o pedido. Cancelar saldo não desfaz confirmações anteriores. Fechar a página perde a revisão em memória; consulte o acervo antes de preparar outra.",
          "Em outro navegador, escolha uma campanha disponível e use Carregar acervo. A leitura usa a mesma revisão entre páginas; se mudar durante a consulta, reinicie a leitura. Baixar planilha gera o XLSX da campanha carregada.",
        ],
      },
      {
        title: "Atualizar a fase de uma campanha",
        steps: [
          "Abra Fase e etapas e escolha a campanha.",
          "Marque as etapas concluídas; o app sugere a fase correspondente.",
          "Salve. Início e Campanhas e resultados passam a mostrar a fase nova.",
        ],
      },
      {
        title: "Registrar um evento emergencial",
        steps: [
          "Abra Central de dados › Eventos emergenciais.",
          "Escreva o nome do evento e a data em que ele foi informado.",
          "Escolha o problema principal na lista (entupimento de filtros, contaminação, cheiro ou gosto, eutrofização, floração…). Se nenhum servir, escolha Outro problema e escreva qual.",
          "Se foi num ponto das campanhas, escolha o SIA: o local é preenchido sozinho. Se não, escreva o local.",
          "Descreva o fato: o que foi informado, por quem e o que já se sabe.",
          "Em Idas ao local, preencha a data, o objetivo e toque em todas as atividades feitas (coleta de eDNA, de água, de plâncton, fotos, parâmetros de qualidade da água…). Tocar de novo desmarca. Se marcar Outra atividade, descreva qual (ou quais). Se ninguém foi ainda, deixe a ida em branco.",
          "Foi mais de uma vez? Use Adicionar outra ida ao local, uma para cada dia. Para voltar ao local depois, use Nova ida no evento da lista.",
          "Clique em Registrar evento. Para corrigir depois, use Editar no evento da lista.",
        ],
      },
      {
        title: "Definir os padrões de coleta da campanha",
        steps: [
          "Abra Fase e etapas, escolha a campanha e desça até Padrões de coleta.",
          "Escolha laboratório de destino, objetivo e matriz das amostras de água.",
          "Para cada tipo de amostra (água, branco, plâncton e os outros), informe quantas amostras sugerir por ponto (0 = não coletado de rotina), conservante (e qual, se for Outro), armazenamento, volume ou massa, profundidade e especificação.",
          "Em Raio dos pontos, defina o raio de cada ponto (2.000 m é o padrão) e, se um ponto precisar de outro raio, toque em “Dar raio próprio a um ponto”, escolha o SIA na lista e informe o raio dele.",
          "Marque os parâmetros medidos em todo ponto: eles já vêm prontos para preencher no registro de campo.",
          "Vale para esta campanha e para as seguintes, até alguém mudar. “Voltar a usar os padrões anteriores” desfaz.",
        ],
      },
    ],
    controls: [
      { label: "Visão geral", detail: "Checklist por campanha e o assistente “Onde importo?”." },
      { label: "Fase e etapas", detail: "Fase, datas e etapas de cada campanha, e os padrões de coleta." },
      { label: "Padrões de coleta", detail: "O que o registro de campo já traz preenchido: amostras sugeridas por ponto, conservante, armazenamento, volume e parâmetros." },
      { label: "Raio dos pontos", detail: "Distância até a qual o GPS sugere o ponto no registro de campo. Coleta registrada fora do raio só é salva com justificativa. Um raio vale para a campanha e cada ponto pode ter o seu." },
      { label: "Diário de campo", detail: "Registros de campo, um a um ou pela planilha (importador único)." },
      { label: "Planilhas de resultados", detail: "Preparo de matrizes e download da planilha de trabalho por campanha." },
      { label: "Pendências", detail: "Conflitos de importação à espera de decisão." },
      { label: "Eventos emergenciais", detail: "Problemas comunicados fora da rotina das campanhas, com o problema principal, a descrição do fato e cada ida ao local (data, objetivo e atividades feitas)." },
    ],
    notes: [
      "Somente categorias autorizadas podem importar, publicar ou excluir dados.",
      "O número de amostras dos padrões de coleta é só a sugestão inicial: no ponto, a equipe acrescenta ou tira réplicas.",
      "Mudar o raio dos pontos vale para os registros feitos dali em diante. Cada registro guarda o raio que valia quando foi feito.",
      "Padrões de coleta salvos antes da versão 2.0.9 ficam com o número de amostras e os parâmetros escolhidos; conservante, armazenamento e volume passam ao padrão novo (Longmire, Criobox, 250 mL de água e 1000 L de plâncton).",
      "Enquanto a campanha está aberta, a planilha atualiza o que foi importado antes; depois de revisado no app, o app prevalece e a diferença vira pendência.",
      "Atividades complementares são registradas em Atividades complementares › Registrar.",
    ],
    troubleshooting: [
      {
        issue: "Planilha não valida",
        action: "Confira se usou o modelo certo (botão Baixar modelo) e se as abas e cabeçalhos estão com os nomes do modelo.",
      },
      {
        issue: "Pontos importados não aparecem no mapa",
        action: "O mapa da campanha usa só os registros do Diário. Confira se a importação foi confirmada (não só pré-visualizada) e se o ponto tem coordenada.",
      },
    ],
    keywords: ["dados", "importar", "publicar", "planilha", "xlsx", "csv", "padroes de coleta", "conservante", "preservante", "replicas", "branco", "evento emergencial", "emergencia", "ida ao local", "nova ida", "entupimento", "floracao", "cheiro", "gosto"],
  },
  {
    title: "Documentos",
    short: "Arquivos oficiais, filtros e compartilhamento",
    icon: FileText,
    purpose:
      "Centraliza documentos oficiais do projeto no armazenamento privado do Supabase, mantendo busca, filtros, seleção, compartilhamento e abertura rápida.",
    whenToUse: [
      "Use para enviar documentos oficiais.",
      "Use para localizar relatórios, laudos, mapas, apresentações e documentos institucionais.",
      "Use para compartilhar ou baixar uma seleção de documentos.",
    ],
    primaryTasks: [
      {
        title: "Inserir documento",
        steps: [
          "Clique em Enviar arquivo.",
          "Selecione o arquivo e informe título, tipo, campanha e observação.",
          "Salve e confirme se o item apareceu na lista.",
        ],
      },
      {
        title: "Encontrar documento",
        steps: [
          "Escolha a aba de tipo documental.",
          "Use busca por título, campanha, ponto ou status.",
          "Ajuste a ordenação numérica ou alfabética quando necessário.",
        ],
      },
      {
        title: "Compartilhar ou baixar",
        steps: [
          "Marque um ou mais documentos.",
          "Use Compartilhamento, Copiar links ou Download.",
          "Para abrir só um item, use o ícone de visualização na linha.",
        ],
      },
    ],
    controls: [
      { label: "Abas", detail: "Filtram por Plano de trabalho, Relatórios, Resultados, Apresentações, Laudos, Mapas e Institucionais." },
      { label: "Busca", detail: "Localiza documentos por texto." },
      { label: "Ações por linha", detail: "Abrir, baixar, compartilhar, copiar link ou excluir." },
    ],
    notes: [
      "O arquivo permanece no armazenamento privado do Supabase e o acesso ocorre pelo aplicativo.",
      "Evite cadastrar planilhas neste módulo; planilhas pertencem ao módulo Dados.",
    ],
    troubleshooting: [
      {
        issue: "Arquivo recusado",
        action: "Confirme o formato aceito e tente enviar o arquivo novamente.",
      },
      {
        issue: "Documento não sincroniza",
        action: "Verifique se o app está em modo nuvem ou se o navegador manteve o armazenamento local.",
      },
    ],
    keywords: ["documentos", "arquivo", "relatorio", "laudo", "mapa", "supabase"],
  },
  {
    title: "Configurações",
    short: "Acesso, backups, diagnóstico e permissões",
    icon: LockKeyhole,
    purpose:
      "Concentra funções administrativas: pessoas autorizadas, matriz de privilégios, backups, atividade dos membros, diagnóstico, build e sincronização.",
    whenToUse: [
      "Use para cadastrar, editar ou remover pessoas autorizadas.",
      "Use para alterar categoria e permissões funcionais.",
      "Use para executar backups manuais do app e acompanhar backups automáticos do banco.",
      "Use para diagnosticar dados, ambiente local, versão e sincronização.",
    ],
    primaryTasks: [
      {
        title: "Gerenciar pessoas autorizadas",
        steps: [
          "Use o formulário Pessoas autorizadas para cadastrar nome, e-mail, instituição e categoria.",
          "Novos cadastros recebem um convite individual para definir a própria senha.",
          "Use editar para alterar nome, e-mail ou categoria.",
          "Use os controles de status, reenvio de convite e exclusão conforme a necessidade administrativa.",
        ],
      },
      {
        title: "Ajustar privilégios por categoria",
        steps: [
          "Abra Perfis e permissões.",
          "Revise as categorias Admin, Sanepar, Tecpar, UFPR e ATGC.",
          "Ative ou desative funções conforme a matriz operacional.",
          "Evite remover privilégio essencial de Admin para não bloquear a administração.",
        ],
      },
      {
        title: "Operar backups",
        steps: [
          "Use backup manual do APP apenas no localhost.",
          "O backup automático do BD roda diariamente às 12:15 no host configurado.",
          "A retenção mensal preserva os dias 01 e 15 e descarta os demais ao final do mês.",
          "Use restauração do BD com atenção, pois é fluxo administrativo sensível.",
        ],
      },
      {
        title: "Executar diagnóstico",
        steps: [
          "Abra o painel Diagnóstico.",
          "Clique em Verificar agora.",
          "Confira pontos, campanhas, documentos e backups.",
          "Se houver alerta, siga a orientação exibida ou revise o módulo de origem.",
        ],
      },
    ],
    controls: [
      { label: "Pessoas autorizadas", detail: "Cadastro, convite individual, categoria e status." },
      { label: "Backups", detail: "APP manual, BD automático, retenção e restauração." },
      { label: "Build & Sync Diagnostics", detail: "Mostra versão, commit, ambiente, pendências e sincronização." },
      { label: "Diagnóstico", detail: "Verifica integridade operacional dos dados principais." },
    ],
    notes: [
      "Em Regras, a versão exibida é a do software. Consulte Ciência e método para identificar a versão de cálculo.",
      "Configurações é área administrativa; alterações afetam a operação inteira.",
      "Cada painel respeita seu próprio privilégio: uma categoria pode entrar em Configurações vendo apenas o painel liberado, como só Pessoas autorizadas.",
      "Backups locais dependem de localhost e do host operacional configurado.",
      "O número de versão do software identifica a publicação do aplicativo.",
    ],
    troubleshooting: [
      {
        issue: "Botões de backup desabilitados",
        action: "Acesse pelo localhost no host operacional.",
      },
      {
        issue: "Usuário não acessa função",
        action: "Confira a categoria em Pessoas autorizadas e a matriz de privilégios.",
      },
      {
        issue: "Diagnóstico com alerta",
        action: "Abra o módulo indicado pelo card e corrija a fonte de dados.",
      },
    ],
    keywords: ["configuracoes", "usuarios", "permissoes", "backup", "diagnostico", "versao"],
  },
];

export const generalTopics = [
  {
    title: "Como usar esta Ajuda",
    body: "As regras em destaque no alto valem para toda a equipe. Selecione um módulo na coluna lateral para ver rotinas, controles, regras e solução de problemas. A busca encontra tópicos por módulo, ação ou palavra-chave. O botão “?” de cada tela abre a ajuda daquela tela.",
  },
  {
    title: "Fluxo básico do app",
    body: "Central de dados alimenta o sistema: o campo é registrado no celular, em Central de dados › Diário de campo, mesmo sem sinal. Início mostra a visão geral, Campanhas e resultados detalha o campo e os resultados de cada campanha e gera a planilha para o Biolog, Ciência e método explica o cálculo, Documentos guarda os arquivos oficiais e Configurações cuida de acesso, backups e diagnóstico.",
  },
  {
    title: "Onde editar informações",
    body: "Edite planilhas e registros em Central de dados, documentos em Documentos e usuários em Configurações. Telas de consulta, como Início e Campanhas e resultados, evitam edição direta para preservar rastreabilidade.",
  },
];

/** Tela de origem (?tela=/rota) → módulo da Ajuda aberto diretamente. */
export function helpModuleForPath(path: string | null) {
  if (!path) return null;
  if (path === "/") return "Início";
  if (path === "/campanhas/campo") return "Campanhas e resultados";
  if (path === "/campanhas/resultados") return "Campanhas e resultados";
  if (path.startsWith("/resultados/")) return "Ciência e método";
  if (path === "/dados/diario-de-campo") return "Diário de campo";
  if (path === "/acoes-pontuais" || path === "/dados/acoes-pontuais") return "Atividades complementares";
  if (path === "/dados" || path.startsWith("/dados/")) return "Central de dados";
  if (path === "/documentos") return "Documentos";
  if (path === "/governanca") return "Configurações";
  return null;
}

/** Módulo da Ajuda correspondente à rota, ou null. */
export function findHelpModuleForPath(path: string | null) {
  const title = helpModuleForPath(path);
  return title ? helpModules.find((module) => module.title === title) ?? null : null;
}
