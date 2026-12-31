# Exemples

Tu peux essayer ces trois modes de livraison dans un dépôt Git configuré. Le dernier exemple montre comment un problème récurrent devient une proposition de pratique.

## Produire un rapport en terminal

Dans un projet configuré, ajoute une enquête à la file. Remplace `ID` par l’identifiant renvoyé par `add`.

```sh
kiros add "De quel commit part cette enquête ?" report
kiros start ID
```

Place-toi dans le dossier indiqué par `start`. Les commandes suivantes enregistrent le titre et le hash du commit réellement examiné. Une enquête peut se terminer au commit de départ.

```sh
report=$(mktemp)
git log -1 --format='Point de départ : %s (%H)' > "$report"
kiros finish ID "$report"
kiros review ID
```

Lis le rapport et les vérifications. Si tu acceptes le résultat, remplace `REVUE` par le numéro de **Verification** imprimé par la dernière commande.

```sh
kiros complete ID REVUE
kiros show ID
```

La première ligne de la fiche indique `done` et les notes conservent le numéro accepté. Ouvre **Objectives → Completed** dans `kiros web` pour retrouver le même rapport. Si tu souhaites une correction, **Request follow-up** sur cette revue rouvre l’objectif. [Commandes de revue](cli.md)

## Livrer une PR et un benchmark

Demande « Accélère les exports et donne-moi un benchmark avant/après ». Au cadrage, l’agent annonce `["pr","report"]`. Il enregistre les deux dans une seule revue, puis publie la PR en brouillon après la réussite des contrôles. Pour suivre le même parcours toi-même, utilise ces commandes.

```sh
kiros finish ID revue.md --as pr --report benchmark.md
kiros review ID
kiros publish ID
```

La revue conserve le contenu de `benchmark.md`. La dernière commande ouvre la draft PR avec cette revue en description.

## Livrer un correctif

> Utilise Kiros pour corriger l’export vide. Livre seulement un patch et explique le cas limite.

Une fois le résultat prêt, `kiros patch ID > export.patch` écrit le patch.

## Améliorer un playbook

<figure class="doc-flow">
<figcaption>Une fixture d’export manquante peut donner lieu à une pratique</figcaption>
<ol>
  <li><strong>Suivre la cause</strong><span>Utilise missing-export-fixture sur les objectifs concernés.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Relire la proposition</strong><span>Compare les deux cas. Adopte la règle dans ce clone ou pour le projet, ou décline.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Appliquer aux prochains objectifs</strong><span>Les nouveaux objectifs récupèrent la pratique à leur démarrage.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Mesurer la récurrence</strong><span>Compare les objectifs qui ont le même playbook initial avant et après l’adoption.</span></li>
</ol>
</figure>

Lors d’un correctif d’export, le worker constate qu’il manque une fixture. Dans sa question ou sa note de friction, il envoie la catégorie `setup`, la cause `missing-export-fixture` et la pratique proposée. Au deuxième objectif distinct du même playbook touché par cette cause, une proposition arrive dans l’inbox avec les références des objectifs. Une approbation obligatoire reste une décision humaine.

`kiros improvements` affiche le nombre d’objectifs touchés sur le nombre d’objectifs comparables observés, y compris ceux en cours. Chaque objectif compte une fois, même après plusieurs tentatives. Une pratique acceptée en privé ou pour le projet est mesurée sur les nouveaux objectifs du même playbook qui la reçoivent au démarrage. Pour un correctif de code intégré, utilise `kiros applied REF COMMIT` avec le hash complet. Le taux après correction porte alors sur les nouveaux objectifs dont le commit de départ contient le correctif. Un échantillon vide s’affiche comme tel.

[Construire un tableau des objectifs](build.md)
