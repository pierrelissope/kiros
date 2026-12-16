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



## Comprendre le parcours

<figure class="doc-flow">
<figcaption>Qui décide à chaque étape ?</figcaption>
<ol>
<li><strong>Triage</strong><span>Périmètre et preuves</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Toi</strong><span>Plan et autorisations</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Responsables</strong><span>Étapes et résultats</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Coordinateur</strong><span>QA des initiatives</span></li>
</ol>
</figure>

[Triage et choix du playbook](routing.md) · [Objectifs, workers et étapes](objectives.md) · [Initiatives et révisions du plan](initiatives.md) · [De la demande à la livraison](orchestration.md)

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

Tu as déjà un skill de setup ? Pointe directement vers son `SKILL.md`. Le responsable lit les guides utiles et transmet leurs chemins aux workers. Quand Claude et Codex se passent le relais, ils retrouvent le même index dans le worktree.

| Mode | Ce que reçoit le worktree |
| --- | --- |
| Git | Les guides du commit de départ |
| Local | Une copie des fichiers ordinaires et dossiers de `.kiros/` au premier démarrage. La vérification reçoit sa propre copie du même instantané. |

Les modifications profitent aux prochains démarrages. Un objectif déjà lancé conserve sa version, même après un passage de relais. Seuls les worktrees créés par Kiros bénéficient de la copie locale. Un simple `git worktree add` récupère les fichiers suivis par Git.

Pour une info temporaire comme le port de dev d’un objectif, utilise `kiros context ID "…"`.

## Retrouver les données

La CLI, le skill et le serveur local appellent le même cœur. Il conserve objectifs, notes et versions des résultats dans une base SQLite sous `kiros-core/` dans le dossier Git commun. Les worktrees d’un même clone partagent cet état. Un autre clone a sa propre file. Le worktree sépare les fichiers Git. L’agent conserve les permissions du processus qui l’a lancé. Les autres clones reçoivent les pratiques versionnées dans Git. [Construire sur l’API](build.md)
