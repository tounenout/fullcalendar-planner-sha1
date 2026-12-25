/* Vue Jour : accès par le titre des dates, sans intercepter le clic sur les cases
   (qui continue de servir à créer des événements). */
export function installDayNavigation(calendar, root) {
  calendar.setOption('dayHeaderFormat', {weekday:'short',day:'2-digit',month:'2-digit'});
  calendar.setOption('views', {
    timeGridWeek: {dayHeaderFormat:{weekday:'short',day:'2-digit',month:'2-digit'}},
    timeGridDay: {dayHeaderFormat:{weekday:'long',day:'2-digit',month:'long',year:'numeric'}}
  });
  root.addEventListener('click', event => {
    const header = event.target.closest('.fc-col-header-cell[data-date], .fc-daygrid-day-number, .fc-multimonth-daygrid-day-number');
    if (!header || event.target.closest('.fc-event')) return;
    const cell = header.closest('[data-date]');
    const date = cell?.getAttribute('data-date') || header.getAttribute('data-date');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    event.preventDefault();
    event.stopPropagation();
    calendar.changeView('timeGridDay', date);
  }, true);
}
