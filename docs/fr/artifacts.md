# Artefacts de review et follow-ups

Lire l’artefact HTML en pleine largeur, de haut en bas. Ouvrir la conversation au besoin. Une question sur une décision en attente ne la valide pas. Dicter ou saisir plusieurs notes pendant la lecture. À la fin, relire la synthèse, déplacer une suggestion hors du périmètre et soumettre les corrections en une fois. Les annotations visuelles restent facultatives.

<figure class="doc-flow">
<figcaption>Les preuves restent consultables sur trois versions</figcaption>
<ol>
  <li><strong>Revue 1</strong><span>Le doublon est reproduit. La liste est aussi tronquée sur mobile.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Revue 2</strong><span>Le doublon est corrigé. Une nouvelle capture montre encore le défaut mobile.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Revue 3</strong><span>Le parcours est vérifié sur ordinateur et mobile. La version acceptée et les précédentes restent lisibles.</span></li>
</ol>
</figure>

Chaque version reste lisible en entier. La vue des différences rassemble les changements, réponses et nouvelles preuves. Pour la PR, partager une version autonome avec démo, choix techniques, risques et limites. Exclure les brouillons, conversations et pratiques privées. La description de PR doit aussi rester utile sans accès à l’artefact.

## Relire et demander des changements

Ouvre **Read with feedback** ou **Review result and feedback**.

- **Conversation** ouvre une discussion privée avec le contexte du responsable. Une question laisse la décision en attente.
- **Organize notes** propose une répartition de tes notes dans les trois champs via une copie en lecture seule. Enregistre ton brouillon et ajuste-le avant l’envoi unique. Seules les demandes de changement soumises déclenchent une correction.
- **Download HTML** exporte la review sans tes retours privés. Les versions précédentes restent consultables dans Kiros.

La politique de review indépendante se règle dans **Settings**. Le reviewer travaille sur le commit exact dans un worktree isolé. Si une remarque bloque la livraison, le responsable reçoit la correction autorisée. La nouvelle version passe à nouveau en review.

Si le lancement attend ton accord, utilise l’action du reviewer ou du correctif. En cas de désaccord, consigne ton arbitrage. L’acceptation humaine vise la dernière version éligible.

## Demander une suite

Depuis le dépôt, envoie `kiros follow-up ID NUMÉRO "Montre-moi que B fonctionne après la suppression de A"`. Prends le numéro de la revue sauvegardée dans `kiros review ID`. Kiros conserve la remarque, la revue et le checkout.

Pour chaque nouvelle suite, Kiros invoque `$poteto-mode` dans Codex ou `/poteto-mode` dans Claude Code, avec la remarque, la référence de la revue et le nom du playbook précédent. Le routeur peut sélectionner à nouveau le même playbook. L’objectif reste en phase `routing` jusqu’à ce que le worker enregistre le playbook choisi pour cette revue avec `objective.plan`. Si le skill est indisponible, la suite reste en attente.

Une répétition de la même demande pour cette revue réutilise l’envoi.

En cas de statut `pending`, réessaie après avoir rétabli le runtime. En cas de statut `unconfirmed`, inspecte le terminal avant de reprendre par un handoff. La nouvelle livraison indique le numéro de la revue à laquelle elle répond. Utilise `kiros review ID NUMÉRO` pour relire la version précédente.

[Reviews indépendantes et arbitrage](reviews.md)
