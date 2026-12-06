# Ajouter un playbook, un worker, un vérificateur ou une forge { #bring-a-playbook-worker-verifier-or-forge }

Tu as ton propre playbook ou vérificateur ? Tu peux le brancher à Kiros. Ce guide utilise le pack `cli-contract` pour produire un patch et vérifier séparément les sorties JSON et texte d’une CLI. Le repo garde la main sur la commande, les critères d’acceptation et les règles de livraison. Tu verras aussi quoi enregistrer pour ouvrir une draft PR sur une autre forge.

Les checks de la fixture et la validation des digests tournent depuis ce repo. Les commandes `kiros` décrivent le comportement attendu de l’implémentation v2 de référence. Tu peux les lancer une fois cette implémentation installée. Aucun SDK Kiros requis. [Protocole d’intégration](integration-contract.md)


## Où faire un changement { #where-a-change-belongs }

| Vous ajoutez | Modifier ici |
| --- | --- |
| Vérification d'un dépôt | Son `.kiros/profile.json`. Ajoute la commande sous `capabilities`, une observation nommée sous `checks`, et l'obligation de livraison sous `rules` si nécessaire. |
| Un playbook pour un dépôt ou une équipe | Son propre pack sous `.kiros/packs/<id>/`. Pinner la procédure et la binding dans le lock, puis assigner l'exportation dans `profile.playbooks`. [Exemple](../../examples/pack/) |
| Kiros soutien pour une procédure pstack | Le binding Kiros dans [`kiros/routes/bindings/pstack/`](../../kiros/routes/bindings/pstack/), son exportation épinglée et le profil du projet qui le permet. |
| Instructions pour une personne utilisant Kiros via Codex ou Claude Code | Les skills d’entrée Kiros sous [`skills/`](../../skills/). |
| Une opération d'exécution, de vérification, de forge ou de nouveau contrôleur | Utilise l'enrôlement de l’adaptateur pour une implémentation externe. Ajoute le comportement du moteur partagé sous [`kiros/`](../../kiros/) et prolongez le contrat public lorsque les clients ont besoin d'une nouvelle opération. |

