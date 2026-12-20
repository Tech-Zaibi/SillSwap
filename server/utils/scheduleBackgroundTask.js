export function scheduleBackgroundTask(label, task) {
  return new Promise((resolve) => {
    setImmediate(() => {
      Promise.resolve()
        .then(task)
        .catch((error) => {
          console.error(`[${label}]`, error);
        })
        .finally(resolve);
    });
  });
}