import { createContext, useContext, useState, type ReactNode } from "react";

interface TopbarActionsContextValue {
  actions: ReactNode;
  setActions: (node: ReactNode) => void;
}

const TopbarActionsContext = createContext<TopbarActionsContextValue>({
  actions: null,
  setActions: () => {},
});

export function TopbarActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null);
  return (
    <TopbarActionsContext.Provider value={{ actions, setActions }}>
      {children}
    </TopbarActionsContext.Provider>
  );
}

export function useTopbarActions() {
  return useContext(TopbarActionsContext);
}
