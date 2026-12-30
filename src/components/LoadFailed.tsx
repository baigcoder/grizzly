import React from 'react';
import { ButtonLabel } from './ButtonLabel';

/** In place of a page whose file could not be loaded, even after asking again (recover.ts): usually no connection. */
export const LoadFailed: React.FC = () => (
  <section className="not-found" aria-labelledby="load-failed-title">
    <h1 id="load-failed-title" className="display not-found__title">This page didn’t load</h1>
    <p className="not-found__text">Check your connection, then try again. Your bag is safe.</p>
    <button type="button" className="button-primary" onClick={() => window.location.reload()}>
      <ButtonLabel>Try again</ButtonLabel>
    </button>
  </section>
);
