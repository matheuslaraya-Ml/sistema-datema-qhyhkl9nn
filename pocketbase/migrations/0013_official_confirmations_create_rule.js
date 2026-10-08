// SPEC-F1-003 task 17a7c529 — correção: createRule por papel em official_confirmations.
// Com createRule null (superuser-only), o PocketBase nega a requisição NA REGRA, antes de
// o hook onRecordCreateRequest rodar (comprovado no E2E: 403 "Only superusers" mesmo com
// hook carregado). A criação passa a ser permitida por papel na regra; a validação fina
// (estado canônico, URL http/https apenas referência, status observado, motivo de
// indisponibilidade, conferente/data a partir do auth) continua no hook.
// Update/delete permanecem fechados: conferência registrada é imutável (RN-13).
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('official_confirmations')
    collection.createRule =
      "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')"
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('official_confirmations')
    collection.createRule = null
    app.save(collection)
  },
)
