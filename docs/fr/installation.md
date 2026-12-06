# Installer Kiros { #install-kiros }

Il te faut Git, Python 3.9 ou plus récent et un repo avec au moins un commit. Si tu utilises Codex ou Claude Code, vérifie que tu es connecté. Tu peux aussi lancer les jobs avec une commande de ton choix.

## <span class="step-number" aria-hidden="true">1</span> Installe la CLI { #install-the-cli .docs-step }

```sh
python3 -m venv ~/kiros-venv
. ~/kiros-venv/bin/activate
python -m pip install git+https://github.com/pierrelissope/kiros.git
kiros version
```

Garde cet environnement virtuel actif quand tu ouvres ton terminal de dev. C’est comme ça que ton agent trouve `kiros`.

## <span class="step-number" aria-hidden="true">2</span> Branche un repo { #connect-a-repository .docs-step }

Dans le repo que tu veux brancher, lance la commande suivante.

```sh
kiros setup
```

Kiros affiche les agents détectés, le nombre de commandes projet trouvées et les fichiers qu’il va modifier. Tape `y` pour appliquer le plan ou appuie sur Entrée pour annuler. Une fois le repo branché, ouvre ton agent dedans et utilise `kiros-work`.

Un nouveau setup local commence avec une sortie en patch et un registry privé sur ta machine. `kiros doctor` résume ce qui est prêt. `kiros doctor --json` donne l’ID et le statut de chaque check.

Passe à [ton premier patch](getting-started.md), [personnalise le profil du repo](setup-and-playbooks.md) ou [mets en place un service partagé](shared-service.md).
