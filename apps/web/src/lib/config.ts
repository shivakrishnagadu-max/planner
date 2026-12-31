/** Build-time configuration (Vite env). Contains no secrets — only public identifiers. */
export const appConfig = {
  apiBase: (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '/api',
  gaMeasurementId: import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined,
  clarityProjectId: import.meta.env.VITE_CLARITY_PROJECT_ID as string | undefined,
  authMode: ((import.meta.env.VITE_AUTH_MODE as string | undefined) ?? 'dev') as 'dev' | 'entra',
  entra: {
    clientId: import.meta.env.VITE_ENTRA_CLIENT_ID as string | undefined,
    /** e.g. https://<tenant>.ciamlogin.com/<tenant-id> */
    authority: import.meta.env.VITE_ENTRA_AUTHORITY as string | undefined,
    knownAuthority: import.meta.env.VITE_ENTRA_KNOWN_AUTHORITY as string | undefined,
    /** e.g. api://<api-client-id>/access_as_user */
    apiScope: import.meta.env.VITE_API_SCOPE as string | undefined,
  },
};
