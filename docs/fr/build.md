# Construire sur l’API

L’API locale te permet d’afficher les objectifs en attente et leurs livrables. Le backend de l’exemple interroge Kiros par son socket Unix et renvoie un tableau HTML au navigateur.

## Se connecter à un projet

Dans le projet, ajoute une demande et lance le serveur. Laisse ce terminal ouvert.

```sh
kiros add "Enquêter sur la lenteur des exports" report
kiros serve
```

Dans un autre terminal, remplace `/chemin/api.sock` par le chemin affiché.

```sh
curl --unix-socket /chemin/api.sock http://localhost/api \
  -d '{"method":"objective.list","params":{"includeSteps":true}}'
```

Tu reçois un tableau JSON. Affiche `title` pour le titre court et `intent` pour la demande complète. Pour suivre le travail, utilise `phase` et `progress` (`done` et `total`, ou null avant la planification). Chaque ligne contient aussi `id`, `deliverables`, `status`, `blockedBy` et `source`.

Cet exemple demande le détail des étapes. Pour un objectif en file sans plan ni propriétaire, la réponse contient `progress: null`, `steps: []` et `ownerRuntime: null`. Utilise `objective.get` pour retrouver les identifiants ou les preuves des étapes.

## Afficher la file dans le navigateur

Depuis un clone du dépôt Kiros, démarre le client fourni en exemple avec le même chemin.

```sh
bun examples/queue-viewer.ts /chemin/api.sock
```

Ouvre l’adresse locale affichée. Ajoute un objectif avec `kiros add`, puis actualise la page. Tu retrouves la même demande dans le terminal et dans le tableau. [Code complet de l’exemple](https://github.com/pierrelissope/kiros/blob/main/examples/queue-viewer.ts)

Le backend envoie une requête fixe, échappe le texte des objectifs et renvoie le tableau en HTML. Garde le socket privé. Un client qui y accède peut également modifier les pratiques et publier une PR.

## Interroger le client web intégré

Dans le projet, lance `kiros web` et ouvre l’URL affichée. Exécute cet exemple de lecture dans la console de développement de la page. Il affiche chaque objectif et le nombre de ses étapes en cours.

```js
const response = await fetch("/api", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ method: "web.overview" })
});
const data = await response.json();
if (!response.ok) throw new Error(data.error);
console.table(data.objectives.map(({ title, phase, steps }) => ({
  title, phase, running: steps.filter(step => step.state === "running").length
})));
```

Pour consulter une version, appelle `objective.get` avec `{id}`, puis `result.get` avec `{id, number}` pour la version choisie dans `results`.

Affiche **Mark as done** pour la dernière revue si `status === "ready"`, si `gate.open` vaut vrai, si l’inbox ne contient aucune décision sans réponse et si `review.stale === false`. À la confirmation, envoie `{id, review: number}` à `objective.complete` avec le numéro que le lecteur vient de voir. Le serveur vérifie aussi le verdict indépendant si la politique l’exige. S’il refuse la demande, relis l’objectif et affiche le motif. [Méthodes du navigateur, paramètres et règles de nouvelle tentative](api.md)

### Détecter la mise à jour du serveur web

Lance `kiros update` depuis l’installation qui sert Web. Si elle gère le remplacement du processus, le serveur finit les requêtes en cours puis reprend sur le même port.

Une réponse réussie de `web.overview` inclut `X-Kiros-Web-Instance`. Si sa valeur change, le processus web a changé. Le client intégré attend la fermeture des fenêtres, la fin de l’action en cours et la sortie du champ de recherche avant de recharger. [Mettre à jour le client installé](get-started.md#mettre-kiros-a-jour)

## Appeler Kiros depuis un script

Un agent ou un script peut transmettre la même requête sur l’entrée standard. Cette commande ouvre directement le projet et écrit le résultat en JSON.

```sh
echo '{"method":"objective.list"}' | kiros api
```

En cas de requête invalide, la CLI rend un code non nul et écrit sur la sortie d’erreur. Le socket répond avec un statut HTTP 400 et un champ `error`. [Méthodes et paramètres](api.md)
