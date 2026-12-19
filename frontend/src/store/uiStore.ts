import { create } from 'zustand'

import { uuid } from '../lib/uuid'

export type ToastTone = 'error' | 'info' | 'success'

export interface Toast {
  id: string
  tone: ToastTone
  message: string
  fix?: string
}

interface UiState {
  toasts: Toast[]
  addToast: (toast: Omit<Toast, 'id'>) => string
  dismissToast: (id: string) => void
}

export const useUiStore = create<UiState>((set) => ({
  toasts: [],
  addToast: (toast) => {
    const id = uuid()
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }))
    return id
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))
