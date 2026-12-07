# Kiros

Donne un objectif à ton agent. Kiros le garde dans une file locale et te permet de demander un patch, un rapport ou une pull request (PR).

## Démarrer

Sur macOS ou Linux, il te faut Git et soit Bun, soit npm.

```sh
git clone --depth 1 https://github.com/pierrelissope/kiros.git
./kiros/install.sh
```

Ouvre Codex ou Claude Code **dans ton propre projet Git** et demande-lui simplement de démarrer.

> Configure Kiros ici.

L’agent te demande comment tu travailles, quelles vérifications lancer et ce que tu veux recevoir en général. Tes réponses sont dans `.kiros/factory.json`. Ajoute ce fichier à Git pour les partager.

> Utilise Kiros pour m’expliquer comment ce projet lance ses tests. Fais-moi un rapport.

Tape `kiros list` pour retrouver ton objectif. Si tu demandes une PR, commence ta revue par sa description. Tu y retrouveras les changements, leurs raisons et les vérifications effectuées.

[Référence API (anglais)](api.md) · [Passer de la v2 à la v3 (anglais)](v2.md)
