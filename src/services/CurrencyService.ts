import { EntityManager } from '@mikro-orm/core';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface ExchangeRate {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  timestamp: Date;
  source: string;
  validUntil: Date;
}

export interface CurrencyConversion {
  fromAmount: number;
  fromCurrency: string;
  toAmount: number;
  toCurrency: string;
  exchangeRate: number;
  conversionDate: Date;
  source: string;
}

export interface CurrencyConfig {
  baseCurrency: string;
  supportedCurrencies: string[];
  exchangeRateProvider: 'fixer' | 'currencylayer' | 'exchangerate-api' | 'mock';
  apiKey?: string;
  refreshIntervalMinutes: number;
  cacheExpiryMinutes: number;
}

export interface ExchangeRateProvider {
  name: string;
  getRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>>;
  isHealthy(): Promise<boolean>;
}

export class CurrencyService {
  private config: CurrencyConfig;
  private exchangeRateCache: Map<string, ExchangeRate> = new Map();
  private providers: Map<string, ExchangeRateProvider> = new Map();

  constructor(private em: EntityManager) {
    this.config = {
      baseCurrency: process.env.BASE_CURRENCY || 'USD',
      supportedCurrencies: (process.env.SUPPORTED_CURRENCIES?.split(',') || [
        'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'BRL'
      ]),
      exchangeRateProvider: (process.env.EXCHANGE_RATE_PROVIDER as any) || 'mock',
      apiKey: process.env.EXCHANGE_RATE_API_KEY,
      refreshIntervalMinutes: parseInt(process.env.EXCHANGE_RATE_REFRESH_MINUTES || '60'),
      cacheExpiryMinutes: parseInt(process.env.EXCHANGE_RATE_CACHE_MINUTES || '30')
    };

    this.initializeProviders();
    this.startPeriodicRefresh();
  }

