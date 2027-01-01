# Reviews indépendantes et arbitrage

Par défaut, les objectifs d’une initiative exigent une revue indépendante. Pour couvrir toutes les PR, choisis **Always require review** dans **Settings → Edit independent review → Pull requests**. Si un seuil était actif, Kiros exige désormais une revue indépendante pour chaque PR. **No additional requirement** conserve la règle des initiatives. L’éligibilité à la fusion ne dispense jamais d’une revue obligatoire.

Consulte `review.status` pour une version donnée. Le reviewer désigné examine le commit enregistré dans un worktree isolé. Le verdict inclut le numéro du résultat, son empreinte et les preuves. L’absence d’un verdict obligatoire bloque les objectifs dépendants.

## Boucle de review et arbitrage

<figure class="doc-flow">
<figcaption>Chaque correction appelle un nouveau verdict</figcaption>
<div class="verdict-map">
<div><strong>Revue indépendante</strong>Examiner le commit précis et ses checks</div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M150 0V18 M75 36V18H225V36"/></svg>
<div><div><strong>Point bloquant</strong>Le responsable corrige et soumet une nouvelle version.</div><div><strong>Revue favorable</strong>Demander l’accord humain si le projet l’exige.</div></div>
<span>Relancer la revue</span>
</div>
</figure>

Une remarque conserve auteur, gravité, preuve, version concernée, réponse et résolution. Le reviewer vérifie les corrections et les régressions. Une première passe concluante suffit. La validation porte sur le contenu examiné.

| Situation | Suite |
| --- | --- |
| Défaut bloquant confirmé | Corriger et fournir un scénario de vérification. |
| Contestation factuelle | L’auteur apporte une contre-preuve. Le reviewer confirme ou retire la remarque avec justification. |
| Désaccord persistant | Demander un regard indépendant ou un arbitrage au coordinateur. Réserver la décision produit à l’humain. |
| Préférence sans règle de projet | Classer en suggestion. |
| Hors périmètre | Proposer un suivi lié, sans élargir discrètement la livraison. |
| Boucle sans progrès ou budget atteint | Suspendre la partie concernée. Présenter les essais, les preuves contradictoires et la décision attendue. |

Utilise `review.respond` pour les preuves du responsable et `review.arbitrate` pour ton arbitrage. Délimite la correction avec `review.correct`. Si l’autorisation manquait, reprends avec `review.resume` une fois le lancement autorisé. Consulte les tours dans `review.list`.

## Choisir les critères de review

Le projet règle le niveau de contrôle selon le risque. Le cadrage indique quelles preuves sont attendues, qui doit les examiner et ce que la revue bloque. Voici un exemple de politique à adapter. Les règles obligatoires du projet restent prioritaires.

| Changement | Vérification | Intervention humaine |
| --- | --- | --- |
| Coquille | Relire et construire la doc | Facultative si le projet le permet |
| Bug localisé | Reproduction, test de régression et revue du correctif | En cas de doute ou de risque élevé |
| Nouvelle interaction | Parcours réel, accessibilité et revue UX | Valider le comportement avant de débloquer les consommateurs si demandé |
| Modification du runtime | Architecture, reprise après interruption, compatibilité Claude et Codex | Avant tout choix sensible couvert par la politique |
| Plusieurs objectifs | Conformité à la spec et intégration de l’ensemble | Aux jalons convenus et pour les arbitrages produit |

Les contrôles répondent à des questions distinctes. Plusieurs peuvent être réalisés au cours d’une même revue.

| Angle | Question à trancher |
| --- | --- |
| Code | Le changement est-il correct et maintenable ? |
| Architecture | Respecte-t-il les responsabilités et les contrats existants ? |
| Fonctionnel | L’utilisateur obtient-il le résultat attendu ? |
| QA | Peut-on reproduire le résultat dans l’environnement visé ? |
| UX | L’interaction est-elle compréhensible, y compris en cas d’erreur ? |
| Spec | Chaque exigence est-elle reliée à une preuve ? |
| Intégration | Les objectifs fonctionnent-ils ensemble sur la cible ? |
| Livraison | Le vrai modèle HTML est-il utilisé et les captures prouvent-elles les affirmations ? |

Pouvoir se passer d’une revue humaine ne donne aucune autorisation de fusion supplémentaire. Si un reviewer indépendant obligatoire est indisponible, rendre l’attente visible.

[Dépendances et décisions](dependencies.md) · [QA finale sur la branche cible](qa.md)
