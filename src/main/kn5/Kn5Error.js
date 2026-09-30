// Errors the kn5 parser can raise. Each has a `code` the UI can react to and
// a message written for a person, not a programmer.
//
// Important: when a file can't be read we STOP and explain. EDITRace never
// tries to decrypt, unlock or work around protected files.

export const KN5_ERROR = {
  /** The file doesn't start with "sc6969", the signature every kn5 has. */
  NOT_KN5: 'KN5_NOT_KN5',
  /** A kn5 version this parser doesn't know (we support 5 and 6). */
  UNSUPPORTED_VERSION: 'KN5_UNSUPPORTED_VERSION',
  /** The data inside doesn't follow the kn5 layout (encrypted, protected, damaged...). */
  UNREADABLE: 'KN5_UNREADABLE',
  /** The file carries an encrypted block: its visible 3D data is deliberately scrambled. */
  PROTECTED: 'KN5_PROTECTED'
}

const PROTECTED_HINT =
  'It may be encrypted or protected by its author, damaged, or use a kn5 variant EDITRace ' +
  "doesn't support yet. EDITRace does not open protected files."

export class Kn5Error extends Error {
  constructor(code, message, details = '') {
    super(message)
    this.name = 'Kn5Error'
    this.code = code
    this.details = details // technical detail, e.g. "at byte 1234: vertex count too large"
  }

  static notKn5() {
    return new Kn5Error(
      KN5_ERROR.NOT_KN5,
      `This file is not a readable kn5 model: it doesn't start with the kn5 signature. ${PROTECTED_HINT}`
    )
  }

  static unsupportedVersion(version) {
    return new Kn5Error(
      KN5_ERROR.UNSUPPORTED_VERSION,
      `This model uses kn5 version ${version}, which EDITRace can't read yet (supported: 5 and 6).`
    )
  }

  static unreadable(details) {
    return new Kn5Error(
      KN5_ERROR.UNREADABLE,
      `This model file couldn't be read. ${PROTECTED_HINT}`,
      details
    )
  }

  static protected(details) {
    return new Kn5Error(
      KN5_ERROR.PROTECTED,
      'This model is protected by its author: part of its 3D data is encrypted, so it can only be ' +
        'shown in the game. EDITRace does not open protected files.',
      details
    )
  }
}
