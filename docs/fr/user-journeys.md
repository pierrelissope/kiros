# Parcours utilisateurs et scénarios d’acceptation de Kiros v2 { #kiros-v2-user-journeys-and-acceptance-scenarios }

Kiros suit un changement de la demande à la destination autorisée. En solo, tout peut rester sur une machine. En équipe, tu peux répartir la soumission, l’exécution, la review et la livraison entre tes outils. À tout moment, tu dois pouvoir retrouver la demande, le travail en cours, le résultat, ce qui peut partir et la personne qui doit agir.

Ces parcours décrivent ce que l’utilisateur doit pouvoir observer. Les noms, durées et révisions sont illustratifs. Un terminal, une issue ou une inbox peuvent afficher les mêmes faits. Le client doit distinguer les exemples, les estimations, les données manquantes et les résultats effectivement observés.

## Ce que l'utilisateur peut attendre { #what-the-user-can-expect }

| En ce moment | Résultat visible de l'utilisateur |
| --- | --- |
| Poser une question | Une réponse, avec des sources pertinentes. Demander ce qu'un changement pourrait coûter laisse la file d'attente intacte. |
| Explorer une idée | Un projet de travail qui peut être révisé ou rejeté. L'agent identifie la décision qui modifierait le travail. |
| Demander du travail | Un objectif avec une référence stable, le résultat visé, la portée, les critères d'acceptation et l'objectif de réalisation. Des instructions de travail explicites ou une règle d'admission autorisée peuvent la soumettre. |
| Courant | L'action actuelle, son propriétaire, ses dépendances et les progrès les plus récents. La fermeture du terminal préserve l'objectif. Un client distingue un worker local connecté d'un worker qui peut continuer à travailler en arrière-plan. |
| Nécessité d'une décision | Un choix concret, une recommandation avec raisonnement, l'acteur autorisé à décider et la conséquence de chaque réponse. |
| Livraison | L'artefact exact, la révision ou la release, la destination, l'autorité utilisée et le résultat enregistré de la destination. |
| Enseignement | Une friction enregistrée, un changement proposé avec un propriétaire et une évaluation qui montre si elle a contribué aux travaux ultérieurs. |

### Quatre décisions concernant les produits { #four-product-decisions }

| Décision | Approches envisagées | Le comportement et la raison de Kiros |
| --- | --- | --- |
| À bord | Remplir le questionnaire de politique à l'installation, ou découvrir la repo et établir seulement les choix nécessaires pour commencer. | Découvrez d'abord. Afficher la limite de livraison et la portée de stockage avant l'activation. Interrogez-vous sur les capacités manquantes lorsque l'action concernée est demandée. Cela maintient l'adoption locale petite et donne aux équipes une politique inspectable. |
| Façonnage | Donnez à chaque idée une spécification complète, ou soumettez-vous à la conversation une fois que le résultat est clair. | Échelle le mémoire à l'incertitude. Une seule ligne peut s'insérer dans une seule carte. Un changement multi-repo peut avoir des enfants et des résultats de dépendance. Une question de recherche peut se terminer par des résultats. Une demande d'information ne dépense pas en elle-même le budget des workers. |
| Autonomie | Choisir un niveau pour l'ensemble de l'usine, ou accorder des actions spécifiques dans le contexte. | Utilise les actions nommées, la cible et la classe des tâches. Une équipe peut autoriser les modifications et la création de PR, déléguer les fusions de routine et réserver la promotion de la production pour un propriétaire de la version. Chaque décision montre la règle effective en anglais clair. |
| Amélioration | Promouvoir automatiquement chaque observation à des instructions partagées, ou proposer un changement à l'endroit qui possède l'échec. | Commencez par une observation ciblée et un propriétaire. Des pannes répétées de configuration peuvent justifier la fixation d'un pilote. Un invariant de produit fait partie du code et des tests. Une expérience comportementale peut justifier une nouvelle version de playbook. Le partage et la promotion suivent la politique de la destination. |

