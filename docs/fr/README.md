# Construis ta propre software factory { #kiros-documentation }

Kiros, c’est la brique qui transforme le travail d’un agent en quelque chose que tu peux shipper. L’idée est simple. Livrer beaucoup plus de changements et améliorer le code au passage.

Commence par un changement. Dis à ton agent ce que tu veux corriger. Kiros suit le run et te rend un patch ou une draft PR avec les preuves pour voir si ça marche. Tu décides du scope, des checks et jusqu’où l’agent peut aller.

Ensuite, construis la factory qui te convient. Branche tes propres playbooks, partage les workers et les règles de livraison avec ton équipe, ou construis sur l’API. Si le même truc casse deux fois, pars du run pour voir ce qu’il faut améliorer. [Lire la vision produit](product-spec.md)

## Suis ton premier changement { #use-kiros }

<div class="docs-paths" markdown="1">
<div class="docs-path" markdown="1">

### [1. Comprends le flow](how-it-works.md) { #1-understand-the-flow }

Vois ce qui se passe entre ta demande et le patch que tu récupères.

</div>
<div class="docs-path" markdown="1">

### [2. Installe Kiros](installation.md) { #2-install-kiros }

Branche Kiros sur un repo et regarde ce qu’il peut lancer dessus.

</div>
<div class="docs-path" markdown="1">

### [3. Livre ton premier patch](getting-started.md) { #3-ship-your-first-patch }

Prends un petit bug, vois comment le fix a été vérifié et récupère le patch.

</div>
</div>

## Après ton premier run { #after-your-first-run }

- [Utilise Kiros au quotidien](operation.md) pour lancer des workers, suivre les runs et livrer.
- [Lance un service partagé](shared-service.md) si ton équipe veut un registry et des workers en commun.
- [Étends Kiros](extension-authoring.md) avec un playbook, un vérificateur, un runtime ou une forge.
- [Contribue à Kiros](contributing.md) pour te repérer dans le code et builder la doc.
