import { moduleLogger } from './logger.js';

/**
 * Graceful shutdown. Runs the given steps one after another (stop crons, stop taking requests,
 * finish AI replies, close Redis and MongoDB), then exits. A step that fails is logged and the
 * rest still run. If everything takes longer than timeoutMs the process is forced to exit with 1,
 * so a stuck connection can never block a deploy.
 *
 * Returns shutdown(reason, code): calling it again while it runs returns the same promise.
 */
export function createShutdown({
  steps,
  timeoutMs = 25_000,
  exit = (code) => process.exit(code),
  log = moduleLogger('shutdown'),
}) {
  let running = null;

  return function shutdown(reason = 'shutdown', code = 0) {
    if (running) return running;
    log.info({ reason }, 'finishing work and closing connections');

    const force = setTimeout(() => {
      log.error({ timeoutMs }, 'still busy after the time limit, forcing exit');
      exit(1);
    }, timeoutMs);

    running = (async () => {
      let exitCode = code;
      for (const step of steps) {
        try {
          await step.run();
        } catch (err) {
          exitCode = 1;
          log.error({ err, step: step.name }, 'shutdown step failed');
        }
      }
      clearTimeout(force);
      log.info('done');
      exit(exitCode);
    })();
    return running;
  };
}