## Installer dans un projet existant { #install-into-an-existing-project }

Lance le skill de setup dans le repo pour prévisualiser les commandes détectées, les droits locaux et les fichiers proposés.

```text
Project          report-viewer
Build and test   pnpm test from the project CI, run in packages/viewer
Run the app      pnpm dev from the project manifest
Data             disposable test workspace required for the browser checks
Delivery         local patch on this machine
Decisions        local owner in this terminal
Learning         private friction history
Changes          repository profile, runtime adapter instructions, fixture recipe
```

Inspecte le diff et applique le profil local, ou choisis une draft PR comme destination. Le setup valide le profil et montre les résultats des checks passifs. Lance une commande détectée dans l’environnement autorisé pour confirmer qu’elle marche et garder le résultat. Si un accès d’organisation manque, le setup indique ce qui bloque et qui peut le débloquer. Le reste reste disponible. Un nouveau setup affiche le diff par rapport aux réglages du repo et préserve tes changements.

En équipe, Kiros peut préparer le profil dans une branche et passer par la review habituelle. Le reviewer voit les contraintes de l’organisation, les choix du repo et la règle qui bloque une action. Il peut approuver un profil plus limité. Un nouveau clone réutilise le profil versionné avec ses identités runtime et données de test. Dans un monorepo, l’intake sélectionne le package ou pose une question si plusieurs restent plausibles.

**J01 — Installer, rejouer, partager.** Sur un workspace avec des règles d’agent et deux packages, prévisualise les écritures et le répertoire de travail. Deux activations donnent une seule installation, gardent les instructions existantes et signalent les conflits. Un autre clone affiche ce qu’il peut faire avant de lancer un run.

**J02 — Disponibilité partielle.** Si la CLI locale marche mais que la fixture UI est indisponible, le profil montre que la CLI est prête et pourquoi le parcours UI est bloqué. Un objectif limité à la CLI peut démarrer.

## Cadrer et lancer une demande { #shape-and-dispatch-a-request }

Le skill d’intake distingue une question, une demande de plan et une demande de travail. Il inspecte le repo et utilise les droits effectifs de la personne qui soumet. Une intégration Slack ou tracker peut créer le même type d’objectif. Un retry de l’événement source retrouve l’objectif existant. Les modifications qui changent la demande restent liées à leur auteur.

La carte contient le résultat observable, ce qui doit continuer de marcher, la surface touchée, les checks et le point d’arrêt. L’agent complète les détails d’implémentation. Si deux interprétations changent le résultat, il demande de trancher et explique l’effet. Avec un scope clair et l’autorisation requise, une demande directe peut partir. Une proposition issue d’un brainstorming reste en attente de dispatch.

Le dispatch crée un objectif durable. Le run enregistre son responsable d’exécution, le workspace, la baseline et la politique. Le playbook donne la procédure. Selon le runtime, un sous-agent peut prendre une investigation ou une review limitée. Les dépendances, résultats et décisions restent attachés à l’objectif pour permettre une reprise sans la conversation initiale. Demander l’état du travail ne crée pas de nouvelle tentative.

Un geste utilisateur peut demander plusieurs appels. Le client garde l’identité du dispatch jusqu’à avoir récupéré les réponses de `objective.submit` et `run.start`. Au retry, il réutilise la clé de chaque opération. Pour l’intake automatique, garde les clés avec l’événement source ou dérive-les de façon déterministe dans le namespace de l’adaptateur. Après une coupure, lance le run manquant ou retrouve celui qui a démarré. Une relance volontaire après la fin crée un nouveau run sur le même objectif.

### Prendre la même décision entre les clients { #make-the-same-decision-across-clients }

