// An error that carries its own exit code: 1 refused, 2 could not run, 3 the tracker could not be asked.
export class TrackerError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

// The board could not be used: nothing listened, it did not answer, or it answered what no board says. Exit 3.
// A change may still have gone through. Decide on this class, never on the message: GitHub failing is exit 3 too, and is not this.
export class BoardDown extends TrackerError {
  constructor(message, { url, why }) {
    super(message, 3);
    Object.assign(this, { url, why });
  }
}
