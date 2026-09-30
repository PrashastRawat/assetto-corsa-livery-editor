// An Error with a short machine-readable `code` (like 'NOT_AC_FOLDER') next to
// the human-readable message. The UI can show the message and, if it needs
// to, react differently to specific codes.

export class AppError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}
