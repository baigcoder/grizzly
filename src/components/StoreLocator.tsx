import React, { useId, useMemo, useRef, useState } from 'react';
import { STORES, COMMERCE, type Store } from '../data/brand';
import { ButtonLabel } from './ButtonLabel';
import { CanRow } from './LitCan';
import { useLamp } from '../hooks/useLamp';

const provinceOf = (store: Store) => COMMERCE.provinces.find((name) => store.address.includes(name)) ?? '';

/**
 * Where to buy. The store list lives in grizzly.json (stores.items). While it is empty the page says so plainly and
 * offers the two ways to get Grizzly today (online with cash on delivery, or a mixed pack) instead of showing
 * invented locations or filters with nothing behind them. With stores: a search, province chips (only provinces that
 * have a store, with their counts) and one card per store with directions.
 */
export const StoreLocator: React.FC<{ onNavigate: (url: string) => void; stores?: Store[] }> = ({ onNavigate, stores = STORES }) => {
  const pageRef = useRef<HTMLElement>(null);
  useLamp(pageRef);
  const [query, setQuery] = useState('');
  const [province, setProvince] = useState('');
  const searchId = useId();

  const provinces = useMemo(() => {
    const counts = new Map<string, number>();
    stores.forEach((store) => {
      const name = provinceOf(store);
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    });
    return COMMERCE.provinces.filter((name) => counts.has(name)).map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [stores]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter(
      (store) =>
        (!q || `${store.name} ${store.city} ${store.address}`.toLowerCase().includes(q)) &&
        (!province || provinceOf(store) === province)
    );
  }, [stores, query, province]);

  const empty = stores.length === 0;
  const cities = new Set(stores.map((store) => store.city)).size;
  const go = (url: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    onNavigate(url);
  };

  return (
    <article ref={pageRef} className="stores" aria-labelledby="stores-title">
      <header className="stores__hero">
        <h1 id="stores-title" className="display story__title">Find Grizzly</h1>
        <p className="stores__status">
          {empty ? 'Retail partners launching soon' : `${stores.length} ${stores.length === 1 ? 'store' : 'stores'} in ${cities} ${cities === 1 ? 'city' : 'cities'}`}
        </p>
      </header>

      {empty ? (
        <section className="stores__soon" aria-labelledby="stores-now-title">
          <h2 id="stores-now-title" className="sr-only">Get it now</h2>
          <div className="story__grid">
            <section className="story-block">
              <h3 className="story-block__title display">Order online</h3>
              <p className="story-block__text">Pick a flavor and a pack size, and pay cash on delivery at your door.</p>
              <a className="button-primary" href="/shop" onClick={go('/shop')}>
                <ButtonLabel>Shop flavors</ButtonLabel>
              </a>
            </section>
            <section className="story-block">
              <h3 className="story-block__title display">Mix your pack</h3>
              <p className="story-block__text">Fill a pack of 6, 12 or 24 with any flavors you like.</p>
              <a className="button-outline" href="/mix" onClick={go('/mix')}>Build a pack</a>
            </section>
          </div>
          <CanRow onNavigate={onNavigate} />
        </section>
      ) : (
        <section className="stores__finder" aria-labelledby="stores-list-title">
          <h2 id="stores-list-title" className="sr-only">Stores</h2>
          <form className="stores__filters" role="search" onSubmit={(event) => event.preventDefault()}>
            <label htmlFor={searchId} className="sr-only">Search by city or shop name</label>
            <span className="stores__search">
              <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
              <input
                id={searchId}
                className="stores__search-input"
                type="search"
                placeholder="City or shop name"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </span>
            {provinces.length > 1 && (
              <div className="stores__chips" role="group" aria-label="Province">
                {[{ name: '', count: stores.length }, ...provinces].map(({ name, count }) => (
                  <button
                    key={name || 'all'}
                    type="button"
                    className="stores__chip"
                    aria-pressed={province === name}
                    onClick={() => setProvince(name)}
                  >
                    {name || 'All'} <span className="stores__chip-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          <div role="status" className="stores__count">
            {results.length === 0
              ? `No stores match${query ? ` “${query}”` : ''}. Try another city or clear the filters.`
              : `${results.length} ${results.length === 1 ? 'store' : 'stores'}${province ? ` in ${province}` : ''}`}
          </div>
          {results.length > 0 && (
            <ul className="stores__list">
              {results.map((store) => (
                <li key={`${store.name}-${store.address}`} className="store-card">
                  <span className="store-card__city">{store.city}</span>
                  <h3 className="store-card__name">{store.name}</h3>
                  <p className="store-card__address">{store.address}</p>
                  {store.mapUrl && (
                    <a className="store-card__directions" href={store.mapUrl} target="_blank" rel="noopener noreferrer">
                      Directions
                      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" /></svg>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </article>
  );
};
