import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Button, Modal } from '@/components/ui';

export interface AlertOptions {
  title?: string;
  message: string;
  okLabel?: string;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface DialogApi {
  alert: (options: AlertOptions | string) => Promise<void>;
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

type DialogState =
  | {
      kind: 'alert';
      title: string;
      message: string;
      okLabel: string;
      resolve: () => void;
    }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      cancelLabel: string;
      danger: boolean;
      resolve: (ok: boolean) => void;
    };

const AppDialogContext = createContext<DialogApi | null>(null);

function normalizeAlert(options: AlertOptions | string): AlertOptions {
  return typeof options === 'string' ? { message: options } : options;
}

function normalizeConfirm(options: ConfirmOptions | string): ConfirmOptions {
  return typeof options === 'string' ? { message: options } : options;
}

export function AppDialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState | null>(null);

  const alert = useCallback((options: AlertOptions | string) => {
    const opts = normalizeAlert(options);
    return new Promise<void>((resolve) => {
      setState({
        kind: 'alert',
        title: opts.title ?? 'Thông báo',
        message: opts.message,
        okLabel: opts.okLabel ?? 'Đóng',
        resolve: () => {
          resolve();
          setState(null);
        },
      });
    });
  }, []);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const opts = normalizeConfirm(options);
    return new Promise<boolean>((resolve) => {
      setState({
        kind: 'confirm',
        title: opts.title ?? 'Xác nhận',
        message: opts.message,
        confirmLabel: opts.confirmLabel ?? 'Xác nhận',
        cancelLabel: opts.cancelLabel ?? 'Hủy',
        danger: opts.danger ?? false,
        resolve: (ok) => {
          resolve(ok);
          setState(null);
        },
      });
    });
  }, []);

  const api = useMemo(() => ({ alert, confirm }), [alert, confirm]);

  const close = () => {
    if (!state) return;
    if (state.kind === 'alert') state.resolve();
    else state.resolve(false);
  };

  const onConfirm = () => {
    if (state?.kind === 'confirm') state.resolve(true);
    else if (state?.kind === 'alert') state.resolve();
  };

  return (
    <AppDialogContext.Provider value={api}>
      {children}
      {state && (
        <Modal open onClose={close} title={state.title} elevated>
          <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text)]">
            {state.message}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            {state.kind === 'confirm' && (
              <Button onClick={close}>{state.cancelLabel}</Button>
            )}
            <Button
              variant={state.kind === 'confirm' && state.danger ? 'danger' : 'primary'}
              onClick={onConfirm}
            >
              {state.kind === 'confirm' ? state.confirmLabel : state.okLabel}
            </Button>
          </div>
        </Modal>
      )}
    </AppDialogContext.Provider>
  );
}

export function useAppDialog(): DialogApi {
  const ctx = useContext(AppDialogContext);
  if (!ctx) throw new Error('useAppDialog must be used within AppDialogProvider');
  return ctx;
}
