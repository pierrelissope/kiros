# Frictions et propositions d’amélioration

<figure class="doc-flow">
<figcaption>Du problème récurrent à la pratique</figcaption>
<ol>
<li><strong>Signalement</strong><span>Cause stable et solution proposée</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Regroupement</strong><span>Deux objectifs distincts</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Décision</strong><span>Privée, partagée ou refusée</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Mesure</strong><span>Objectifs comparables</span></li>
</ol>
</figure>

## Retrouver les causes déjà signalées

Demande à ton agent « Fais une rétro Kiros sur les problèmes de configuration récurrents. Montre-moi les objectifs touchés et comment vérifier une correction. » L’agent peut examiner les preuves sans créer d’objectif ni modifier les pratiques du projet.

Avant de signaler un problème, cherche si le dépôt contient déjà un identifiant pour cette cause.

```sh
echo '{"method":"improvement.causes"}' | kiros api
```

La première observation apparaît immédiatement. Répéter le même identifiant sur le même objectif n’ajoute aucune ligne. Utilise `kiros show ID` pour retrouver les preuves. Une pratique proposée par plusieurs agents reste une suggestion.

Par exemple, un outil de test peut refuser un chemin sous `.git` ou échouer à cause d’une dépendance absente. Dans les deux cas, les tests ne démarrent pas. Réutilise un identifiant uniquement si les preuves confirment la même cause. La consultation conserve les identifiants existants et laisse l’Inbox intacte.

## Signaler un problème

Réutilise le même identifiant de cause quand la même fixture manque. Décris l’échec et propose un check réutilisable.

```sh
kiros note ID "Fixture d’export absente" --kind friction --category setup --cause missing-export-fixture --practice "Vérifier la fixture avant les tests CSV"
kiros friction
```

Via l’API, utilise `objective.note` avec `kind` égal à `friction`. Trois essais sur le même objectif comptent une fois. Si l’Inbox ne propose rien, compare la cause et le playbook initial sur deux objectifs distincts.

## Est-ce que la pratique améliore les choses ?

L’agent peut signaler une friction avec sa catégorie, un identifiant stable pour la cause et une pratique à essayer. Si deux objectifs distincts rencontrent le même problème avec le même playbook initial, Kiros peut réunir les deux signalements dans une proposition de l’Inbox.

Consulte les objectifs concernés. Tu peux adopter une règle privée dans ce clone, proposer une modification à l’équipe via la revue du projet ou refuser la suggestion. Le playbook fourni avec Kiros reste intact.

Lance `kiros improvements` pour comparer la fréquence du problème avant et après adoption. Regarde d’abord la taille de l’échantillon. Zéro récidive sur dix objectifs comparables, c’est encourageant. Si aucun objectif comparable n’a démarré, il est encore trop tôt pour conclure.

[Comprendre le calcul des récurrences](examples.md#ameliorer-un-playbook)

[Playbooks et pratiques](playbooks.md) · [Exemples](examples.md)
