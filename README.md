# FullCalendar Planner v1.1.1 - candidate de validation

Planificateur annuel auto-heberge sur TrueNAS. Base de depart : v0.9.9.4.

## Fonctions
- Calendrier annuel et types d'evenements personnalisables.
- Themes clair/sombre, jours feries, week-ends et vacances scolaires.
- Parametres persistants SQLite, sauvegardes et restauration.

## Installation
- Construire l'image avec le Dockerfile fourni et la publier sous `ghcr.io/tounenout/fullcalendar-planner:v1.1.1`.
- Le fichier `compose.truenas.yaml` cible cette image **non encore publiee**.
- Ne pas deployer ce compose tant que l'image n'est pas disponible.
- Conserver les montages persistants `/data` et `/backups` et le port `31000:80`.
- Effectuer une sauvegarde independante de la base avant toute mise a jour.

## Tests
- `python -m unittest discover -s tests -p 'test_*.py'`
- `node --test tests/frontend-smoke.test.mjs`
- Tests navigateur et construction Docker : validation complementaire requise avant publication.

## Statut
Candidate technique, pas une release publiee ni une image Docker validee.
