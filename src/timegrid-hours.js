/* Contraste des heures en vue Semaine/Jour avec le thème Classic v7.
   Le thème génère des classes fc-classic-* plutôt que fc-timegrid-slot-label. */
const hourStyles = document.createElement('style');
hourStyles.textContent = `
#calendar .fc-timegrid-axis,
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-slot-label-frame,
#calendar .fc-timegrid-slot-label-cushion {
  min-width: 64px;
  background: var(--surface) !important;
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
  border-color: var(--border) !important;
}
#calendar .fc-timegrid-slot-label *,
#calendar .fc-timegrid-axis * {
  background: transparent !important;
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
}
/* Élément exact constaté dans le DOM de TrueNAS : 13 h.
   Ne pas viser les autres éléments fc-classic isolément. */
#calendar .fc-classic-rVY.fc-classic-cJ3.fc-classic-vQz {
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
  background: transparent !important;
  text-shadow: none !important;
}
:root[data-theme="dark"] #calendar .fc-classic-rVY.fc-classic-cJ3.fc-classic-vQz {
  color: #e9f0fa !important;
  -webkit-text-fill-color: #e9f0fa !important;
}
#calendar .fc-timegrid-slot-label-cushion {
  display: inline-block;
  padding-inline: 8px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
#calendar .fc-timegrid-slot-lane { border-color: var(--border) !important; }
`;
document.head.append(hourStyles);