| Entrées et contexte | Interprétation requise | Récupération visible ou action suivante |
| --- | --- | --- |
| « Comment marche l’export ? » ou « La PR 84 satisfait-elle la règle ? » | Répondre à partir des informations accessibles. La lecture seule ne donne aucun droit de changer ou publier. | Afficher l’état observé et ce qui manque. |
| « Enquête sur la lenteur de l’export. » | Lancer un objectif en mode investigation qui rend des conclusions. | Garder les preuves et permettre de lancer une implémentation depuis le résultat. |
| « Corrige et ship » dans un repo qui permet PR, merge et deploy | Prendre la destination par défaut de cet intake, dans les droits applicables. Sans défaut, demander où s’arrêter avant un effet externe. | Afficher la destination sur la carte. La changer demande un amendement soumis à la politique. |
| « Ça me va » dans un fil de discussion | Garder le feedback. Une décision requiert une action explicite, une identité autorisée et une révision candidate identifiée dans un client qui peut décider. | Montrer la révision, la règle applicable et l’opération disponible. |
| Retry de l’intake avec une demande différente sous la même clé | Signaler le conflit. L’objectif initial et ses droits restent valides. | Lier l’objectif pour les lecteurs autorisés. Passer par un amendement explicite ou une nouvelle opération. |
| Le run attend une fixture, une réponse ou une review obligatoire | Afficher le blocage et le responsable. Une pause opérateur a une raison distincte. | Montrer les unités qui peuvent avancer. La pause prend effet quand l’exécuteur en accuse réception conformément au contrat. |
| Mesures incomparables | Afficher `inconclusive`. Un prérequis manquant donne `unavailable`. Un écart comparable donne `fail`. | Afficher le critère, ce qu’il faut rejouer, configurer ou décider. Un résultat positif observé donne `pass`. |

Les clients utilisent les modes `investigate`, `implement` et `verify` et les actions `patch`, `pull_request`, `merge`, `deploy` et `rollback` du contrat. Les libellés de l’interface peuvent être traduits. Pour afficher une opération comme terminée, récupère son résultat auprès de la source qui fait autorité. Un check vert, une décision approuvée et une livraison sont trois faits consultables séparément.

**J03 — Discovery et dispatch.** Demande un plan puis modifie son scope. La proposition intègre les deux échanges et aucun run ne démarre. Demande une draft PR et vérifie la destination sur la carte. Interromps l’intake entre la soumission et le démarrage, puis rejoue deux fois l’événement. Tu retrouves un objectif et un run. Rejoue avec la réponse de démarrage perdue après écriture. Une relance volontaire après completion reçoit un autre ID sur le même objectif.

**J04 — Changement de scope.** Ajoute un deuxième critère à un objectif actif. Affiche l’effet sur le scope, le coût et l’acceptation. Versionne les modifications acceptées et lie-les aux runs touchés. Le travail antérieur reste consultable. Une suite indépendante peut avoir son propre objectif.

## Livrer une feature dans un nouveau projet { #ship-a-feature-in-a-new-project }

Pars d’une petite CLI qui lit du CSV et renvoie des totaux en JSON. Le playbook feature lit le repo et les entrées de test. Il lui faut une baseline Git. Sur une branche vide, le setup propose au responsable d’autoriser le premier commit. Décide du comportement sur une ligne invalide avant le dispatch. Ici, on attend un code de sortie non nul et le numéro de ligne.

Le run livre une tranche verticale. Il lance la vraie commande avec un fichier valide et un fichier invalide et vérifie stdout, stderr et les codes de sortie. La carte montre le patch, les commandes, les résultats et le diff. Pour valider la livraison locale, le patch doit rester récupérable depuis le reçu après le nettoyage du worker. Publier un package demande une autre autorisation. En équipe, le même objectif peut viser une PR et passer par les règles du repo.

**J05 — Acceptation greenfield.** Rejoue les deux entrées depuis un checkout neuf. Vérifie les totaux et le comportement sur une ligne invalide. L’artefact reste accessible et le reçu indique la destination locale.

## Corriger un bug brownfield sur deux runtimes { #correct-a-brownfield-defect-across-two-runtimes }

