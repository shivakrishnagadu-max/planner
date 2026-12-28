export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Please sign in') => new HttpError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'Not allowed') => new HttpError(403, 'FORBIDDEN', message);
export const legalNotAccepted = () =>
  new HttpError(403, 'LEGAL_NOT_ACCEPTED', 'Please agree to the current Terms of Service and Privacy Policy to continue');
export const notFound = (what = 'Item') => new HttpError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (message: string, details?: unknown) => new HttpError(409, 'CONFLICT', message, details);
export const tooMany = () => new HttpError(429, 'RATE_LIMITED', 'Too many requests — please slow down a little');
export const unavailable = (message: string) => new HttpError(503, 'UNAVAILABLE', message);
