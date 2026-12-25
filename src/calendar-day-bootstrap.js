/* Installation avant l'initialisation du calendrier principal.
   Aucun changement du modèle SQLite ou des interactions sur les cases vides. */
import { Calendar } from 'fullcalendar';
import { installDayNavigation } from './calendar-day-navigation.js';

const originalRender = Calendar.prototype.render;
Calendar.prototype.render = function (...args) {
  const result = originalRender.apply(this, args);
  const root = document.getElementById('calendar');
  if (root && !root.dataset.plannerDayNavigation) {
    root.dataset.plannerDayNavigation = 'true';
    installDayNavigation(this, root);
  }
  return result;
};