Corrige la CLI pour que `--json` renvoie un entier pour `row_count` et que la sortie texte reste identique. Reproduis l’erreur de type sur une baseline connue avec des données stables. Note les échecs déjà présents et la règle qui s’applique à chacun.

Ajoute un test de régression déterministe qui échoue pour la bonne raison sur la baseline et passe sur la révision candidate. Une fixture qui ne démarre pas donne un résultat non concluant. La politique du repo indique si un vérificateur indépendant ou la CI doit rejouer le check. Si un artefact expire ou qu’un accès est perdu, le worker indique quels critères sont touchés et qui peut les débloquer.

Ferme le premier terminal puis ouvre le même objectif depuis un autre runtime. La carte de review peut afficher ce résultat.

```text
Requested delivery      merge into main
Candidate               c2, PR 84
JSON row_count          integer on c2, replay command available
Default text output     unchanged on c2
Known unrelated failure present on baseline and c2, existing repository waiver linked
Decision needed         repository maintainer may authorize merge of c2
```

Tu peux inspecter le patch, rejouer les checks ou demander des modifications. Le client appelle `delivery.evaluate` pour prévisualiser sans effet externe. Une identité en lecture voit la règle applicable et qui peut décider. Si un commit remplace c2, l’ancienne décision et les preuves dépendantes ne couvrent plus le nouveau candidat. La forge ne merge qu’une révision qui satisfait les règles actuelles. Le reçu pointe vers le merge observé et la révision résultante.

**J06 — Preuve brownfield.** Utilise une fixture avec quatre cas. Un échec connu, un ancien test vert devenu rouge, un nouveau test en échec et un test historique supprimé. Le résultat indique le scope et l’effet de chacun sur la politique. Une dérogation pour le premier ne couvre pas les trois autres.

**J07 — Décision entre clients.** Le second client lit les mêmes preuves et le même objectif. Une identité en lecture seule ne peut pas merger. Passe de c2 à c3 après l’ouverture de l’écran d’approbation. La demande de merge indique que la révision est obsolète. Le client peut rafraîchir la carte et garder l’historique.

## Expédier un changement de performance avec un numéro défendable { #ship-a-performance-change-with-a-defensible-number }

Un propriétaire de service demande : « Obtenez la recherche p95 en dessous de 200 ms sur notre catalogue standard, et conservez l'ordre des résultats. » Le playbook de performance capture la version du catalogue, la distribution de la charge de travail, la politique de cache, la proximité, la classe matérielle, le protocole d'échantillonnage et une baseline. Le profil fournit un protocole de comparaison pré-approuvé. Le worker établit le niveau de référence avant de modifier la mise en oeuvre et conserve les échantillons bruts. Si le catalogue standard est manquant, il indique quelle mesure est bloquée. Un ensemble de données plus petit peut éclairer l'enquête pendant que le critère d'acceptation reste ouvert.

Après la mise en œuvre, le vérificateur répète la charge de travail dans des conditions comparables et vérifie la commande d'un appareil déterministe. La carte d'examen peut dire : « Référence p95 260 ms, candidate p95 185 ms, cible inférieure à 200 ms, trois parcours appariés, série d'échantillons jointe, commande inchangée. » Si la carte est de nouveau en désaccord avec le seuil, elle fait état d'incertitudes et peut être répétée dans les limites du budget ou demande une décision budgétaire limitée. La livraison suit la règle configurée pour ce changement sensible aux performances.

**J08 — Intégrité de la mesure. Le résultat expose le changement d'entrée et retient un verdict comparable. Lors d'une rediffusion correspondante, passer la cible de latence tout en brisant la commande de résultat bloque toujours la livraison demandée.

## Fermer une enquête sans changement de code { #close-an-investigation-without-a-code-change }

