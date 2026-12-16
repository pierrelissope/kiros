<span id="documentation-de-kiros"></span>

# Découvrir Kiros

Kiros est un building block open source qui te permet de construire ta propre **software factory** autour de tes agents de développement.

Il te permet de standardiser tes workflows d’implémentation, de coordonner plusieurs agents en parallèle, d’automatiser les reviews et d’améliorer progressivement tes pratiques d’engineering.

Kiros fonctionne en local, directement sur tes dépôts Git, avec Claude Code et Codex.

## Standardiser tes implémentations

Kiros fournit une méthodologie commune à tes agents, basée sur les playbooks de [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) et adaptée à ses mécanismes d’orchestration.

- Routing automatique selon la nature du travail.
- Playbooks dédiés aux features, bug fixes, investigations, prototypes et refactorings.
- Conventions, instructions et checks configurables par projet.
- Mémoire partagée entre les agents et les runtimes.

Tu peux commencer une implémentation avec Claude et la reprendre avec Codex en conservant le plan, les décisions et les pratiques du projet.

[Explorer les playbooks →](playbooks.md)

<span id="travailler-avec-kiros"></span>

## Orchestrer le travail

Soumets une demande, une spec complète ou un simple bug report. Un agent de triage analyse le travail nécessaire et détermine comment l’organiser.

<div style="max-width:567px;margin:1.6em auto"><svg viewBox="0 0 452 352" width="100%" role="img" aria-label="Le triage peut identifier une solution existante, mener à une investigation ou à un objectif. Une initiative rassemble plusieurs objectifs sous un coordinateur." font-size="14" font-weight="500" text-anchor="middle"><defs><marker id="triage-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#75849a"/></marker></defs><path d="M226 46V66" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H55V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H174V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H289V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M226 110V130H400V147" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M400 191V209H290V226" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H134V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H282V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><path d="M290 270V287H400V304" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#triage-arrow)"/><rect x="166.0" y="4" width="120" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="226" y="30" fill="#1e293b">Demande</text><rect x="166.0" y="68" width="120" height="42" rx="6" fill="#dbeafe" stroke="#1e40af" stroke-opacity=".28"/><text x="226" y="94" fill="#1e40af">Triage</text><rect x="4.0" y="149" width="102" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="55" y="167" fill="#1e293b">Solution</text><text x="55" y="183" fill="#1e293b">existante</text><rect x="114.5" y="149" width="119" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="174" y="175" fill="#1e293b">Investigation</text><rect x="242.5" y="149" width="93" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="289" y="175" fill="#1e293b">Objectif</text><rect x="351.0" y="149" width="98" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="400" y="175" fill="#1e293b">Initiative</text><rect x="215.0" y="228" width="150" height="42" rx="6" fill="#ede9fe" stroke="#5b21b6" stroke-opacity=".28"/><text x="290" y="254" fill="#5b21b6">Coordinateur</text><rect x="84.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="134" y="332" fill="#1e293b">Objectif A</text><rect x="232.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="282" y="332" fill="#1e293b">Objectif B</text><rect x="350.0" y="306" width="100" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="400" y="332" fill="#1e293b">Objectif C</text></svg></div>

Chaque objectif dispose de son propre agent responsable, de son worktree Git et de son plan d’exécution.

Pour les chantiers plus importants, un coordinateur organise les objectifs, leurs dépendances et la vérification du résultat global.

## Gérer les dépendances

Un objectif peut attendre plusieurs conditions avant de démarrer.

- La livraison d’un autre objectif.
- La validation d’une review.
- Le merge d’une PR.
- L’intégration d’un commit.
- Une décision humaine.
- Un signal personnalisé.

Les objectifs indépendants peuvent avancer en parallèle pendant que les autres restent en attente.

## Automatiser les reviews

Kiros permet de configurer des reviews indépendantes selon les pratiques et le niveau de risque du projet.

<div style="max-width:613px;margin:1.6em auto"><svg viewBox="0 0 498 144" width="100%" role="img" aria-label="Implémentation, checks et review indépendante. Une correction renvoie à l’implémentation. Une validation mène à la livraison." font-size="14" font-weight="500" text-anchor="middle"><defs><marker id="review-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#75849a"/></marker></defs><path d="M141 54H162" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M237 54H258" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M377 54H403" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><path d="M318 75V105H71V77" fill="none" stroke="#75849a" stroke-width="1.4" marker-end="url(#review-arrow)"/><rect x="1.0" y="33" width="140" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="71" y="59" fill="#1e293b">Implémentation</text><rect x="165.0" y="33" width="72" height="42" rx="6" fill="#f1f5f9" stroke="#1e293b" stroke-opacity=".28"/><text x="201" y="59" fill="#1e293b">Checks</text><rect x="259.0" y="33" width="118" height="42" rx="6" fill="#ede9fe" stroke="#5b21b6" stroke-opacity=".28"/><text x="318" y="51" fill="#5b21b6">Review</text><text x="318" y="67" fill="#5b21b6">indépendante</text><rect x="405.0" y="33" width="90" height="42" rx="6" fill="#dcfce7" stroke="#166534" stroke-opacity=".28"/><text x="450" y="59" fill="#166534">Livraison</text><text x="390" y="18" fill="currentColor">Validé</text><text x="194" y="130" fill="currentColor">Corrections demandées</text></svg></div>

Chaque review porte sur une version précise du résultat. Les corrections peuvent déclencher un nouveau cycle de vérification, avec conservation des versions précédentes et possibilité d’arbitrage humain.

<span id="practice-title"></span>

## Améliorer ta factory

Les agents peuvent remonter les frictions rencontrées pendant leur travail.

Lorsqu’un problème revient régulièrement, Kiros peut proposer une évolution de tes pratiques. Tu décides de l’adopter à l’échelle de ton clone ou de la proposer à ton équipe.

Les prochains objectifs bénéficient de ces améliorations. Tu peux ensuite mesurer leur impact sur la fréquence des problèmes rencontrés.

## Piloter tes agents

Kiros fournit plusieurs interfaces pour interagir avec ta factory.

| Interface | Utilisation |
| --- | --- |
| [Web](web.md) | Piloter les objectifs, consulter les terminaux, répondre aux décisions et reviewer les livraisons |
| [CLI](cli.md) | Créer, lancer et suivre du travail depuis ton terminal |
| [API](api.md) | Construire tes propres intégrations et automatisations |
| [Skills](playbooks.md) | Permettre à tes agents d’utiliser directement Kiros |

## Démarrer

<span id="demarrer-dans-un-projet"></span>

[Installer Kiros et configurer ton premier projet →](get-started.md)
