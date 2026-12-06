# Spécification produit de Kiros v2 { #kiros-v2-product-specification }

**Cible de release · Interface publique en anglais · Comportement attendu**

Demande un changement une fois. Reviens quand il faut prendre une décision produit, ouvrir un accès ou vérifier ce qui a été livré. Tu gardes la main sur le résultat, l’agent mène l’enquête et le système de livraison contrôle les effets qu’il peut autoriser. On suit le nombre de changements utiles livrés par semaine et par ingénieur, le temps humain par changement accepté et la qualité de ce qui part en production.

L’agent écrit le code. En review, tu peux essayer le résultat, confronter les preuves à la demande et ouvrir le diff si tu en as besoin. L’équipe décide quelles catégories de changements peuvent partir en autonomie. Si la même intervention revient, elle devient une piste d’amélioration de la factory.

## Le produit que les gens reçoivent { #the-product-people-receive }

| Composante | Propriétaire | Fonction observable |
| --- | --- | --- |
| Capacités d'installation et d'admission | Distribution de Kiros, installée par agent | Découvrez la repo, configurez-la, transformez une demande en objectif et retournez un reçu durable. Les instructions anglaises sont envoyées avec le projet. |
| Profil du dépôt et verrouillage du paquet | Responsables de projet | Décrire les runtime, les commandes, les vérifications, les exigences en matière d'examen, les workflow et les budgets disponibles. Un clone propre peut expliquer la configuration efficace. |
| Plan de contrôle local et CLI | Le noyau de Kiros | Enregistrer le travail, admettre les runs, faire appliquer les grants, coordonner les workers, évaluer la livraison et servir l'état lisible par machine. L'utilisation locale commence sans compte hébergé. |
| Adaptateurs runtime et espace de travail | Fournisseur ou organisation | Allouer un espace de travail isolé, commencer ou attacher un agent pris en charge, passer un bref, arrêter le travail et récupérer des sessions. Codex et Claude Code sont des cibles de diffusion. Curseur ou un autre runtime annonce les capacités de son adaptateur en fait. |
| Vérificateurs et adaptateurs de livraison | Projet ou fournisseur | Exécuter des vérifications auprès d'un sujet identifié, maintenir les preuves et soumettre les effets autorisés au système de falsification ou de release. |
| Service hébergé | Déploiement de référence ou fournisseur compatible | Offrez le même contrat à plusieurs utilisateurs, coureurs, IC et robots avec la propriété de l'espace de travail, l'accès au dépôt, l'application des rôles, les artefacts partagés et le replay d'événement. |
| Dossier d'amélioration | Individuel, projet ou organisation | Tracer les frictions répétées, proposer une amélioration à la bonne portée et mesurer si les retombées ultérieures sont bénéfiques. |

Le primitif réutilisable est un objectif et son résultat vérifiable. Une session de terminal, ticket, PR, modèle, diagramme de workflow ou tableau de bord peut être remplacé pendant que l'objectif conserve son identité. Un constructeur peut intégrer juste l'admission, juste des preuves, ou la boucle de livraison complète.

## De la demande au merge { #one-change-from-conversation-to-shipment }

Reprends la correction CLI du [guide du premier patch](getting-started.md). Pour aller jusqu’au merge, ce repo exige un check indépendant, une CI protégée et l’accord d’un maintainer. L’équipe release gère le déploiement.

