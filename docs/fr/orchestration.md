# De la demande à la livraison

> Les exemples expliquent le parcours produit et ses règles de décision. [Utiliser ce parcours](#utiliser-ce-parcours) présente les contrôles disponibles et leurs limites.

Supposons que tu demandes de refaire les notifications. Tu veux garder les alertes qui demandent une décision, regrouper les autres et comprendre chaque attente. Comment Kiros passe-t-il de cette demande à une boîte de réception vérifiée sur la branche cible ?

## 1. Qualifier la demande avant de coder

Kiros conserve ton texte, les pièces jointes, les critères explicites et les décisions déjà prises. L’agent consulte les pratiques du projet, le code, la version réellement utilisée et les objectifs en cours ou déjà livrés. Il explique son choix avec des preuves. Si tu as déjà fourni une spec, il reprend les décisions qu’elle contient.

```text
Demande
  ├─ Déjà couvert ? ──────────► Démontrer ou documenter
  ├─ Travail en cours ? ──────► Proposer un rattachement
  ├─ Bug signalé ? ───────────► Reproduire sur la bonne version
  │                              ├─ Oui → corriger et retester
  │                              └─ Échec → décrire les essais
  ├─ Inconnue technique ? ────► Enquêter ou prototyper ─┐
  ├─ Choix produit manquant ? ► Poser la question ─────┤
  │                           Reprendre le cadrage ◄───┘
  └─ Résultat défini
       ├─ Une livraison cohérente → objectif à étapes
       └─ Livraisons autonomes → plan à faire valider
```

« Je reçois deux fois la même alerte » peut venir d’un doublon côté serveur ou de deux onglets. Rejouer le même événement, comparer les identifiants et préciser la version testée permet de distinguer ces cas. Si les essais échouent, conserver le statut *non reproduit* et demander la séquence manquante. Si le correctif existe déjà sur la branche principale, vérifier aussi la version installée avant de conclure.

Une question de produit peut bloquer une seule partie du travail. Par exemple, la durée de conservation des alertes lues ne devrait pas empêcher de reproduire un doublon.

## 2. Choisir la bonne taille de travail

| Unité | Ce qu’elle représente | Exemple |
| --- | --- | --- |
| Demande | Intention d’origine | Réduire le bruit dans l’inbox |
| Étape | Action vérifiable dans un objectif | Rejouer deux fois le même événement |
| Sous-agent | Travail délégué par le responsable | Vérifier le rendu mobile |
| Objectif | Résultat qu’on peut accepter séparément | Dédupliquer les alertes |
| PR | Unité de livraison Git | Intégrer le nouveau modèle |
| Chantier | Résultat commun à plusieurs objectifs | Refaire les notifications |

**Plusieurs étapes.** Une seule personne responsable peut reproduire, corriger, tester et présenter un doublon dans un même objectif. Le nombre de fichiers ou d’étapes ne suffit pas à justifier plusieurs objectifs.

**Plusieurs phases.** Séparer les résultats lorsque les responsabilités, les approbations ou les intégrations sont indépendantes. Le plan précise les fichiers partagés, les branches de départ, les critères, les preuves et l’ordre d’intégration. Deux PR indépendantes peuvent partir de la branche cible. Empiler une PR sur une autre quand elle dépend de son code.

La méthode s’inspire de [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack), distribué sous licence MIT avec ses adaptations Kiros. Le routeur `poteto-mode` choisit un parcours. Kiros conserve le choix, les étapes, les dépendances et les autorisations.

| Situation | Parcours et résultat |
| --- | --- |
| Comprendre le comportement | `investigation` produit une réponse étayée. |
| Comparer deux interactions | `prototype` teste une hypothèse avec un essai jetable. |
| Corriger ou construire | `bug-fix` ou `feature` vérifie le changement sur la surface concernée. |
| Préparer plusieurs livraisons | `multi-phase-plan` s’arrête au plan. Le feu vert déclenche l’exécution. |
| Chantier transversal sans parcours adéquat | `figure-it-out` définit des phases vérifiables adaptées au problème. |
| Suivre une PR | `babysit` suit les contrôles et les discussions. La politique de fusion reste distincte. |

### Exemple de feature à plusieurs étapes

Pour ajouter un filtre « Décisions en attente », le responsable trace le trajet des données, choisit le modèle puis identifie les prérequis, les tâches indépendantes, les écritures partagées et la plus petite décomposition utile. Une fois le contrat fixé, il peut déléguer des parties distinctes. Les modifications concurrentes du même état demandent une coordination explicite.

```text
Tracer les données → définir le contrat du filtre
                      ├─ Filtrage et tests côté API ──┐
                      └─ État et rendu côté Web ──────┤
                               Vérifier ensemble ◄────┘
                                → revue → livraison
```

Tester une liste vide, une décision en attente puis sa résolution depuis un autre onglet. Le filtre doit se mettre à jour et les autres alertes doivent rester accessibles. Préparer de petits commits vérifiables. Changer de runtime reprend le plan enregistré. Une nouvelle demande sur une revue existante repasse par le routeur.

## 3. Coordonner les objectifs

```text
Opérateur ◄── décisions et questions ──► Coordinateur
                                              │
                         plan, révisions et QA globale
                                              │
                 ┌────────────────────────────┴──────┐
             Objectif A                         Objectif B
          Responsable A                      Responsable B
          ├─ Sous-agents                     ├─ Sous-agents
          └─ Revue indépendante              └─ Revue indépendante

Kiros Core conserve l’état, évalue les dépendances et autorise
les démarrages. Le coordinateur intervient sur événement.
```

Le coordinateur explique les blocages, arbitre les conflits entre objectifs et vérifie le résultat global. Il se réveille sur une décision, une découverte qui change le plan, une livraison ou une question. Le responsable de chaque objectif organise son travail et transmet un point de reprise en cas de changement de runtime. La personne ou l’agent qui évalue le résultat reste indépendant de son auteur.

### Quand plusieurs conditions doivent être réunies

```text
A  Maquette ── validation humaine ──┬──► C  Inbox
                                    │     ▲
                                    │     │
B  API ─────── PR fusionnée ─────────┼─────┘
                                    └──► D  Préférences
E  Migration ───────────────────────────► avance seule

C + D + E intégrés sur la cible ────────► QA globale
```

| Événement | Ce qui peut avancer |
| --- | --- |
| La maquette attend ta réponse | B et E continuent. C et D attendent. |
| Tu demandes des changements | A reprend. Une ancienne validation ne vaut pas pour une nouvelle version. |
| Tu acceptes la nouvelle maquette | D démarre. C attend encore la fusion de B. |
| La PR de B est fusionnée | C peut démarrer si la capacité le permet. |
| C, D et E sont intégrés | Le coordinateur vérifie le parcours complet sur la cible. |

Chaque dépendance bloquante doit être satisfaite. Une revue consultative reste visible sans retenir le travail. Distinguer un résultat disponible (`ready`), son acceptation (`done`), une PR fusionnée (`merged`), l’intégration vérifiée (`integrated`) et un signal nommé (`signal:NAME`). Une décision et un verdict indépendant ont chacun leur portée. Une PR ouverte ne vaut pas approbation.

Refuser un cycle en indiquant le chemin qui le provoque. Après redémarrage, rejouer un événement doit retrouver le travail existant. Si la spec change, décrire la modification, réévaluer les résultats concernés et rouvrir uniquement les branches affectées. Conserver les preuves et décisions encore valides.

## 4. Déterminer la revue nécessaire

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

## 5. Corriger, arbitrer et versionner

```text
Résultat v1 → autovérification → reviewer indépendant
                                   ├─ Défaut établi → correction v2 ─┐
                                   ├─ Désaccord → arbitrage          │
                                   └─ Validé → revue humaine si due  │
                                                  ├─ Retours ────────┤
                                                  └─ Accepté         │
                 Nouvelle vérification ◄─────────────────────────────┘
```

Une remarque conserve auteur, gravité, preuve, version concernée, réponse et résolution. Le reviewer vérifie les corrections et les régressions. Une première passe concluante suffit. La validation porte sur le contenu examiné.

| Situation | Suite |
| --- | --- |
| Défaut bloquant confirmé | Corriger et fournir un scénario de vérification. |
| Contestation factuelle | L’auteur apporte une contre-preuve. Le reviewer confirme ou retire la remarque avec justification. |
| Désaccord persistant | Demander un regard indépendant ou un arbitrage au coordinateur. Réserver la décision produit à l’humain. |
| Préférence sans règle de projet | Classer en suggestion. |
| Hors périmètre | Proposer un suivi lié, sans élargir discrètement la livraison. |
| Boucle sans progrès ou budget atteint | Suspendre la partie concernée. Présenter les essais, les preuves contradictoires et la décision attendue. |

### Lire et répondre à son rythme

Lire l’artefact HTML en pleine largeur, de haut en bas. Ouvrir la conversation au besoin. Une question sur une décision en attente ne la valide pas. Dicter ou saisir plusieurs notes pendant la lecture. À la fin, relire la synthèse, déplacer une suggestion hors du périmètre et soumettre les corrections en une fois. Les annotations visuelles restent facultatives.

```text
v1   Doublon reproduit et rendu mobile tronqué
     └─ Deux corrections demandées
v2   Doublon corrigé, rendu mobile encore tronqué
     └─ Un point rouvert avec une nouvelle capture
v3   Parcours vérifié sur ordinateur et mobile
     └─ Version acceptée, historique conservé
```

Chaque version reste lisible en entier. La vue des différences rassemble les changements, réponses et nouvelles preuves. Pour la PR, partager une version autonome avec démo, choix techniques, risques et limites. Exclure les brouillons, conversations et pratiques privées. La description de PR doit aussi rester utile sans accès à l’artefact.

## 6. Maîtriser la charge et apprendre

Limiter les lancements simultanés et garder de la capacité pour la revue. Un travail prêt peut rester en file. Afficher la raison et réévaluer la file quand une place se libère. Garder le choix explicite de Claude ou Codex et privilégier Codex en l’absence de préférence.

Lorsqu’elles sont fiables, considérer les fenêtres courtes ou journalières et hebdomadaires, les réinitialisations et une marge. Une estimation de quota ne garantit pas l’absence de crédits payants. Si cette protection ne peut pas être établie, suspendre le lancement automatique concerné et indiquer la raison. Ne jamais activer de dépassement payant en silence.

Réutiliser les [frictions](examples.md). Trois tours liés au même défaut dans un objectif comptent une fois. Si une même cause revient sur deux objectifs distincts du même playbook, proposer une pratique avec ses preuves. Garder les préférences privées séparées des règles partagées. Regrouper les notifications autour des décisions utiles.

## 7. Prouver la livraison globale

```text
Objectifs intégrés → relever la branche et le commit
                    → rejouer les critères de la demande
                      ├─ Échec → corriger puis intégrer et retester
                      ├─ Impossible → garder le chantier ouvert
                      └─ Succès documenté → clôturer
```

Dans notre exemple, émettre deux fois la même alerte, conserver une seule entrée, ouvrir la décision associée, y répondre et vérifier après reconnexion qu’aucune nouvelle alerte inutile n’apparaît. Une migration peut réintroduire un doublon même si chaque PR a passé ses tests. Le coordinateur conserve le scénario, la branche, le commit, les observations et les limites de la vérification.

## Utiliser ce parcours

Mets à jour la CLI Kiros utilisée par Herdr avant d’activer les nouveaux rôles. Servir Web depuis un checkout ne met pas à jour la commande des terminaux existants. La CLI doit résoudre `kiros playbook kiros-triage`, `kiros-coordinator` et `kiros-review` depuis la même version que Web.

1. Ouvre **New request** depuis la barre latérale, le raccourci `n` ou la palette de recherche. Décris la demande, les exigences et les décisions déjà prises dans **Request**. Sélectionne Codex ou Claude et choisis **Submit and start triage**. **Start work automatically after triage** est coché par défaut ici. Cette option autorise le runtime choisi à lancer un responsable si un seul objectif suffit. Un chantier exige toujours l’approbation du plan exact et de ses autorisations. Suis la qualification dans **Initiatives**. Pour mettre un objectif classique en file et le lancer séparément, choisis **Direct objective** sous **Advanced options**. Le texte et les fichiers sont conservés quand tu changes de mode. L’agent enquête, reprend les contraintes explicites de la demande et enregistre la qualification, les preuves et la suite. La boîte de réception sert aux choix produit qu’il ne peut pas résoudre. Une fonctionnalité déjà disponible revient avec une démonstration.
2. Ouvre un chantier proposé et inspecte ses membres et dépendances. Dans **Revise proposal**, modifie un critère, une dépendance ou un contrôle. Approuve précisément la nouvelle version. Autorise les responsables et reviewers pour cette version si tu veux que le coordinateur avance sans redemander. Il suit les événements et conserve son curseur après redémarrage. Si son terminal disparaît, utilise **Start or resume coordinator**. La reprise vérifiée ne recrée pas les autres responsables.
3. Consulte les affectations actives et leurs blocages. Sans protection confirmée contre les dépassements payants, la file attend une autorisation explicite. **Settings** règle la capacité du projet et la politique de revue indépendante. Le réglage initial réserve deux places aux responsables et une à la revue. Les coordinateurs en attente ne comptent pas dans les places réservées aux responsables.
4. Ouvre **Read with feedback** ou **Review result and feedback**. Le reviewer reçoit le commit exact dans un worktree isolé. Une remarque bloquante renvoie une correction autorisée au responsable. Le nouveau résultat reçoit un nouveau verdict indépendant. En cas d’attente, utilise l’action de lancement du reviewer ou du correctif. Enregistre l’arbitrage d’une remarque contestée. L’acceptation humaine vise le dernier résultat éligible.
5. Dans **Conversation**, interroge le responsable sans résoudre la décision en attente. Enregistre et modifie les retours avant l’unique soumission. **Organize notes** passe par la copie privée en lecture seule pour proposer un remplissage des trois champs. Tu peux les modifier. Seules les demandes de changement soumises explicitement entrent dans le parcours de correction. Les anciennes versions restent lisibles. **Download HTML** exporte le document sans les retours privés.
6. Inspecte les commandes exactes du projet, de chaque membre et du scénario combiné avant de les autoriser pour la proposition en cours. Un critère manquant, une nouvelle version du graphe ou une commande modifiée suspend la QA. Quand les commits revus figurent dans l’historique cible, Kiros exécute les contrôles autorisés sur le commit exact et enregistre le résultat attendu et observé. Un échec garde le chantier ouvert. Demande une correction ciblée, intègre son résultat et vérifie de nouveau.


### Joindre des fichiers privés

Place le curseur entre deux paragraphes et colle une capture avec Ctrl+V ou Cmd+V. L’image apparaît à l’endroit du collage. Continue à écrire en dessous ou ajoute une autre image. Utilise **Attach files** pour choisir un fichier ou dépose-le dans le message. Le bouton **Remove** retire le fichier du brouillon.

Le même éditeur sert aux demandes, aux objectifs directs, aux questions et aux échanges privés avec les agents, au contexte, aux suivis, aux décisions de la boîte de réception, aux retours de revue, aux arbitrages et aux demandes de correction. Il accepte les images PNG, JPEG, GIF et WebP ainsi que les spécifications UTF-8 en Markdown, texte brut, CSV, TSV, JSON, YAML et XML. Un message peut contenir huit fichiers, dans la limite de 15 Mio au total. Chaque image peut peser jusqu’à 5 Mio et chaque fichier texte jusqu’à 64 Kio. Kiros valide le contenu lors de l’envoi. Les PDF, documents bureautiques et archives restent hors de la liste des formats pris en charge.

Kiros téléverse les fichiers à l’envoi du message ou à l’enregistrement du brouillon. Ils restent dans `kiros-core/attachments`, dans le répertoire de métadonnées Git partagé du projet, en dehors des fichiers suivis. Les worktrees Kiros utilisent ce même stockage local. Un repère conserve la position et l’identité de chaque fichier dans le message. `kiros show` affiche la correspondance. Un fichier manquant est signalé comme indisponible. Retire-le ou joins-le à nouveau avant de renvoyer le message. Les fichiers et les retours privés restent en dehors du HTML généré et de la PR. Le contrôle de livraison refuse les références privées, les données d’image intégrées à l’identique et les copies exactes dans l’historique Git à partager. Le contrôle des copies exactes porte sur les images. Vérifie le texte recopié, les images réencodées et les contenus retranscrits par un agent avant de les partager.

Une question privée transmet les images et spécifications au fournisseur choisi via une copie en lecture seule. La fermeture de la conversation efface l’historique affiché. Chaque question reprend jusqu’à cinq échanges récents. Les anciens fichiers sont repris seulement s’ils sont cités dans ces échanges et tiennent dans la limite de huit fichiers et 15 Mio. Les nouveaux fichiers sont prioritaires. Les fichiers déjà téléversés lors d’un envoi en échec ou d’un ancien brouillon restent dans le stockage local du projet.

Les exemples présentent les choix que le coordinateur et le reviewer doivent toujours raisonner. Kiros conserve ces choix et applique les conditions disponibles. L’autorisation fixe le périmètre et le runtime, mais Kiros ne dispose pas d’une protection confirmée contre les dépassements payants chez les fournisseurs. Il ne choisit pas de fournisseur de secours. L’intégration Git exige que le commit revu soit dans l’historique de la cible. Si une fusion squash l’écarte, il faut revérifier un résultat dans l’historique de la cible. [API locale](api.md#orchestration)
