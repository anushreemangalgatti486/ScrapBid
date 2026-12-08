import * as React from "react";

export type MessageParams = Record<string, string | number>;

export function useMessages() {
  return React.useCallback(
    (_key: string, defaultMessage: string, params?: MessageParams) => {
      if (!params) return defaultMessage;
      return defaultMessage.replace(/\{(\w+)\}/g, (_, token) =>
        params[token] !== undefined ? String(params[token]) : `{${token}}`,
      );
    },
    [],
  );
}
