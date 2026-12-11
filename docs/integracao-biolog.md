# Conexão Yva'e → Biolog (amostras de campo com recibo)

Atualizado em 29/11/2026 (versão 2.1.9). Contrato **`yvae-biolog/1`**. O Biolog busca no Yva'e, quando um administrador, coordenador ou a supervisora toca em "Importar do Yva'e" (sem busca agendada), as amostras de campo com os dados e metadados da coleta (coordenadas, data e hora, ponto, equipe, condições) e os parâmetros ambientais medidos no ponto (pH, oxigênio dissolvido, temperatura...), cria a entrada delas no módulo de amostras e devolve um recibo por amostra. Publicada em 29/11/2026 (2.1.7); API ligada em produção às 10:50 de 29/11 (horário de Brasília); falta registrar o cliente do Biolog.

A amostra conta como **importada** quando o Biolog grava a entrada dela e o Yva'e aceita o recibo. Até lá ela continua na fila.

## O que foi acrescentado

| Arquivo | Papel |
|---|---|
| `supabase/migrations/20261211150000_field_point_confirmation.sql` | GPS com confirmação (dezembro de 2026): colunas opcionais `planned_distance_m`, `point_radius_m`, `point_choice` e `point_distance_reason` no registro de campo. O item entregue ao Biolog passa a levar `collection.pointCheck` quando o registro tem a distância. Só acrescenta. Aplicar depois da 20261211120000. |
| `supabase/migrations/20261211120000_field_replica_volume_condition.sql` | Rastreabilidade por réplica (dezembro de 2026): colunas opcionais `quantity_confirmed`, `filtration_start_time`, `filtration_end_time` e `notes` na amostra; `water_turbidity` e `rain_last_24h` no registro de campo. O item entregue ao Biolog passa a levar esses dados quando preenchidos. Só acrescenta. |
| `supabase/migrations/20261129150000_field_diary_samples_manual_code.sql` | Coluna opcional `manual_code` na amostra (código manual do frasco) e o campo `manualCode` no item entregue ao Biolog. Só acrescenta. |
| `supabase/migrations/20261129120000_biolog_sample_handoff.sql` | Esquema `private`: clientes do Biolog (só hash do segredo), situação de cada amostra no destino (`field_sample_handoffs`), histórico de recibos e auditoria. Funções `biolog_*` só para `service_role`. Trava: amostra no Biolog não pode ser apagada. Não altera dado existente nem a conexão do Tape. |
| `src/lib/integrations/biolog/protocol.ts` | Projeção pura de cada amostra para o contrato, hash do conteúdo e validação dos recibos. |
| `src/lib/integrations/biolog/handler.ts` | A API: fila e recibos. |
| `src/app/api/integrations/biolog/[...path]/route.ts` | Rota da API. |
| `src/app/api/field-diary/samples/route.ts` | Mostra a situação no Biolog e recusa retirar amostra que já está lá. |
| `src/components/field-diary/samples-panel.tsx`, `view.tsx` | Selo da amostra: “Já importada pelo Biolog em dd/mm” (correções no Biolog), “correção pendente de envio”, “Aguardando conferência no Biolog: motivo”, “Recusada pelo Biolog: motivo”, “Recebida no laboratório”. |
| `src/app/api/field-diary/biolog-pending/route.ts`, `src/components/field-diary/biolog-pending-notice.tsx` | Aviso no alto do Diário de campo e das Campanhas com as amostras aguardando conferência ou recusadas, o motivo e o atalho para o registro (2.1.9). Só leitura. |
| `src/lib/help-content.ts` | Regra nova na Ajuda, em “Regras para toda a equipe”. |

## Autenticação

Servidor a servidor. O Biolog manda `Authorization: Basic base64(clientId:segredo)` em toda chamada; o Yva'e guarda só o SHA-256 do segredo. Não há tela de consentimento nem token a renovar. A busca é só manual, pelo botão no Biolog. Para cortar o acesso, desative o cliente (abaixo). Cada leitura e cada lote de recibos fica em `private.biolog_audit`.

## API

Base: `https://<Yva'e>/api/integrations/biolog`. Respostas JSON, sem cache. Erro: `{ contract, code, retryable }`.

### `GET /samples/queue?cursor=&limit=`

Amostras sem recibo do Biolog, recusadas (voltam sempre, para nova tentativa) ou com algo mudado depois do recibo. `limit` de 1 a 500 (padrão 200). Leia até `complete: true`, passando `nextCursor`.

