/**
 * An Agent tool input the model got wrong (missing, malformed, not allowed).
 * Its message goes back to the model to fix; it isn't logged as a failure.
 */
export class ToolInputError extends Error {}
