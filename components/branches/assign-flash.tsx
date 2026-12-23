"use client";

import { useEffect } from "react";
import { ToastViewport, useToast } from "@/components/shared/toast";

export const ASSIGN_FLASH_EVENT = "gh:legacy-order-assigned";

/** Announces a confirmed assignment to the page-level <AssignFlash/> (survives the row disappearing). */
export function announceAssignment(message: string) {
  window.dispatchEvent(new CustomEvent(ASSIGN_FLASH_EVENT, { detail: { message } }));
}

/**
 * Page-level success message for assignments. It lives OUTSIDE the order list: after a successful
 * assignment router.refresh() removes the order (and its form) from the unassigned list, so a
 * message inside the form vanished immediately. This component stays mounted across the refresh.
 */
export function AssignFlash() {
  const { toast, showToast, dismiss } = useToast(6000);
  useEffect(() => {
    const onAssigned = (e: Event) => {
      const message = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (message) showToast("success", message);
    };
    window.addEventListener(ASSIGN_FLASH_EVENT, onAssigned);
    return () => window.removeEventListener(ASSIGN_FLASH_EVENT, onAssigned);
  }, [showToast]);
  return <ToastViewport toast={toast} onDismiss={dismiss} />;
}