Les fichiers dans [`vendor/`](../../vendor/) sont des snapshots upstream. Pour changer de révision, suis la [procédure de mise à jour pstack](upstream-reuse.md#update-pstack).

## Installer un playbook externe dans un dépôt propre { #install-an-external-playbook-in-a-clean-repository }

Le pack inclut [le playbook externe](../../examples/pack/packs/cli-contract/playbooks/cli-contract.md), [les bindings de ses étapes](../../examples/pack/packs/cli-bindings/bindings/cli-contract/cli-contract.json), [le lock](../../examples/pack/packs.lock.json), [le profil du repo](../../examples/pack/profile.json) et [la fixture CLI avec le bug](../../examples/pack/fixture/report.py). Il associe `cli-contract/cli-contract` à l’intention `bug`. Pour l’installer ailleurs, ajoute les deux packs au lock du repo, trie-les par ID et ajuste `playbooks.bug`, le check et la règle concernés dans le profil. Si un nom existe avec un contenu différent, valide son remplacement en review de config.

À partir du dépôt de spécifications Kiros, créez un dépôt Git jetable. L'importation est délibérément locale, donc cette passerelle fonctionne toujours hors ligne.

```sh
spec_root=$(pwd)
demo_root=$(mktemp -d)
mkdir -p "$demo_root/.kiros/packs"
cp -R "$spec_root/examples/pack/packs/." "$demo_root/.kiros/packs/"
cp "$spec_root/examples/pack/packs.lock.json" "$demo_root/.kiros/packs.lock.json"
cp "$spec_root/examples/pack/profile.json" "$demo_root/.kiros/profile.json"
cp "$spec_root/examples/pack/fixture/"*.py "$spec_root/examples/pack/fixture/report-cases.json" "$demo_root/"
cd "$demo_root"
git init -q
git add .
git -c user.name='Kiros Fixture' -c user.email='fixture@example.invalid' commit -qm 'Fixture baseline'
python3 -B -m unittest -v test_report_contract
```

La commande sort 1. `test_machine_output_has_integer_count` observe une chaîne où le client a besoin d'un entier. `test_default_output_stays_readable` passe. Ces observations distinguent le bug ensemencé d'un interprète Python manquant ou d'un JSON mal formé. Pour publication, un superviseur indépendant de Kiros gère la CLI deux fois et classe sa production réelle par rapport au dossier de la boîte noire. Il enregistre à la fois la défaillance du type original et la sortie de texte conservée. Modifier les tests unitaires du dépôt ne peut pas changer ce verdict. [Assertions protégées](../../examples/pack/fixture/report-cases.json)

1. Lancez `kiros setup plan --json` dans la fixture. Le plan lit les déclarations cochées, lie le dépôt, résout les deux sources de packs et affiche les autres conditions d'exécution et de vérification. Revoir le plan et exécuter `kiros setup apply --plan <returned-digest> --json`. Un vérificateur manquant peut laisser la configuration complète avec une vérification non disponible. Le moteur désigne le grant manquant lorsqu'il montre la limite de publication.
2. Enrôle le vérificateur tel que décrit ci-dessous. Sur un modèle mesuré, fournir un fournisseur compatible qui peut honorer le plafond fini du profil. Lance `kiros doctor --exercise cli-contract --json` dans un appareil autorisé. Le résultat distingue une vérification invoquée avec succès dont les affirmations ont échoué sur cette base d'un pilote qui n'a pas démarré. Confirmer que la définition protégée inclut les deux assertions originales et que le vérificateur peut résoudre les objets Git de la fixture.
3. Dans ton terminal, demande de renvoyer un entier pour `row_count` en JSON, de garder la sortie texte et de produire un patch. Le client soumet un objectif et démarre `implement` avec le plafond `patch`. `run.get` doit indiquer `cli-contract/cli-contract`. Le changement attendu remplace `str(count)` par `count`. Le worker enregistre la révision candidate. Le vérificateur indépendant exécute le check protégé sur la révision exacte. L’adaptateur local exporte le patch et renvoie son ID d’artefact. Applique le patch sur un checkout propre de la baseline. Les deux tests doivent passer.
4. Installe le même paquet dans un autre dépôt en recopiant les répertoires sources vérifiés et les deux entrées de verrouillage à travers son examen de configuration normal, puis fournissez la commande `cli-contract` de ce projet. Le chemin source de chaque entrée est relatif à ce dépôt. Pour distribuer à partir d'un registry de packs ou Git plutôt, fournir une révision immuable du registry ou Git OID complet plus un localisateur source qui résout la racine du paquet. Changer ces pins nécessite la mise à jour du tuple source du binding, de son digest et de son cadenas. Un registry signé ou fiable peut distribuer les mêmes octets à de nombreux dépôts.

## Comment un worker découvre la bonne procédure { #how-a-worker-discovers-the-right-procedure }

`repo:<relative-directory>` résout la base de données du dépôt protégé sélectionnée pour l'admission. Le worker lit les objets Git épinglés ou une copie immuable de confiance. `embedded:<id>` se résout à l'intérieur de la distribution Kiros vérifiée. Une installation peut également enregistrer un résolveur de source Git externe autorisé. Dans tous les cas, récupérer la révision exacte et vérifier chaque fichier brut digest. Rejeter les sources insolvables, les symlinks inattendus, les identifiants dupliqués et les fichiers manquants. Les modifications de projet à leur propre pack deviennent la configuration proposée pour une exécution ultérieure. [Schéma de verrouillage](../../contracts/pack-lock.schema.json) · [Règles d'organisation](setup-and-playbooks.md)

Pour les exemples repo et intégrés, la révision du contenu est reproductible. Triez l'inventaire par les octets UTF-8 du chemin relatif. Pour chaque fichier concaténer le chemin, un onglet, son hexagone brut en minuscules SHA-256 et un LF. Prenez SHA-256 sur tous ces octets et prépendez `sha256:`. Cette convention couvre l'inventaire des dossiers. Le digest de lock épinglé séparément couvre également les exportations, les capacités, les localisateurs et leur représentation en série exacte. Limiter ces chemins d'inventaire aux noms UTF-8 séparés par une barre oblique sans caractères de contrôle. Les sources Git externes conservent leur identité de commit comme la révision et le verrou enregistre toujours chaque fichier SHA-256.

À partir du référentiel de spécifications, vérifier les fichiers bruts du pack externe et les révisions de contenu avant de les importer. Ceci n'utilise que la bibliothèque standard Python.

```sh
python3 - <<'PYTHON'
import hashlib
import json
from pathlib import Path

root = Path("examples/pack")
for pack in json.loads((root / "packs.lock.json").read_bytes())["packs"]:
    directory = root / "packs" / pack["id"]
    paths = sorted(pack["files"], key=lambda name: name.encode("utf-8"))
    assert {p.relative_to(directory).as_posix() for p in directory.rglob("*") if p.is_file()} == set(paths)
    inventory = bytearray()
    for name in paths:
        digest = hashlib.sha256((directory / name).read_bytes()).hexdigest()
        assert pack["files"][name] == "sha256:" + digest, name
        inventory.extend(f"{name}\t{digest}\n".encode("utf-8"))
    assert pack["revision"] == "sha256:" + hashlib.sha256(inventory).hexdigest()
    print(pack["id"], pack["revision"])
PYTHON
```

Le format de liaison dans les exemples est `kiros.route-binding.v1`. Chaque document a un tuple `source` avec l'ID du paquet, la révision immuable, le nom exporté, le chemin et le digest de fichier brut, un sélecteur d'exécution `target` et a commandé `steps`. Une étape a une référence upstream, le nom d'opération portable, les identifiants de capacité requis, le gestionnaire, le retour autorisé et un résultat observable. Ce sont des instructions d'exécution pour un hôte enregistré. Ils ne créent aucune identité ni aucune aide à l'action. Un paquet liant exporte son JSON en tant que données afin que l'hôte puisse l'identifier avant de commencer le modèle.

Pour chaque itinéraire sélectionné, inspecter les exportations verrouillées sous `bindings/<source-pack>/<export>.json`. Une liaison spécifique à l'exécution peut plutôt utiliser `bindings/<source-pack>/<export>.<runtime>.json`. Confirmer sa source complète contre l'exportation de la route et vérifier son propre digest. Préfère exactement un binding spécifique à l'exécution, sinon exigez exactement un binding `portable`. Les gagnants ambigus, les bindings manquants ou les tuples mal appariés bloquent cette route avec le chemin source et la raison. Une procédure de pack-local qui utilise le vocabulaire portable suit la même résolution. `run.input` fournit le verrou exact, le profil et les octets de police à un worker autorisé. Le worker résout le contenu de l'emballage en utilisant les localisateurs enregistrés.

| Champ de liaison | Comportement des workers |
| --- | --- |
| `step`, `operation`, `result` | Présentez les étapes dans l'ordre déclaré au owner assigné et conservez un checkpoint avec l'étape source, le résultat ou le bloqueur. Les noms d'opérations d'un échantillon décrivent le travail dactylographié auquel il s'attend. |
| `handler: project.check` | Résoudre la vérification nommée à travers les fichiers `checks` et `capabilities` du profil, exécuter l'argv déclaré dans son répertoire de travail enregistré et conserver le résultat réel. Pour l'exemple CLI, la seule vérification est `cli-contract`. Un itinéraire générique prend ses identifiants de vérification à partir des critères visés ou de l'attribution du travail. S'il ne peut pas identifier la vérification requise, arrêter pour la résolution. |
| `handler: runtime` | Attribuer ou exécuter l'unité désignée dans l'espace de travail et le budget admis. Les choix de modèles et de terminaux vivent dans l'adaptateur d'exécution enregistré. |
| `handler: verifier` | Exécuter le contrôle par l'entremise d'un worker ou d'un attesteur qui satisfait à sa catégorie de producteurs. Une origine indépendante reste obligatoire. |
| `handler: controller` | Demandez au contrôleur autorisé d'évaluer, de réserver et de réconcilier la destination demandée. Un worker ne peut pas s'accorder cet effet. |
| `fallback` | `block` conserve l'obligation manquante. `serial` permet une exécution en série des mêmes fonctions dans le budget et rend la substitution visible. `authorized-stop` retourne la destination réellement demandée et autorisée ou le propriétaire de la décision inachevée. Un retour en arrière n'étend jamais un grant ou modifie un critère d'acceptation. |

La [verrouillage par défaut](../../contracts/pack-lock.example.json) épingle les bindings Kiros dans [`kiros/routes/bindings/pstack/`](../../kiros/routes/bindings/pstack/), y compris les six étapes de [`pstack/bug-fix`](../../kiros/routes/bindings/pstack/bug-fix.json). Les verrous plus anciens se réfèrent aux octets de correction de bogues identiques sous l'ID du paquet `kiros-bindings`. La configuration peut encore résoudre cette identification. Une liaison compatible manquante apparaît dans `kiros playbooks` et `kiros doctor`. [Répertoire upstream](upstream-reuse.md) [Comportement au cours de le run et recul](host-conformance.md)

## Inscrire une mise en œuvre { #enroll-an-implementation }

Un paquet est la configuration du dépôt. Un worker, un vérificateur ou un adaptateur de forge est un exécutable de confiance installé par un opérateur hôte. L'enregistrement comporte deux parties. Le superviseur local identifie l'exécutable et où l'exécuter. L'administrateur du registry ou le service d'identité hébergé accorde ses principaux types de travail, dépôts, cibles, vérifications et capacités RPC. Chaque emploi reçoit l'intersection. Copier un document d'enregistrement dans un projet ne donne rien.

L'interface locale de référence proposée accepte `kiros adapter plan --registration <file> --json`, puis `kiros adapter apply --plan <digest> --json`. Les mêmes commandes peuvent connecter un exécutable local déjà autorisé à un registry hébergé. `plan` est en lecture seule. Il résout la voie exécutable et SHA-256, la portée canonique et les obligations demandées, consulte les inscriptions existantes, fait état de différences et fait état de subventions non réglées. `apply` vérifie l'ancien digest installé et les octets proposés, écrit un enregistrement appartenant à l'opérateur et retourne l'identifiant de l'adaptateur, la révision, la portée effective, les capacités, l'état de préparation et le propriétaire de subvention manquant. La réapplication converge. `kiros adapter remove --id <id> --json` prévisualise l'enlèvement et `--apply` désactive les futures admissions, clôture les leases actifs et conserve les reçus enregistrés et tout rapprochement de fournisseurs en attente. Ce sont des commandes de l'administration locale. Le RPC public demeure inchangé.

Un document d'enregistrement local utilise cette forme d'entrée. L'exemple suivant décrit un binaire de vérificateur fourni par l'équipe d'adoption. Remplacer le chemin exécutable illustratif, le digest, la portée et les références d'identité par l'installation réelle. `registry_identity_ref` et `provider_identity_ref` identités fournies par l'administrateur. Il n'y a pas de valeur probante dans ce document.

```json
{
  "version": 2,
  "id": "reports-verifier",
  "role": "verifier",
  "argv": ["/opt/reports/bin/kiros-worker", "verify"],
  "executable_sha256": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "scope": {"workspace_id": "demo", "repository_id": "reports"},
  "registry_identity_ref": "local:reports-verifier",
  "kinds": ["verify"],
  "abilities": ["workspace.read", "check.run"],
  "checks": ["cli-contract"],
  "producer": "independent"
}
```

| Entrée d'enregistrement | Signification et validation |
| --- | --- |
| Fréquent | Nécessite `version`, stable `id`, `role`, exécutable absolu `argv`, `executable_sha256`, `scope`, `registry_identity_ref`, a autorisé le travail `kinds` et l'exécution revendiquée `abilities`. `role` est `runtime`, `verifier` ou `delivery`. Rejeter les champs inconnus et un exécutable argv dont les octets résolus diffèrent. Faites confiance aux dépendances installées par l'exécutable sous les contrôles de release normaux de l'hôte. Utilise un enregistrement par champ d'application, ou élargissez une liste de dépôt approuvée par l'administrateur pour séparer les bindings. |
| Durée | Nécessite `runtime_id`, `execution_mode` (`observed` ou `mediated`) et supporte `kinds` tiré de `investigate`, `implement`, `review`. Un modèle d'accès de référence de compte de fournisseur optionnel. L'application d'un point d'arrêt difficile à l'agent d'exécution nécessite l'isolement par la médiation. Ajouter l'identifiant d'exécution activé à `profile.runtimes` par l'examen normal du projet et le sélectionner en option comme `default_runtime`. D'autres runtimes restent disponibles pour le même objectif. |
| Vérificateur | Nécessite `checks`, classe de producteur et `kinds: ["verify"]` pour un vérificateur de sondage. L'inscription de l'émetteur résout chaque vérification nommée à une définition immuable autorisée et à un environnement autorisé. Le registry valide la séparation demandée par `independent` ou `protected_ci`. Un callback CI de confiance peut utiliser une identité de vérificateur et une attestation directe configurées avec le service hébergé et omettre complètement l'enregistrement des processus locaux. |
| Livraison | Nécessite `provider`, `actions`, `targets`, `provider_identity_ref` et `kinds: ["deliver"]`. Chaque cible utilise la paire type/ID du protocole et la cartographie stable du dépôt/forge du registry. Les actions décrivent les garanties exercées par les fournisseurs. Un adaptateur pour brouillons seulement peut annoncer `pull_request` pour `{"kind":"branch","id":"main"}`. Plusieurs enregistrements admissibles pour la même action et la même cible nécessitent un fournisseur explicitement choisi par l'administrateur. Une route ambiguë ne peut pas émettre un écrit. |

Le superviseur commence l'exécutable admis en tant que vecteur argv avec un environnement contrôlé par l'opérateur. Il fournit un fichier de contexte JSON en lecture seule via `KIROS_ADAPTER_CONTEXT`. Le contexte local v2 contient `version`, `adapter_id`, `scope`, `transport` (`local-cli` ou `https-rpc`), `endpoint`, `registry_identity_ref` et le `repository_locator` approuvé. `endpoint` est le chemin CLI installé pour le transport local ou l'URL `/v2/rpc` configurée pour le transport hébergé. L'adaptateur local invoque que CLI avec `rpc` sous son identité OS inscrite ou son courtier local projeté. Un adaptateur hébergé résout son propre titre de service par l'intermédiaire de son fournisseur d'identité et authentifie par rapport à TLS. Le runtime et les qualifications des fournisseurs sont fournis séparément à leurs processus respectifs. Une mise en oeuvre incapable d'isoler le certificat de vérification du processus de mise en oeuvre ne peut pas prétendre à une provenance indépendante. [Garanties du fournisseur et du coureur](host-conformance.md)

L'inscription du registry peut être assurée par une interface utilisateur hébergée, une configuration d'infrastructure ou un fournisseur d'identité existant. Le service doit retourner une pièce d'identité principale authentifiée, une portée, des méthodes/capacités accordées, des types admis ou des définitions de vérification, le propriétaire de l'expiration/révocation et l'état de préparation. Les déclarations de rôles dans l'exemple sont des revendications que l'administrateur doit confirmer. `contract.describe` retourne les capacités actuelles de fil efficace pour chaque identité. La politique, et non le dossier d'enregistrement, est la source des valeurs accordées.

## Joindre un worker, vérifier et forger à un objectif { #attach-a-worker-verifier-and-forge-to-one-objective }

| Composante | Appels lancés par la mise en œuvre | Observation d'acceptation |
| --- | --- | --- |
| Travailleur tiers | Authentifier, appeler `contract.describe`, alors `work.claim` avec son approbation `kinds` et les capacités d'exécution. Utilise `run.get`, `objective.get` et `run.input` pour le slip épinglé. Préparer le checkout, renouveler avec `work.renew`, enregistrer son candidate avec `run.candidate`, puis `work.finish` avec le lease, le résultat, le résumé et l'utilisation. Si elle est propriétaire de la planification, utiliser `run.plan` dans le cadre du grant supplémentaire. | Son runtime apparaît sur la piste admise. Redémarrer un worker récupère le poste de contrôle. Une génération inexpérimentée ne peut publier une révision candidate. Une demande de réclamation d'un autre dépôt ou d'un autre rôle est refusée ou ne renvoie aucun travail admissible selon le cas. |
| Vérificateur externe | Réclamez `verify`, lisez son sujet lié et vérifiez l'attribution, obtenez indépendamment le commit exact, lancez la vérification protégée et téléchargez sa sortie avec `artifact.put` ou la séquence d'artefacts scéniques. Appelez `evidence.record` avec le sujet exact, le lease de réclamation, le digest de définition, les données attendues/observées et les ID d'artefact. Terminer avec son propre lease et son propre usage. Un évaluateur indépendant peut téléphoner à `evidence.record` sans louer un worker en vertu de sa subvention d'attestation directe. | La preuve rouge originale et la preuve verte de la révision candidate demeurent reconnaissables. L'auto-déclaration de la même affirmation verte par l'identité de la mise en œuvre ne remplit jamais le créneau indépendant. Le remplacement de la révision candidate rend l'ancien résultat inadmissible. |
| Fixe extérieure | Un appelant autorisé utilise `delivery.evaluate` et `delivery.request` pour le binding choisie. Le livreur enregistré demande `deliver`, lit `delivery.get` en utilisant l'ID assigné et résout une opération à distance par cette clé d'effet canonique. Au moment de l'envoi, le courtier en livraison de confiance doit vérifier à nouveau la réservation initiale, la politique actuelle et les approbations sous la garde du fournisseur. Le worker utilise l'identité d'opération approuvée pour l'écriture, puis lit le résultat. La délégation du demandeur est conservée sur la réserve. Retour `work.finish` avec `receipt` et utilisation. Un timeout utilise le résultat inconnu et le chemin de rapprochement dans le contrat du protocole. | Pointez la fixture sur une cible jetable et ouvrez un tirant d'eau. Le reçu lie l'action, l'effet de destination, la tête observée, le résultat du fournisseur et le temps d'observation. Perdre la réponse après la forge crée le PR. Un deuxième client a le même PR. Un adaptateur qui ne peut pas distinguer l'absence d'une écriture retardée laisse l'effet de rapprochement. |

`work.claim` a besoin de la capacité RPC `work.claim`. Besoin de renouvellement et de finition `work.execute`. Les subventions correspondantes pour la lecture, la publication d'une révision candidate, la fixation d'une preuve et l'inspection de la livraison sont `run.input`, `run.candidate`, la paire `artifact.write` et `evidence.write` et `delivery.read`, respectivement. Les lectures courantes utilisent `contract.read`, `objective.read` et `run.read` au besoin. Un livreur peut effectuer une réservation préalablement autorisée sans posséder `delivery.request`. Utiliser le schéma en version pour les champs exacts, les exigences du CAS et les reçus spécifiques à l'action. [Appareils électriques](../../contracts/protocol-examples.json) [Contrat de machines](../../contracts/protocol.schema.json)

### Une forge exécutable à la porte de livraison de confiance { #a-forge-executable-at-the-trusted-dispatch-gate }

Une livraison fournit `host_capabilities` contenant `reserve`, `compare`, `correlate` et `lookup`. L'enregistrement installé vit à `<registry-root>/adapters/<id>.json`. Ses paires de protocoles `targets` utilisent le type/ID. La porte de livraison résout les révisions candidates intégrés et externes. Un opérateur peut en sélectionner un explicitement dans `providers.json`, par exemple `{"routes":{"pull_request/branch/main":"company-forge"}}`. Une livraison de blocs de cravates non sélectionnés. Le registry épingle l'identité du fournisseur sélectionné, le digest exécutable et la configuration sur réservation. Changer la route avant d'envoyer invalide la réservation. Après un envoi ambigu la porte consulte le fournisseur d'origine pour la lecture, même si un autre fournisseur est maintenant par défaut.

La porte invoque l'argv enregistré sans shell dans un répertoire de travail privé. Sa seule entrée JSON contient `version: 2`, `operation` (`send` ou `lookup`), `scope`, le canonique `effect_key` et le `binding` complet. `KIROS_PROVIDER_IDENTITY_REF` désigne l'identité du fournisseur fourni par l'opérateur. Le sous-processus résout ses identifiants grâce à son intégration de service installée. Il ne reçoit aucune subvention du registry dans la demande. Effectuer toutes les comparaisons de cibles à distance, y compris une comparaison de base requise par une fusion liée, à l'opération du fournisseur protégé.

Retourner un objet JSON avec le même `binding` et `effect_key`, un `state` de `succeeded`, `failed` ou `reconciling`, et soit un protocole complet `receipt` ou un `reason` lisible par l'homme. Un rapport de rejet définitif `failed`. Rapport de résultats inconnus `reconciling`. Après avoir réussi à envoyer les appels `lookup` indépendamment avant d'accepter le résultat. Un envoi écrasé reprend avec `lookup` seulement. Persistez à la corrélation d'un fournisseur avant toute mutation irréversible, conservez-la à travers les redémarrages, et exigez la révision immuable observée ou le digest de release dans la réception de recherche. Une liaison inattendue, une mauvaise réception, un digest inégalé ou un effet exécutable non disponible n'est pas résolu.

## Passer la vérification d'acceptation de l'extension { #pass-the-extension-acceptance-check }

Un testeur de release installe le pack d'échantillons dans deux clones frais et exécute indépendamment les cas suivants. Enregistre la version du conducteur/worker, la portée, les grants réelles, les dossiers de verrouillage/profil/politique, l'OID candidate et le reçu d'un artefact ou d'un fournisseur.

| Exercice | Résultat requis |
| --- | --- |
| Répéter la configuration et envoyer la correction CLI à un tiers. | La configuration zéro dupliqué écrit. L'exécution sélectionnée résout les mêmes étapes portables dans les deux clones. La base de données échoue à l'affirmation de type, la révision candidate passe à la fois les vérifications et un clone propre peut appliquer le patch livré. |
| Alter un octet de playbook verrouillé. Puis la restaurer et introduire une deuxième liaison correspondante de priorité égale. | La première tentative rapporte le digest criminel. Le second rapporte les numéros d'identification de l'emballage et de l'exportation. Pas plus qu'un ouvrier. |
| Retenez l’enrôlement indépendante, puis ajoutez-le sans changer l'objectif. | La mise en œuvre peut préparer son candidate. Le check en attente nommait son propriétaire. Seuls les éléments de preuve exacts du vérificateur nouvellement authentifié rendent la livraison admissible. |
| Installe deux adaptateurs de forge pour la même action sans sélectionner un fournisseur. Ensuite, sélectionnez-en un explicitement et perdez sa reconnaissance post-créer. | L'installation ambulante effectue zéro écriture. Avec un fournisseur sélectionné, l'effet original se rapproche exactement d'un draft PR observable. Les révisions candidates actuels et les éléments de preuve restent attachés. |
| Réviser l'adaptateur, tourner son exécutable, et essayer l'ancien plan local. | L'enregistrement détecte les octets modifiés, les leases inexistants ne peuvent pas être publiés et l'ancienne image ne peut pas se réinscrire. Un effet à distance déjà présenté reste disponible pour le rapprochement. |

Les deux tests locaux montrent un changement de comportement. La conformité complète de l'adaptateur nécessite également un registry v2, des identités authentifiées réelles et les cas de défaillance du fournisseur ci-dessus. [Matrice d ' acceptation](host-conformance.md) [Catalogue d'acceptation de publication](acceptance.md)
