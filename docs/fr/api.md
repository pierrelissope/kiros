# Référence API

Envoie une requête JSON à `kiros api` depuis le dépôt. Les mêmes méthodes sont disponibles avec `POST /api` sur le socket de `kiros serve`.

```sh
echo '{"method":"objective.add","params":{"intent":"Examiner les tests","delivery":"report"}}' | kiros api
```

| Méthode | Paramètres (optionnels entre crochets) | Résultat |
| --- | --- | --- |
| `project.inspect` | — | Pratiques existantes ou suggérées |
| `project.configure` | practices, [previous] | Enregistre delivery, checks et instructions. Pour une mise à jour, fournis les pratiques lues précédemment. |
| `objective.add` | intent, [delivery], [id], [source] | Ajoute la demande à la file. Réutilise le même ID pour réessayer la même demande. |
| `objective.list` | — | File dans l’ordre d’ajout |
| `objective.get` | id | Objectif, notes et versions des résultats |
| `objective.start` | id | Copie de travail et pratiques retenues |
| `objective.finish` | id, body | Vérifie le commit et enregistre la revue ou le rapport Markdown |
| `result.get` | id, [number] | Revue, commits, patch et sorties des vérifications |
| `result.publish` | id | Ouvre ou met à jour la draft PR |
| `objective.note` | id, text, [kind] | Ajoute une observation. Utilise `friction` pour une difficulté récurrente. |
| `improvement.list` | — | Regroupe les difficultés par description. Relie un objectif de suivi avec `source`. |

Les livraisons possibles sont `patch`, `report` et `pr`. Un résultat contient le format du patch dans `patchEncoding` (`utf8` ou `base64`). `kiros patch ID` produit directement les octets du patch. `stale` vaut vrai si le commit de la copie de travail a changé, et null si Kiros ne peut pas le lire. Fournis `number` pour consulter une version précédente.

La publication exige des vérifications réussies, une origine GitHub, le droit de pousser et une CLI `gh` authentifiée. Après une modification, termine à nouveau l’objectif pour vérifier le nouveau commit. [Construire un client](construire.md)
