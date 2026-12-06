# Vérifier une régression contre sa cause d’origine { #verify-a-regression-against-its-original-cause }

L’agent dit qu’il a corrigé la CLI. Lance le même check sur l’ancien commit et sur le fix. Ici, l’ancienne CLI renvoie une chaîne alors que ses clients attendent un nombre. Le fix renvoie un entier, et la sortie texte d’origine doit continuer à marcher. Un check protégé suffit à vérifier les deux.

Dans le profil d’admission, tu peux ajouter un objet `oracle` au check. Le profil contient le SHA-256 de chaque source contrôlée par le mainteneur pour identifier les assertions et les fixtures. Donne les chemins relatifs au repo et couvre toutes les entrées qui définissent ces assertions. Utilise les vrais digests des fichiers approuvés. L’exemple ci-dessous omet les autres champs du check.

```json
{
  "format": "kiros.cases.v1",
  "cases": ["count-type", "text-mode"],
  "sentinels": ["text-mode"],
  "regression": {"case_id": "count-type", "failure_id": "row-type"},
  "sources": {"checks/report_contract.py": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}
}
```

Dans l’exemple de CLI fourni, le superviseur contrôle les deux assertions. Le champ optionnel `black_box` donne le nom d’un fichier JSON dans `sources`. Chaque cas enrôlé définit ses arguments et soit le `stdout` exact, soit des `json_fields` typés. Seul le cas de régression déclare `original_failure` pour identifier la sortie d’origine.

Kiros lit et hashe le fichier, lance la CLI enrôlée séparément pour chaque liste d’arguments et compare son stdout dans le superviseur. Un vérificateur supervisé fournit au sous-processus un checkout en lecture seule. Un code de sortie non nul, un type JSON incorrect, une réponse texte différente, une sortie trop grosse ou un pin d’assertion modifié empêchent une observation passante. Le verdict vient du superviseur, indépendamment du test runner de la révision candidate. [Profil](../../examples/pack/profile.json) · [Fichier de cas épinglé](../../examples/pack/fixture/report-cases.json)

Si le driver enrôlé fournit son propre inventaire de cas protégés, il suit ce contrat.

Le driver produit un seul objet JSON UTF-8 sur le flux capturé. Il renseigne `ready` une fois la fixture démarrée. Chaque cas nommé apparaît une seule fois. Le code de sortie vaut zéro si tous les cas passent et est non nul si une assertion échoue. Une régression qui échoue fournit l’ID d’échec stable qui distingue la cause attendue d’un problème d’infra ou d’un autre bug. Le worker conserve jusqu’aux 24 000 derniers octets de chaque sortie. Garde le rapport dans cette limite.

```json
{"format":"kiros.cases.v1","ready":true,"cases":[{"id":"count-type","status":"fail","failure_id":"row-type"},{"id":"text-mode","status":"pass"}]}
```

Le contrôleur vérifie les hashes des sources enrôlées avant et après chaque invocation et lit les deux inventaires. Pour une régression, seul le cas enrôlé doit échouer sur la baseline, pour la cause définie. Toutes les sentinelles positives doivent passer. Pour vérifier qu’un comportement est préservé, omets `regression` et pars d’une baseline entièrement verte. La révision candidate doit conserver l’inventaire complet, passer chaque cas et sortir avec succès. Un cas manquant indique une perte de couverture. Une sentinelle qui se met à échouer indique une régression. Un échec au démarrage, une cause initiale différente ou des assertions modifiées ne peuvent pas établir que le fix marche. La preuve contient les sorties de la baseline et de la révision candidate, la couverture, le verdict et une commande de replay.

Une commande générique enregistre quand même son code de sortie et son résultat. Sans inventaire protégé, un échec sur la baseline reste de cause inconnue et la couverture n’est pas évaluée. Une preuve indépendante demande un vérificateur autorisé, la définition du check admise et son environnement. Le superviseur local en mode médié isole ses processus enfants au niveau de l’OS. L’auteur du check s’assure que le driver couvre le comportement produit concerné. [Parcours utilisateurs](user-journeys.md) · [Schéma du profil](../../contracts/profile.schema.json)

Un oracle peut enregistrer de la dette existante via `known_failures`, une map entre chaque ID de cas et son ID d’échec exact. La révision candidate peut garder ou corriger cette dette. Un changement d’identité d’échec, une sentinelle cassée, un cas enrôlé manquant ou un nouveau cas en échec produisent des observations distinctes. Dans un oracle black-box, fournis la sortie historique correspondante dans `original_failure` pour chaque cas rouge enrôlé.

## Rejoue un nouveau test de régression { #replay-a-newly-written-regression-test }

Pour un check assigné, configure `regression_overlay` avec `test_paths` et `failure_marker`. Relie un critère de l’objectif à ce check. Le worker prend les fichiers de test enrôlés dans la révision candidate et lance le check sur l’ancien produit dans un checkout jetable. Il restaure la révision candidate et rejoue la même commande. Les deux sorties sont jointes à l’observation. Un test absent ou un échec sur la baseline sans le marqueur attendu ne prouve pas une régression.

```json
{
  "test_paths": ["tests/test_report_cli.py"],
  "failure_marker": "row_count must be an integer"
}
```

Ce check montre si le nouveau test détecte le comportement signalé. Pour contrôler les assertions séparément, utilise un oracle enrôlé ou une CI protégée.
