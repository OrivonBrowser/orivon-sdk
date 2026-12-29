// The error names a caller is told.

const BUS = 'org.freedesktop.DBus.Error.'

export class DBusError extends Error {
  readonly errorName: string
  constructor (name: string, message: string) {
    super(message)
    this.errorName = name.includes('.') ? name : BUS + name
  }
}

export const failed = (message: string): DBusError => new DBusError('Failed', message)
export const invalidArgs = (message: string): DBusError => new DBusError('InvalidArgs', message)
export const unknownMethod = (message: string): DBusError => new DBusError('UnknownMethod', message)
export const unknownInterface = (message: string): DBusError => new DBusError('UnknownInterface', message)
export const unknownObject = (message: string): DBusError => new DBusError('UnknownObject', message)
export const unknownProperty = (message: string): DBusError => new DBusError('UnknownProperty', message)
export const serviceUnknown = (name: string): DBusError => new DBusError('ServiceUnknown', `The name ${name} was not provided by any .service files`)
export const notSupported = (message: string): DBusError => new DBusError('NotSupported', message)
export const limitsExceeded = (message: string): DBusError => new DBusError('LimitsExceeded', message)
export const accessDenied = (message: string): DBusError => new DBusError('AccessDenied', message)