Un agent de soutien présente un rapport indiquant qu'un bureau exporte sa dernière ligne. Intake enregistre la version de l'application rapportée, une entrée d'exemple expurgée et le contenu du fichier observé. Le playbook d'investigation exécute le même fixture sur la version rapportée, la branche par défaut et la compilation publiée. Il identifie une correction déjà présente sur la branche par défaut et confirme que la version rapportée échoue toujours. La sortie nomme la première révision fixe vérifiée et la version affectée testée, affiche le replay et distingue l'état de la publication de l'état de la source.

L'enquête peut se terminer par un artefact de recherche et un lien avec la solution existante. Son plafond de livraison limite les actions possibles. Le retour des résultats ne nécessite aucune mesure de livraison de code. L'adaptateur d'admission peut afficher un résultat sur le thread d'origine seulement lorsque sa portée d'intégration configurée inclut cette action. Si le rapport original était un correctif pour les clients, le client continue à montrer le critère de release comme étant en suspens, ou enregistre une modification explicitement acceptée et remise au propriétaire de la release. Une confirmation de niveau source ne répond pas à un critère de release du client.

**J09 — Aucun duplicata du PR.** Compte tenu d'un correctif valide, produire un reçu de conclusions et zéro PR de mise en oeuvre. Compte tenu d'un rapport qui ne peut pas être reproduit avec les données fournies, retourner les conditions testées, l'incertitude restante et la prochaine preuve spécifique nécessaire. Évitez de classer le comportement signalé comme étant fixé à partir d'une reproduction infructueuse.

## Lancer une campagne multi-dépôts { #deliver-a-multi-repository-campaign }

Un ingénieur de plateforme demande une mise à niveau de la bibliothèque cliente sur douze services. Un client de la campagne tient l'inventaire, un objectif de la campagne et un enfant par dépôt. Elle persiste dans les conditions de la campagne à l'enfant et de la release de l'onde. Il accède à chaque enfant par le protocole public Kiros en utilisant l'autorisation pour cette portée enfant. Le parent enregistre l'objectif de compatibilité et la politique de déploiement. Chaque enfant hérite de l'obligation d'acceptation commune, résout son profil local, son arbre de travail, son propriétaire et sa limite de déploiement, et rend compte de son propre résultat.

La campagne publie d'abord deux services pilotes. Les dix autres attendent l'observation de la santé du pilote. Un service gère déjà la nouvelle bibliothèque et renvoie un résultat vérifié de l'état existant. Un service manque d'un dispositif d'intégration et demande à son propriétaire de prendre une décision. Un troisième a soumis un rapport de situation et attend son approbation habituelle. La vision de la campagne fait état de ces résultats séparément avec des liens avec leur propre repos. Le travail en dehors de la chaîne de la dépendance peut se faire dans les limites de la concurrence et des dépenses. Un membre peut voir des progrès globaux et seul l'enfant détaille ses permissions d'espace de travail.

Après qu'un worker se reconnecte, il réconcilie l'objectif de l'enfant, la révision et le reçu à distance. Le rejouage d'un déclencheur de campagne ne doit pas faire double emploi avec des enfants, des PR ou des libérations. Un propriétaire de la politique peut interrompre les vagues futures et poursuivre les observations autorisées des travaux déjà effectués. L'achèvement de la campagne exige que chaque repo remplisse le critère indiqué ou comporte une exception expressément autorisée en vertu de la politique de campagne. Le rapport final énumère les exceptions résiduelles, les propriétaires et les destinations de livraison.

**J10 — Lancement de la campagne.** Rejouer le même déclencheur, puis interrompre le coordonnateur après la fusion du premier PR pilote. La campagne restaurée relie les mêmes enfants et un pilote fusionne. Les vagues subséquentes restent maintenues jusqu'à l'observation sanitaire spécifiée. Une installation manquante chez un enfant indépendant n'invalide pas les accouchements achevés.

**J11 — Visibilité de l'équipe.** Ouvrir la campagne à partir d'une identité sans accès à un projet d'enfant. La réponse suit la politique de l'organisation pour les agrégats et la rédaction. Les artefacts source restent protégés par les règles d'accès de la destination.

