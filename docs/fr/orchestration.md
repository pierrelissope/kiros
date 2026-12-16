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

Utilise [l’API locale](api.md#orchestration) pour enregistrer et qualifier les demandes, proposer un chantier et approuver une version précise. La page **Initiatives** dans Kiros Web affiche les demandes, les graphes, les approbations, les affectations, les blocages et l’historique de QA finale.

Voici deux commandes à lancer dans un checkout configuré. Réutilise l’identifiant si tu dois renvoyer la même demande.

```sh
echo '{"method":"request.submit","params":{"id":"duplicate-alerts","text":"Je reçois chaque alerte deux fois."}}' | kiros api
echo '{"method":"request.route","params":{"id":"duplicate-alerts","revision":0,"route":{"kind":"unreproduced","rationale":"La version testée ne reproduit pas le doublon.","evidence":["Un événement rejoué avec deux onglets ouverts."],"report":"Demander la séquence originale pour comparer les environnements."}}}' | kiros api
```

- **Admettre le travail.** Pour un objectif unique ou un bug confirmé, appelle `request.admit` avec la version de qualification courante. Pour plusieurs livraisons à approuver séparément, appelle `initiative.propose` avec le graphe. L’opérateur approuve la proposition courante via `initiative.approve`. Une exigence modifiée crée des affectations qui remplacent celles des membres touchés et de leurs dépendants. Les liens source donnent accès à l’historique.
- **Lancer les agents.** Mets un objectif éligible en file avec `dispatch.enqueue`, puis lance le prochain ticket manuel éligible via `dispatch.run`. Le projet dispose par défaut de trois places, dont une réservée à la revue. Un ticket sans supervision reste en attente faute de protection confirmée contre les dépassements payants. Le coordinateur attend les prochains événements sans interrogation périodique via `kiros initiative-wait ID AFTER`. Il relit les événements précédents via `initiative.events`. Le lancement automatique de nouveaux tours du coordinateur et le routage selon les quotas restent hors de cette version.
- **Faire relire.** L’opérateur associe un terminal Herdr indépendant existant via `review.assign`. Depuis ce terminal, utilise `review.checkout` pour ouvrir un worktree isolé au commit enregistré. Enregistre le verdict, les remarques et leurs preuves via `review.submit`, avec l’empreinte fournie. Si le reviewer est indisponible, indique le terminal précédent et le motif du remplacement. La revue indépendante est requise par défaut pour les membres d’un chantier. Le clone peut aussi fixer un seuil de risque pour les PR. Les conditions d’acceptation humaine et la politique de fusion continuent de s’appliquer après la revue indépendante.
- **Répondre.** Dans un objectif avec un rapport HTML, ouvre **Read with feedback**, puis **Conversation**. Enregistre le brouillon et modifie-le avant de le soumettre. Une question ouvre une copie de la session du responsable et laisse les décisions en attente. Seul le champ des modifications demandées alimente la suite. Le sélecteur conserve l’accès aux versions précédentes. **Download HTML** exporte le document sans les retours privés.
- **Vérifier la cible.** Configure des contrôles projet qui exercent le comportement combiné. Lance `initiative.qa` pour la version approuvée quand les commits revus figurent dans l’historique de la branche locale cible. Utilise `initiative.correct` pour indiquer quelle affectation reprend un échec. Intègre le correctif et relance la QA. La clôture porte sur le commit testé et les versions courantes des résultats. Une avance de la branche demande une nouvelle preuve.

Les règles de décision et angles de revue ci-dessus guident le coordinateur et le reviewer. Kiros enregistre leurs choix et applique les conditions disponibles. La page du chantier est en lecture seule. La sélection du reviewer, l’arbitrage et la conception des scénarios de QA relèvent de l’opérateur et du coordinateur. L’intégration Git exige que le commit revu soit dans l’historique de la cible. Si une fusion squash l’écarte, il faut revérifier un résultat dans l’historique de la cible.
