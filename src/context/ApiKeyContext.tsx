'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { API_KEY_HEADER, type ApiProvider } from '@/lib/apiKeyFormat';
import ApiKeyDialog from '@/components/settings/ApiKeyDialog';

type KeyActions = {
  manage: () => void;
  remove: () => void;
  requestHeaders: () => Record<string, string>;
};

const KeyContext = createContext<KeyActions | null>(null);

export function useApiKey() {
  const actions = useContext(KeyContext);
  if (!actions) throw new Error('Missing API key provider');
  return actions;
}

export function ApiKeyProvider({ provider, children }: { provider: ApiProvider; children: React.ReactNode }) {
  // Only the mounted tab owns this credential. Keep it out of context values,
  // React Query keys, mutation parameters, and browser persistence.
  const secret = useRef('');
  const [connected, setConnected] = useState(false);
  const [editing, setEditing] = useState(false);

  const remove = useCallback(() => {
    secret.current = '';
    setConnected(false);
    setEditing(false);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.removeItem('genos.openrouter-api-key');
    } catch { /* Storage may be disabled. The session never depends on it. */ }
    window.addEventListener('pagehide', remove);
    return () => window.removeEventListener('pagehide', remove);
  }, [remove]);

  const actions = useMemo<KeyActions>(() => ({
    manage: () => setEditing(true),
    remove,
    requestHeaders: () => {
      if (!secret.current) throw new Error('Enter your API key to continue.');
      return { [API_KEY_HEADER]: secret.current };
    },
  }), [remove]);

  return (
    <KeyContext.Provider value={actions}>
      {connected ? children : <div className="key-canvas min-h-dvh" aria-hidden="true" />}
      {(!connected || editing) && (
        <ApiKeyDialog
          key={connected ? 'manage' : 'welcome'}
          provider={provider}
          onClose={connected ? () => setEditing(false) : undefined}
          onRemove={remove}
          onSave={(key) => {
            secret.current = key;
            setConnected(true);
            setEditing(false);
          }}
        />
      )}
    </KeyContext.Provider>
  );
}

export function ManageApiKey() {
  const { manage } = useApiKey();
  return (
    <button type="button" onClick={manage} aria-label="Manage API Key" title="Manage API Key"
      className="inline-flex shrink-0 items-center gap-2 rounded-lg p-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground">
      <KeyRound className="h-4 w-4" />
      <span className="hidden md:inline">Manage API Key</span>
    </button>
  );
}