## Récupération après livraison ou interruption de la publication { #recover-after-delivery-or-interrupted-publication }

Un déploiement a été autorisé pour la release de R et le réseau se déconnecte après que le worker a présenté la promotion. Le run enregistre l'identité de l'opération et le dernier état confirmé. Lors de la reconnexion, l'adaptateur interroge la destination à l'aide de son identité de fonctionnement ou de sa référence stable. Un reçu de promotion observé complète la livraison originale. Une absence confirmée peut permettre un retry sûre. Un résultat ambigu reste non résolu jusqu'à ce qu'un acteur ou un adaptateur de confiance le réconcilie.

Le moniteur de publication constate plus tard que R dépasse le budget d'erreur configuré. Le propriétaire voit la release, le signal, la fenêtre de surveillance, la dernière libération saine connue et l'action autorisée par la politique. Si le profil donne un retour automatique pour cette classe, l'adaptateur de release peut l'effectuer. Sinon, un propriétaire de la release décide. Un retour en arrière est une livraison vérifiable distincte faisant référence à la version originale. Son achèvement comprend un reçu et une nouvelle observation de santé. La livraison originale reste dans l'histoire. Un suivi technique peut ajouter un contrôle de régression ou réviser la politique de déploiement et être évalué sur les livraisons ultérieures.

**J12 — Publication incertaine.** Laisser tomber la réponse après une promotion à distance réussie. La récupération trouve le reçu original ou signale une remise non réglée. La destination ne voit qu'une seule promotion pour l'opération.

**J13 — Récupération de la mainlevée.** Traverser le seuil du budget des erreurs dans un environnement contrôlé. S'assurer que seule l'action autorisée se produit, que le retour vise la release prévue, que le reçu indique qui ou quoi a agi et que le rapport de rétablissement indique si la santé est retournée. Une autorisation de révocation expirée entraîne une nouvelle décision.

## Améliorer l'usine et la construire { #improve-the-factory-and-build-on-it }

Une équipe voit sept interruptions de préparation de fixation sur une vingtaine de pistes admissibles. La vue de friction les regroupe par cause, identifie les objectifs touchés et relie les versions du profil et du conducteur. Un propriétaire demande une amélioration. Il ajoute une commande de fixation réutilisable, exécute à la fois les anciennes et les nouvelles procédures de préparation sur les configurations représentatives et propose une mise à jour du profil en version. Un repo différent utilisant un autre cadre peut garder son propre pilote.

L'équipe accepte une révision candidate pour un déploiement contrôlé. Sur les vingt prochaines courses admissibles, il passe en revue les interruptions par run admissible, le temps de préparation, les interventions humaines, la qualité et le coût total. Trois interruptions dans une vingtaine de parcours admissibles sont attribuables à cette fenêtre d'observation. Une allégation d'amélioration générale nécessite une combinaison de cas comparables et des preuves adéquates. Le propriétaire peut retourner la version du pilote si une nouvelle défaillance apparaît. Le dossier distingue un changement, un déploiement, un effet mesuré et la décision de le conserver ou de le retourner.

Lorsqu'une révision candidate modifie une politique, un budget ou des règles de vérification partagés, il doit suivre la voie d'examen du propriétaire. Un playbook peut proposer une mise à jour et fournir des preuves à l'appui. L'objectif en cours d'exécution continue d'utiliser sa politique applicable et de vérifier les règles de version. Les reçus de livraison antérieurs demeurent interprétables.

Un auteur d'intégration peut construire une entrée Slack et un tableau de bord de release contre les mêmes opérations utilisées par le terminal. L'admission cartographie un événement authentifié vers un objectif visé et un lien source. Le tableau de bord lit l'état objectif autorisé, récupère les indices et ne soumet les décisions que pour les acteurs ayant l'autorité. Chaque client s'occupe de la revalorisation et des modifications de version explicitement. Un client peut rendre une expérience plus simple, mais il doit préserver la différence entre la livraison observée et proposée, les preuves manquantes et passées, et la permission de voir et d'agir.

