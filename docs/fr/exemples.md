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

## Livrer un correctif

> Utilise Kiros pour corriger l’export vide. Livre un patch et explique le cas limite.

Une fois le résultat prêt, `kiros patch ID > export.patch` écrit le patch. Pour obtenir une draft PR, demande-la à la création de l’objectif. Il faut partir d’une branche nommée, avec une origine GitHub, le droit de pousser et une CLI `gh` authentifiée. Lis la revue dans la description de la PR avant d’ouvrir le diff.

## Améliorer un playbook

Deux correctifs d’export ont oublié un test sur la liste vide. Demande à l’agent d’enregistrer la même difficulté sur chaque objectif. `improvement.list` regroupe ces observations. Crée un objectif lié pour essayer un jeu de données vide, compare le prochain correctif avec les résultats précédents, puis décide en revue si tu adoptes la pratique. [Référence API](api.md)

[Construire un tableau des objectifs](construire.md)