1. **Cadrer.** Le skill lit le code, les tests et les conventions du projet. Il propose le résultat attendu, le scope, les critères, ce qui doit continuer de marcher et le point d’arrêt. Une simple demande d’explication reste une conversation. « Ouvre une draft PR » s’arrête à la draft. « Merge après mon accord » ajoute une décision de merge.
2. **Soumettre.** Le client soumet la demande et affiche l’ID stable de l’objectif, sa révision, le statut du run et la prochaine action. Un bot garde l’identité de l’événement source pour dédupliquer les retries. Si la demande est ambiguë, il pose une question avec l’effet de chaque réponse. Avec une politique d’intake adaptée, il peut lancer le travail automatiquement.
3. **Planifier.** Sélectionne le playbook bugfix, la baseline et le résultat attendu par critère. Regarde si le travail existe déjà. Si le comportement demandé est déjà présent sur la cible, le run peut se terminer sans changement.
4. **Exécuter.** Le contrôleur alloue un checkout et un lease dans le budget du run, puis démarre le runtime. L’agent reproduit le bug, identifie sa cause, ajoute un test de régression déterministe et corrige le code. Un sous-agent peut examiner un autre appelant pendant que le worker principal intègre le résultat.
5. **Vérifier.** Le vérificateur rejoue le même test sur la baseline et la révision candidate avec des données stables. Il enregistre les valeurs observées, les tests, la révision et la commande de replay. Si un prérequis manque, Kiros indique qui peut le débloquer. Les règles de la draft PR déterminent si elle peut déjà être partagée.
6. **Décider.** La review affiche deux résultats concrets, `--json` renvoie un entier pour `row_count` et la sortie texte reste identique. Chaque résultat ouvre sa preuve. La carte montre aussi la cible, les décisions encore ouvertes, le coût et le prochain effet. Une approbation porte sur une action et une révision.
7. **Livrer.** L’adaptateur vérifie l’état de la forge, réévalue la politique et demande le merge conditionnel. Si la cible bouge, il faut réévaluer. Si la réponse se perd, Kiros garde la livraison à réconcilier. Le reçu pointe vers le commit de merge observé. Un déploiement ultérieur a son propre reçu, avec le digest de l’artefact et l’environnement.
8. **Améliorer.** Si préparer la fixture CLI a demandé une intervention manuelle, l’agent le signale. Un maintainer peut ouvrir un objectif séparé pour automatiser la préparation et mesurer si l’intervention revient sur les runs suivants.

Tu peux fermer ton terminal après la soumission et reprendre depuis un autre client autorisé. L’objectif indique le dernier scope accepté, le run actif, la révision vérifiée, la livraison demandée et obtenue, ainsi que les décisions ouvertes. Le client dit aussi qui ou quoi bloque la prochaine étape.

```mermaid
flowchart LR
    I["Terminal ou bot"] --> O["Objectif et point d’arrêt"]
    O --> R["Lancer le playbook épinglé"]
    R --> W["Le worker produit une révision candidate"]
    W --> V["Collecter les résultats des checks"]
    V --> D{"Action autorisée ?"}
    D -->|Oui| P["Adaptateur de livraison"]
    D -->|Décision ou preuve manquante| H["Responsable et prochaine action"]
    H --> V
    P --> S["Reçu observé"]
    S --> F["Consigner la friction"]
    F -->|Amélioration acceptée| O
```

## Ce que tu autorises { #what-users-authorize }

| Moment | Ce que tu vois | Ce que tu autorises |
| --- | --- | --- |
| Setup | Fichiers proposés, commandes et leur provenance, droits initiaux, emplacement de l’état et partage | L’installation locale décrite. Chaque provider externe utilise son propre flow d’identité. |
| Dispatch | Repo, révision de l’objectif, critères, runtime, budget et point d’arrêt | Un run dans ce scope avec le profil sélectionné. Une politique permanente doit lier la source de confiance, le projet et la catégorie de travail. |
| Question | Choix à faire, options, suggestion, conséquences, unité bloquée et preuves | Une réponse à cette question. Un changement de scope accepté crée une révision d’objectif. |
| Review | Révision actuelle, preuves par critère, dette connue, checks indépendants et inconnues | Un verdict de review. La politique de livraison détermine qui peut demander ou approuver un effet. |
| Livraison | Acteur, repo, ref cible ou environnement, révision exacte, checks, action et reprise | Un effet autorisé sur cette cible, avec les protections de la forge ou du déploiement. |
| Amélioration | Friction, fréquence, scope, correctif proposé, responsable, évaluation et rollback | Un objectif d’amélioration. L’adoption en équipe passe par la review habituelle du projet. |

Accorde chaque action explicitement. Le plafond fixe jusqu’où le run peut aller. Les actions disponibles viennent de l’intersection du grant, du profil du repo, de la politique actuelle, des capabilities de l’adaptateur et des droits du provider. Merge, deploy et rollback ont chacun leur autorisation. En solo, une identité peut tenir plusieurs rôles si les règles le permettent. Une review indépendante exige une autre identité éligible et un autre contexte d’exécution.

## Ce que tu peux retrouver { #minimum-data-people-must-be-able-to-recover }