**J14 — Améliore à la couche propriétaire.** Une friction enregistrée conduit à un changement lié, son examinateur, sa version de déploiement et un résultat mesuré. Un changement local reste local jusqu'à ce qu'une destination partagée l'accepte explicitement. La modification d'une règle de vérification ne permet pas de qualifier rétroactivement une révision candidate rempli pour la livraison.

**J15 — Expérience de tiers.** Soumettre à travers un robot, rouvrir à travers un autre runtime et rendre sur un tableau de bord. Tous les trois exposent le même objectif autorisé, révision et résultat d'exécution. La répétition d'un événement donne la même opération logique. Les lecteurs peuvent identifier et récupérer à partir d'un déni d'accès, d'une vue statique et d'une capacité non supportée.

**J16 — Pause, budget et prise de contrôle.** Pause pendant l'exécution, épuise un budget limité ou retire un worker. Surface le dernier effet confirmé, les sorties conservées, propriétaire responsable et l'action suivante permise. Distinguer une demande de pause de la quiescence confirmée. La reprise doit respecter les effets accomplis, les pouvoirs actuels et les limites en suspens.

## Acceptation de la release pour ces parcours { #release-acceptance-for-these-journeys }

Chaque scénario d'acceptation comporte une exigence de persistance. L'historique objectif d'un client après la sortie du processus doit être en mesure de récupérer les documents ci-dessous, sous réserve de la politique d'accès et de conservation. Des transcriptions spécifiques peuvent compléter ces dossiers.

| Numéro d'identification | Installation et déclenchement | Enregistrement obligatoire | Défaut d'exercice |
| --- | --- | --- | --- |
| J01 | Installe deux fois dans un dépôt à deux paquets avec les règles existantes. Ouvre un deuxième clone. | Profil en version, contenu conservé, résultat de préparation spécifique au paquet et limite de livraison sélectionnée. | Une situation conflictuelle apparaît avec son propre dossier ou sa propre politique. |
| J02 | Désactiver l'accès à l'interface utilisateur tout en quittant l'installation CLI. | Préparation par capacité et action du propriétaire manquant. | Un run CLI peut se terminer alors que les données de l'assurance-chômage ne sont toujours pas disponibles. |
| J03 | Discutez, révisez, puis expédiez et rejouez un événement source autorisé. | Un a présenté un objectif et un envoi logique. La seule discussion ne donne pas lieu à une demande d'indemnisation des workers. | Une présentation modifiée sous une clé d'opération réutilisée renvoie un conflit. |
| J04 | Modifier la portée comportementale d'une demande active. | Nouvelle version avec acteur, différences d'acceptation et travail affecté. | Rejeter ou retirer la modification et conserver la portée effective antérieure. |
| J05 | Expédiez la première fonctionnalité CLI comme patch local. | Preuves propres à la révision candidate pour les entrées valides et malformées, ainsi qu'un reçu de patch récupérable. | Nettoyer l'arbre de travail et récupérer le produit livrable. |
| J06 | Lance la même suite avant et après une correction de filtre. | Nommé base, candidate et comparaison par vérification avec la disposition autorisée de la dette connue. | Échec, omission ou retrait d'une vérification requise et confirmation que la porte l'identifie. |
| J07 | Ouvrir un examen dans un autre délai et faire avancer la révision candidate. | La décision trace le sujet exact et les références de la preuve. | Une décision inopinée ou non autorisée ne produit pas d'effet de fusion. |
| J08 | Répéter une charge de travail sur les mêmes appareils, puis modifier l'ensemble de données. | Protocole de mesure, versions, échantillons bruts, agrégat et contrôle de commande indépendant. | Les échantillons incompatibles ne sont pas concluants. Une régression de commande bloque la livraison. |
| J09 | Enquêter sur un bug signalé corrigé sur le tronc mais toujours présent dans la version rapportée. | Résultats, révisions testées, observation reproductible et référence existante. | Une cible de production non résolue reste visible même si le tronc passe. |
| J10 | Interruption d'un déploiement de douze cibles après une fusion pilote. | Cartographie durable des enfants, recettes externes, dépendance et progrès de la cohorte. | Les déclencheurs rejoués laissent intacts les enfants existants et les accouchements. |
| J11 | Interroger une campagne en tant que membre restreint. | Projection modifiée conforme à la politique de l'organisation. | Un lien de preuve d'un enfant restreint ne peut pas accorder l'accès. |
| J12 | Perdre l'accusé de réception après une promotion. | Identification de l'opération enregistrée, réception de la destination réconciliée ou résultat explicite inconnu. | Une deuxième livraison reste bloquée alors que le premier résultat est ambigu. |
| J13 | Enfreignez le critère de la release en vertu d'une politique de rétractation. | Reçu de déploiement original, décision de rétractation ou autorisation de politique, reçu de rétractation, nouvelles preuves de santé. | Expirer l'autorisation avant le retour et exiger une nouvelle décision. |
| J14 | Promouvoir une amélioration de la fixation dans un profil partagé. | friction groupée, propriétaire, changement accepté, version de déploiement et mesure admissible. | Les champs d'application non liés et les jugements historiques conservent leurs propres versions. |
| J15 | Soumettre, lire et décider par l'intermédiaire de trois clients. | Une trace objective avec des acteurs attribuables et des reçus spécifiques aux révisions candidates. | L'accès refusé, les révisions inexistantes et les capacités non soutenues donnent des résultats concrets aux clients. |
| J16 | Pause, termine ou épuise un worker, puis reprend ailleurs. | Dernier effet confirmé durable, raison de l'interruption, budget restant et autorisation d'action suivante. | La réconciliation précède toute réessayer d'une opération visible à l'extérieur. |

