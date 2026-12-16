---
title: Découvrir Kiros
hide:
  - navigation
  - toc
---

<div class="discovery">
<section class="discovery-hero" aria-labelledby="documentation-de-kiros">
  <div class="discovery-intro">
    <p class="discovery-kicker"><span aria-hidden="true"></span> Kiros · Ta software factory en local</p>
    <h1 id="documentation-de-kiros">Tes agents, <em>tes règles.</em></h1>
    <p class="discovery-lede">Lancer huit agents en parallèle, c’est facile. Leur faire livrer du code comme tu le ferais, ça demande du boulot.</p>
    <p>Avec Kiros, Claude Code et Codex suivent les mêmes pratiques. Tu retrouves au même endroit les worktrees Git, les décisions et les résultats vérifiés. Tu vois ce qui peut avancer et ce qui attend ton feu vert.</p>
    <div class="discovery-actions">
      <a class="discovery-primary" href="./get-started/">Démarrer <span aria-hidden="true">↗</span></a>
      <a href="./how-it-works/">Lire la doc <span aria-hidden="true">↓</span></a>
    </div>
  </div>
  <figure class="discovery-example">
    <figcaption class="discovery-example-title">Exemple d’objectif <code>csv-export</code></figcaption>
    <p class="discovery-request">Corrige l’export CSV qui plante quand la liste est vide.</p>
    <ol>
      <li><span>Playbook</span><strong>Reproduire avec une liste vide</strong></li>
      <li><span>Worktree</span><strong>Corriger et ajouter un test de régression</strong></li>
      <li><span>Vérification</span><strong>Lancer les checks du projet sur le commit</strong></li>
      <li><span>Livraison</span><strong>Relire les preuves et la PR en brouillon</strong></li>
    </ol>
  </figure>
</section>
<section class="discovery-work" aria-labelledby="travailler-avec-kiros">
  <h2 id="travailler-avec-kiros">Travailler avec Kiros</h2>
  <div class="discovery-grid">
    <section>
      <h3>Partager les mêmes pratiques</h3>
      <p>Range les consignes du dépôt, les commandes de test et les guides de démarrage au même endroit. Claude et Codex peuvent suivre les mêmes playbooks. Le routeur adapte <a href="https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack">Pstack</a> au boulot à faire, qu’il s’agisse de reproduire un bug ou de préparer plusieurs livraisons.</p>
      <a href="./playbooks/">Choisir un workflow <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Coordonner le travail en parallèle</h3>
      <p>Chaque objectif a son agent responsable et son worktree. Indique les décisions, résultats vérifiés ou PR fusionnées dont il dépend. Pendant que tu valides le contrat d’API, la migration peut avancer et le client attend.</p>
      <a href="./coordination/#attendre-juste-ce-quil-faut">Définir les dépendances <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Relire avec les preuves sous les yeux</h3>
      <p>Kiros exécute tes checks dans un checkout neuf du commit livré. Tu peux examiner le patch, la sortie des tests et les captures ensemble. Définis quand une revue indépendante est requise, puis décide quand accepter le résultat et publier ou fusionner la PR selon les règles du projet.</p>
      <a href="./orchestration/#4-determiner-la-revue-necessaire">Définir les étapes de revue <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Éviter de régler deux fois le même problème</h3>
      <p>Si deux objectifs rencontrent le même souci de setup avec le même playbook, Kiros peut proposer une pratique. Tu choisis de l’adopter ou non. Les objectifs suivants récupèrent la règle, et tu peux mesurer si le problème revient.</p>
      <a href="./examples/#ameliorer-un-playbook">Voir comment évoluent les pratiques <span aria-hidden="true">↗</span></a>
    </section>
  </div>
</section>
<section class="practice-demo" aria-labelledby="practice-title">
  <div>
    <p class="discovery-kicker">Exemple interactif · bug-fix</p>
    <h2 id="practice-title">Que sait l’agent qui prend la suite ?</h2>
    <p>Claude Code passe dix minutes à trouver comment charger les données de test pour un export CSV. Une semaine plus tard, Codex bloque au même endroit sur un export PDF. Les deux agents signalent le même souci de setup avec le même playbook.</p>
    <p>Kiros te propose une seule règle dans l’Inbox. Essaie les deux options ici. Après adoption, <code>kiros improvements</code> te montre à quelle fréquence le problème revient sur des objectifs comparables.</p>
  </div>
  <div class="practice-flow">
    <div class="practice-pair">
      <div>Claude Code<small>Export CSV</small></div>
      <div>Codex<small>Export PDF</small></div>
    </div>
    <div class="practice-note"><strong>Inbox · Pratique proposée</strong>« Lance <code>bun run seed:exports</code> avant de tester les exports dans ce projet. »</div>
    <fieldset>
      <legend>Ton choix dans cette démo</legend>
      <label><input type="radio" name="practice" checked> Adopter en privé</label>
      <label><input type="radio" name="practice"> Refuser</label>
      <div class="practice-result" aria-live="polite">
        <strong>Objectif suivant · Export Excel</strong>
        <span>Le nouvel agent a la commande de setup dans ses consignes dès le départ. Les objectifs en cours gardent leurs consignes initiales.</span>
        <span>Les consignes restent les mêmes. Le nouvel agent doit encore retrouver la commande de setup.</span>
      </div>
    </fieldset>
  </div>
</section>
<section class="discovery-next" aria-labelledby="demarrer-dans-un-projet">
  <div>
    <h2 id="demarrer-dans-un-projet">Démarrer dans un projet</h2>
    <p>Utilise la CLI, le navigateur ou l’API locale dans ton dépôt Git. Commence par demander un rapport en lecture seule avant de coordonner un chantier plus large.</p>
  </div>
  <a class="discovery-primary" href="./get-started/">Installer Kiros <span aria-hidden="true">↗</span></a>
</section>
</div>
