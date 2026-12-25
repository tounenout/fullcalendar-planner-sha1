/* Axe horaire : styles fondés sur l'attribut data-time observé dans le DOM.
   Les classes fc-classic-* changent et ne doivent pas servir de sélecteur stable. */
const hourStyles = document.createElement('style');
hourStyles.textContent = `
#calendar .fc-timegrid-axis,
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-slot-label-frame {
  background: var(--surface) !important;
  color: var(--text) !important;
  border-color: var(--border) !important;
}
/* L'élément portant l'heure est imbriqué dans le conteneur data-time. */
#calendar [data-time] > div > div,
#calendar [data-time] > div > div *,
#calendar .fc-timegrid-slot-label-cushion {
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
  background: transparent !important;
  text-shadow: none !important;
}
:root[data-theme="dark"] #calendar [data-time] > div > div,
:root[data-theme="dark"] #calendar [data-time] > div > div * {
  color: #e9f0fa !important;
  -webkit-text-fill-color: #e9f0fa !important;
}
#calendar .fc-timegrid-slot-lane { border-color: var(--border) !important; }
`;
document.head.append(hourStyles);