```json
{
  "contract": "yvae-biolog/1",
  "issuer": "https://sanepar-blue.vercel.app",
  "asOf": "2026-11-29T12:00:00.000Z",
  "complete": false,
  "nextCursor": "WyIyMDI2LTExLTI4…",
  "items": [
    {
      "sourceId": "5faa0e4d-ef84-4d88-86c1-59359a42a5c5",
      "sampleCode": "YVA-0174-281126-1335-AG1",
      "hashVersion": "yvae-canonical-json/1",
      "contentHash": "3b1f…(64 hex)",
      "sourceUpdatedAt": "2026-11-28T16:45:00+00:00",
      "previousReceipt": null,
      "payload": {
        "sample": {
          "code": "YVA-0174-281126-1335-AG1", "projectCode": "YVA", "type": "water", "category": "AMOSTRA",
          "sequence": 1, "depthM": 0, "quantity": 200, "quantityUnit": "mL", "specification": null,
          "conservation": "LONGMIRE", "preservative": null, "packaging": "Criobox", "boxPosition": "A1",
          "manualCode": "174-R1"
        },
        "collection": {
          "fieldRecordId": "…", "campaignId": "…", "campaignName": "4ª Campanha - Primavera 2026", "campaignDay": 3,
          "date": "2026-11-28", "time": "13:35", "startedAt": "2026-11-28T16:30:00+00:00",
          "point": { "sia": "0174", "name": "Represa do Iraí", "municipality": "Pinhais" },
          "latitude": -25.41, "longitude": -49.11, "coordinateSource": "gps", "gpsAccuracyM": 4.2,
          "executionStatus": "executado", "relocationReason": null,
          "team": { "name": "Equipe A", "members": ["Rafaela", "Vilmar"] },
          "waterConditions": ["turva"], "weather": "nublado", "accessibility": "fácil",
          "occurrence": { "has": false, "type": null, "description": null }
        },
        "parameters": [
          { "parameterId": "ph", "label": "pH", "value": 7.1, "unit": null, "depthM": 0, "measuredTime": "13:40", "equipment": "Sonda", "biologColumn": "pH" },
          { "parameterId": "dissolved_oxygen", "label": "Oxigênio dissolvido", "value": 6.8, "unit": "mg/L", "depthM": 0, "measuredTime": "13:40", "equipment": "Sonda", "biologColumn": "Oxigênio Dissolvido" }
        ],
        "photos": [{ "bucket": "photos", "path": "…", "caption": "Margem", "fileName": "a.jpg", "uploadedAt": "…" }]
      }
    }
  ]
}
```

Regras do item:

- `type`: `water`, `blank`, `plankton`, `soil`, `air`, `tissue`. O branco de campo vem com `category: "BRANCO"`.
- `depthM`: `0` = superfície; `null` = não informada. Não são a mesma coisa.
- `conservation`: um de `ALCOOL_COM_CONGELAMENTO`, `ALCOOL_SEM_CONGELAMENTO`, `LONGMIRE`, `SILICA`, `FILTRO_CONGELADO`, `FILTRO_EM_ALCOOL_COM_REFRIGERACAO`, `FILTRO_EM_ALCOOL_SEM_REFRIGERACAO`, `AMOSTRA_BRUTA_RESFRIADA`, `AMOSTRA_BRUTA_CONGELADA`, `OUTRO` (texto em `preservative`).
- `parameters`: todos os parâmetros medidos no ponto (registro de campo) da amostra, em todas as profundidades; a mesma lista vai em todas as amostras do ponto.
- `photos`: só a referência; o arquivo não vai nesta versão.
- `sampleCode` é o código da etiqueta e deve ser o código definitivo no Biolog. Formatos aceitos: `YVA-0136-071126-0905-AG1` (atual) e `YVA-071126-0136-AG1` (até 13/11/2026).
- `manualCode` é o código que a equipe escreveu à mão no frasco ou no filtro, o "Código manual" do Yva'e (até 24 caracteres; `null` quando não usou). É um código ALTERNATIVO da mesma amostra, associado ao `sampleCode`: guarde-o como identificador secundário e use-o na busca, nunca como código definitivo. Só é único dentro do registro de campo (ponto + dia); o mesmo código manual pode se repetir em outro ponto. Não é o "Código de Campo": esse nome continua sendo o do código completo (`sampleCode`).
- Campos OPCIONAIS da rastreabilidade por réplica (a partir da versão que publicar a migração 20261211120000). Só aparecem quando a equipe preencheu; item sem eles sai exatamente como saía, com o mesmo `contentHash`. Trate a ausência como "não informado":
  - `sample.quantityConfirmed` (`true` ou `false`): `true` = a equipe conferiu no frasco ou digitou o volume de `quantity`; `false` = ficou o valor que o app sugere (250 mL). Ausente = amostra gravada antes da regra: não se sabe.
  - `sample.filtration`: `{ "startTime": "13:36", "endTime": "13:55" }`, hora local (HH:MM) do começo e do fim da filtração desta réplica; `endTime` pode vir `null`.
  - `sample.notes`: observação da réplica (até 500 caracteres), por exemplo "Filtro entupiu aos 180 mL".
  - `collection.turbidityVisual`: turbidez da água a olho, no ponto: `clara`, `pouco_turva`, `turva` ou `muito_turva`. A turbidez medida com aparelho continua em `parameters` (`turbidity`, NTU).
  - `collection.rainLast24h`: chuva nas últimas 24 horas no ponto: `nao`, `fraca`, `forte` ou `nao_sei`.
