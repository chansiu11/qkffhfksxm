(() => {
  'use strict';
  let pending;
  window.AscentModelDownload = function () {
    if (pending) return pending;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    pending = fetch('./assets/maps/ascent-optimized-v1.glbz', {signal: controller.signal})
      .then(response => {
        if (!response.ok) throw new Error('Ascent HTTP '+response.status);
        return response.blob();
      })
      .catch(error => { pending = undefined; throw error; })
      .finally(() => clearTimeout(timeout));
    return pending;
  };
})();

716253