| Enregistrement | Ce qu’il contient |
| --- | --- |
| Objectif | Workspace et repo, ID stable, révisions immuables numérotées. Chaque révision décrit l’intention, le résultat, le scope, les critères avec leurs IDs, les comportements à préserver et le point d’arrêt. Les tests ou la review fournissent les observations. |
| Run | Révision d’objectif immuable, baseline et révision candidate, exécution isolée, runtime, config et playbook épinglés, limites et tentatives. Relancer un run terminé ou en échec crée un autre run lié. |
| Unité | Étape du plan d’un run, avec un responsable, des dépendances et des résultats. Un petit run peut se limiter à une unité. Plusieurs unités permettent le parallélisme. Le multi-repo utilise des objectifs liés et des politiques distinctes. |
| Preuve | Observation immuable d’un check ou critère sur un sujet précis, émise par une identité authentifiée. Elle inclut le résultat, le scope, le replay et les références d’artefacts. Kiros réévalue l’éligibilité à la livraison pour la révision actuelle. |
| Décision | Question et choix possibles, ou approbation liée à une action, cible, révision et politique. La réponse garde l’identité, l’heure, la raison et le travail concerné. |
| Livraison | Tentative d’un effet externe avec sa clé d’idempotence, sa cible et le reçu observé. La fin du run et la livraison sont consultables séparément. |
| Friction et amélioration | Ce qui s’est produit, le run et la version concernés, la fréquence et le changement qui a traité la cause. Les nouvelles occurrences restent attribuables après le changement. |

Une opération longue donne un reçu que tu peux retrouver après une coupure. Le flux d’événements est reprenable. Les clients affichent les résultats observés chez le provider séparément du résumé de l’agent. Les horodatages sont en UTC et le chemin local peut changer sans changer l’ID du repo.

## Investigation et choix du playbook { #investigation-and-workflow-selection }

Pour un bug, commence par le reproduire. Pour une feature, livre une tranche verticale. Pour un refactor, capture le comportement existant. Pour la perf, mesure avant et après. Une investigation peut rendre des conclusions, un reproducer ou une proposition. Aller plus loin que le scope accordé exige un nouveau grant. Le run garde le playbook retenu, les changements de route et leurs raisons.

Prépare un plan avant un run coûteux. Déclare les sorties et les dépendances qui servent à coordonner le travail. Une unité dépend d’un résultat nommé et disponible sur sa baseline. Les recouvrements de fichiers affectent l’ordonnancement. Kiros rejette les cycles avec leur chemin. En cas de conflit, garde les deux refs candidates, rafraîchis la cible, résous dans un checkout isolé et rejoue les checks touchés. Si une dépendance échoue ou est annulée, le blocage reste visible. Un objectif dont toutes les unités attendent ne prend pas de nouveau slot.

Lance des agents en parallèle quand les sorties peuvent être intégrées ou quand il faut une review indépendante. Le parent enregistre le grant, le scope, le budget, l’annulation et les artefacts de chaque enfant. Les enfants restent dans les droits et le budget global du parent. Sans délégation, l’adaptateur peut utiliser un chemin séquentiel compatible avec les exigences d’indépendance. Sinon, le client indique quel vérificateur ou capability manque. Le projet choisit ses modèles par rôle et capability. Les noms dans les fichiers upstream restent tels quels.

## La confiance qui permet de ship { #trust-that-permits-delivery }

