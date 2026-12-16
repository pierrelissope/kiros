# Joindre des fichiers privés

Place le curseur entre deux paragraphes et colle une capture avec Ctrl+V ou Cmd+V. L’image apparaît à l’endroit du collage. Continue à écrire en dessous ou ajoute une autre image. Utilise **Attach files** pour choisir un fichier ou dépose-le dans le message. Le bouton **Remove** retire le fichier du brouillon.

Le même éditeur sert aux demandes, aux objectifs directs, aux questions et aux échanges privés avec les agents, au contexte, aux suivis, aux décisions de la boîte de réception, aux retours de revue, aux arbitrages et aux demandes de correction.

| Fichier | Formats acceptés | Limite par fichier |
| --- | --- | --- |
| Image | PNG, JPEG, GIF, WebP | 5 Mio |
| Texte UTF-8 | Markdown, texte brut, CSV, TSV, JSON, YAML, XML | 64 Kio |

Tu peux joindre huit fichiers par message, dans la limite de 15 Mio au total. Kiros vérifie leur contenu à l’envoi. Les PDF, documents bureautiques et archives ne sont pas pris en charge.

Kiros téléverse les fichiers à l’envoi du message ou à l’enregistrement du brouillon. Ils restent dans `kiros-core/attachments`, dans le répertoire de métadonnées Git partagé du projet, en dehors des fichiers suivis. Les worktrees Kiros utilisent ce même stockage local. Un repère conserve la position et l’identité de chaque fichier dans le message. `kiros show` affiche la correspondance.

Un fichier manquant est signalé comme indisponible. Retire-le ou joins-le à nouveau avant de renvoyer le message.

Les fichiers et les retours privés restent en dehors du HTML généré et de la PR. Le contrôle de livraison refuse les références privées, les données d’image intégrées à l’identique et les copies exactes dans l’historique Git à partager. Le contrôle des copies exactes porte sur les images. Vérifie le texte recopié, les images réencodées et les contenus retranscrits par un agent avant de les partager.

Une question privée transmet les images et spécifications au fournisseur choisi via une copie en lecture seule. La fermeture de la conversation efface l’historique affiché.

Chaque question reprend jusqu’à cinq échanges récents. Les anciens fichiers sont repris seulement s’ils sont cités dans ces échanges et tiennent dans la limite de huit fichiers et 15 Mio. Les nouveaux fichiers sont prioritaires. Les fichiers déjà téléversés lors d’un envoi en échec ou d’un ancien brouillon restent dans le stockage local du projet.

[API locale](api.md#orchestration) · [Preuves de validation](orchestration-coverage.md)

[File de travail, Inbox et conversations](web.md)
