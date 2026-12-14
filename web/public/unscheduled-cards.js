'use strict';
function unscheduledCards(tasks){
 const list=tasks.filter(t=>!t.duedate);
 return '<p class="hint">'+list.length+' task chưa có hạn · Chọn mã task để mở trên Plane.</p><div class="unscheduled-grid">'+list.map(t=>'<section class="unscheduled-item">'+calendarCard(t)+'</section>').join('')+'</div>'+(list.length?'':'<p class="empty">Không có task chưa có hạn.</p>');
}
