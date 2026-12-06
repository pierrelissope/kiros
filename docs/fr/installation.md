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

```sh
cd /path/to/your/project
kiros setup plan
kiros setup apply --plan PLAN_DIGEST
kiros doctor
```

Regarde d’abord le plan. Il liste les runtimes détectés, les checks proposés et ce que Kiros compte installer. Tu y trouveras le profil, le pack lock et les skills. Quand le plan te va, remplace `PLAN_DIGEST` par la valeur de `plan`.

En local, les runs démarrent avec une sortie en patch et un registry privé sur ta machine. Tu veux voir si un check tourne vraiment ? Essaie `kiros doctor --exercise check.CHECK_ID` dans un checkout jetable.

Passe à [ton premier patch](getting-started.md), [personnalise le profil du repo](setup-and-playbooks.md) ou [mets en place un service partagé](shared-service.md).
