# Triage et choix du playbook

Dans **New objective**, donne le résultat attendu, les contraintes et les décisions déjà prises. Joins ta spec si elle est prête. L’agent de triage examine le repo et les travaux en cours avant de proposer une suite.

<figure class="doc-flow">
<figcaption>Orienter la demande selon le constat</figcaption>
<dl class="route-tree">
<div><dt>Fonctionnalité disponible</dt><dd>Montrer comment l’utiliser <code>available</code></dd></div>
<div><dt>Travail en cours</dt><dd>Lier l’objectif existant <code>existing</code></dd></div>
<div><dt>Bug non reproduit</dt><dd>Documenter les essais et les limites <code>unreproduced</code></dd></div>
<div><dt>Bug reproduit</dt><dd>Prévoir un correctif et un test de régression <code>reproduced</code></dd></div>
<div><dt>Décision produit en suspens</dt><dd>Demander un arbitrage, puis reprendre le triage <code>decision</code></dd></div>
<div><dt>Incertitude technique</dt><dd>Tester une piste, puis reprendre le triage <code>prototype</code></dd></div>
<div><dt>Une livraison cohérente</dt><dd>Mettre un objectif en file <code>objective</code></dd></div>
<div><dt>Plusieurs résultats autonomes</dt><dd>Soumettre un plan à validation <code>initiative</code></dd></div>
</dl>
</figure>

## Qui décide de quoi ?

| Question | Qui répond | Conséquence |
| --- | --- | --- |
| Y a-t-il du travail à lancer ? | `kiros-triage` | Les preuves peuvent suffire à répondre, renvoyer vers un objectif existant ou révéler une info manquante. |
| Combien de résultats veux-tu valider séparément ? | L’agent de triage, puis toi pour une initiative | Un seul responsable peut planifier plusieurs étapes. Des livraisons distinctes peuvent partager un plan. |
| Comment réaliser chaque objectif ? | Son responsable avec `poteto-mode` | Le playbook retenu définit la méthode et les preuves attendues. |

Utilise `investigation` pour expliquer un comportement, `prototype` pour tester une idée et `bug-fix` pour un défaut reproductible. Une `feature` peut réunir migration, UI et tests dans une seule livraison. Le livrable de `multi-phase-plan` est un plan. Il faut ensuite valider son exécution.

## Choisir quand démarrer

**Start work automatically after triage** est coché par défaut pour les objectifs simples éligibles. Décoche-le pour examiner les preuves avant le lancement. **Advanced options → Direct objective** permet de passer le triage si tu sais déjà quoi lancer.

Un follow-up peut changer le playbook. Un changement de runtime reprend le travail en cours au dernier checkpoint.

[Playbooks](playbooks.md) · [Valider une initiative](initiatives.md) · [Changer de responsable](coordination.md)

## Inspecter une orientation

Lis la révision, la justification et les preuves via `request.get`. Seuls `objective` et `reproduced` passent par `request.admit`. Pour un prototype, il reste à décider quelle expérience lancer. [API](api.md#orchestration)


## Diagnostiquer des notifications en double

Pour analyser des alertes en double, rejoue le même événement, compare les identifiants et note la version testée. Vérifie le flux côté serveur et le comportement avec deux onglets ouverts. Si les essais échouent, garde le statut *non reproduit* et demande la séquence qui manque. Si un correctif existe déjà sur main, vérifie la version installée.

Une question de produit peut bloquer une seule partie du travail. Par exemple, la durée de conservation des alertes lues ne devrait pas empêcher de reproduire un doublon.
