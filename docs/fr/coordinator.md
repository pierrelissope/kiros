# Coordinateur et exécution parallèle

Le coordinateur explique les blocages, arbitre les conflits entre objectifs et vérifie le résultat global. Il se réveille sur une décision, une découverte qui change le plan, une livraison ou une question. Le responsable de chaque objectif organise son travail et transmet un point de reprise en cas de changement de runtime. La personne ou l’agent qui évalue le résultat reste indépendant de son auteur.

## Quels objectifs peuvent avancer ?

<figure class="doc-flow">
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

## Capacité et limites des fournisseurs

Par défaut, le projet a deux places pour les responsables d’objectif et une place réservée à la revue indépendante. Modifie la répartition dans **Settings**. Le travail éligible reste en file quand toutes les places sont prises. Le choix du runtime reste celui de la demande ou du plan approuvé.

Kiros ne connaît pas la disponibilité chez les fournisseurs. Sans protection confirmée contre les dépassements payants, un lancement sans supervision reste bloqué même si une place est libre. Une autorisation explicite peut débloquer le lancement dans le runtime choisi. Kiros n’a ni contrôle de facturation ni fournisseur de secours automatique.

## Reprendre une session

Lis `initiative.events` après le dernier curseur. Le coordinateur désigné appelle `initiative.advance` pour réévaluer les affectations. Utilise **Start or resume coordinator** pour reprendre. Pour changer le runtime d’un seul objectif, suis la [procédure de transfert](coordination.md).

[Initiatives et révisions du plan](initiatives.md) · [Dépendances et décisions](dependencies.md)
