# Livre ton premier patch { #ship-your-first-patch }

[Installe Kiros et branche ton repo](installation.md) avant de démarrer.

## <span class="step-number" aria-hidden="true">1</span> Demande un changement à ton agent { #ask-your-agent-for-a-change .docs-step }

Ouvre ton terminal dans le repo avec `kiros` dans le PATH. Utilise `kiros-work` et dis ce que tu veux corriger, ce qui doit continuer à marcher et où l’agent doit s’arrêter.

> Utilise Kiros pour corriger la CLI. Avec `--json`, `row_count` doit être un entier. Garde la sortie texte actuelle telle quelle. Donne-moi un patch et montre-moi comment tu l’as vérifié.

Le skill transforme ta demande en objectif et choisit un playbook. Il peut mettre le job en file, lancer le run et utiliser un worker local. Garde l’ID du run.

Kiros garde une ref Git pour retrouver le commit de départ du run. Si le sandbox de l’agent bloque l’écriture, autorise la commande de démarrage dans ton client ou lance-la depuis ton terminal autorisé.

Si le run est en attente et qu’aucun worker ne tourne, lance `kiros worker once --runtime codex` ou `kiros worker once --runtime claude` depuis le repo. Un worker en arrière-plan peut prendre les prochains runs. [Commandes des workers](operation.md#dispatch-and-inspect)

## <span class="step-number" aria-hidden="true">2</span> Fais la review du run { #review-the-run .docs-step }

<div class="docs-example" markdown="1">
<div markdown="1">

Remplace `RUN_ID` par l’ID que ton agent t’a donné. La review montre le changement exact, ce que tu as demandé et ce que le worker a observé.

```sh
kiros review RUN_ID
```

Tu veux voir de plus près ? Ouvre les artefacts ou rejoue le check.

</div>
<div class="docs-output" markdown="1">

### Exemple de review { #example-review }

Un extrait de la sortie d’un run terminé.

```text
Run run-… · completed · pstack/bug-fix

Acceptance
  JSON contains an integer row_count
    PASS · cli-contract · local-owner
    Expected  row_count is an integer
    Observed  row_count is 2
```

</div>
</div>

## <span class="step-number" aria-hidden="true">3</span> Exporte le patch { #export-the-patch .docs-step }

```sh
kiros patch RUN_ID --preview
kiros patch RUN_ID --output fix.patch
```

Regarde la review et le patch avant de l’appliquer. Selon les règles de ton projet, un patch peut contenir du travail encore en cours.

## Essaie sans compte de modèle { #try-it-without-a-model-account }

Lance cette commande depuis un checkout du code source de Kiros, avec la CLI dans le PATH.

```sh
python scripts/smoke-release.py "$(command -v kiros)"
```

Le smoke test crée un repo jetable, envoie un objectif à une commande Python, exporte le patch et le vérifie dans un clone propre. Il n’utilise aucun compte de modèle ni identifiant GitHub. Pour ouvrir une vraie draft PR ou lancer un service de workers partagé, passe au [guide d’utilisation](operation.md).
