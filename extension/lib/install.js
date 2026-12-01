// Open the app once after a fresh install, never after an update or a browser update.
export const shouldOpenOnInstall = (details) => !!details && details.reason === 'install';
