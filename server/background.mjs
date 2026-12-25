let schedule = null;

export function setBackgroundTaskScheduler(handler) {
  schedule = handler;
}

export function scheduleBackgroundTask(task) {
  if (schedule) schedule(task);
}
