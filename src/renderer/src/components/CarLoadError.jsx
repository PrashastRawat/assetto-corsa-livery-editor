// Explains why a car couldn't be shown. The message itself comes from the
// main process (Kn5Error / AppError); here we add a title per error code and
// tuck the technical details away in a collapsible section.

import Notice from './Notice.jsx'

const TITLES = {
  KN5_NOT_KN5: 'This model file can’t be opened',
  KN5_UNREADABLE: 'This model file can’t be opened',
  KN5_UNSUPPORTED_VERSION: 'Unsupported model version',
  KN5_PROTECTED: 'This model is protected',
  FILE_UNREADABLE: 'The file could not be read',
  BUILD_FAILED: 'The model loaded but couldn’t be displayed'
}

export default function CarLoadError({ error }) {
  return (
    <div className="w-[28rem] max-w-full" data-testid="car-load-error">
      <Notice kind="error" title={TITLES[error.code] || 'Something went wrong'}>
        <p>{error.message}</p>
        {error.details && (
          <details className="mt-2 text-xs opacity-80">
            <summary className="cursor-pointer">Technical details</summary>
            <code className="mt-1 block break-all">
              {error.code}: {error.details}
            </code>
          </details>
        )}
      </Notice>
    </div>
  )
}
