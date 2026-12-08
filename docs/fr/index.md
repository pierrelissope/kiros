# Documentation de Kiros

Kiros est la brique open source sur laquelle tu peux construire ta **software factory**. Tu choisis l’agent, les playbooks et les vérifications de ton projet. Kiros fournit l’API locale qui relie la demande au résultat que tu vas relire.

Supposons que tu demandes à ton agent de corriger un export qui plante sur une liste vide et d’ouvrir une PR. Kiros met l’objectif en file et prépare une copie Git séparée. L’agent y applique le correctif selon tes pratiques. Kiros exécute tes vérifications sur le commit livré. Dans la description de la PR, tu retrouves la cause du problème, le changement et les résultats des contrôles.

## Démarrer dans un projet

Le [guide de démarrage](get-started.md) t’accompagne jusqu’à ton premier rapport. La page [Fonctionnement](how-it-works.md) suit le même objectif depuis son ajout à la file jusqu’à sa livraison.

## Travailler avec Kiros

- Lance `kiros web` pour ouvrir la factory locale, répondre dans l’Inbox et examiner les livraisons. [Ouvrir la factory](get-started.md#ouvrir-la-factory)
- Les [exemples](examples.md) montrent comment produire un rapport, livrer un patch et améliorer un playbook.
- Le guide [Construire sur l’API](build.md) explique comment afficher la file de ton projet dans un navigateur. La [référence API](api.md) détaille les méthodes et leurs paramètres.
- Le guide [Contribuer](contribute.md) explique comment lancer le projet et ses tests.
