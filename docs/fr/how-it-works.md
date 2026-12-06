# Comment Kiros fonctionne { #how-kiros-works }

Donne une tâche à ton agent et précise ce qui doit continuer à marcher après le changement. Voici ce que Kiros fait de cette demande.

| Étape | Ce que tu vois |
| --- | --- |
| **Soumettre** | L’agent note ce qu’il faut changer, comment reconnaître que c’est fait et ce qui doit continuer à marcher. Tu récupères un ID d’objectif pour y revenir. |
| **Choisir un playbook** | L’agent choisit un playbook épinglé dans le catalogue du repo. Le run indique lequel et pourquoi. |
| **Exécuter** | Un worker prend le job et crée un checkout au commit prévu dans un workspace séparé. Il passe à l’agent l’objectif, le playbook et ses bindings, puis rapporte la révision candidate à Kiros. |
| **Vérifier** | Les checks tournent sur cette révision précise. Relie un check à un critère pour voir dans la review ce qu’il prouve. Le projet peut exiger une vérification indépendante ou une CI protégée. |
| **Faire la review et livrer** | Tu vois ce que tu as demandé, ce que le worker a trouvé et ce qui reste à prouver. Kiros applique les règles de livraison et enregistre la destination du patch, de la draft PR ou de la release. Si le commit de départ remplit déjà les critères et que le worker le vérifie, la review peut pointer vers le fix existant. |

Tu peux reprendre le travail dans une autre session. Le registry garde l’objectif, le run, les leases, les preuves et les reçus. Le profil du repo définit les routes et les checks disponibles. Le worker les lance et les règles de livraison décident où le résultat peut aller. [Commandes du terminal](operation.md#dispatch-and-inspect) · [Règles et checks du projet](setup-and-playbooks.md#profile-resolution)

## Où pstack intervient { #where-pstack-fits }

Kiros utilise les fichiers originaux de pstack comme playbooks. Le catalogue installé liste les routes qui ont un binding pour le runtime choisi. Aujourd’hui, le worker transmet la procédure dans le brief de l’agent. La délégation de rôles et les skills pstack accessibles dépendent du runtime. [Configuration des playbooks](setup-and-playbooks.md#pack-lock-and-runtime-binding)

## Où vont les améliorations { #where-improvements-go }

Le même truc casse à nouveau ? Signale la friction avec l’objectif et les preuves. Une régression produit mérite un test. Un démarrage qui casse souvent se règle dans le setup du repo. Si les agents exécutent régulièrement les étapes dans le mauvais ordre, corrige le playbook. Donne un objectif propre à l’amélioration et compare les résultats avant d’en faire le défaut de l’équipe. [Exemples d’amélioration](../../examples/intake/README.md) · [Exemples d’évaluation](../../examples/campaign/README.md)

## Essaie dans un repo { #try-it-in-a-repository }

[Installe Kiros](installation.md), puis [livre ton premier patch](getting-started.md) et suis les mêmes étapes sur un changement que tu peux vérifier.
