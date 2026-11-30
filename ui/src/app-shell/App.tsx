import { HashRouter, useRoutes } from 'react-router-dom';
import { Providers } from '@/app-shell/Providers';
import { routes } from '@/app-shell/routes';
import { LinkInterceptor } from '@/app-shell/LinkInterceptor';
import { DownloadInterceptor } from '@/app-shell/DownloadInterceptor';
import { SystemBarsSync } from '@/app-shell/SystemBarsSync';
import { AuthBootstrap } from '@/auth/AuthBootstrap';
import { RecorderProvider } from '@/native/recorder/RecorderProvider';

function Routes() {
  return useRoutes(routes);
}

export function App() {
  return (
    <Providers>
      <SystemBarsSync />
      <DownloadInterceptor />
      <RecorderProvider>
      <HashRouter>
        <LinkInterceptor />
        <AuthBootstrap />
        <Routes />
      </HashRouter>
      </RecorderProvider>
    </Providers>
  );
}
