# Artefacts de review et follow-ups

Lis le rapport HTML et ouvre l’action dont tu as besoin. Les questions privées, les brouillons de correction et l’acceptation portent sur la version de revue sélectionnée.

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

- Sélectionne un passage, puis choisis **Commenter**. Tu peux aussi ouvrir une figure et utiliser son bouton de commentaire. **Ask privately** ouvre la discussion avec le passage cité. L’envoi d’une question utilise un fork privé du responsable et laisse les décisions en attente. Clique sur la citation pour retrouver le passage.
- Choisis **Add to change draft** pour copier la citation et ta remarque dans **Request changes**, même sans agent connecté. **Save draft** conserve le brouillon. **Submit feedback** demande une correction pour la revue sélectionnée.
- Dans **Request changes**, commence par le champ **Requested changes** et joins tes fichiers. Ouvre **Answered questions and future work** pour les champs facultatifs ou **Organize notes** pour trier les notes en privé avec un responsable connecté. Le brouillon reste en place quand tu changes d’action ou fermes le panneau.
- Choisis **Mark as done**, puis confirme le numéro de revue indiqué. La publication et la fusion de la PR se gèrent séparément.
- Ouvre **More** pour **Standalone HTML**, **Download HTML** et la revue indépendante quand elle n’exige pas d’intervention immédiate. L’export HTML exclut les retours privés. **Review version** permet de retrouver les résultats précédents.

La politique de review indépendante se règle dans **Settings**. Le reviewer travaille sur le commit exact dans un worktree isolé. Si une remarque bloque la livraison, le responsable reçoit la correction autorisée. La nouvelle version passe à nouveau en review.

Si le lancement attend ton accord, utilise l’action du reviewer ou du correctif. En cas de désaccord, consigne ton arbitrage. L’acceptation humaine vise la dernière version éligible.

## Demander une suite

Depuis le dépôt, envoie `kiros follow-up ID NUMÉRO "Montre-moi que B fonctionne après la suppression de A"`. Prends le numéro de la revue sauvegardée dans `kiros review ID`. Kiros conserve la remarque, la revue et le checkout.

Pour chaque nouvelle suite, Kiros invoque `$poteto-mode` dans Codex ou `/poteto-mode` dans Claude Code, avec la remarque, la référence de la revue et le nom du playbook précédent. Le routeur peut sélectionner à nouveau le même playbook. L’objectif reste en phase `routing` jusqu’à ce que le worker enregistre le playbook choisi pour cette revue avec `objective.plan`. Si le skill est indisponible, la suite reste en attente.

Une répétition de la même demande pour cette revue réutilise l’envoi.

En cas de statut `pending`, réessaie après avoir rétabli le runtime. En cas de statut `unconfirmed`, inspecte le terminal avant de reprendre par un handoff. La nouvelle livraison indique le numéro de la revue à laquelle elle répond. Utilise `kiros review ID NUMÉRO` pour relire la version précédente.

[Reviews indépendantes et arbitrage](reviews.md)
