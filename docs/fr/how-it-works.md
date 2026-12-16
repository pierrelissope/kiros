# Comment ça marche

Un objectif décrit le résultat attendu, ses prérequis et les livrables. Son agent responsable prépare le plan dans un worktree Git séparé. Kiros conserve la file, le plan et les preuves associées à chaque résultat.

<figure class="doc-flow">
<figcaption>L’objectif garde son historique à chaque revue</figcaption>
<ol>
  <li><strong>Mettre en file</strong><span>Enregistre le résultat attendu et les livrables.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Travailler</strong><span>Pars du commit et des pratiques enregistrés, dans un worktree séparé.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Vérifier</strong><span>Lance les contrôles sur le commit et enregistre la revue.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Accepter ou reprendre</strong><span>Valide la version exacte ou demande une correction.</span></li>
</ol>
</figure>

| Étape | Ce qui se passe |
| --- | --- |
| Mise en file | La CLI ou l’agent enregistre la demande dans SQLite. Une autre session peut la reprendre. |
| Démarrage | Kiros mémorise le commit de départ et les pratiques du projet. L’agent travaille dans une copie Git séparée et utilise les playbooks ou sous-agents de son choix. |
| Vérification | L’agent committe ses changements et rédige sa revue. Kiros exécute les contrôles dans une copie propre, puis enregistre patch, revue et sorties des vérifications. Un échec donne le statut `needs_attention`. |
| Livraison | Tu lis une version précise du résultat. Pour une PR, sa description contient la revue et le commit vérifié. Après une modification, l’agent vérifie le nouveau commit avant de mettre à jour la PR. |
| Acceptation | Après avoir lu la dernière revue réussie, exécute `kiros complete ID REVUE` pour passer l’objectif à `done`. Une demande de suivi sur cette revue rouvre l’objectif. |

## Changer une pratique

Pour un projet Bun avec lockfile et script de test, `.kiros/factory.json` peut contenir ces choix.

```json
{
  "checks": ["bun install --frozen-lockfile", "bun run test"],
  "instructions": "Suis docs/review.md. Explique les changements de format d’export."
}
```

Les commandes s’exécutent dans l’ordre avec les droits de ton utilisateur. Prévois l’installation des dépendances nécessaires dans une copie propre. L’agent déduit les risques de régression de la demande et du projet. Chaque objectif capture les pratiques à son démarrage. Pour une préférence propre à ce clone, utilise les pratiques privées dans **Settings** ou la commande `kiros private-practice list`. [Choisir où ranger une règle](playbooks.md)

## La mémoire du dépôt

`.kiros/README.md` est le sommaire que l’agent lit au cadrage. Chaque entrée répond à une question concrète. Voici un exemple pour un projet qui dispose déjà de ces guides.

```markdown
- [Lancer une base isolée pour ce worktree](../docs/base-locale.md)
- [Créer un compte de test](../docs/jeu-de-test.md)
- [Vérifier le parcours de connexion](../tests/e2e/README.md)
```

Si le dépôt possède un skill pour préparer des données, l’entrée peut pointer directement vers son `SKILL.md`. Le responsable de l’objectif ouvre les fiches utiles et transmet leurs chemins aux workers concernés. Claude et Codex retrouvent le même index dans la copie de travail lors d’un relais. En mode Git, le worktree reçoit les guides de son commit de départ. En mode local, Kiros copie les fichiers ordinaires et les dossiers sous `.kiros/` au premier démarrage. L’objectif et la copie de vérification reçoivent chacun un exemplaire de cet instantané. Une modification dans le projet concerne les prochains démarrages. Un objectif en cours conserve ses fichiers lors d’un relais. Ce comportement concerne les worktrees créés par Kiros. Un simple `git worktree add` récupère les fichiers suivis par Git. Pour transmettre un détail temporaire, comme le port utilisé par cet objectif, utilise `kiros context ID "…"`.

## Retrouver les données

La CLI, le skill et le serveur local appellent le même cœur. Il conserve objectifs, notes et versions des résultats dans une base SQLite sous `kiros-core/` dans le dossier Git commun. Les worktrees d’un même clone partagent cet état. Un autre clone a sa propre file. Le worktree sépare les fichiers Git. L’agent conserve les permissions du processus qui l’a lancé. Les autres clones reçoivent les pratiques versionnées dans Git. [Construire sur l’API](build.md)
