# Playbooks et pratiques

Sur un bug, tu veux que Claude Code et Codex reproduisent le problème au bon endroit, puis refassent le même test après le correctif. Chacun peut mener l’enquête à sa façon. Le playbook leur donne une méthode commune et précise ce qu’il faut vérifier.

Kiros adapte [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) au travail par objectif. L’agent suit le playbook. Kiros garde le plan, lance les checks que tu as configurés et conserve les preuves pour la review.

## Comment l’agent choisit sa méthode

<figure class="doc-flow">
<figcaption>Du playbook partagé au plan de l’objectif</figcaption>
<ol>
  <li><strong>Choisir</strong><span>Le responsable lit l’objectif et lance le routeur <code>poteto-mode</code>.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Planifier</strong><span>Il enregistre le playbook, les étapes et leurs prérequis.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Vérifier</strong><span>Chaque étape terminée a sa preuve. Les checks du projet tournent sur le commit livré.</span></li>
</ol>
</figure>

| Ce que tu attends | Playbook | Ce que tu peux vérifier en review |
| --- | --- | --- |
| Comprendre un comportement | `investigation` | Les éléments qui expliquent le résultat et les zones d’ombre |
| Tester une interaction | `prototype` | Un essai fonctionnel et ce qu’on en a appris |
| Corriger une régression | `bug-fix` | Le même scénario rejoué avant et après le correctif |
| Livrer une feature | `feature` | Les critères d’acceptation, la répartition du travail et les tests d’intégration |
| Préparer plusieurs livraisons | `multi-phase-plan` | Le périmètre, les dépendances et les validations de chaque phase |

Quand Kiros attribue un rôle précis, le routeur suit le playbook associé. L’agent de triage lit `kiros-triage`, le coordinateur lit `kiros-coordinator` et le reviewer indépendant lit `kiros-review`. Chacun intervient sur la demande, le plan ou le résultat qui lui a été confié. [Suivre une demande jusqu’à la livraison](orchestration.md)

### Consulter la version installée

```sh
kiros playbook
kiros playbook feature
kiros show ID
```

La première commande liste les playbooks disponibles. La deuxième affiche le chemin des consignes installées sur ta machine. Dans la troisième, remplace `ID` par un identifiant de `kiros list` pour retrouver le choix de l’agent.

**Passage de relais.** Le nouvel agent reprend le plan enregistré. Même si tu changes de runtime, il retrouve le worktree et le dernier point d’avancement.

**Follow-up.** L’agent relit la review et repasse par le routeur. Expliquer un choix d’architecture peut demander une autre méthode que celle utilisée pour livrer la feature.

## Partager la méthode de correction de bugs

Lance `kiros setup` en mode Git et accepte la proposition de créer
`.kiros/playbooks/bug-fix.md`. Tu peux aussi choisir cette option directement
avec `kiros setup --share-bug-fix`. Setup copie la méthode fournie et préserve
tout fichier existant. Relis et committe le guide pour le partager.

Modifie le fichier dans Git ou dans **Project rules → Markdown guides** dans
Kiros Web. Les deux modifient le même fichier dans leur checkout courant.
Committe la modification et récupère-la dans le checkout où tu veux l’utiliser.

| Où tu travailles | Comment utiliser la méthode |
| --- | --- |
| Objectif Kiros | Suis le routage habituel, puis lis le fichier indiqué par `kiros playbook bug-fix`. |
| Claude Code ou Codex sans Kiros | Dans le checkout du projet, demande à l’agent de lire `.kiros/playbooks/bug-fix.md` et de suivre cette méthode pour le bug concerné. |

`kiros playbook bug-fix` affiche le chemin du guide du projet si un fichier
ordinaire et non ignoré par Git existe à cet emplacement. Sinon, il affiche
le chemin de la version fournie avec Kiros. Le chemin indique la provenance.
La même règle s’applique depuis un sous-répertoire. Les autres playbooks et
les rôles Kiros utilisent leurs versions fournies avec Kiros.

Le guide contient la méthode. Garde les reproductions exécutables et les
vérifications dans les scripts ou les tests du projet. Kiros conserve le
plan, les preuves et la revue. Garde les règles personnelles dans **Private
practices**.

## Où garder une consigne ?

| Portée | Où l’enregistrer |
| --- | --- |
| Un détail utile à cet objectif | `kiros context ID "…"` |
| Une préférence personnelle dans ce clone | Pratiques privées dans Settings |
| Une convention du projet ou un test obligatoire | Consignes ou checks dans `.kiros/factory.json` |
| Une procédure de setup réutilisable | Lien vers le guide dans `.kiros/README.md` |

En mode Git, committe les fichiers du projet pour les partager entre clones. La page sur la [mémoire du dépôt](how-it-works.md) précise à quel moment Kiros prend en compte les modifications.

## Est-ce que la pratique améliore les choses ?

L’agent peut signaler une friction avec sa catégorie, un identifiant stable pour la cause et une pratique à essayer. Si deux objectifs distincts rencontrent le même problème avec le même playbook initial, Kiros peut réunir les deux signalements dans une proposition de l’Inbox.

Consulte les objectifs concernés. Tu peux adopter une règle privée dans ce clone, proposer une modification à l’équipe via la revue du projet ou refuser la suggestion. Le playbook fourni avec Kiros reste intact.

Lance `kiros improvements` pour comparer la fréquence du problème avant et après adoption. Regarde d’abord la taille de l’échantillon. Zéro récidive sur dix objectifs comparables, c’est encourageant. Si aucun objectif comparable n’a démarré, il est encore trop tôt pour conclure.

[Comprendre le calcul des récurrences](examples.md#ameliorer-un-playbook)
