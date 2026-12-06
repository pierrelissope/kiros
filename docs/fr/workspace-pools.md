# Partager les workers entre repos { #share-worker-capacity-across-repositories }

Avec six workers, tu peux réserver deux slots à un repo et partager le reste. Tous les schedulers utilisent la même base de coordination et la même config de workspace. Ils parcourent les IDs de repo dans l’ordre, en reprenant après la dernière réservation. Si un repo n’a rien à lancer, est en pause ou n’est pas éligible, le scheduler passe au suivant dans le même cycle.

Installe chaque repo et associe-le à ses IDs stables de workspace et de repo. Garde la config du pool hors des checkouts. Utilise les IDs réels et des chemins absolus.

```json
{
  "version": 1,
  "workspace_id": "engineering",
  "capacity": 6,
  "database": {"sqlite": "/srv/kiros/pool/engineering.sqlite"},
  "repositories": [
    {"repository_id": "api", "checkout": "/work/api", "runtime": "codex", "max_active": 2, "kinds": ["implement"]},
    {"repository_id": "web", "checkout": "/work/web", "runtime": "claude", "kinds": ["verify"], "mediated": true}
  ]
}
```

SQLite coordonne plusieurs processus sur un seul host. Pour plusieurs hosts, utilise une base PostgreSQL partagée, par exemple `"database":{"service":"kiros_pool"}`. Une référence `dsn_env` fonctionne aussi. Le registry et son pool doivent partager la même instance PostgreSQL. L’enrôlement écrit l’ID d’instance dans le registry et dans un fichier compagnon avec le suffixe `.binding.json`. Place ce fichier à côté de la config sur chaque host qui dispatche. Chaque connexion vérifie l’ID avant d’accorder un slot. Garde la même capacité et la même liste de repos partout. Les checkouts, credentials et chemins de binaires peuvent varier selon le host. Le dispatcher rejette une capacité ou une liste de repos différente pour un workspace existant. La base fournit l’horloge et sérialise chaque admission sous le verrou du workspace.

Pour chaque client hébergé, renseigne le `principal` enrôlé et un `token_env` qui nomme une variable d’environnement propre au repo. La CLI l’utilise pour le RPC et les transferts d’artefacts. Configure chaque checkout avec l’URL du registry hébergé. `state_root` sélectionne un binding installé précis. Sur le host qui fait autorité, il pointe vers le registry lui-même. Pour une commande privée hors ligne, déclare son tableau d’arguments `argv` et active `mediated` si le kernel le permet. Les grants du repo continuent de définir les rôles, capabilities et budgets.

```sh
kiros pool enroll --config /etc/kiros/pool.json
kiros pool once --config /etc/kiros/pool.json
kiros pool loop --config /etc/kiros/pool.json --poll-seconds 2
kiros pool status --config /etc/kiros/pool.json
```

Enrôle les repos depuis les hosts de registry qui font autorité. Chaque host peut choisir ses repos en répétant `--repository <id>`. Laisse d’abord finir les leases existants hors pool. L’enrôlement lie le workspace au registry et au coordinateur. L’admission démarre une fois tous les repos enrôlés. Le registry vérifie le `pool_ticket` de courte durée au claim, le lie à l’identité, au repo, à l’unité et à la génération, puis le revérifie à chaque écriture sous lease. Cela vaut aussi pour un appel direct à `work.claim`. La sortie du scheduler et l’audit montrent les IDs de repo, de travail et de slot. Ces IDs de slot ne permettent pas de réclamer du travail.

Une boucle traite une unité à la fois. Lance plusieurs boucles pour augmenter le parallélisme. `once` renvoie le repo retenu, le run, l’ID de travail et le résultat. Si rien ne démarre, lis le statut et les IDs de repos indisponibles. `status` affiche l’occupation, l’enrôlement, le dernier repo essayé et les 25 derniers événements de réservation, de travail, de libération ou d’administration.

`pool pause` bloque les nouvelles réservations et laisse les workers en cours finir. `pool cancel` révoque aussi les tickets. Les workers perdent leurs droits à la prochaine commande sous lease ou au prochain heartbeat. `pool resume` rouvre l’admission. Un slot révoqué reste occupé tant que son ancien worker peut encore tourner. Un autre worker peut le reprendre après libération confirmée ou expiration. Une réservation non réclamée expire après 30 secondes. Un slot pris est rafraîchi avec le lease du repo (90 secondes) et expire sans renouvellement après 100 secondes. La base conserve le curseur, les réservations et l’audit après un crash du dispatcher.

## Garder la baseline Git disponible { #keep-the-git-baseline-available }

À l’admission, Kiros conserve la baseline exacte dans une ref Git privée. Un force-push et le garbage collector Git peuvent tourner sans faire disparaître cette base pendant qu’un worker hors ligne l’utilise. Publier une révision candidate ajoute d’autres refs privées. Inspecte-les ou libère-les lorsque le run est terminé, que la rétention a expiré et qu’aucun vérificateur ni livraison en cours ne les retient.

```sh
kiros material release --run RUN_ID
kiros material release --run RUN_ID --apply
```

La première commande liste les refs privées éligibles et ce qui les retient. La seconde compare les OID et supprime les refs dans une transaction Git. Le registry consigne le retrait et garde les IDs de révisions et les reçus historiques. Le garbage collector applique les règles habituelles de Git. En hébergé, lance la commande sur le host qui fait autorité, depuis le checkout installé, avec `--state-root <registry-directory>`.
