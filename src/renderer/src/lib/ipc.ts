// Typed IPC client. Wraps window.api.invoke with channel constants.

declare global {
  interface Window {
    api: {
      invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
    };
  }
}

export async function ipc<T>(channel: string, ...args: unknown[]): Promise<T> {
  const res = (await window.api.invoke(channel, ...args)) as {
    ok: boolean;
    data?: T;
    error?: string;
  };
  if (!res || !res.ok) {
    throw new Error(res?.error || `IPC call failed: ${channel}`);
  }
  return res.data as T;
}
