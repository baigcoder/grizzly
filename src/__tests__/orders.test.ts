/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261226000000_orders.sql?raw';
import grizzly from '../data/grizzly.json';

describe('order database', () => {
  it('has the same prices, flavors, delivery and promo as the site', () => {
    const config = JSON.parse(sql.split('$config$')[1]);
    const { commerce } = grizzly;
    expect(config).toEqual({
      provisional: commerce.placeholderPricing,
      packs: Object.fromEntries(commerce.packs.map((pack) => [pack.id, { cans: pack.count, price: pack.price }])),
      flavors: grizzly.flavors.map((flavor) => flavor.slug),
      freeDeliveryThreshold: commerce.freeDeliveryThreshold,
      deliveryFee: commerce.deliveryFee,
      promo: { code: commerce.promo.code, percent: commerce.promo.percent },
      provinces: commerce.provinces,
    });
  });
});
