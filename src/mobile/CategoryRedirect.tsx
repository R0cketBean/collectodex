import React from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';

/** Verweise auf eine Kategorie (Suche, Katalog) landen am iPhone in der Sammlung und öffnen dort den Eintrag. */
const CategoryRedirect: React.FC = () => {
  const { categoryId = '' } = useParams();
  const [params] = useSearchParams();
  const next = new URLSearchParams({ ansicht: categoryId });
  const entry = params.get('highlight') ?? params.get('edit');
  if (entry) next.set('eintrag', entry);
  return <Navigate to={`/sammlung?${next}`} replace />;
};

export default CategoryRedirect;
