/* v1.2.0 : axe horaire de la vue Semaine.
   Styles limités à TimeGrid ; aucun impact sur les données ou les autres vues. */
const hourStyles = document.createElement('style');
hourStyles.textContent = `
/* Une vraie colonne d'heures, lisible dans les deux thèmes. */
#calendar .fc-timegrid-axis,
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-slot-label-frame {
  box-sizing: border-box;
  min-width: 64px;
  background-color: var(--surface) !important;
  color: var(--text) !important;
  visibility: visible !important;
  opacity: 1 !important;
}
#calendar .fc-timegrid-slot-label *,
#calendar .fc-timegrid-axis *,
#calendar .fc-timegrid-slot-label-cushion {
  color: var(--text) !important;
  -webkit-text-fill-color: var(--text) !important;
  background: transparent !important;
  box-shadow: none !important;
  text-shadow: none !important;
  opacity: 1 !important;
}
#calendar .fc-timegrid-slot-label-cushion {
  display: inline-block;
  padding: 0 8px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-size: .82rem;
  font-weight: 600;
  line-height: 1.4;
}
/* Lignes discrètes, sans quadrillage blanc agressif. */
#calendar .fc-timegrid-slot-label,
#calendar .fc-timegrid-axis {
  border-color: var(--border) !important;
}
#calendar .fc-timegrid-slot-label-frame {
  border: 0 !important;
}
#calendar .fc-timegrid-slot-lane {
  border-color: var(--border) !important;
}
/* Les zones sélectionnées ne doivent pas conserver un fond bleu vif. */
#calendar .fc-timegrid-slot-label ::selection,
#calendar .fc-timegrid-axis ::selection {
  background: var(--secondary);
  color: var(--text);
  -webkit-text-fill-color: var(--text);
}
`;
document.head.append(hourStyles);
