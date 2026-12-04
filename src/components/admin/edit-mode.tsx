"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import { EDIT_COOKIE } from "./edit-cookie";

const EditMode = createContext<{ isEditing: boolean; setEditing: (isEditing: boolean) => void }>({
  isEditing: false,
  setEditing: () => {},
});

/** Whether an admin has turned on editing. It is remembered in a cookie, so pages render the same way next time. */
export function EditModeProvider({ initial, children }: { initial: boolean; children: ReactNode }) {
  const [isEditing, setIsEditing] = useState(initial);
  const setEditing = (next: boolean) => {
    setIsEditing(next);
    document.cookie = `${EDIT_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };
  return <EditMode value={{ isEditing, setEditing }}>{children}</EditMode>;
}

export const useEditMode = () => useContext(EditMode);

/** Shows its children only while editing. */
export function EditOnly({ children }: { children: ReactNode }) {
  return useEditMode().isEditing ? children : null;
}

/** The reading view, or the editing view while editing. */
export function EditSwap({ view, edit }: { view: ReactNode; edit: ReactNode }) {
  return useEditMode().isEditing ? edit : view;
}
