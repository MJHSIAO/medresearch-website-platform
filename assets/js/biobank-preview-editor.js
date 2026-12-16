(function () {
  'use strict';
  const e = window.MedManagementShell.esc;

  function mount(target, model) {
    target.innerHTML = `<fieldset class="biobank-preview-fields"><legend>人體生物資料庫改版預覽</legend>
      <p>這些數據與問答供本機預覽。首頁與詳細頁會一起更新。</p>
      <label>統計截止日期<input type="date" name="bb_stats_date" value="${e(model.statisticsDate)}" required></label>
      <label>累計登錄人次<input type="number" name="bb_registrations" min="0" max="999999999" step="1" value="${e(model.resources.registrations)}" required></label>
      <label>生物檢體總數<input type="number" name="bb_specimens" min="0" max="999999999" step="1" value="${e(model.resources.specimens)}" required></label>
      <h3>常見問題</h3><div data-bb-questions></div>
      <p role="status" data-bb-editor-status></p><button type="button" class="button" data-bb-add>新增問答</button>
    </fieldset>`;
    const questions = target.querySelector('[data-bb-questions]');
    const add = target.querySelector('[data-bb-add]');
    const status = target.querySelector('[data-bb-editor-status]');
    const rows = () => [...questions.children];
    const sync = () => {
      rows().forEach((row, index, list) => {
        row.querySelector('legend').textContent = `問答 ${index + 1}`;
        row.querySelector('[data-up]').disabled = index === 0;
        row.querySelector('[data-down]').disabled = index === list.length - 1;
      });
      add.disabled = questions.children.length >= 30;
    };
    const addRow = ([question, answer], focus = false) => {
      const row = document.createElement('fieldset');
      row.className = 'supervised-edit-row';
      row.innerHTML = `<legend></legend><label>問題<input data-question maxlength="160" required value="${e(question)}"></label>
        <label>答案<textarea data-answer maxlength="1200" rows="3" required>${e(answer)}</textarea></label>
        <div class="actions"><button type="button" data-up>上移</button><button type="button" data-down>下移</button>
        <button type="button" data-remove>移除問答</button></div>`;
      const input = row.querySelector('[data-question]');
      row.querySelector('[data-up]').onclick = () => { row.previousElementSibling?.before(row); sync(); input.focus(); };
      row.querySelector('[data-down]').onclick = () => { row.nextElementSibling?.after(row); sync(); input.focus(); };
      row.querySelector('[data-remove]').onclick = () => {
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        sync();
        status.textContent = '已移除問答，儲存後更新預覽。';
        (next?.querySelector('[data-question]') || add).focus();
      };
      questions.append(row);
      sync();
      if (focus) input.focus();
    };
    model.faq.forEach(row => addRow(row));
    add.onclick = () => addRow(['',''], true);
    return () => ({
      statisticsDate:target.querySelector('[name="bb_stats_date"]').value,
      registrations:target.querySelector('[name="bb_registrations"]').valueAsNumber,
      specimens:target.querySelector('[name="bb_specimens"]').valueAsNumber,
      faq:rows().map(row => [row.querySelector('[data-question]').value.trim(), row.querySelector('[data-answer]').value.trim()])
    });
  }

  window.MedBiobankPreviewEditor = { mount };
})();