Une équipe indépendante doit être en mesure d'exercer J01–J16 avec un nouveau clone de projet, un espace de travail jetable et des doubles d'essai pour les destinations de livraison externes. Une vraie forge, l'IC et le second agent doivent en outre passer la livraison cross-client et les voyages de candidate à l'impasse contre une repo représentative. Une implémentation hébergée doit également passer par les parcours multi-repo, la visibilité et les publications incertaines à travers ses intégrations normales face à l'utilisateur. L'opérateur enregistre la sortie observée et la réception durable pour chaque ID d'acceptation. Un montage synthétique avec une assertion de passage décrit le comportement testé. Chaque résultat signalé identifie l'intégration qui l'a réellement fournie.

## Essayez ton implémentation à partir d'un autre client { #try-your-implementation-from-another-client }

Le [Sonde d'admission](../../contracts/probe-client.py) exerce la partie faisant face au registry de J15 contre un `kiros rpc` fourni de façon indépendante. Installe le [Dépendances des pythons](../../contracts/requirements.txt) dans un environnement virtuel. Authentifier le CLI vers un espace de travail et un dépôt jetables avec un accès objectif en lecture/écriture. À partir de la commande de spécification, exécutez ce qui suit avec tes identifiants exécutables et de registry.

```sh
python contracts/probe-client.py --cli /path/to/kiros \
  --workspace sandbox --repository reports-fixture
```

Chaque invocation imprime un espace de noms unique. Pour nommer un essai, passez `--namespace` avec une nouvelle valeur. Si ton intégration a une reliure source enregistrée, ajoutez `--source-system <registered-id>` pour tester le renouvellement du même événement sous une nouvelle clé d'écriture. La sonde présente un objectif, l'amende, rejette les clés contradictoires et les écritures d'impasse, et restaure la spécification originale comme une troisième révision. Il lit les trois révisions, vérifie les reçus et valide les enveloppes filaires. Un parcours de passage imprime les numéros d'identification et de révision objectifs et sort 0. Les trois révisions demeurent dans le registry disponible aux fins d'inspection. Ses appels RPC se limitent à la découverte et à l'admission objective.
