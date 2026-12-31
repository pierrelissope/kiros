<span id="documentation-de-kiros"></span>

# De l’objectif au logiciel vérifié

Kiros est une **software factory** open source qui tourne en local avec Claude Code et Codex. Confie-lui plusieurs objectifs. Tu peux ensuite trancher les questions, examiner les résultats et demander des corrections sans gérer les sessions des agents.

[Configurer Kiros dans ton dépôt →](get-started.md)

<span id="travailler-avec-kiros"></span>

## Suivre un objectif

> Corrige le plantage de l’export CSV quand un filtre ne renvoie aucune commande. Montre-moi le contenu du fichier téléchargé.

<figure class="doc-flow">
<figcaption>Exemple avec une décision et deux livraisons</figcaption>
<ol>
  <li><strong>Décision</strong><span>Tu choisis de conserver les en-têtes de colonnes quand la liste est vide.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Première revue</strong><span>Le fichier contient bien les en-têtes. Tu demandes aussi un exemple avec une commande.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Deuxième revue</strong><span>Tu compares les deux fichiers, consultes les contrôles et acceptes cette version.</span></li>
</ol>
</figure>

Dans Kiros Web, choisis **New objective**. Le [triage](routing.md) peut retrouver une solution existante, lancer une enquête ou proposer un chantier. Pour un [objectif](objectives.md) unique, un agent prépare le plan et travaille dans une copie Git séparée.

Réponds aux questions dans l’[Inbox](web.md) ou demande des précisions avant de trancher. Pour faire reprendre une livraison, [envoie ton retour](artifacts.md) depuis la dernière revue. Tu gardes accès aux deux versions.

## Que vérifie Kiros ?

À chaque livraison, Kiros reprend le commit dans un worktree vierge, lance les contrôles configurés et enregistre leurs sorties avec le rapport et le patch. Pense à inclure l’installation des dépendances nécessaires. En cas d’échec, tu peux consulter la sortie de chaque commande.

Pour l’export, le code peut compiler même si le fichier est vide. Un test qui lit le CSV téléchargé permet de vérifier la présence des en-têtes attendus. Choisis les [contrôles du projet](get-started.md#configurer-ton-projet) en fonction du comportement à garantir.

Choisis **Mark as done** pour accepter la dernière version validée par les contrôles. La [publication et la fusion de la PR](merge.md) restent des décisions distinctes. Pour un changement sensible, tu peux exiger une [revue indépendante](reviews.md) du commit.

## Mener plusieurs objectifs en parallèle

Quand une demande nécessite plusieurs livraisons, tu peux approuver une [initiative](initiatives.md). Par exemple, une évolution de l’API et une migration de données peuvent avancer en parallèle pendant que l’interface attend l’API. Un [coordinateur](coordinator.md) suit les dépendances et organise la vérification finale sur la branche cible.

Chaque objectif conserve [son plan et ses décisions](coordination.md), même si tu passes de Claude Code à Codex.

<span id="practice-title"></span>

## Partager ce qui fonctionne

Conserve les procédures de test et les [pratiques du projet](memory.md) dans Git ou dans ton clone. Les [playbooks](playbooks.md) guident les agents dans les tâches courantes. Si une difficulté revient, examine l’[amélioration proposée](improvement.md) et décide à qui elle doit s’appliquer.

<span id="demarrer-dans-un-projet"></span>

[Obtenir un premier résultat](get-started.md#obtenir-un-premier-resultat) · [Utiliser la CLI](cli.md) · [Créer un outil avec l’API locale](build.md)
