# Contribuer à Kiros { #contribute-to-kiros }

| Chemin | Ce que tu y trouves |
| --- | --- |
| [kiros/](../../kiros/) | CLI, registry, workers et livraison. Commence par `cli.py` pour les commandes, `execution.py` pour l’admission des runs, `worker.py` pour l’exécution et `delivery.py` pour la livraison. |
| [skills/](../../skills/) | Les instructions `kiros-setup` et `kiros-work` installées dans les agents. |
| [contracts/](../../contracts/) | Schémas de protocole et de configuration, fixtures et checks de contrat. |
| [examples/](../../examples/) | Exemples exécutables pour l’intake, les campagnes, les packs externes et la CI protégée. |
| [tests/](../../tests/) | Tests d’intégration, dont les parcours CLI de bout en bout et la reprise après interruption. |
| [vendor/](../../vendor/) | Sources upstream épinglées et leurs licences. |
| [scripts/](../../scripts/) | Outils de release et smoke test de la CLI packagée. |
| `dist/` | Wheels, binaires et checksums générés. Les [exports v2 d’origine](https://github.com/pierrelissope/kiros/tree/42a30881ec1811c83488f09cd1c0d86efeacbe1d/dist) contiennent la spec et le snapshot du code de l’époque. |

Pour prévisualiser la doc, installe les [dépendances](https://github.com/pierrelissope/kiros/blob/main/docs/requirements.txt) et lance `python -m mkdocs serve` à la racine du repo. GitHub Actions builde le site avec `python -m mkdocs build --strict` et le publie quand les changements arrivent sur `main`.

Le comportement visé est décrit dans la [vision produit](product-spec.md) et les [parcours utilisateurs](user-journeys.md). Les [scénarios d’acceptation](acceptance.md) donnent les checks à passer. Le [plan d’implémentation](implementation.md) garde la trace de l’ordre de livraison initial. Lance les [checks de qualification](operation.md#installation-qualification) avant d’annoncer qu’un nouveau parcours est pris en charge.
