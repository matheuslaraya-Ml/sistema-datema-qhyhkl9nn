// SPEC-F1-002 task a263a4a1 — correção 2026-10-08: confiança desconhecida é null.
// No PocketBase v0.36 campos number são não-nulos: vazio vira 0, então a API expunha
// confidence=0 nos eixos desconhecidos (525/525 registros), contra a SPEC (null).
// Este migration:
//   1. adiciona confidence_json (JSONField) — fonte ativa da confiança; JSON aceita null;
//   2. oculta a coluna number legado "confidence" (mantém dados, some da API/SDK);
// Nenhum registro existente é editado: o 0 legado pode ser default do campo, não valor real.
// A leitura (lib/priority.ts) trata confidence_json ausente/null como desconhecido e usa o
// legado apenas como fallback (0 legado = desconhecido). Down reverte os dois passos.
migrate(
  (app) => {
    const evaluations = app.findCollectionByNameOrId('priority_evaluations')

    if (!evaluations.fields.getByName('confidence_json')) {
      evaluations.fields.add(new JSONField({ name: 'confidence_json', maxSize: 2000 }))
    }

    const legacy = evaluations.fields.getByName('confidence')
    if (legacy) {
      legacy.hidden = true
    }

    app.save(evaluations)
  },
  (app) => {
    const evaluations = app.findCollectionByNameOrId('priority_evaluations')
    try {
      evaluations.fields.removeByName('confidence_json')
    } catch (_) {}
    const legacy = evaluations.fields.getByName('confidence')
    if (legacy) {
      legacy.hidden = false
    }
    evaluations.listRule = "@request.auth.id != ''"
    evaluations.viewRule = "@request.auth.id != ''"
    evaluations.createRule = null
    evaluations.updateRule = null
    evaluations.deleteRule = null
    app.save(evaluations)
  },
)
