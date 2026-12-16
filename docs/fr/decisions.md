# Décisions et validations

Demande une décision quand il faut une réponse pour continuer. Utilise `kiros context ID "…"` pour transmettre une information sans interrompre le travail.

| Portée | Comment débloquer |
| --- | --- |
| Étape | Réponds dans l’Inbox. Les étapes suivantes vérifient encore leurs autres prérequis. |
| Objectif | Résous la décision bloquante. Les objectifs en aval revérifient le résultat. |
| Initiative | Valide la révision exacte du plan. Les autorisations de lancer les responsables, les reviewers et la QA restent distinctes. |
| Livraison | Accepte la version éligible. La politique de merge reste applicable. |

## Décider dans l’inbox

`kiros inbox` affiche les éléments en attente dans les dépôts enregistrés de ton compte local, même en dehors d’un dépôt. L’agent consulte d’abord le code et réalise les tests à sa portée. S’il lui manque une décision humaine, il enregistre la question, ses recherches et sa recommandation. Dans une conversation active, il relaie la même référence. Réponds dans le chat via ton agent ou passe par la CLI.

| Action | Commande |
| --- | --- |
| Répondre et libérer les étapes concernées | `kiros -C CHEMIN_DU_DÉPÔT answer RÉF "ta réponse"` |
| Refuser et maintenir le blocage | `kiros reject RÉF "motif"` |
| Rouvrir une question refusée ou expirée | `kiros renew RÉF RÉVISION` |
| Répondre à la nouvelle révision | `kiros answer RÉF "choix" NOUVELLE_RÉVISION` |

Le contexte et les réponses sont lus aux points de suivi de l’agent.

Si les choix proposés ne conviennent pas, utilise `kiros answer RÉF "Utilise JSON pour les nouveaux exports" --custom`. Kiros conserve tes mots dans la décision. Tu peux relire la réponse avec `kiros show ID`. Si tu veux seulement préciser la demande, utilise `kiros context ID "Les anciens clients lisent le CSV"`. La décision reste dans l’inbox.

Quand tu réponds, Kiros enregistre la décision puis prévient la session Codex ou Claude lancée pour cet objectif. Même après avoir rendu la main, l’agent reçoit un message qui lui demande de relire la décision et de reprendre les étapes autorisées. Un refus maintient le blocage. Une session ouverte manuellement peut attendre avec `kiros wait ID`, puis lire la réponse avec `kiros show ID`.

Dans `.kiros/factory.json`, `"autoDecide": ["format"]` autorise une recommandation de routine dans la catégorie `format`. Une question critique reste ouverte, y compris pour les catégories réservées `authorization`, `destructive` et `security`. Une note remonte par défaut sans bloquer. Le contexte ajouté s’adresse aux workers. Passe `--notify` pour le faire aussi apparaître dans l’inbox.

[Dépendances et décisions](dependencies.md) · [Triage et choix du playbook](routing.md)
