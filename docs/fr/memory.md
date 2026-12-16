# Mémoire du projet et consignes privées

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

## Où garder une consigne ?

| Portée | Où l’enregistrer |
| --- | --- |
| Un détail utile à cet objectif | `kiros context ID "…"` |
| Une préférence personnelle dans ce clone | Pratiques privées dans Settings |
| Une convention du projet ou un test obligatoire | Consignes ou checks dans `.kiros/factory.json` |
| Une procédure de setup réutilisable | Lien vers le guide dans `.kiros/README.md` |

En mode Git, committe les fichiers du projet pour les partager entre clones. La page sur la [mémoire du dépôt](how-it-works.md) précise à quel moment Kiros prend en compte les modifications.

## Vérifier la portée

Lance `kiros private-practice list` dans le clone concerné. Pour modifier une consigne privée, lis d’abord sa révision. Les pratiques partagées passent par la review du projet. Consulte les pratiques enregistrées pour l’objectif en cours avant de compter sur un changement récent.

[Frictions et propositions d’amélioration](improvement.md) · [Référence API](api.md)
