import { create } from 'zustand';

interface UiState {
  assistantOpen: boolean;
  setAssistantOpen: (v: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  assistantOpen: false,
  setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
  searchOpen: false,
  setSearchOpen: (searchOpen) => set({ searchOpen }),
}));
