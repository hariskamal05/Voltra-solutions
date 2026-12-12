import React, { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VoltPakProvider, useVoltPak } from './context/VoltPakContext';
import { AdminConsoleScreen } from './screens/AdminConsoleScreen';
import { AuthScreen } from './screens/AuthScreen';
import { DriverAccountScreen } from './screens/DriverAccountScreen';
import { LandingScreen } from './screens/LandingScreen';
import { ListChargerScreen } from './screens/ListChargerScreen';
import { LocatorScreen } from './screens/LocatorScreen';
import { M2PlannerScreen } from './screens/M2PlannerScreen';
import { PartnerMarketplaceScreen } from './screens/PartnerMarketplaceScreen';
import { PartnerPortalScreen } from './screens/PartnerPortalScreen';
import { PremiumScreen } from './screens/PremiumScreen';
import { StationDetailsScreen } from './screens/StationDetailsScreen';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

function VoltPakRouter() {
  const { route, authReady, driver, requireVerificationGate } = useVoltPak();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background dark:bg-slate-950 text-slate-600 dark:text-slate-300 font-body text-body-md">
        Loading Voltra network...
      </div>
    );
  }

  // First-time / signed-out visitors see Landing Page and must Sign In before experiencing app features
  if (!driver.signedIn) {
    if (route === 'auth' || route === 'register') {
      return <AuthScreen />;
    }
    return <LandingScreen />;
  }

  // Newly registered users must complete Email + Mobile verification before entering the app
  if (requireVerificationGate) {
    return <AuthScreen />;
  }

  switch (route) {
    case 'admin':
      return <AdminConsoleScreen />;
    case 'station':
      return <StationDetailsScreen />;
    case 'planner':
      return <M2PlannerScreen />;
    case 'account':
      return <DriverAccountScreen />;
    case 'host':
      return <ListChargerScreen />;
    case 'marketplace':
      return <PartnerMarketplaceScreen />;
    case 'partner':
      return <PartnerPortalScreen />;
    case 'premium':
      return <PremiumScreen />;
    case 'register':
    case 'auth':
      return <AuthScreen />;
    case 'landing':
    case 'locator':
    default:
      return <LocatorScreen />;
  }
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const appTree = (
    <VoltPakProvider>
      {quotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <VoltPakRouter />
    </VoltPakProvider>
  );

  return (
    <ErrorBoundary>
      {GOOGLE_MAPS_API_KEY ? (
        <APIProvider
          apiKey={GOOGLE_MAPS_API_KEY}
          language="en"
          region="PK"
          libraries={['marker', 'routes']}
        >
          {appTree}
        </APIProvider>
      ) : (
        appTree
      )}
    </ErrorBoundary>
  );
}
