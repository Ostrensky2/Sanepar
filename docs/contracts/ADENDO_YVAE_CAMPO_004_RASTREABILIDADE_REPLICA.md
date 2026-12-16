# Adendo YVAE-CAMPO-004: rastreabilidade por réplica (volume conferido, filtração, condição da água, confirmação do ponto)

Data: 11/12/2026. Origem: projeto Yva'e (Sanepar), a pedido do Antonio depois da reunião de 11/12/2026 sobre rastreabilidade entre campo, laboratório e dados.

Situação: **publicado no Yva'e em 16/12/2026, na versão 2.2.0**. Este adendo descreve o que o item da fila passa a levar a partir dessa versão. As chaves novas só aparecem em coleta registrada depois da publicação; amostra anterior sai exatamente como saía.

## Por que

O laboratório quer relacionar, réplica por réplica, o volume filtrado, o tempo de filtração e a turbidez da água com a inibição da PCR. O Yva'e passa a registrar isso em campo e a mandar junto com a amostra.

## O que muda no item (contrato `yvae-biolog/1`, mesmo nome, mesma versão de hash)

Cinco campos OPCIONAIS da réplica e da condição da água, mais um da confirmação do ponto (seção própria, abaixo). Cada um só aparece quando a equipe preencheu. Item sem eles sai exatamente como saía, com o mesmo `contentHash`: nenhuma amostra já importada volta para a fila por causa desta mudança.

Dentro de `payload.sample`:

```json
"quantity": 180,
"quantityUnit": "mL",
"quantityConfirmed": true,
"filtration": { "startTime": "13:36", "endTime": "13:55" },
"notes": "Filtro entupiu aos 180 mL"
```

Dentro de `payload.collection`:

```json
"turbidityVisual": "muito_turva",
"rainLast24h": "forte"
```

| Campo | Valores | Significado |
|---|---|---|
| `sample.quantityConfirmed` | `true`, `false` ou ausente | `true`: a equipe conferiu no frasco ou digitou o volume que está em `quantity`. `false`: ficou o valor que o app sugere (250 mL para água e branco), ninguém conferiu. Ausente: amostra gravada antes da regra, não se sabe. |
| `sample.filtration.startTime` / `endTime` | `"HH:MM"` (hora local do aparelho) ou `null` | Começo e fim da filtração desta réplica. O objeto só vem quando pelo menos uma das horas foi anotada; `endTime` pode vir `null`. Só em água e branco. |
| `sample.notes` | texto, até 500 caracteres | Observação da réplica (filtro entupiu, trocou de filtro, derramou). |
| `collection.turbidityVisual` | `clara`, `pouco_turva`, `turva`, `muito_turva` | Turbidez da água a olho, no ponto. Vale para todas as amostras do ponto. |
| `collection.rainLast24h` | `nao`, `fraca`, `forte`, `nao_sei` | Chuva nas últimas 24 horas no ponto. |

A turbidez medida com turbidímetro não muda: continua em `parameters`, parâmetro `turbidity` (NTU), `biologColumn: "Turbidez"`.

## Confirmação do ponto (sexto campo opcional)

No Yva'e, o GPS passa a só sugerir o ponto da campanha mais próximo: a pessoa confirma ou escolhe outro na lista, e coleta fora do raio do ponto (2.000 m por padrão, com exceção por ponto) só é salva com justificativa. O item leva o resultado dessa conferência dentro de `payload.collection`:

```json
"pointCheck": {
  "plannedDistanceM": 3403,
  "radiusM": 2000,
  "outsideRadius": true,
  "choice": "sugestao_gps",
  "justification": "Acesso ao ponto planejado fechado; coleta na ponte mais próxima"
}
```

