// Client ko bhejne layak message aur HTTP status ek jagah rakho.
export class RequestError extends Error {
  // Message aur status ko client error mein rakho.
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
