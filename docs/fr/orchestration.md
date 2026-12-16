# De la demande à la livraison

Ce guide décrit le tri des demandes, la coordination de plusieurs objectifs et la vérification du résultat sur la branche cible. Les schémas précisent qui intervient et dans quelles conditions. Pour retrouver les commandes et les boutons de la version actuelle, va à [Utiliser ce parcours](#utiliser-ce-parcours).

## 1. Qualifier la demande avant de coder

Kiros conserve ton texte, les pièces jointes, les critères explicites et les décisions déjà prises. L’agent consulte les pratiques du projet, le code, la version réellement utilisée et les objectifs en cours ou déjà livrés. Il explique son choix avec des preuves. Si tu as déjà fourni une spec, il reprend les décisions qu’elle contient.

<figure class="doc-flow" id="__code_0">
<figcaption>Orienter la demande selon le constat</figcaption>
<dl class="route-tree">
<div><dt>Fonctionnalité disponible</dt><dd>Montrer comment l’utiliser <code>available</code></dd></div>
<div><dt>Travail en cours</dt><dd>Lier l’objectif existant <code>existing</code></dd></div>
<div><dt>Bug non reproduit</dt><dd>Documenter les essais et les limites <code>unreproduced</code></dd></div>
<div><dt>Bug reproduit</dt><dd>Prévoir un correctif et un test de régression <code>reproduced</code></dd></div>
<div><dt>Décision produit en suspens</dt><dd>Demander un arbitrage, puis reprendre le triage <code>decision</code></dd></div>
<div><dt>Incertitude technique</dt><dd>Tester une piste, puis reprendre le triage <code>prototype</code></dd></div>
<div><dt>Une livraison cohérente</dt><dd>Mettre un objectif en file <code>objective</code></dd></div>
<div><dt>Plusieurs résultats autonomes</dt><dd>Soumettre un plan à validation <code>initiative</code></dd></div>
</dl>
</figure>

Pour analyser des alertes en double, rejoue le même événement, compare les identifiants et note la version testée. Vérifie le flux côté serveur et le comportement avec deux onglets ouverts. Si les essais échouent, garde le statut *non reproduit* et demande la séquence qui manque. Si un correctif existe déjà sur main, vérifie la version installée.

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

<figure class="doc-flow" id="__code_1">
<figcaption>Le contrat est fixé avant de répartir le travail</figcaption>
<ol>
  <li><strong>Définir le filtre</strong><span>Suis les données et définis ce qu’est une décision en attente.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Travailler en parallèle</strong><span>API : filtre et tests de la requête. Web : sélection et rendu de la liste.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Vérifier ensemble</strong><span>Teste la liste vide et la résolution depuis un autre onglet.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Livrer</strong><span>Enregistre la revue et les preuves sur le commit qui réunit les changements.</span></li>
</ol>
</figure>

Tester une liste vide, une décision en attente puis sa résolution depuis un autre onglet. Le filtre doit se mettre à jour et les autres alertes doivent rester accessibles. Préparer de petits commits vérifiables. Changer de runtime reprend le plan enregistré. Une nouvelle demande sur une revue existante repasse par le routeur.

## 3. Coordonner les objectifs

<figure class="doc-flow" id="__code_2">
<figcaption>Une initiative relie des objectifs autonomes</figcaption>
<ol>
  <li><strong>Opérateur</strong><span>Approuve une révision du plan et tranche les décisions produit.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Coordinateur</strong><span>Suit les dépendances, demande des corrections ciblées et vérifie la livraison globale.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Responsables d’objectif</strong><span>Chacun planifie et vérifie son travail. Si c’est requis, un reviewer indépendant examine la version enregistrée.</span></li>
</ol>
</figure>

Le coordinateur explique les blocages, arbitre les conflits entre objectifs et vérifie le résultat global. Il se réveille sur une décision, une découverte qui change le plan, une livraison ou une question. Le responsable de chaque objectif organise son travail et transmet un point de reprise en cas de changement de runtime. La personne ou l’agent qui évalue le résultat reste indépendant de son auteur.

### Quand plusieurs conditions doivent être réunies

<figure class="doc-flow" id="__code_3">
<figcaption>Cinq objectifs, trois chemins vers la QA globale</figcaption>
<div class="dependency-map">
<div><div><strong>A · Maquette</strong>Accord humain</div><div><strong>B · API</strong>PR fusionnée</div><div><strong>E · Migration</strong>Autonome</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V36 M50 0V15H130V36 M150 0V19H170V36 M250 0V36"/></svg>
<div><div><strong>D · Préférences</strong>Attend A</div><div><strong>C · Inbox</strong>Attend A et B</div><div><strong>E avance</strong>En parallèle</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V18H250V0 M150 0V36"/></svg>
<div><strong>QA globale sur la branche cible</strong>Après intégration de C, D et E</div>
</div>
</figure>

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

<figure class="doc-flow" id="__code_4">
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

### Lire et répondre à son rythme

Lire l’artefact HTML en pleine largeur, de haut en bas. Ouvrir la conversation au besoin. Une question sur une décision en attente ne la valide pas. Dicter ou saisir plusieurs notes pendant la lecture. À la fin, relire la synthèse, déplacer une suggestion hors du périmètre et soumettre les corrections en une fois. Les annotations visuelles restent facultatives.

<figure class="doc-flow" id="__code_5">
<figcaption>Les preuves restent consultables sur trois versions</figcaption>
<ol>
  <li><strong>Revue 1</strong><span>Le doublon est reproduit. La liste est aussi tronquée sur mobile.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Revue 2</strong><span>Le doublon est corrigé. Une nouvelle capture montre encore le défaut mobile.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Revue 3</strong><span>Le parcours est vérifié sur ordinateur et mobile. La version acceptée et les précédentes restent lisibles.</span></li>
</ol>
</figure>

Chaque version reste lisible en entier. La vue des différences rassemble les changements, réponses et nouvelles preuves. Pour la PR, partager une version autonome avec démo, choix techniques, risques et limites. Exclure les brouillons, conversations et pratiques privées. La description de PR doit aussi rester utile sans accès à l’artefact.

## 6. Maîtriser la charge et apprendre

Par défaut, le projet a deux places pour les responsables d’objectif et une place réservée à la revue indépendante. Modifie la répartition dans **Settings**. Le travail éligible reste en file quand toutes les places sont prises. Le choix du runtime reste celui de la demande ou du plan approuvé.

Kiros ne connaît pas la disponibilité chez les fournisseurs. Sans protection confirmée contre les dépassements payants, un lancement sans supervision reste bloqué même si une place est libre. Une autorisation explicite peut débloquer le lancement dans le runtime choisi. Kiros n’a ni contrôle de facturation ni fournisseur de secours automatique.

Réutiliser les [frictions](examples.md). Trois tours liés au même défaut dans un objectif comptent une fois. Si une même cause revient sur deux objectifs distincts du même playbook, proposer une pratique avec ses preuves. Garder les préférences privées séparées des règles partagées. Regrouper les notifications autour des décisions utiles.

## 7. Prouver la livraison globale

<figure class="doc-flow" id="__code_6">
<figcaption>La QA finale vérifie le résultat sur la branche cible</figcaption>
<ol>
  <li><strong>Fixer la révision</strong><span>Note la branche et le commit exact qui contient les résultats attendus.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Lancer les checks autorisés</strong><span>Rejoue les scénarios combinés et les critères de la demande d’origine.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Clôturer ou corriger</strong><span>Clôture si les résultats sont probants. En cas d’échec, corrige, intègre et reteste. Si la preuve manque, garde la QA ouverte.</span></li>
</ol>
</figure>

Pour vérifier la déduplication sur le commit cible, émets deux fois la même alerte, vérifie qu’une seule entrée apparaît, réponds à la décision liée puis reconnecte-toi. Vérifie que le doublon ne revient pas après la migration. Garde la branche, le commit, le résultat attendu, les observations et les conditions qui restent à tester.

## Utiliser ce parcours

Mets à jour la CLI Kiros utilisée par Herdr avant d’activer les nouveaux rôles. Servir Web depuis un checkout ne met pas à jour la commande des terminaux existants. La CLI doit résoudre `kiros playbook kiros-triage`, `kiros-coordinator` et `kiros-review` depuis la même version que Web.

1. Ouvre **New request** depuis la barre latérale, le raccourci `n` ou la palette de recherche. Décris la demande, les exigences et les décisions déjà prises dans **Request**. Sélectionne Codex ou Claude et choisis **Submit and start triage**. **Start work automatically after triage** est coché par défaut ici. Cette option autorise le runtime choisi à lancer un responsable si un seul objectif suffit. Un chantier exige toujours l’approbation du plan exact et de ses autorisations. Suis la qualification dans **Initiatives**. Pour mettre un objectif classique en file et le lancer séparément, choisis **Direct objective** sous **Advanced options**. Le texte et les fichiers sont conservés quand tu changes de mode. L’agent enquête, reprend les contraintes explicites de la demande et enregistre la qualification, les preuves et la suite. La boîte de réception sert aux choix produit qu’il ne peut pas résoudre. Une fonctionnalité déjà disponible revient avec une démonstration.
2. Ouvre un chantier proposé et inspecte ses membres et dépendances. Dans **Revise proposal**, modifie un critère, une dépendance ou un contrôle. Approuve précisément la nouvelle version. Autorise les responsables et reviewers pour cette version si tu veux que le coordinateur avance sans redemander. Il suit les événements et conserve son curseur après redémarrage. Si son terminal disparaît, utilise **Start or resume coordinator**. La reprise vérifiée ne recrée pas les autres responsables.
3. Consulte les affectations actives et leurs blocages. Sans protection confirmée contre les dépassements payants, la file attend une autorisation explicite. **Settings** règle la capacité du projet et la politique de revue indépendante. Le réglage initial réserve deux places aux responsables et une à la revue. Les coordinateurs en attente ne comptent pas dans les places réservées aux responsables.
4. Ouvre **Read with feedback** ou **Review result and feedback**. Le reviewer reçoit le commit exact dans un worktree isolé. Une remarque bloquante renvoie une correction autorisée au responsable. Le nouveau résultat reçoit un nouveau verdict indépendant. En cas d’attente, utilise l’action de lancement du reviewer ou du correctif. Enregistre l’arbitrage d’une remarque contestée. L’acceptation humaine vise le dernier résultat éligible.
5. Dans **Conversation**, interroge le responsable sans résoudre la décision en attente. Enregistre et modifie les retours avant l’unique soumission. **Organize notes** passe par la copie privée en lecture seule pour proposer un remplissage des trois champs. Tu peux les modifier. Seules les demandes de changement soumises explicitement entrent dans le parcours de correction. Les anciennes versions restent lisibles. **Download HTML** exporte le document sans les retours privés.
6. Inspecte les commandes exactes du projet, de chaque membre et du scénario combiné avant de les autoriser pour la proposition en cours. Un critère manquant, une nouvelle version du graphe ou une commande modifiée suspend la QA. Quand les commits revus figurent dans l’historique de la branche cible locale, utilise **Verify target commit** ou laisse le coordinateur autorisé lancer les checks. Kiros enregistre le commit exact, le résultat attendu et le résultat observé. Un échec garde le chantier ouvert. Demande une correction ciblée, intègre son résultat et vérifie de nouveau.


### Joindre des fichiers privés

Place le curseur entre deux paragraphes et colle une capture avec Ctrl+V ou Cmd+V. L’image apparaît à l’endroit du collage. Continue à écrire en dessous ou ajoute une autre image. Utilise **Attach files** pour choisir un fichier ou dépose-le dans le message. Le bouton **Remove** retire le fichier du brouillon.

Le même éditeur sert aux demandes, aux objectifs directs, aux questions et aux échanges privés avec les agents, au contexte, aux suivis, aux décisions de la boîte de réception, aux retours de revue, aux arbitrages et aux demandes de correction. Il accepte les images PNG, JPEG, GIF et WebP ainsi que les spécifications UTF-8 en Markdown, texte brut, CSV, TSV, JSON, YAML et XML. Un message peut contenir huit fichiers, dans la limite de 15 Mio au total. Chaque image peut peser jusqu’à 5 Mio et chaque fichier texte jusqu’à 64 Kio. Kiros valide le contenu lors de l’envoi. Les PDF, documents bureautiques et archives restent hors de la liste des formats pris en charge.

Kiros téléverse les fichiers à l’envoi du message ou à l’enregistrement du brouillon. Ils restent dans `kiros-core/attachments`, dans le répertoire de métadonnées Git partagé du projet, en dehors des fichiers suivis. Les worktrees Kiros utilisent ce même stockage local. Un repère conserve la position et l’identité de chaque fichier dans le message. `kiros show` affiche la correspondance. Un fichier manquant est signalé comme indisponible. Retire-le ou joins-le à nouveau avant de renvoyer le message. Les fichiers et les retours privés restent en dehors du HTML généré et de la PR. Le contrôle de livraison refuse les références privées, les données d’image intégrées à l’identique et les copies exactes dans l’historique Git à partager. Le contrôle des copies exactes porte sur les images. Vérifie le texte recopié, les images réencodées et les contenus retranscrits par un agent avant de les partager.

Une question privée transmet les images et spécifications au fournisseur choisi via une copie en lecture seule. La fermeture de la conversation efface l’historique affiché. Chaque question reprend jusqu’à cinq échanges récents. Les anciens fichiers sont repris seulement s’ils sont cités dans ces échanges et tiennent dans la limite de huit fichiers et 15 Mio. Les nouveaux fichiers sont prioritaires. Les fichiers déjà téléversés lors d’un envoi en échec ou d’un ancien brouillon restent dans le stockage local du projet.

Les exemples présentent les choix que le coordinateur et le reviewer doivent toujours raisonner. Kiros conserve ces choix et applique les conditions disponibles. L’autorisation fixe le périmètre et le runtime, mais Kiros ne dispose pas d’une protection confirmée contre les dépassements payants chez les fournisseurs. Il ne choisit pas de fournisseur de secours. L’intégration Git exige que le commit revu soit dans l’historique de la cible. Si une fusion squash l’écarte, il faut revérifier un résultat dans l’historique de la cible. [API locale](api.md#orchestration) · [Preuves de validation](orchestration-coverage.md)