| Campo | Valores | Significado |
|---|---|---|
| `pointCheck.plannedDistanceM` | inteiro, em metros | Distância entre a coordenada registrada (`collection.latitude` / `longitude`) e a coordenada planejada do ponto. |
| `pointCheck.radiusM` | inteiro, em metros, ou `null` | Raio do ponto que valia quando a distância foi medida. |
| `pointCheck.outsideRadius` | `true` ou `false` | `true`: a coleta foi registrada fora do raio, já descontada a precisão do GPS. |
| `pointCheck.choice` | `sugestao_gps`, `lista` ou `null` | Como o ponto foi definido: a equipe confirmou a sugestão do GPS, ou escolheu na lista. |
| `pointCheck.justification` | texto, até 500 caracteres, ou `null` | Justificativa de quem coletou fora do raio (ou o motivo da realocação, quando o ponto foi marcado como realocado). |

O objeto só vem quando o registro tem a distância medida. Registro anterior à regra, importado de planilha, de ponto sem coordenada planejada ou com coordenada copiada do planejamento sai sem `pointCheck`, com o mesmo `contentHash` de antes.

## Regras para o Biolog

1. Trate a ausência de qualquer um desses campos como "não informado". Não invente `false` nem texto vazio.
2. `quantity` continua sendo o volume da amostra e continua indo para o volume filtrado da amostra no Biolog. `quantityConfirmed` é a qualidade desse número: guarde junto e mostre "volume não conferido" quando vier `false`. Quando vier ausente (amostras antigas), o Yva'e mostra "não conferido" se o volume é igual ao padrão (250 mL) e "conferido" se é diferente; o Biolog pode adotar a mesma leitura.
3. Guarde `filtration`, `notes`, `turbidityVisual` e `rainLast24h` como metadados da amostra e da coleta, visíveis na ficha da amostra e disponíveis para a análise de inibição. A duração em minutos é `endTime - startTime` (mesmo dia; o Yva'e não aceita fim antes do começo).
4. O `contentHash` cobre o `payload` como veio, já com os campos novos quando existirem. No recibo, devolva o hash exatamente como recebido. Se o Biolog recalcula o hash, use o `payload` como recebido, sem tirar chaves que não conhece.
5. Quando a equipe conferir um volume, anotar a filtração ou marcar a turbidez depois do recibo, a amostra volta para a fila com `previousReceipt` preenchido, como qualquer correção. Marcar a turbidez ou a chuva de um ponto faz voltar todas as amostras daquele ponto. Isso é esperado: atualize os metadados e devolva novo recibo, sem criar amostra nova.
6. Na planilha de exportação (caminho antigo), esses dados vão em `Observações`: `Volume conferido` ou `Volume não conferido`, `Filtração: 09:12 a 09:31 (19 min)`, `Observação da réplica: …`, `Turbidez visual: Muito turva`, `Chuva nas últimas 24 h: Chuva forte`. `Volume Filtrado (mL)` continua com o volume.

7. `pointCheck` é metadado da coleta: guarde e mostre na ficha da coleta. Quando `outsideRadius` vier `true`, mostre a distância e a justificativa para quem confere. A conferência de duplicata do Biolog (mesma data a menos de 200 m, mesmo SIA) continua valendo como está: `pointCheck` não substitui nenhuma guarda. Ausente = não informado.

## Critérios de aceite adicionais

10. Um item com os cinco campos é importado e os cinco aparecem na amostra no Biolog.
11. Um item sem nenhum deles é importado como hoje, e o hash conferido é o mesmo de antes.
12. Uma amostra já importada que volta com `quantityConfirmed: true` é tratada como correção (mesma amostra, metadado atualizado), não como duplicata.
13. Um item com `pointCheck.outsideRadius: true` é importado e a distância, o raio e a justificativa aparecem na coleta no Biolog. Um item sem `pointCheck` é importado como hoje.

## O que NÃO muda

- Nome do contrato (`yvae-biolog/1`), autenticação, fila, recibos e estados.
- `sampleCode` e `manualCode`.
- A parte D da DIRETRIZ_ENTRADA_UNICA_BIOLOG_001 (anunciar `biolog-intake/1` e mandar `point.code`) continua pendente no Yva'e e não faz parte deste adendo.
- O código pré-impresso do tubo (AM-NNNNNNN-D) não faz parte deste adendo.
