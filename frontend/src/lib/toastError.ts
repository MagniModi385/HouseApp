import { getErrorCopy } from '../i18n/errors'
import { useUiStore } from '../store/uiStore'

export function showErrorToast(code: string): void {
  const copy = getErrorCopy(code)
  useUiStore.getState().addToast({
    tone: 'error',
    message: copy.message,
    fix: copy.fix,
  })
}
