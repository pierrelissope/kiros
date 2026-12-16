# Dépendances et décisions

Choisis la preuve dont l’objectif suivant a besoin. Les conditions se cumulent. Le responsable peut démarrer quand elles sont toutes remplies, qu’une place se libère et que le lancement est autorisé.

<figure class="doc-flow">
<figcaption>Cinq objectifs, trois chemins vers la QA globale</figcaption>
<div class="dependency-map">
<div><div><strong>A · Maquette</strong>Accord humain</div><div><strong>B · API</strong>PR fusionnée</div><div><strong>E · Migration</strong>Autonome</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V36 M50 0V15H130V36 M150 0V19H170V36 M250 0V36"/></svg>
<div><div><strong>D · Préférences</strong>Attend A</div><div><strong>C · Inbox</strong>Attend A et B</div><div><strong>E avance</strong>En parallèle</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V18H250V0 M150 0V36"/></svg>
<div><strong>QA globale sur la branche cible</strong>Après intégration de C, D et E</div>
</div>
</figure>

## Quelle condition choisir ?

| Option | Preuve attendue |
| --- | --- |
| `--after A` | A a un résultat vérifié, prêt pour la review ou déjà accepté. |
| `--done A` | Le résultat a été accepté. |
| `--merged A` | GitHub confirme le merge de la dernière PR liée. |
| `--integrated A` | Le commit vérifié figure dans l’historique du point de départ envisagé. |
| `--signal A contract` | Un producteur a enregistré ce signal et sa justification. |

Les quatre premières conditions exigent une review à jour et, si nécessaire, un verdict indépendant favorable. Pour ready, done et integrated, le checkout amont doit encore correspondre au commit vérifié. Un signal peut arriver avant la livraison. Une décision amont en attente peut encore le bloquer.

## Attendre la validation du design et le merge de l’API

```sh
kiros add "Implémenter l’interface" --id ui --done design --merged api
kiros wait ui
```

Avant le démarrage, `kiros depend ui --done design --merged api` **remplace** toute la liste. Au lancement, Kiros revérifie les conditions et enregistre les preuves. Un squash peut satisfaire `--merged` tout en laissant le commit initial hors de la branche cible. Pour `--integrated`, vérifie le résultat dans cet historique.

Pour un choix humain, limite la décision à l’étape concernée. Les étapes qui en dépendent attendent, les autres avancent. Ajouter du contexte laisse la question ouverte. Réponds dans l’[Inbox](web.md).

[Commandes et signaux](coordination.md) · [Conditions de review](reviews.md)

## Modifier et diagnostiquer

Sur le Web, ouvre un objectif en file d’attente et choisis **Add prerequisite**. Avec l’[API](api.md), lis `objective.get` et passe la valeur courante de `gate.waitsFor` dans `previous` à `objective.dependencies`. Pour `ui`, le nouveau `waitsFor` ressemble à ceci.

```json
[{"id":"design","when":"done"},{"id":"api","when":"merged"}]
```

Kiros refuse les cycles. Dès que l’objectif démarre ou émet un signal, ses dépendances sont figées. Un check en échec ou un objectif amont arrêté bloque les conditions liées à un résultat. Un signal déjà enregistré peut encore compter si aucune décision n’est en attente. Consulte `kiros show ui` avant de modifier le plan. Le démarrage conserve ses preuves même si la situation change ensuite.
