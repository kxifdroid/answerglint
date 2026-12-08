'use client'
import React, { createContext, useContext, useMemo, useState, ReactNode } from 'react';
import ToastComponent, { Toast } from '@/components/shared/Toast';

interface ToastContextType {
  addToast: (toast: Omit<Toast, 'id'>) => void;
  removeToast: (id: string) => void;
  showSuccess: (title: string, message?: string) => void;
  showError: (title: string, message?: string) => void;
  showWarning: (title: string, message?: string) => void;
  showInfo: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

interface ToastProviderProps {
  children: ReactNode;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const actions = useMemo<ToastContextType>(() => {
    const addToast: ToastContextType['addToast'] = (toast) => {
      const newToast = { ...toast, id: crypto.randomUUID() };
      setToasts(previous => [...previous, newToast]);
    };

    return {
      addToast,
      removeToast: (id) => {
        setToasts(previous => previous.some(toast => toast.id === id)
          ? previous.filter(toast => toast.id !== id)
          : previous);
      },
      showSuccess: (title, message) => addToast({ type: 'success', title, message }),
      showError: (title, message) => addToast({ type: 'error', title, message, duration: 7000 }),
      showWarning: (title, message) => addToast({ type: 'warning', title, message }),
      showInfo: (title, message) => addToast({ type: 'info', title, message }),
    };
  }, []);

  return (
    <ToastContext.Provider value={actions}>
      {children}
      
      {/* Toast Container */}
      <div className="fixed left-4 right-4 top-4 z-50 ml-auto max-w-md space-y-2 sm:left-auto">
        {toasts.map(toast => (
          <ToastComponent
            key={toast.id}
            {...toast}
            onRemove={actions.removeToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
};
