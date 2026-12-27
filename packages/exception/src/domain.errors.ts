export class NotFoundError extends Error {}

export class ValueError extends Error {}

export class ForbiddenError extends Error {}

export class NotSupportedError extends Error {}

/**
 * The request is fine, but the current state of the entity does not allow it, for example because
 * someone else changed it after it was read. Answered with 409.
 */
export class ConflictError extends Error {}
