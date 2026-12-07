# Comment ça marche

Un objectif décrit le résultat que tu attends et la forme sous laquelle tu veux le recevoir. Ton agent réalise le travail. Kiros garde la file des demandes, leurs copies de travail et les éléments nécessaires à la revue.

| Étape | Ce qui se passe |
| --- | --- |
| Mise en file | La CLI ou l’agent enregistre la demande dans SQLite. Une autre session peut la reprendre. |
| Démarrage | Kiros mémorise le commit de départ et les pratiques du projet. L’agent travaille dans une copie Git séparée et utilise les playbooks ou sous-agents de son choix. |
| Vérification | L’agent committe ses changements et rédige sa revue. Kiros exécute les contrôles dans une copie propre, puis enregistre patch, revue et sorties des vérifications. Un échec donne le statut `needs_attention`. |
| Livraison | Tu lis une version précise du résultat. Pour une PR, sa description contient la revue et le commit vérifié. Après une modification, l’agent vérifie le nouveau commit avant de mettre à jour la PR. |

## Changer une pratique

Pour un projet Bun avec lockfile et script de test, `.kiros/factory.json` peut contenir ces choix.

```json
{
  "delivery": "pr",
  "checks": ["bun install --frozen-lockfile", "bun run test"],
  "instructions": "Suis docs/review.md. Explique les changements de format d’export."
}
```

Les commandes s’exécutent dans l’ordre avec les droits de ton utilisateur. Prévois l’installation des dépendances nécessaires dans une copie propre. L’agent déduit les risques de régression de la demande et du projet. Chaque objectif capture les pratiques à son démarrage.

## Retrouver les données

La CLI, le skill et le serveur local appellent le même cœur. Il conserve objectifs, notes et versions des résultats dans une base SQLite sous `kiros-core/` dans le dossier Git commun. Les copies de travail locales y accèdent. Les autres clones reçoivent les pratiques versionnées dans Git. [Construire sur l’API](construire.md)
