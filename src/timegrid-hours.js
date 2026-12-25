/* v1.2.0-rc5 : contraste des heures de TimeGrid, clair et sombre. */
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
  opacity: 1 !important;
  visibility: visible !important;
  border-color: var(--border) !important;
}
#calendar .fc-timegrid-slot-label *,
#calendar .fc-timegrid-axis * {
  background: transparent !important;
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
  opacity: 1 !important;
  text-shadow: none !important;
  box-shadow: none !important;
}
#calendar .fc-timegrid-slot-label-cushion {
  display: inline-block;
  padding-inline: 8px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
#calendar .fc-timegrid-slot-lane {
  border-color: var(--border) !important;
}
/* Les liens horaires du thème classique ne doivent pas conserver leur teinte sombre. */
:root[data-theme="dark"] #calendar .fc-timegrid-slot-label,
:root[data-theme="dark"] #calendar .fc-timegrid-slot-label *,
:root[data-theme="dark"] #calendar .fc-timegrid-axis * {
  color: #e9f0fa !important;
  -webkit-text-fill-color: #e9f0fa !important;
}
`;
document.head.append(hourStyles);
