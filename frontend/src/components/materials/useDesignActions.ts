import { useMutation, useQueryClient } from '@tanstack/react-query'

import { createVariant, deleteVariant, renameVariant, type Variant } from '../../api/materials'
import { errorCode } from '../../lib/apiError'
import { showErrorToast } from '../../lib/toastError'

/** Make, copy, rename and delete designs. Each one refreshes the list and moves the selection. */
export function useDesignActions(
  projectId: string,
  designs: Variant[] | undefined,
  select: (designId: string) => void,
) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['variants', projectId] })

  const create = useMutation({
    mutationFn: (args: { name: string; copyFrom?: string }) => createVariant(projectId, args.name, args.copyFrom),
    onSuccess: async (variant) => {
      // wait for the list so the new design is in it when it is selected
      await refresh()
      select(variant.id)
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  const rename = useMutation({
    mutationFn: (args: { id: string; name: string }) => renameVariant(args.id, args.name),
    onSuccess: () => refresh(),
    onError: (e) => showErrorToast(errorCode(e)),
  })

  const remove = useMutation({
    mutationFn: (id: string) => deleteVariant(id),
    onSuccess: async (_data, id) => {
      await refresh()
      const next = designs?.find((d) => d.id !== id)
      if (next) select(next.id)
      // the estimate, previews and report lists of the deleted design are gone with it
      void queryClient.invalidateQueries({ queryKey: ['reports', projectId] })
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  return { create, rename, remove }
}

export type DesignActions = ReturnType<typeof useDesignActions>
