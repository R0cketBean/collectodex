import React from 'react';
import { HashRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { CollectionProvider } from './context/CollectionContext';
import { LoadingProvider } from './context/LoadingContext';
import { FeedbackProvider } from './context/FeedbackContext';
import Layout from './components/layout/Layout';
import MobileLayout from './mobile/MobileLayout';
import More from './mobile/More';
import { isMobileApp } from './utils/platform';
import LoadingOverlayContainer from './components/common/LoadingOverlayContainer';
import UpdateNotification from './components/common/UpdateNotification';

// Seiten importieren
import Dashboard from './pages/Dashboard';
import CategoryItemsList from './pages/CategoryItemsList';
import CategoryManagement from './pages/CategoryManagement';
import ImportExport from './pages/ImportExport';
import Settings from './pages/Settings';
import Statistics from './pages/Statistics';
import CardCatalog from './pages/CardCatalog';
import CardCatalogSet from './pages/CardCatalogSet';
import CatalogLinkAssistant from './pages/CatalogLinkAssistant';
import PriceCheck from './pages/PriceCheck';
import Scanner from './pages/Scanner';
import Wishlist from './pages/Wishlist';

// Auf dem iPhone gibt es nur die Seiten für unterwegs; CSV, Bestellungen,
// Statistik und Kategorien bleiben am Mac/PC.
const mobile = isMobileApp();
const Frame = mobile ? MobileLayout : Layout;

function App() {
  return (
    <CollectionProvider>
      <LoadingProvider>
        <FeedbackProvider>
        <Router>
          <Frame>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/category/:categoryId" element={<CategoryItemsList />} />
              <Route path="/katalog" element={<CardCatalog />} />
              <Route path="/katalog/:setId" element={<CardCatalogSet />} />
              <Route path="/katalog/:lang/:setId" element={<CardCatalogSet />} />
              <Route path="/wunschliste" element={<Wishlist />} />
              <Route path="/scanner" element={<Scanner />} />
              <Route path="/settings" element={<Settings />} />
              {mobile ? (
                <>
                  <Route path="/mehr" element={<More />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </>
              ) : (
                <>
                  <Route path="/category-management" element={<CategoryManagement />} />
                  <Route path="/import-export" element={<ImportExport />} />
                  <Route path="/statistics" element={<Statistics />} />
                  <Route path="/katalog/verknuepfen" element={<CatalogLinkAssistant />} />
                  <Route path="/preis-check" element={<PriceCheck />} />
                </>
              )}
            </Routes>
            <LoadingOverlayContainer />
            <UpdateNotification />
          </Frame>
        </Router>
        </FeedbackProvider>
      </LoadingProvider>
    </CollectionProvider>
  );
}

export default App;