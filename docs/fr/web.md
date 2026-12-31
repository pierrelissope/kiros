# Kiros Web

## Accueil

**Home** affiche les décisions et les échecs de vérification qui demandent ton attention, les résultats à relire, le travail en cours et les objectifs terminés. Chaque section affiche jusqu’à trois éléments. Ouvre **Verification failures** pour voir tous les échecs. Ouvre **All objectives** pour retrouver la file complète et ses filtres.

Dans **New request**, décris le résultat attendu et joins le contexte. Kiros lance le tri dès l’envoi. Laisse **Start work automatically after triage** coché pour autoriser le démarrage d’un objectif unique dès que ses prérequis sont satisfaits. Les initiatives exigent toujours une validation du plan. Ouvre **Advanced options** pour choisir le runtime de tri ou ajouter un objectif directement à la file.

## Demandes et plans

L’envoi ouvre la demande correspondante dans **Requests**. Reviens à cette demande pour lire une réponse, trancher une question, ouvrir un objectif ou consulter un plan. Avec **Review plan**, relis les objectifs, leurs dépendances et leurs critères avant d’approuver la révision. **Back to request** ramène à la demande d’origine.

**Home** donne accès aux plans à approuver. Après accord, le plan affiche la progression et les blocages. Ouvre **Plan controls** pour démarrer le coordinateur d’un plan approuvé ou gérer les autorisations de lancement et de QA.

## Décisions et mises à jour

L’**Inbox** compte les décisions bloquantes. Ouvre une décision pour voir quelles étapes elle bloque et y répondre. Ouvre **Updates** pour consulter les notifications et **Practice suggestions** pour examiner les pratiques proposées. Sur un objectif, **Recorded decisions** et **Updates and suggestions** conservent les éléments traités.

## Relire un résultat

Ouvre un résultat depuis **Ready for review** pour lire cette version. Change de version depuis la page de l’objectif ou le lecteur pour retrouver un résultat antérieur. L’adresse conserve la version sélectionnée après un rechargement. Quand la dernière revue a passé les vérifications, utilise **Mark as done** pour terminer l’objectif. Le statut de la pull request s’affiche séparément.

## Quelle action choisir ?

| Besoin | Action | Effet |
| --- | --- | --- |
| Comprendre un choix en attente | **Ask Question** dans l’Inbox ou sur le responsable | Une conversation privée en lecture seule reprend le contexte de son runtime. La décision reste ouverte. |
| Transmettre une info | **Add context** | Ajoute l’information à l’objectif. |
| Trancher | Répondre dans l’**Inbox** | Enregistre ta décision pour le travail concerné. |
| Demander une correction | Envoyer un retour sur la [review](artifacts.md) | Lance un follow-up sur cette version. |

## Terminaux

Sur l’objectif, ouvre **Worker sessions** et choisis **View terminal** sur une session Herdr active. Ce que tu tapes arrive directement dans le terminal du worker. Pour une session terminée, tu retrouves la dernière sortie. Un worker Web lié s’ouvre via **Open session**. Utilise la conversation privée pour poser une question sans écrire dans le terminal actif.

## Settings

Ouvre **Workspace tools**, puis **Settings**. Vérifie séparément la [capacité](coordinator.md), la [review indépendante](reviews.md), les [règles de merge](merge.md) et les [consignes privées](memory.md). Ajouter des places ne donne aucune autorisation de lancement.

[Joindre des fichiers](attachments.md) · [Décisions](decisions.md)