- Campo OPCIONAL da confirmação do ponto (a partir da versão que publicar a migração 20261211150000). Só aparece quando o registro tem a distância medida; registro antigo, importado de planilha ou de ponto sem coordenada planejada sai sem ele, com o mesmo `contentHash`:
  - `collection.pointCheck`: `{ "plannedDistanceM": 3403, "radiusM": 2000, "outsideRadius": true, "choice": "sugestao_gps", "justification": "Acesso ao ponto planejado fechado" }`. `plannedDistanceM` = metros entre a coordenada registrada e a planejada do ponto; `radiusM` = raio do ponto que valia na hora; `outsideRadius` = coleta fora do raio, já descontada a precisão do GPS; `choice` = `sugestao_gps` (a equipe confirmou a sugestão do GPS) ou `lista` (a equipe escolheu na lista), pode vir `null`; `justification` = texto de quem coletou fora do raio (ou o motivo da realocação), `null` quando não há.
- `sourceId` é a identidade estável da amostra no Yva'e: use-a como chave externa única, não o código nem a data.
- `contentHash` = SHA-256 do JSON canônico de `payload` (chaves em ordem, sem espaços). Muda quando qualquer dado do item muda.
- `previousReceipt` vem preenchido quando a amostra volta depois de um recibo: é uma correção (ou nova tentativa, se foi recusada). Não sobrescreva o que o laboratório já tem sem aceite.

### `POST /samples/receipts`

Corpo: `{ "receipts": [ … ] }`, de 1 a 500, um por amostra (sem repetir `sourceId`).

```json
{ "receipts": [
  { "sourceId": "5faa0e4d-…", "contentHash": "3b1f…", "state": "registrada", "consumerSampleId": "uuid no Biolog", "consumerCode": "YVA-0174-281126-1335-AG1" },
  { "sourceId": "…", "contentHash": "…", "state": "recusada", "reason": "Campanha sem correspondente no Biolog" }
] }
```

- `state`: `registrada` (entrada criada), `divergente` (já existia e o conteúdo novo difere; precisa de `reason`), `recusada` (precisa de `reason`; só para "Não importar" e Desfazer), `recebida_no_laboratorio` (chegada física, opcional, depois da `registrada`), `em_conferencia` (a partir da 2.1.9: o Biolog segurou a amostra para conferência humana, por possível duplicidade, campanha sem correspondente, data fora das fases ou dado faltando; precisa de `reason`, até 500 caracteres, dizendo qual trava disparou e qual amostra do Biolog parece ser a mesma).
- `em_conferencia` fica gravado como `recusada` com o motivo começando por `Em conferência no Biolog: ` (cortado em 500 caracteres). Por isso a amostra continua voltando na fila até receber `registrada` ou `recusada`, pode ser corrigida e retirada no Yva'e, e `previousReceipt.state` aparece como `recusada`. O Biolog que ainda manda `recusada` com esse prefixo (Yva'e 2.1.8 responde `400 invalid_receipt` para `em_conferencia`) tem o mesmo efeito. Nenhuma mudança no banco.
- `contentHash` tem de ser o do item lido. Se a amostra mudou desde a leitura, a resposta é `stale` e ela continua na fila.

Resposta: `{ "contract": "yvae-biolog/1", "results": [ { "sourceId": "…", "outcome": "accepted" | "stale" | "unknown" } ] }`.

Recibo aceito com `registrada`, `divergente` ou `recebida_no_laboratorio`: a amostra passa a contar como exportada (código, tipo e número congelados) e não pode mais ser apagada no Yva'e.

## Para ligar (por ambiente)

1. Aplicar a migração.
2. Definir `BIOLOG_INTEGRATION_ENABLED=true` e `BIOLOG_INTEGRATION_SECRET` (32 caracteres ou mais, aleatório; assina o cursor). `APP_ORIGIN` já existe.
3. Registrar o cliente do Biolog, por SQL (o segredo em claro vai só para o Biolog):

```sql
select public.biolog_client_register('<clientId, ex.: biolog-gia>', '<sha256 do segredo, hexadecimal>', true);
```

Para desligar: `select public.biolog_client_register('<clientId>', '<mesmo hash>', false);` ou retirar a variável.

## Limites conhecidos

- A fila percebe mudança pela hora de atualização da amostra, do registro de campo e das medições. Uma medição apagada sem nenhuma outra gravação no ponto só volta na próxima mudança do registro.
- A conexão não apaga nada no Biolog. Amostra que já está lá não pode ser retirada no Yva'e; amostra recusada ou em conferência pode.
- Depois de importada, a amostra ainda pode ser corrigida no Yva'e (o registro de campo serve a outras telas), mas a correção só chega ao Biolog como `divergente`, para aceite humano lá. O selo diz que as correções da amostra são feitas no Biolog.

## Verificação

`npx vitest run src/lib/integrations src/app/api/field-diary/samples src/app/api/field-diary/biolog-pending src/lib/field-samples-biolog.test.ts`. A migração foi conferida em Postgres 16 local: fila, recibo, congelamento do código, trava de exclusão, volta à fila depois de correção e saída da fila quando só o carimbo de hora mudou.
