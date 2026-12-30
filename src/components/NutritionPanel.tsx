import React from 'react';
import { BRAND, PROOF, confirmed, isTodo } from '../data/brand';
import type { Product } from '../data/products';

/**
 * Ingredients, allergens, caffeine and the nutrition table of one flavor (grizzly.json). A figure that is not confirmed
 * says so; caffeine also says what that means for someone who has to watch it.
 */
export const NutritionPanel: React.FC<{ product: Product }> = ({ product }) => {
  const { rows, serving } = product.nutrition;
  const caffeine = rows.find(([label]) => label === 'Caffeine')?.[1] ?? 'TODO';
  return (
    <div className="nutrition-panel">
      <section className="nutrition-panel__block">
        <h3 className="field-legend">Caffeine</h3>
        <p className="nutrition-panel__figure">{isTodo(caffeine) ? 'Amount being confirmed' : `${caffeine} per can`}</p>
        <p className="pdp-inside__text">
          {isTodo(caffeine) && 'This drink contains caffeine. If you limit your caffeine, wait until the amount is published here. '}
          {BRAND.warning}
        </p>
      </section>
      <section className="nutrition-panel__block">
        <h3 className="field-legend">Ingredients</h3>
        <p className="pdp-inside__text">{confirmed(product.ingredients, 'The full ingredient list is not published yet. If you have an allergy, please wait for it before you drink this.')}</p>
        {product.allergens && <p className="nutrition-panel__allergens">{product.allergens}</p>}
      </section>
      <table className="nutrition">
        <caption className="field-legend">Nutrition, {serving.toLowerCase()}</caption>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className={label.startsWith('of which') ? 'is-part' : undefined}>
              <th scope="row">{label}</th>
              <td>{isTodo(value) ? 'To be confirmed' : value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nutrition-panel__source">
        {isTodo(PROOF.lab.name) ? 'Figures from the can’s label. The lab report is not published yet.' : `Figures from ${PROOF.lab.name}.`}
        {!isTodo(PROOF.lab.document) && <> <a href={PROOF.lab.document} target="_blank" rel="noopener noreferrer">View the lab report</a></>}
      </p>
    </div>
  );
};
