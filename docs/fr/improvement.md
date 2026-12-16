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
