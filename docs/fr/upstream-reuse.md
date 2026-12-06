# Ce que Kiros reprend des projets upstream { #upstream-reuse-in-kiros }

Kiros embarque les packs Cursor épinglés dont ses playbooks ont besoin. Chaque fichier conserve son contenu, son chemin relatif, son mode exécutable et sa licence upstream. Le manifeste couvre 647 fichiers d’un seul commit Cursor. Les bindings des runtimes et les skills propres à Kiros vivent à part. [Manifeste](../../vendor/manifest.tsv) · [Pack lock installé](../../contracts/pack-lock.example.json)

## Packs embarqués { #bundled-packs }

| Pack | Son rôle dans Kiros |
| --- | --- |
| [pstack 0.15.51](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/pstack), MIT | Les procédures et le routage d’origine. Garder l’arborescence complète préserve les références aux skills et permet aux lockfiles existants de retrouver les mêmes octets. Le profil du repo et les bindings Kiros décident quelles routes peuvent tourner. |
| [Cursor team kit](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/cursor-team-kit), MIT | Contient les skills compagnons `control-cli`, `control-ui` et `deslop`. Les apps ou outils que ces skills pilotent dépendent du runtime choisi. |

Le profil par défaut enregistre des routes pour les bugfixes, les features, l’investigation, la perf, les refactors, les plans en plusieurs phases et les évaluations. Le worker passe la procédure originale et le binding Kiros au runtime. L’appel aux rôles natifs comme `architect` et `arena` dépend du runtime. [Profil par défaut](../../contracts/profile.example.json) · [Comportement actuel](how-it-works.md#where-pstack-fits)

## Références de conception { #design-references }

| Référence | Ce que Kiros en reprend |
| --- | --- |
| [Factory](https://github.com/addyosmani/factory/tree/8af116567166a0a16588b7ab1b9934ece0b775bc), MIT | `prove-test.sh` a inspiré le test overlay. Le worker rejoue les tests de la révision candidate sur l’ancien produit et exige le marqueur d’échec attendu avant de comparer au résultat sur la révision candidate. Les scripts d’installation et de réservation concurrente ont inspiré le setup et les leases. [Script d’origine](https://github.com/addyosmani/factory/blob/8af116567166a0a16588b7ab1b9934ece0b775bc/template/.factory/scripts/prove-test.sh) · [Checks Kiros](check-observations.md) |
| [CodeAF](https://github.com/Agent-Field/CodeAF/tree/37f713576750644c7549817250744a15315402b9), Apache-2.0 | La découverte des commandes avec leur provenance et la comparaison entre échecs connus, nouveaux échecs et couverture perdue. [Découverte](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/internal/verify/discovery.go) · [Tests de régression](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/internal/verify/regression_test.go) |
| [StrongDM Attractor](https://github.com/strongdm/attractor/blob/fb57a55ed97372a27ac90102f436947e29f48426/attractor-spec.md), Apache-2.0 | Référence pour les dépendances, les résultats explicites, les checkpoints et le budget de retries. |
| [Bombadil](https://github.com/antithesishq/bombadil/tree/ddeef36cb00289853f3f8532e085cbc296036ae9), MIT | Référence pour les tests de propriétés, le replay des traces et la conservation des preuves d’échec originales. |
| [Stripe Minions](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2) et [StrongDM](https://factory.strongdm.ai/) | Références pour le setup du sandbox, les étapes déterministes, les réparations bornées et les scénarios indépendants du runtime. |

La [comparaison avec l’implémentation](implementation.md#reference-workflows-in-the-current-implementation) liste ce qui marche aujourd’hui et ce qui reste à qualifier. Les anciennes copies des références sont dans le [snapshot source d’origine](https://github.com/pierrelissope/kiros/tree/42a30881ec1811c83488f09cd1c0d86efeacbe1d/vendor).

## Mets pstack à jour { #update-pstack }

1. Choisis un commit immuable de `cursor/plugins`. Regarde les changements dans les procédures activées, les références relatives aux skills, les licences et les instructions du harness.
2. Exporte `pstack/` et `cursor-team-kit/` depuis ce commit, en conservant les modes des fichiers. Mets à jour `vendor/manifest.tsv` et les entrées upstream de `contracts/pack-lock.example.json` ensemble.
3. Relis les bindings Kiros dans `kiros/routes/bindings/pstack/` pour repérer les étapes ou hypothèses qui ont changé. Mets à jour la révision upstream et le digest de procédure de chaque binding, puis rafraîchis l’entrée du pack de bindings dans le lock.
4. Vérifie les octets épinglés face à un clone local nommé `cursor` sous la racine des sources. Lance les checks du package et teste une route concernée dans un repo jetable, du setup jusqu’au worker en passant par le catalogue et l’admission.

```sh
python3 vendor/verify.py --source-root /path/to/parent-of-cursor-clone
python3 contracts/check-package.py
```

Une nouvelle installation prend le lock embarqué. Un repo existant conserve le `.kiros/packs.lock.json` validé jusqu’à ce que son mainteneur propose et applique un nouveau lock. Les runs gardent les octets du pack sous le digest du lock avec lequel ils ont été admis. Pour réinstaller un ancien lock, fournis les octets du pack de cette release ou un override de pack dans le repo. [Contrats du setup et des playbooks](setup-and-playbooks.md)
