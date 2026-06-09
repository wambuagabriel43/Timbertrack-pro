import React, { createContext, useContext, useState, ReactNode } from 'react';
import { Currency } from '../types';
import { CURRENCIES } from '../constants';

interface CurrencyContextType {
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  formatMoney: (amount: number) => string;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Default to KES (Kenyan Shilling) as requested, falling back to USD if not found
  const defaultCurrency = CURRENCIES.find(c => c.code === 'KES') || CURRENCIES[0];
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);

  // Revised format function
  const formatMoneyStrict = (amount: number) => {
    try {
      return new Intl.NumberFormat(currency.locale, {
        style: 'currency',
        currency: currency.code,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(amount);
    } catch {
      return `${currency.symbol}${Math.round(amount)}`;
    }
  };

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, formatMoney: formatMoneyStrict }}>
      {children}
    </CurrencyContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return context;
};