# Exemples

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

La première ligne de la fiche indique `done` et les notes conservent le numéro accepté. Ouvre **Done** dans `kiros web` pour retrouver le même rapport. Si tu souhaites une correction, **Request follow-up** sur cette revue rouvre l’objectif. [Commandes de revue](cli.md)

## Livrer une PR et un benchmark

Demande « Accélère les exports, ouvre une PR et donne-moi un benchmark avant/après ». Au cadrage, l’agent annonce `["pr","report"]`. Il enregistre les deux dans une seule revue, puis publie la PR en brouillon après la réussite des contrôles. Pour suivre le même parcours toi-même, utilise ces commandes.

```sh
kiros finish ID revue.md --as pr --report benchmark.md
kiros review ID
kiros publish ID
```

La revue conserve le contenu de `benchmark.md`. La dernière commande ouvre la draft PR avec cette revue en description.

## Livrer un correctif

> Utilise Kiros pour corriger l’export vide. Livre un patch et explique le cas limite.

Une fois le résultat prêt, `kiros patch ID > export.patch` écrit le patch. Pour que l’agent te livre une PR en brouillon, demande-la dans l’objectif. Il faut partir d’une branche nommée, avec une origine GitHub, le droit de pousser et une CLI `gh` authentifiée. Lis la revue dans la description de la PR avant d’ouvrir le diff.

## Améliorer un playbook

Lors d’un correctif d’export, le worker constate qu’il manque une fixture. Dans sa question ou sa note de friction, il envoie la catégorie `setup`, la cause `missing-export-fixture` et la pratique proposée. Au deuxième objectif distinct du même playbook touché par cette cause, une proposition arrive dans l’inbox avec les références des objectifs. Une approbation obligatoire reste une décision humaine.

`kiros improvements` affiche le nombre d’objectifs touchés sur le nombre d’objectifs comparables observés, y compris ceux en cours. Chaque objectif compte une fois, même après plusieurs tentatives. Une pratique acceptée en privé ou pour le projet est mesurée sur les nouveaux objectifs du même playbook qui la reçoivent au démarrage. Pour un correctif de code intégré, utilise `kiros applied REF COMMIT` avec le hash complet. Le taux après correction porte alors sur les nouveaux objectifs dont le commit de départ contient le correctif. Un échantillon vide s’affiche comme tel.

[Construire un tableau des objectifs](build.md)
