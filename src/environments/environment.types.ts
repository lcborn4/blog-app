export type ImageLayout = 'column' | 'inline';

export interface BlogEnvironment {
  production: boolean;
  useDemoData: boolean;
  siteName: string;
  siteHomeUrl: string;
  siteHomeLabel: string;
  appBasePath: string;
  imageLayout: ImageLayout;
  blogApiUrl: string;
  cognito: {
    region: string;
    userPoolId: string;
    clientId: string;
    domain: string;
    redirectUri: string;
    logoutUri: string;
    allowedEmails: string[];
  };
}