  /**
   * Convert amount from one currency to another
   */
  async convertCurrency(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
    date?: Date
  ): Promise<CurrencyConversion> {
    try {
      if (fromCurrency === toCurrency) {
        return {
          fromAmount: amount,
          fromCurrency,
          toAmount: amount,
          toCurrency,
          exchangeRate: 1,
          conversionDate: date || new Date(),
          source: 'same_currency'
        };
      }

      const exchangeRate = await this.getExchangeRate(fromCurrency, toCurrency, date);
      const convertedAmount = amount * exchangeRate.rate;

      const conversion: CurrencyConversion = {
        fromAmount: amount,
        fromCurrency,
        toAmount: Math.round(convertedAmount * 100) / 100, // Round to 2 decimal places
        toCurrency,
        exchangeRate: exchangeRate.rate,
        conversionDate: date || new Date(),
        source: exchangeRate.source
      };

      logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'Currency conversion performed', undefined, undefined, {
        fromAmount: amount,
        fromCurrency,
        toAmount: conversion.toAmount,
        toCurrency,
        rate: exchangeRate.rate
      });

      return conversion;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Currency conversion failed', undefined, error instanceof Error ? error : undefined, {
        amount,
        fromCurrency,
        toCurrency
      });
      throw error;
    }
  }

  /**
   * Get exchange rate between two currencies
   */
  async getExchangeRate(
    fromCurrency: string,
    toCurrency: string,
    date?: Date
  ): Promise<ExchangeRate> {
    try {
      const cacheKey = `${fromCurrency}_${toCurrency}`;
      const cachedRate = this.exchangeRateCache.get(cacheKey);

      // Check if cached rate is still valid
      if (cachedRate && cachedRate.validUntil > new Date()) {
        return cachedRate;
      }

      // If historical rate requested, try to get from database first
      if (date && date < new Date(Date.now() - 24 * 60 * 60 * 1000)) {
        const historicalRate = await this.getHistoricalRate(fromCurrency, toCurrency, date);
        if (historicalRate) {
          return historicalRate;
        }
      }

      // Get fresh rate from provider
      const provider = this.providers.get(this.config.exchangeRateProvider);
      if (!provider) {
        throw new Error(`Exchange rate provider '${this.config.exchangeRateProvider}' not available`);
      }

      let rate: number;

      if (fromCurrency === this.config.baseCurrency) {
        // Direct conversion from base currency
        const rates = await provider.getRates(fromCurrency, [toCurrency]);
        rate = rates[toCurrency];
      } else if (toCurrency === this.config.baseCurrency) {
        // Inverse conversion to base currency
        const rates = await provider.getRates(this.config.baseCurrency, [fromCurrency]);
        rate = 1 / rates[fromCurrency];
      } else {
        // Cross-currency conversion through base currency
        const rates = await provider.getRates(this.config.baseCurrency, [fromCurrency, toCurrency]);
        rate = rates[toCurrency] / rates[fromCurrency];
      }

      if (!rate || rate <= 0) {
        throw new Error(`Invalid exchange rate received: ${rate}`);
      }

      const exchangeRate: ExchangeRate = {
        fromCurrency,
        toCurrency,
        rate,
        timestamp: new Date(),
        source: provider.name,
        validUntil: new Date(Date.now() + this.config.cacheExpiryMinutes * 60 * 1000)
      };

      // Cache the rate
      this.exchangeRateCache.set(cacheKey, exchangeRate);

      // Store in database for historical reference
      await this.storeExchangeRate(exchangeRate);

      return exchangeRate;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to get exchange rate', undefined, error instanceof Error ? error : undefined, {
        fromCurrency,
        toCurrency
      });
      throw error;
    }
  }

  /**
   * Get all current exchange rates for supported currencies
   */
  async getAllExchangeRates(baseCurrency?: string): Promise<Record<string, ExchangeRate>> {
    try {
      const base = baseCurrency || this.config.baseCurrency;
      const targetCurrencies = this.config.supportedCurrencies.filter(c => c !== base);
      const rates: Record<string, ExchangeRate> = {};

      for (const currency of targetCurrencies) {
        try {
          rates[currency] = await this.getExchangeRate(base, currency);
        } catch (error) {
          logger.log(LogLevel.WARN, LogCategory.ACCOUNTING, 'Failed to get exchange rate for currency', undefined, error instanceof Error ? error : undefined, {
            baseCurrency: base,
            targetCurrency: currency
          });
        }
      }

      return rates;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to get all exchange rates', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Convert invoice amounts to organization's base currency
   */
  async convertInvoiceToBaseCurrency(
    invoiceAmount: number,
    invoiceCurrency: string,
    organizationBaseCurrency: string,
    invoiceDate?: Date
  ): Promise<{
    originalAmount: number;
    originalCurrency: string;
    convertedAmount: number;
    baseCurrency: string;
    exchangeRate: number;
    conversionDate: Date;
  }> {
    try {
      const conversion = await this.convertCurrency(
        invoiceAmount,
        invoiceCurrency,
        organizationBaseCurrency,
        invoiceDate
      );

      return {
        originalAmount: conversion.fromAmount,
        originalCurrency: conversion.fromCurrency,
        convertedAmount: conversion.toAmount,
        baseCurrency: conversion.toCurrency,
        exchangeRate: conversion.exchangeRate,
        conversionDate: conversion.conversionDate
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Invoice currency conversion failed', undefined, error instanceof Error ? error : undefined, {
        invoiceAmount,
        invoiceCurrency,
        organizationBaseCurrency
      });
      throw error;
    }
  }

  /**
   * Calculate currency gain/loss for payments
   */
  async calculateCurrencyGainLoss(
    originalAmount: number,
    originalCurrency: string,
    paymentAmount: number,
    paymentCurrency: string,
    baseCurrency: string,
    invoiceDate: Date,
    paymentDate: Date
  ): Promise<{
    gainLossAmount: number;
    gainLossCurrency: string;
    isGain: boolean;
    invoiceRateUsed: number;
    paymentRateUsed: number;
  }> {
    try {
      // Convert original invoice amount to base currency at invoice date
      const invoiceConversion = await this.convertCurrency(
        originalAmount,
        originalCurrency,
        baseCurrency,
        invoiceDate
      );

      // Convert payment amount to base currency at payment date
      const paymentConversion = await this.convertCurrency(
        paymentAmount,
        paymentCurrency,
        baseCurrency,
        paymentDate
      );

      // Calculate gain/loss
      const gainLossAmount = paymentConversion.toAmount - invoiceConversion.toAmount;
      const isGain = gainLossAmount > 0;

      logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'Currency gain/loss calculated', undefined, undefined, {
        originalAmount,
        originalCurrency,
        paymentAmount,
        paymentCurrency,
        gainLossAmount,
        isGain
      });

      return {
        gainLossAmount: Math.abs(gainLossAmount),
        gainLossCurrency: baseCurrency,
        isGain,
        invoiceRateUsed: invoiceConversion.exchangeRate,
        paymentRateUsed: paymentConversion.exchangeRate
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Currency gain/loss calculation failed', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get supported currencies with their details
   */
  getSupportedCurrencies(): Array<{
    code: string;
    name: string;
    symbol: string;
    decimalPlaces: number;
  }> {
    const currencyDetails: Record<string, { name: string; symbol: string; decimalPlaces: number }> = {
      'USD': { name: 'US Dollar', symbol: '$', decimalPlaces: 2 },
      'EUR': { name: 'Euro', symbol: '€', decimalPlaces: 2 },
      'GBP': { name: 'British Pound', symbol: '£', decimalPlaces: 2 },
      'CAD': { name: 'Canadian Dollar', symbol: 'C$', decimalPlaces: 2 },
      'AUD': { name: 'Australian Dollar', symbol: 'A$', decimalPlaces: 2 },
      'JPY': { name: 'Japanese Yen', symbol: '¥', decimalPlaces: 0 },
      'CHF': { name: 'Swiss Franc', symbol: 'CHF', decimalPlaces: 2 },
      'CNY': { name: 'Chinese Yuan', symbol: '¥', decimalPlaces: 2 },
      'INR': { name: 'Indian Rupee', symbol: '₹', decimalPlaces: 2 },
      'BRL': { name: 'Brazilian Real', symbol: 'R$', decimalPlaces: 2 }
    };

    return this.config.supportedCurrencies.map(code => ({
      code,
      ...currencyDetails[code] || { name: code, symbol: code, decimalPlaces: 2 }
    }));
  }

  /**
   * Format amount according to currency conventions
   */
  formatCurrencyAmount(amount: number, currency: string): string {
    const currencyInfo = this.getSupportedCurrencies().find(c => c.code === currency);
    const decimalPlaces = currencyInfo?.decimalPlaces || 2;
    const symbol = currencyInfo?.symbol || currency;

    return `${symbol}${amount.toFixed(decimalPlaces)}`;
  }

  /**
   * Get currency conversion history
   */
  async getCurrencyConversionHistory(
    fromCurrency: string,
    toCurrency: string,
    days: number = 30
  ): Promise<Array<{ date: Date; rate: number }>> {
    try {
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      
      // In a real implementation, this would query historical rates from database
      const history: Array<{ date: Date; rate: number }> = [];
      
      // For now, return current rate as placeholder
      const currentRate = await this.getExchangeRate(fromCurrency, toCurrency);
      history.push({
        date: new Date(),
        rate: currentRate.rate
      });

      return history;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to get currency conversion history', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  // Private helper methods
  private initializeProviders(): void {
    // Mock provider for testing
    this.providers.set('mock', new MockExchangeRateProvider());

    // Fixer.io provider
    if (this.config.apiKey) {
      this.providers.set('fixer', new FixerExchangeRateProvider(this.config.apiKey));
      this.providers.set('currencylayer', new CurrencyLayerProvider(this.config.apiKey));
      this.providers.set('exchangerate-api', new ExchangeRateApiProvider(this.config.apiKey));
    }
  }

  private startPeriodicRefresh(): void {
    setInterval(async () => {
      try {
        await this.refreshExchangeRates();
      } catch (error) {
        logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Periodic exchange rate refresh failed', undefined, error instanceof Error ? error : undefined);
      }
    }, this.config.refreshIntervalMinutes * 60 * 1000);
  }

  private async refreshExchangeRates(): Promise<void> {
    logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'Refreshing exchange rates');
    
    // Clear expired cache entries
    const now = new Date();
    for (const [key, rate] of this.exchangeRateCache.entries()) {
      if (rate.validUntil <= now) {
        this.exchangeRateCache.delete(key);
      }
    }

    // Pre-fetch common currency pairs
    const commonPairs = [
      ['USD', 'EUR'], ['USD', 'GBP'], ['EUR', 'GBP'],
      ['USD', 'CAD'], ['USD', 'AUD'], ['USD', 'JPY']
    ];

    for (const [from, to] of commonPairs) {
      try {
        await this.getExchangeRate(from, to);
      } catch (error) {
        // Continue with other pairs if one fails
      }
    }
  }

  private async getHistoricalRate(
    fromCurrency: string,
    toCurrency: string,
    date: Date
  ): Promise<ExchangeRate | null> {
    try {
      // In a real implementation, this would query historical rates from database
      // For now, return null to force fresh rate lookup
      return null;
    } catch (error) {
      return null;
    }
  }

  private async storeExchangeRate(exchangeRate: ExchangeRate): Promise<void> {
    try {
      // In a real implementation, this would store the rate in database
      // For now, just log it
      logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'Exchange rate stored', undefined, undefined, {
        fromCurrency: exchangeRate.fromCurrency,
        toCurrency: exchangeRate.toCurrency,
        rate: exchangeRate.rate,
        source: exchangeRate.source
      });
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to store exchange rate', undefined, error instanceof Error ? error : undefined);
    }
  }
}

// Exchange rate provider implementations
class MockExchangeRateProvider implements ExchangeRateProvider {
  name = 'Mock Provider';

  async getRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    // Mock exchange rates for testing
    const mockRates: Record<string, Record<string, number>> = {
      'USD': {
        'EUR': 0.85,
        'GBP': 0.73,
        'CAD': 1.25,
        'AUD': 1.35,
        'JPY': 110.0,
        'CHF': 0.92,
        'CNY': 6.45,
        'INR': 74.5,
        'BRL': 5.2
      },
      'EUR': {
        'USD': 1.18,
        'GBP': 0.86,
        'JPY': 129.4
      }
    };

    const rates: Record<string, number> = {};
    const baseRates = mockRates[baseCurrency] || {};

    for (const currency of targetCurrencies) {
      rates[currency] = baseRates[currency] || 1.0;
    }

    return rates;
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}

class FixerExchangeRateProvider implements ExchangeRateProvider {
  name = 'Fixer.io';

  constructor(private apiKey: string) {}

  async getRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    const url = `https://api.fixer.io/latest?access_key=${this.apiKey}&base=${baseCurrency}&symbols=${targetCurrencies.join(',')}`;
    
    const response = await fetch(url);
    const data = await response.json();

    if (!data.success) {
      throw new Error(`Fixer.io API error: ${data.error?.info || 'Unknown error'}`);
    }

    return data.rates;
  }

  async isHealthy(): Promise<boolean> {
    try {
      const rates = await this.getRates('USD', ['EUR']);
      return rates.EUR > 0;
    } catch {
      return false;
    }
  }
}

class CurrencyLayerProvider implements ExchangeRateProvider {
  name = 'CurrencyLayer';

  constructor(private apiKey: string) {}

  async getRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    const currencies = targetCurrencies.map(c => `${baseCurrency}${c}`).join(',');
    const url = `https://api.currencylayer.com/live?access_key=${this.apiKey}&currencies=${currencies}&source=${baseCurrency}`;
    
    const response = await fetch(url);
    const data = await response.json();

    if (!data.success) {
      throw new Error(`CurrencyLayer API error: ${data.error?.info || 'Unknown error'}`);
    }

    const rates: Record<string, number> = {};
    for (const [key, value] of Object.entries(data.quotes)) {
      const currency = key.substring(3); // Remove base currency prefix
      rates[currency] = value as number;
    }

    return rates;
  }

  async isHealthy(): Promise<boolean> {
    try {
      const rates = await this.getRates('USD', ['EUR']);
      return rates.EUR > 0;
    } catch {
      return false;
    }
  }
}

class ExchangeRateApiProvider implements ExchangeRateProvider {
  name = 'ExchangeRate-API';

  constructor(private apiKey: string) {}

  async getRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    const url = `https://v6.exchangerate-api.com/v6/${this.apiKey}/latest/${baseCurrency}`;
    
    const response = await fetch(url);
    const data = await response.json();

    if (data.result !== 'success') {
      throw new Error(`ExchangeRate-API error: ${data['error-type'] || 'Unknown error'}`);
    }

    const rates: Record<string, number> = {};
    for (const currency of targetCurrencies) {
      rates[currency] = data.conversion_rates[currency] || 1.0;
    }

    return rates;
  }

  async isHealthy(): Promise<boolean> {
    try {
      const rates = await this.getRates('USD', ['EUR']);
      return rates.EUR > 0;
    } catch {
      return false;
    }
  }
}