import { useState, useCallback } from 'react';

/**
 * Manages open/close/toggle state for modals, drawers, dropdowns, and popovers.
 */
export const useDisclosure = (initialOpen = false) => {
  const [isOpen, setIsOpen] = useState(Boolean(initialOpen));

  const onOpen = useCallback(() => setIsOpen(true), []);
  const onClose = useCallback(() => setIsOpen(false), []);
  const onToggle = useCallback(() => setIsOpen((prev) => !prev), []);

  return {
    isOpen,
    setIsOpen,
    onOpen,
    onClose,
    onToggle,
    open: onOpen,
    close: onClose,
    toggle: onToggle,
  };
};

export default useDisclosure;
