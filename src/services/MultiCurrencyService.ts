import { EntityManager } from '@mikro-orm/core';
import { Expense } from '../models/Expense';
import { AuditLogService } from './AuditLogService';

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isActive: boolean;
  isBaseCurrency: boolean;
  countryCode?: string;
  region?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExchangeRate {
  id: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  inverseRate: number;
  source: 'MANUAL' | 'API' | 'BANK' | 'MARKET';
  provider?: string;
  effectiveDate: Date;
  expiryDate?: Date;
  isActive: boolean;
  confidence: number; // 0-100, confidence in the rate accuracy
  spread?: number; // Bid-ask spread if applicable
  metadata: {
    retrievedAt: Date;
    apiResponse?: any;
    manuallySet?: boolean;
    approvedBy?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface CurrencyConversion {
  id: string;
  expenseId: string;
  organizationId: string;
  originalAmount: number;
  originalCurrency: string;
  convertedAmount: number;
  convertedCurrency: string;
  exchangeRate: number;
  exchangeRateId: string;
  conversionDate: Date;
  conversionMethod: 'REAL_TIME' | 'HISTORICAL' | 'FIXED' | 'MANUAL';
  gainLoss?: number; // Currency gain/loss if applicable
  notes?: string;
  performedBy: string;
  createdAt: Date;
}

export interface ExchangeRateProvider {
  name: string;
  apiUrl: string;
  apiKey?: string;
  isActive: boolean;
  priority: number;
  supportedCurrencies: string[];
  rateLimit: {
    requestsPerMinute: number;
    requestsPerDay: number;
  };
  reliability: number; // 0-100
  lastSuccessfulUpdate: Date;
  lastFailure?: Date;
  failureCount: number;
}

export interface CurrencyConversionRequest {
  expenseId: string;
  fromCurrency: string;
  toCurrency: string;
  amount: number;
  conversionDate?: Date;
  useHistoricalRate?: boolean;
  overrideRate?: number;
  notes?: string;
}

export interface CurrencyConversionResult {
  originalAmount: number;
  originalCurrency: string;
  convertedAmount: number;
  convertedCurrency: string;
  exchangeRate: number;
  exchangeRateSource: string;
  conversionDate: Date;
  gainLoss?: number;
  confidence: number;
  warnings: string[];
  metadata: {
    rateAge: number; // Hours since rate was last updated
    spread?: number;
    provider?: string;
    isEstimate: boolean;
  };
}

export interface CurrencyGainLossReport {
  organizationId: string;
  baseCurrency: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  summary: {
    totalGainLoss: number;
    realizedGainLoss: number;
    unrealizedGainLoss: number;
    expenseCount: number;
    currenciesInvolved: string[];
  };
  byCurrency: Array<{
    currency: string;
    gainLoss: number;
    expenseCount: number;
    averageRate: number;
    rateVariance: number;
  }>;
  byMonth: Array<{
    month: string;
    gainLoss: number;
    expenseCount: number;
    majorCurrencies: Array<{
      currency: string;
      gainLoss: number;
    }>;
  }>;
  significantMovements: Array<{
    currency: string;
    date: Date;
    oldRate: number;
    newRate: number;
    percentChange: number;
    impactAmount: number;
  }>;
  recommendations: Array<{
    type: 'HEDGING' | 'TIMING' | 'POLICY' | 'MONITORING';
    description: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
    estimatedImpact: number;
  }>;
}

export class MultiCurrencyService {
  private auditLogService: AuditLogService;
  private currencies: Map<string, Currency> = new Map();
  private exchangeRates: Map<string, ExchangeRate[]> = new Map();
  private providers: ExchangeRateProvider[] = [];
  private conversions: Map<string, CurrencyConversion[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeCurrencies();
    this.initializeProviders();
  }

  async convertCurrency(
    request: CurrencyConversionRequest,
    performedBy: string,
    organizationId: string
  ): Promise<CurrencyConversionResult> {
    try {
      // Validate currencies
      const fromCurrency = this.currencies.get(request.fromCurrency);
      const toCurrency = this.currencies.get(request.toCurrency);

      if (!fromCurrency || !toCurrency) {
        throw new Error('Invalid currency code');
      }

      if (!fromCurrency.isActive || !toCurrency.isActive) {
        throw new Error('Currency is not active');
      }

      // Same currency - no conversion needed
      if (request.fromCurrency === request.toCurrency) {
        return {
          originalAmount: request.amount,
          originalCurrency: request.fromCurrency,
          convertedAmount: request.amount,
          convertedCurrency: request.toCurrency,
          exchangeRate: 1.0,
          exchangeRateSource: 'SAME_CURRENCY',
          conversionDate: new Date(),
          confidence: 100,
          warnings: [],
          metadata: {
            rateAge: 0,
            provider: 'INTERNAL',
            isEstimate: false
          }
        };
      }

      // Get exchange rate
      const conversionDate = request.conversionDate || new Date();
      let exchangeRate: ExchangeRate;
      let warnings: string[] = [];

      if (request.overrideRate) {
        // Use manual override rate
        exchangeRate = {
          id: this.generateId(),
          fromCurrency: request.fromCurrency,
          toCurrency: request.toCurrency,
          rate: request.overrideRate,
          inverseRate: 1 / request.overrideRate,
          source: 'MANUAL',
          effectiveDate: conversionDate,
          isActive: true,
          confidence: 100,
          metadata: {
            retrievedAt: new Date(),
            manuallySet: true,
            approvedBy: performedBy
          },
          createdAt: new Date(),
          updatedAt: new Date()
        };
        warnings.push('Manual exchange rate override used');
      } else if (request.useHistoricalRate) {
        // Get historical rate for the conversion date
        exchangeRate = await this.getHistoricalExchangeRate(
          request.fromCurrency,
          request.toCurrency,
          conversionDate
        );
      } else {
        // Get current/latest rate
        exchangeRate = await this.getCurrentExchangeRate(
          request.fromCurrency,
          request.toCurrency
        );
      }

      if (!exchangeRate) {
        throw new Error(`Exchange rate not available for ${request.fromCurrency} to ${request.toCurrency}`);
      }

      // Calculate converted amount
      const convertedAmount = this.calculateConvertedAmount(
        request.amount,
        exchangeRate.rate,
        toCurrency.decimalPlaces
      );

      // Calculate currency gain/loss if applicable
      let gainLoss: number | undefined;
      if (request.expenseId) {
        gainLoss = await this.calculateGainLoss(
          request.expenseId,
          request.amount,
          convertedAmount,
          request.fromCurrency,
          request.toCurrency
        );
      }

      // Check rate age and add warnings
      const rateAge = (new Date().getTime() - exchangeRate.metadata.retrievedAt.getTime()) / (1000 * 60 * 60);
      if (rateAge > 24) {
        warnings.push(`Exchange rate is ${Math.round(rateAge)} hours old`);
      }

      if (exchangeRate.confidence < 90) {
        warnings.push(`Exchange rate confidence is ${exchangeRate.confidence}%`);
      }

      // Create conversion record
      const conversion: CurrencyConversion = {
        id: this.generateId(),
        expenseId: request.expenseId,
        organizationId,
        originalAmount: request.amount,
        originalCurrency: request.fromCurrency,
        convertedAmount,
        convertedCurrency: request.toCurrency,
        exchangeRate: exchangeRate.rate,
        exchangeRateId: exchangeRate.id,
        conversionDate,
        conversionMethod: request.overrideRate ? 'MANUAL' : 
                         request.useHistoricalRate ? 'HISTORICAL' : 'REAL_TIME',
        gainLoss,
        notes: request.notes,
        performedBy,
        createdAt: new Date()
      };

      // Store conversion
      const orgConversions = this.conversions.get(organizationId) || [];
      orgConversions.push(conversion);
      this.conversions.set(organizationId, orgConversions);

      // Update expense if provided
      if (request.expenseId) {
        await this.updateExpenseWithConversion(request.expenseId, conversion);
      }

      const result: CurrencyConversionResult = {
        originalAmount: request.amount,
        originalCurrency: request.fromCurrency,
        convertedAmount,
        convertedCurrency: request.toCurrency,
        exchangeRate: exchangeRate.rate,
        exchangeRateSource: exchangeRate.source,
        conversionDate,
        gainLoss,
        confidence: exchangeRate.confidence,
        warnings,
        metadata: {
          rateAge,
          spread: exchangeRate.spread,
          provider: exchangeRate.provider,
          isEstimate: exchangeRate.source === 'MANUAL' || rateAge > 24
        }
      };

      // Log the conversion
      await this.auditLogService.logAction({
        organizationId,
        userId: performedBy,
        userEmail: '',
        action: 'CURRENCY_CONVERSION',
        resource: 'EXPENSE',
        resourceId: request.expenseId || 'standalone',
        details: {
          fromCurrency: request.fromCurrency,
          toCurrency: request.toCurrency,
          originalAmount: request.amount,
          convertedAmount,
          exchangeRate: exchangeRate.rate,
          source: exchangeRate.source,
          gainLoss,
          warnings: warnings.length
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: warnings.length > 0 ? 'MEDIUM' : 'LOW',
        category: 'CURRENCY_CONVERSION',
        success: true
      });

      return result;

    } catch (error) {
      // Log conversion failure
      await this.auditLogService.logAction({
        organizationId,
        userId: performedBy,
        userEmail: '',
        action: 'CURRENCY_CONVERSION_FAILED',
        resource: 'EXPENSE',
        resourceId: request.expenseId || 'standalone',
        details: {
          error: error.message,
          fromCurrency: request.fromCurrency,
          toCurrency: request.toCurrency,
          amount: request.amount
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'CURRENCY_CONVERSION',
        success: false
      });

      throw error;
    }
  }

  async updateExchangeRates(
    provider?: string,
    currencies?: string[]
  ): Promise<{
    updated: number;
    failed: number;
    errors: string[];
    summary: Array<{
      currency: string;
      oldRate?: number;
      newRate: number;
      change: number;
      changePercent: number;
    }>;
  }> {
    const results = {
      updated: 0,
      failed: 0,
      errors: [] as string[],
      summary: [] as any[]
    };

    try {
      // Get active providers
      const activeProviders = provider ? 
        this.providers.filter(p => p.name === provider && p.isActive) :
        this.providers.filter(p => p.isActive).sort((a, b) => b.priority - a.priority);

      if (activeProviders.length === 0) {
        throw new Error('No active exchange rate providers available');
      }

      // Get currencies to update
      const currenciesToUpdate = currencies || 
        Array.from(this.currencies.values())
          .filter(c => c.isActive && !c.isBaseCurrency)
          .map(c => c.code);

      const baseCurrency = Array.from(this.currencies.values())
        .find(c => c.isBaseCurrency)?.code || 'USD';

      // Update rates for each currency
      for (const currency of currenciesToUpdate) {
        if (currency === baseCurrency) continue;

        try {
          const rateUpdate = await this.fetchExchangeRate(
            activeProviders[0],
            baseCurrency,
            currency
          );

          if (rateUpdate) {
            // Get previous rate for comparison
            const previousRate = await this.getCurrentExchangeRate(baseCurrency, currency);
            const oldRate = previousRate?.rate;

            // Store new rate
            await this.storeExchangeRate(rateUpdate);

            // Calculate change
            const change = oldRate ? rateUpdate.rate - oldRate : 0;
            const changePercent = oldRate ? (change / oldRate) * 100 : 0;

            results.summary.push({
              currency,
              oldRate,
              newRate: rateUpdate.rate,
              change,
              changePercent
            });

            results.updated++;

            // Log significant rate changes
            if (Math.abs(changePercent) > 5) {
              await this.auditLogService.logAction({
                organizationId: 'system',
                userId: 'system',
                userEmail: '',
                action: 'SIGNIFICANT_RATE_CHANGE',
                resource: 'EXCHANGE_RATE',
                resourceId: rateUpdate.id,
                details: {
                  currency,
                  oldRate,
                  newRate: rateUpdate.rate,
                  changePercent,
                  provider: activeProviders[0].name
                },
                ipAddress: 'SYSTEM',
                userAgent: 'SYSTEM',
                severity: Math.abs(changePercent) > 10 ? 'HIGH' : 'MEDIUM',
                category: 'EXCHANGE_RATE',
                success: true
              });
            }
          }
        } catch (error) {
          results.failed++;
          results.errors.push(`${currency}: ${error.message}`);
        }
      }

      // Update provider statistics
      if (results.updated > 0) {
        activeProviders[0].lastSuccessfulUpdate = new Date();
        activeProviders[0].failureCount = 0;
      } else if (results.failed > 0) {
        activeProviders[0].lastFailure = new Date();
        activeProviders[0].failureCount++;
      }

      return results;

    } catch (error) {
      results.errors.push(error.message);
      return results;
    }
  }

  async getCurrencyGainLossReport(
    organizationId: string,
    startDate: Date,
    endDate: Date,
    baseCurrency?: string
  ): Promise<CurrencyGainLossReport> {
    const orgBaseCurrency = baseCurrency || 
      Array.from(this.currencies.values()).find(c => c.isBaseCurrency)?.code || 'USD';

    // Get all conversions in the period
    const conversions = (this.conversions.get(organizationId) || [])
      .filter(c => c.conversionDate >= startDate && c.conversionDate <= endDate);

    // Get all expenses with foreign currency in the period
    const expenses = await this.em.find(Expense, {
      organizationId,
      expenseDate: { $gte: startDate, $lte: endDate },
      currency: { $ne: orgBaseCurrency }
    });

    // Calculate summary metrics
    const totalGainLoss = conversions.reduce((sum, c) => sum + (c.gainLoss || 0), 0);
    const realizedGainLoss = conversions
      .filter(c => c.conversionMethod !== 'REAL_TIME')
      .reduce((sum, c) => sum + (c.gainLoss || 0), 0);
    const unrealizedGainLoss = totalGainLoss - realizedGainLoss;

    const currenciesInvolved = [...new Set([
      ...conversions.map(c => c.originalCurrency),
      ...conversions.map(c => c.convertedCurrency),
      ...expenses.map(e => e.currency)
    ])].filter(c => c !== orgBaseCurrency);

    // Calculate by currency
    const byCurrency = currenciesInvolved.map(currency => {
      const currencyConversions = conversions.filter(c => 
        c.originalCurrency === currency || c.convertedCurrency === currency
      );
      
      const gainLoss = currencyConversions.reduce((sum, c) => sum + (c.gainLoss || 0), 0);
      const rates = currencyConversions.map(c => c.exchangeRate);
      const averageRate = rates.length > 0 ? rates.reduce((sum, r) => sum + r, 0) / rates.length : 0;
      const rateVariance = rates.length > 1 ? 
        Math.sqrt(rates.reduce((sum, r) => sum + Math.pow(r - averageRate, 2), 0) / rates.length) : 0;

      return {
        currency,
        gainLoss,
        expenseCount: currencyConversions.length,
        averageRate,
        rateVariance
      };
    });

    // Calculate by month
    const monthlyData = new Map<string, { gainLoss: number; expenseCount: number; currencies: Map<string, number> }>();
    
    conversions.forEach(conversion => {
      const monthKey = conversion.conversionDate.toISOString().substring(0, 7);
      const existing = monthlyData.get(monthKey) || { 
        gainLoss: 0, 
        expenseCount: 0, 
        currencies: new Map() 
      };
      
      existing.gainLoss += conversion.gainLoss || 0;
      existing.expenseCount += 1;
      existing.currencies.set(
        conversion.originalCurrency, 
        (existing.currencies.get(conversion.originalCurrency) || 0) + (conversion.gainLoss || 0)
      );
      
      monthlyData.set(monthKey, existing);
    });

    const byMonth = Array.from(monthlyData.entries()).map(([month, data]) => ({
      month,
      gainLoss: data.gainLoss,
      expenseCount: data.expenseCount,
      majorCurrencies: Array.from(data.currencies.entries())
        .map(([currency, gainLoss]) => ({ currency, gainLoss }))
        .sort((a, b) => Math.abs(b.gainLoss) - Math.abs(a.gainLoss))
        .slice(0, 3)
    })).sort((a, b) => a.month.localeCompare(b.month));

    // Identify significant movements (mock implementation)
    const significantMovements = await this.identifySignificantRateMovements(
      currenciesInvolved,
      startDate,
      endDate
    );

    // Generate recommendations
    const recommendations = this.generateGainLossRecommendations(
      totalGainLoss,
      byCurrency,
      significantMovements
    );

    return {
      organizationId,
      baseCurrency: orgBaseCurrency,
      period: { startDate, endDate },
      summary: {
        totalGainLoss,
        realizedGainLoss,
        unrealizedGainLoss,
        expenseCount: conversions.length,
        currenciesInvolved
      },
      byCurrency,
      byMonth,
      significantMovements,
      recommendations
    };
  }

  async getSupportedCurrencies(): Promise<Currency[]> {
    return Array.from(this.currencies.values())
      .filter(c => c.isActive)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  async getCurrentExchangeRates(
    baseCurrency?: string
  ): Promise<Array<{
    currency: string;
    rate: number;
    inverseRate: number;
    lastUpdated: Date;
    source: string;
    confidence: number;
  }>> {
    const base = baseCurrency || 
      Array.from(this.currencies.values()).find(c => c.isBaseCurrency)?.code || 'USD';

    const rates = [];
    const rateMap = this.exchangeRates.get(base) || [];

    for (const currency of this.currencies.values()) {
      if (currency.code === base || !currency.isActive) continue;

      const rate = rateMap
        .filter(r => r.toCurrency === currency.code && r.isActive)
        .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())[0];

      if (rate) {
        rates.push({
          currency: currency.code,
          rate: rate.rate,
          inverseRate: rate.inverseRate,
          lastUpdated: rate.metadata.retrievedAt,
          source: rate.source,
          confidence: rate.confidence
        });
      }
    }

    return rates.sort((a, b) => a.currency.localeCompare(b.currency));
  }

  private async getCurrentExchangeRate(
    fromCurrency: string,
    toCurrency: string
  ): Promise<ExchangeRate | null> {
    const rates = this.exchangeRates.get(fromCurrency) || [];
    return rates
      .filter(r => r.toCurrency === toCurrency && r.isActive)
      .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())[0] || null;
  }

  private async getHistoricalExchangeRate(
    fromCurrency: string,
    toCurrency: string,
    date: Date
  ): Promise<ExchangeRate | null> {
    const rates = this.exchangeRates.get(fromCurrency) || [];
    
    // Find rate closest to the requested date
    const historicalRates = rates
      .filter(r => r.toCurrency === toCurrency && r.effectiveDate <= date)
      .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime());

    return historicalRates[0] || null;
  }

  private calculateConvertedAmount(
    amount: number,
    rate: number,
    decimalPlaces: number
  ): number {
    const converted = amount * rate;
    return Math.round(converted * Math.pow(10, decimalPlaces)) / Math.pow(10, decimalPlaces);
  }

  private async calculateGainLoss(
    expenseId: string,
    originalAmount: number,
    convertedAmount: number,
    fromCurrency: string,
    toCurrency: string
  ): Promise<number | undefined> {
    // Get previous conversion for this expense if any
    const allConversions = Array.from(this.conversions.values()).flat();
    const previousConversion = allConversions
      .filter(c => c.expenseId === expenseId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

    if (previousConversion) {
      // Calculate gain/loss compared to previous conversion
      return convertedAmount - previousConversion.convertedAmount;
    }

    // No previous conversion, no gain/loss
    return undefined;
  }

  private async updateExpenseWithConversion(
    expenseId: string,
    conversion: CurrencyConversion
  ): Promise<void> {
    const expense = await this.em.findOne(Expense, { id: expenseId });
    if (expense) {
      expense.convertedAmount = conversion.convertedAmount;
      expense.convertedCurrency = conversion.convertedCurrency;
      expense.exchangeRate = conversion.exchangeRate;
      expense.conversionDate = conversion.conversionDate;
      expense.currencyGainLoss = conversion.gainLoss;
      expense.updatedAt = new Date();
      
      await this.em.persistAndFlush(expense);
    }
  }

  private async fetchExchangeRate(
    provider: ExchangeRateProvider,
    fromCurrency: string,
    toCurrency: string
  ): Promise<ExchangeRate | null> {
    try {
      // Mock API call - in production, this would call the actual provider API
      const mockRate = this.generateMockExchangeRate(fromCurrency, toCurrency);
      
      return {
        id: this.generateId(),
        fromCurrency,
        toCurrency,
        rate: mockRate,
        inverseRate: 1 / mockRate,
        source: 'API',
        provider: provider.name,
        effectiveDate: new Date(),
        isActive: true,
        confidence: 95 + Math.random() * 5, // 95-100%
        metadata: {
          retrievedAt: new Date(),
          apiResponse: { rate: mockRate, timestamp: new Date() }
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };
    } catch (error) {
      console.error(`Failed to fetch rate from ${provider.name}:`, error.message);
      return null;
    }
  }

  private async storeExchangeRate(rate: ExchangeRate): Promise<void> {
    const rates = this.exchangeRates.get(rate.fromCurrency) || [];
    
    // Deactivate old rates for the same currency pair
    rates.forEach(r => {
      if (r.toCurrency === rate.toCurrency) {
        r.isActive = false;
      }
    });
    
    // Add new rate
    rates.push(rate);
    this.exchangeRates.set(rate.fromCurrency, rates);
  }

  private async identifySignificantRateMovements(
    currencies: string[],
    startDate: Date,
    endDate: Date
  ): Promise<CurrencyGainLossReport['significantMovements']> {
    const movements = [];
    
    for (const currency of currencies) {
      // Mock implementation - in production, would analyze actual rate history
      const movement = {
        currency,
        date: new Date(startDate.getTime() + Math.random() * (endDate.getTime() - startDate.getTime())),
        oldRate: 1.2 + Math.random() * 0.5,
        newRate: 1.1 + Math.random() * 0.6,
        percentChange: -5 + Math.random() * 10,
        impactAmount: 1000 + Math.random() * 5000
      };
      
      if (Math.abs(movement.percentChange) > 3) {
        movements.push(movement);
      }
    }
    
    return movements.sort((a, b) => Math.abs(b.percentChange) - Math.abs(a.percentChange));
  }

  private generateGainLossRecommendations(
    totalGainLoss: number,
    byCurrency: CurrencyGainLossReport['byCurrency'],
    significantMovements: CurrencyGainLossReport['significantMovements']
  ): CurrencyGainLossReport['recommendations'] {
    const recommendations = [];
    
    if (Math.abs(totalGainLoss) > 10000) {
      recommendations.push({
        type: 'HEDGING' as const,
        description: 'Consider implementing currency hedging strategies to reduce exposure',
        priority: 'HIGH' as const,
        estimatedImpact: Math.abs(totalGainLoss) * 0.7
      });
    }
    
    const volatileCurrencies = byCurrency.filter(c => c.rateVariance > 0.05);
    if (volatileCurrencies.length > 0) {
      recommendations.push({
        type: 'MONITORING' as const,
        description: `Monitor volatile currencies: ${volatileCurrencies.map(c => c.currency).join(', ')}`,
        priority: 'MEDIUM' as const,
        estimatedImpact: 5000
      });
    }
    
    if (significantMovements.length > 3) {
      recommendations.push({
        type: 'TIMING' as const,
        description: 'Consider timing of expense submissions to minimize currency impact',
        priority: 'MEDIUM' as const,
        estimatedImpact: 3000
      });
    }
    
    recommendations.push({
      type: 'POLICY' as const,
      description: 'Review expense policy for foreign currency guidelines',
      priority: 'LOW' as const,
      estimatedImpact: 2000
    });
    
    return recommendations;
  }

  private generateMockExchangeRate(fromCurrency: string, toCurrency: string): number {
    // Mock exchange rates - in production, these would come from real APIs
    const mockRates: Record<string, Record<string, number>> = {
      'USD': {
        'EUR': 0.85,
        'GBP': 0.73,
        'JPY': 110.0,
        'CAD': 1.25,
        'AUD': 1.35,
        'CHF': 0.92,
        'CNY': 6.45
      },
      'EUR': {
        'USD': 1.18,
        'GBP': 0.86,
        'JPY': 129.4,
        'CAD': 1.47,
        'AUD': 1.59,
        'CHF': 1.08,
        'CNY': 7.59
      }
    };
    
    const baseRate = mockRates[fromCurrency]?.[toCurrency] || 1.0;
    // Add some random variation (±2%)
    return baseRate * (0.98 + Math.random() * 0.04);
  }

  private initializeCurrencies(): void {
    const currencies: Currency[] = [
      {
        code: 'USD',
        name: 'US Dollar',
        symbol: '$',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: true,
        countryCode: 'US',
        region: 'North America',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'EUR',
        name: 'Euro',
        symbol: '€',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        region: 'Europe',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'GBP',
        name: 'British Pound',
        symbol: '£',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'GB',
        region: 'Europe',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'JPY',
        name: 'Japanese Yen',
        symbol: '¥',
        decimalPlaces: 0,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'JP',
        region: 'Asia',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'CAD',
        name: 'Canadian Dollar',
        symbol: 'C$',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'CA',
        region: 'North America',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'AUD',
        name: 'Australian Dollar',
        symbol: 'A$',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'AU',
        region: 'Oceania',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'CHF',
        name: 'Swiss Franc',
        symbol: 'CHF',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'CH',
        region: 'Europe',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        code: 'CNY',
        name: 'Chinese Yuan',
        symbol: '¥',
        decimalPlaces: 2,
        isActive: true,
        isBaseCurrency: false,
        countryCode: 'CN',
        region: 'Asia',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    currencies.forEach(currency => {
      this.currencies.set(currency.code, currency);
    });

    // Initialize some mock exchange rates
    this.initializeMockExchangeRates();
  }

  private initializeMockExchangeRates(): void {
    const baseCurrency = 'USD';
    const rates = [
      { to: 'EUR', rate: 0.85 },
      { to: 'GBP', rate: 0.73 },
      { to: 'JPY', rate: 110.0 },
      { to: 'CAD', rate: 1.25 },
      { to: 'AUD', rate: 1.35 },
      { to: 'CHF', rate: 0.92 },
      { to: 'CNY', rate: 6.45 }
    ];

    const exchangeRates = rates.map(r => ({
      id: this.generateId(),
      fromCurrency: baseCurrency,
      toCurrency: r.to,
      rate: r.rate,
      inverseRate: 1 / r.rate,
      source: 'API' as const,
      provider: 'MockProvider',
      effectiveDate: new Date(),
      isActive: true,
      confidence: 95,
      metadata: {
        retrievedAt: new Date(),
        apiResponse: { rate: r.rate }
      },
      createdAt: new Date(),
      updatedAt: new Date()
    }));

    this.exchangeRates.set(baseCurrency, exchangeRates);
  }

  private initializeProviders(): void {
    this.providers = [
      {
        name: 'ExchangeRatesAPI',
        apiUrl: 'https://api.exchangeratesapi.io/v1',
        isActive: true,
        priority: 100,
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY'],
        rateLimit: {
          requestsPerMinute: 60,
          requestsPerDay: 1000
        },
        reliability: 95,
        lastSuccessfulUpdate: new Date(),
        failureCount: 0
      },
      {
        name: 'CurrencyLayer',
        apiUrl: 'https://api.currencylayer.com',
        isActive: true,
        priority: 90,
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY'],
        rateLimit: {
          requestsPerMinute: 100,
          requestsPerDay: 5000
        },
        reliability: 92,
        lastSuccessfulUpdate: new Date(),
        failureCount: 0
      }
    ];
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}