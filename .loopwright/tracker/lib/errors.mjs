// An error that carries its own exit code: 1 refused, 2 could not run, 3 the tracker could not be asked.
export class TrackerError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}
