// SPEC-F1-005 task 881009bc — máquina de estados da Fase 1 (SPEC, seção
// "Máquina de estados, recomendação e tempo"): o enum de opportunities.status
// nasceu com só "Nova" (F1-001); esta migração é ADITIVA e adiciona os estados
// do fluxo previstos na SPEC. Nenhum dado é alterado; "Nova" permanece válida.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('opportunities')
    for (const field of collection.fields) {
      if (field.name === 'status') {
        field.values = [
          'Nova',
          'Prioridade sugerida',
          'Aguardar validação humana',
          'Em confirmação oficial',
          'Em análise',
          'Aguardar decisão',
          'Prosseguir',
          'Aguardar',
          'Não priorizada',
          'Impugnar',
          'Encerrada',
        ]
      }
    }
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('opportunities')
    for (const field of collection.fields) {
      if (field.name === 'status') {
        field.values = ['Nova']
      }
    }
    app.save(collection)
  },
)
