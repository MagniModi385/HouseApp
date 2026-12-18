import { useContext } from 'react'

import { WorkspaceContext } from '../workspace'
import type { StepId } from '../workspace/steps'

/** A function that opens another step, or undefined when the screen is not inside the workspace (a test, for example). */
export function useGoToStep(): ((id: StepId) => void) | undefined {
  return useContext(WorkspaceContext)?.goToStep
}