1. **Le repo est la mémoire.** La structure des dossiers guide l’agent dans le domaine. Quand tu trouves un antipattern, cherche les appelants et implémentations similaires, corrige les occurrences confirmées dans le scope et protège l’invariant avec une API, un type, du lint ou un test. Lie les occurrences hors scope à des objectifs. Un test de régression déterministe doit échouer pour la raison initiale et passer après le fix. Avant un refactor, capture le comportement des appelants. Les équipes peuvent garder des commentaires pour les contraintes externes ou l’historique et imposer des règles locales plus strictes.
2. **Un environnement reproductible.** Le vérificateur peut tester les prérequis, démarrer une instance propre, préparer une identité et des données connues, exercer l’entrée publique et nettoyer ses ressources. Enregistre les preuves avant nettoyage. Les runs parallèles ont leurs propres ports, espaces de travail et fixtures modifiables. Isole aussi la base si elle est partagée entre worktrees.
3. **Un vrai avant/après.** Pour un bug reproductible, observe l’échec pour la bonne raison puis le succès après correction. Distingue dette connue, nouveaux échecs, checks supprimés ou renommés, changements de corps ou de couverture des tests. Un crash de l’environnement est non concluant. Pour un bug intermittent, garde le nombre d’essais et leurs conditions jusqu’à trouver un reproducer stable. La politique fixe la preuve nécessaire.
4. **Une review lisible.** Montre le résultat attendu, le résultat observé, la révision et comment rejouer. Selon le changement, joins une vidéo, une réponse API, une sortie CLI et son code de retour, ou des invariants et comptes réconciliés. Une vidéo documente le parcours qu’elle montre. Accès et rétention s’appliquent à chaque pièce jointe.
5. **Des checks indépendants.** Une CI protégée ou un vérificateur autorisé séparément peut attester la révision candidate. Rends visibles les changements de vérificateur, critère ou règle. La révision évaluée ne peut pas baisser ses exigences de livraison. Une dérogation identifie la preuve manquante, l’autorité, le scope et l’expiration. Les checks obligatoires sans dérogation restent bloquants.
6. **Des outils plus poussés quand ça le demande.** Bombadil peut trouver un contre-exemple UI en testant des propriétés. Garde sa trace et transforme un replay stable en test de régression. TLA+ peut explorer les transitions de propriété d’une tâche après un crash. Lean peut prouver un invariant formalisé. Ces résultats entrent dans le même contrat de preuve, avec leurs hypothèses. Chaque projet choisit les outils qui lui servent.

## Autonomie, pause et reprise { #autonomous-operation-and-interruption }

Configure séparément le travail réversible, le budget et le plafond de livraison. Le modèle couvre au minimum le patch local, la draft PR, le merge conditionnel et les déploiements autorisés vers un environnement nommé. En hébergé, chaque participant s’authentifie et le repo peut resserrer les contraintes d’organisation. En local, le processus peut tourner sous une seule identité OS. Les droits viennent des grants et de la politique. Un message, un champ acteur JSON ou un playbook importé restent des entrées.

Une pause garde l’état et bloque les nouvelles admissions. Le worker enregistre un checkpoint ou laisse expirer son lease. La reprise repart du dernier checkpoint durable avec un nouveau lease si besoin. L’annulation bloque les nouvelles écritures et demande le nettoyage. Kiros réconcilie les opérations déjà acceptées par un provider, garde le reçu et expose les éventuelles actions compensatoires. Un rollback est une livraison autorisée à part vers un artefact ou une révision connus, avec ses propres checks.

Une investigation peut rendre une réponse ou confirmer que la cible contient déjà le fix. Une implémentation peut finir avec une preuve indisponible, un patch prêt ou une PR en review. Le statut indique le résultat réel et ce qui reste. Pour annoncer que le changement a shippé, il faut la preuve de la destination choisie, par exemple le vrai merge ou le reçu de l’environnement.

## Amélioration continue { #continuous-improvement }

Consigne la cause, le contexte et l’impact d’une friction. Pour savoir si un changement aide, précise la fenêtre d’observation et les runs éligibles. Corrige le comportement produit et protège-le dans le repo. Pour un problème de démarrage ou de fixture, corrige la capability. Pour une séquence de travail répétée, corrige le pack de playbooks. Les règles qui demandent un jugement humain vont dans des instructions projet versionnées et limitées à leur scope. Le registry garde l’historique et les décisions. Le partage suit le scope choisi et les droits des artefacts.

Un maintainer peut grouper les occurrences, archiver le bruit ou ouvrir un objectif avec des exemples. Épingle les deux versions de profil ou de pack, choisis des cas représentatifs et au moins un contre-exemple, puis décide de la règle d’adoption avant de lancer l’évaluation. Un nouveau check doit détecter le bug et accepter un cas valide. Un gain de temps se mesure sur des cas comparables. Garde aussi les résultats non concluants, régressions et rollbacks. L’organisation adopte une version explicite avec un rollout. Les repos voient le diff et peuvent garder un pin autorisé.

## Ce que les tests de release couvrent { #team-acceptance }

Une personne installe et livre depuis son terminal. Une équipe gère un service partagé et ses workers. Un tiers soumet une demande, affiche une décision ou vérifie une révision avec le protocole public. Les trois parcours doivent gérer une coupure, une révision obsolète et un vérificateur manquant de la même façon. [Parcours utilisateurs](user-journeys.md) · [Catalogue d’acceptation](acceptance.md) · [Contrat d’intégration](integration-contract.md)
