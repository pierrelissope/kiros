# Construire sur l’API

Construis une page locale qui affiche les objectifs en attente et leur livraison. Le navigateur demande la page à ton backend. Ce dernier interroge Kiros par un socket Unix.

## Se connecter à un projet

Dans le projet, ajoute une demande et lance le serveur. Laisse ce terminal ouvert.

```sh
kiros add "Enquêter sur la lenteur des exports" report
kiros serve
```

Dans un autre terminal, remplace `/chemin/api.sock` par le chemin affiché.

```sh
curl --unix-socket /chemin/api.sock http://localhost/api \
  -d '{"method":"objective.list"}'
```

Tu reçois un tableau JSON. Affiche `title` pour le titre court et `intent` pour la demande complète. Pour suivre le travail, utilise `phase` et `progress` (`done` et `total`, ou null avant la planification). Chaque ligne contient aussi `id`, `deliverables`, `status`, `blockedBy` et `source`.

## Afficher la file dans le navigateur

Depuis un clone du dépôt Kiros, démarre le client fourni en exemple avec le même chemin.

```sh
bun examples/queue-viewer.ts /chemin/api.sock
```

Ouvre l’adresse locale affichée. Ajoute un objectif avec `kiros add`, puis actualise la page. Tu retrouves la même demande dans le terminal et dans le tableau. [Code complet de l’exemple](https://github.com/pierrelissope/kiros/blob/main/examples/queue-viewer.ts)

Le backend envoie une requête fixe, échappe le texte des objectifs et renvoie le tableau en HTML. Pour afficher une revue, appelle `objective.get` pour retrouver ses versions, puis `result.get` pour lire le résultat. Garde le socket privé. Un client qui y accède peut également modifier les pratiques et publier une PR.

## Appeler Kiros depuis un script

Un agent ou un script peut transmettre la même requête sur l’entrée standard. Cette commande ouvre directement le projet et écrit le résultat en JSON.

```sh
echo '{"method":"objective.list"}' | kiros api
```

En cas de requête invalide, la CLI rend un code non nul et écrit sur la sortie d’erreur. Le socket répond avec un statut HTTP 400 et un champ `error`. [Méthodes et paramètres](api.md)
