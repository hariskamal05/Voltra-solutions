import React from 'react';
import { MaterialIcon } from './VoltPakBrand';
import {
  EvVehicleCategory,
  findPakistanEvModel,
  PAKISTAN_EV_BIKES,
  PAKISTAN_EV_CARS,
} from '../data/pakistanEvCatalog';

interface EvTypeModelSelectorProps {
  value: string;
  onChange: (nextStoredValue: string) => void;
  disabled?: boolean;
  compact?: boolean;
  idPrefix?: string;
  showSpecsSummary?: boolean;
  useDetailLabels?: boolean;
}

export function EvTypeModelSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
  idPrefix = 'ev-selector',
  showSpecsSummary = false,
  useDetailLabels = false,
}: EvTypeModelSelectorProps) {
  const matched = findPakistanEvModel(value);
  const activeCategory: EvVehicleCategory = matched.category;
  const models = activeCategory === 'bike' ? PAKISTAN_EV_BIKES : PAKISTAN_EV_CARS;

  const handleCategoryChange = (nextCategory: EvVehicleCategory) => {
    if (nextCategory === activeCategory || disabled) return;
    const defaultModel = nextCategory === 'bike' ? PAKISTAN_EV_BIKES[0] : PAKISTAN_EV_CARS[0];
    onChange(defaultModel.storedValue);
  };

  const selectId = `${idPrefix}-model`;

  return (
    <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-gutter-sm'}`}>
      {/* Portion 1: EV Type (Car vs Bike) */}
      <div className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-slate-700 dark:text-slate-300">1. EV Type</span>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Select EV type">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={activeCategory === 'car'}
            onClick={() => handleCategoryChange('car')}
            className={`inline-flex items-center justify-center gap-1.5 rounded border transition-colors cursor-pointer disabled:opacity-60 ${
              compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
            } ${
              activeCategory === 'car'
                ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary ring-1 ring-emerald-brand dark:ring-emerald-500'
                : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <MaterialIcon name="directions_car" className="text-[18px] shrink-0" />
            <span className="font-label text-label-md whitespace-nowrap">Electric Car</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-pressed={activeCategory === 'bike'}
            onClick={() => handleCategoryChange('bike')}
            className={`inline-flex items-center justify-center gap-1.5 rounded border transition-colors cursor-pointer disabled:opacity-60 ${
              compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
            } ${
              activeCategory === 'bike'
                ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary ring-1 ring-emerald-brand dark:ring-emerald-500'
                : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <MaterialIcon name="two_wheeler" className="text-[18px] shrink-0" />
            <span className="font-label text-label-md whitespace-nowrap">Electric Bike</span>
          </button>
        </div>
      </div>

      {/* Portion 2: Pakistan EV Model */}
      <div className="flex flex-col gap-1">
        <label htmlFor={selectId} className="font-label text-label-sm text-slate-700 dark:text-slate-300">
          2. {activeCategory === 'bike' ? 'Electric Bike / Scooter Model (Pakistan)' : 'Electric Car Model (Pakistan)'}
        </label>
        <select
          id={selectId}
          disabled={disabled}
          value={matched.storedValue}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 text-slate-900 dark:text-slate-100 focus:border-emerald-brand dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-brand dark:focus:ring-emerald-500 disabled:opacity-60 cursor-pointer ${
            compact ? 'py-1.5 text-body-sm' : 'py-2 text-body-md'
          }`}
        >
          {models.map((m) => (
            <option key={m.id} value={m.storedValue}>
              {useDetailLabels ? m.detailLabel : `${m.name} (${m.connector} · ${m.kwh} kWh)`}
            </option>
          ))}
        </select>

        {showSpecsSummary && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-label-sm font-mono text-slate-600 dark:text-slate-400">
            <span>
              Port: <strong className="text-slate-900 dark:text-slate-100">{matched.connector}</strong>
            </span>
            <span>
              Battery: <strong className="text-slate-900 dark:text-slate-100">{matched.kwh} kWh</strong>
            </span>
            <span>
              Est. Range: <strong className="text-slate-900 dark:text-slate-100">{matched.rangeKm} km</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
