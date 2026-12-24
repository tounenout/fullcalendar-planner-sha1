/* v1.2.0 : lisibilité de l'axe horaire en vue Semaine.
   Correctif strictement visuel, sans modifier les événements ni SQLite. */
const hourStyles = document.createElement('style');
hourStyles.textContent = `
#calendar .fc-timegrid-axis,
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-slot-label-frame,
#calendar .fc-timegrid-slot-label-cushion {
  color: var(--text) !important;
  visibility: visible !important;
  opacity: 1 !important;
}
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-axis {
  min-width: 64px;
  background: var(--month) !important;
}
#calendar .fc-timegrid-slot-label-cushion {
  display: inline-block;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  padding-inline: 6px;
}
`;
document.head.append(hourStyles);
