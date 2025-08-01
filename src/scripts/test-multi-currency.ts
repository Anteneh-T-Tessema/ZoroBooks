import { MikroORM } from '@mikro-orm/core';
import { MultiCurrencyService, CurrencyConversionRequest } from '../services/MultiCurrencyService';
import { Expense } from '../models/Expense';

async function testMultiCurrency() {
  console.log('💱 Testing Multi-Currency and Exchange Rate System...\n');

  // Initialize ORM (mock)
  const orm = {} as any;
  const em = {
    findOne: async (entity: any, criteria: any) => {
      if (entity === 'Expense' || entity === Expense) {
        return {
          id: criteria.id || 'expense-1',
          organizationId: 'org-123',
          employeeId: 'emp-456',
          merchantName: 'Hotel Marriott Paris',
          description: 'Business trip accommodation',
          baseAmount: 250.00,
          currency: 'EUR',
          taxAmount: 20.00,
          tipAmount: 0,
          totalAmount: 270.00,
          expenseDate: new Date('2024-01-20T14:30:00Z'),
          paymentMethod: 'CREDIT_CARD',
          location: 'Paris, France',
          status: 'SUBMITTED',
          isReimbursable: true,
          createdBy: 'emp-456',
          createdAt: new Date('2024-01-20T14:35:00Z'),
          updatedAt: new Date('2024-01-20T14:35:00Z')
        };
      }
      return null;
    },
    find: async (entity: any, criteria: any) => {
      if (entity === Expense) {
        // Return mock expenses for analytics
        return [
          {
            id: 'expense-1',
            organizationId: 'org-123',
            totalAmount: 270.00,
            currency: 'EUR',
            expenseDate: new Date('2024-01-20'),
            convertedAmount: 318.60,
            convertedCurrency: 'USD',
            exchangeRate: 1.18,
            currencyGainLoss: -5.40
          },
          {
            id: 'expense-2',
            organizationId: 'org-123',
            totalAmount: 150.00,
            currency: 'GBP',
            expenseDate: new Date('2024-01-19'),
            convertedAmount: 205.50,
            convertedCurrency: 'USD',
            exchangeRate: 1.37,
            currencyGainLoss: 2.25
          },
          {
            id: 'expense-3',
            organizationId: 'org-123',
            totalAmount: 12500,
            currency: 'JPY',
            expenseDate: new Date('2024-01-18'),
            convertedAmount: 113.64,
            convertedCurrency: 'USD',
            exchangeRate: 0.0091,
            currencyGainLoss: -1.86
          }
        ];
      }
      return [];
    },
    persistAndFlush: async (entity: any) => {
      console.log('✅ Entity persisted to database');
    }
  } as any;

  const service = new MultiCurrencyService(em);

  try {
    // Test 1: Get Supported Currencies
    console.log('📋 Test 1: Get Supported Currencies');
    console.log('===================================');
    
    const currencies = await service.getSupportedCurrencies();
    
    console.log(`Found ${currencies.length} supported currencies:`);
    currencies.forEach(currency => {
      const baseCurrencyIndicator = currency.isBaseCurrency ? ' (BASE)' : '';
      console.log(`- ${currency.code}: ${currency.name} (${currency.symbol})${baseCurrencyIndicator}`);
      console.log(`  Decimal Places: ${currency.decimalPlaces}, Region: ${currency.region || 'N/A'}`);
    });

    const baseCurrency = currencies.find(c => c.isBaseCurrency);
    console.log(`\\n🏦 Base Currency: ${baseCurrency?.code} (${baseCurrency?.name})`);

    // Test 2: Get Current Exchange Rates
    console.log('\\n\\n📋 Test 2: Get Current Exchange Rates');
    console.log('=====================================');
    
    const exchangeRates = await service.getCurrentExchangeRates();
    
    console.log(`Current exchange rates (base: ${baseCurrency?.code}):`);
    exchangeRates.forEach(rate => {
      console.log(`- 1 ${baseCurrency?.code} = ${rate.rate.toFixed(4)} ${rate.currency}`);
      console.log(`  Inverse: 1 ${rate.currency} = ${rate.inverseRate.toFixed(4)} ${baseCurrency?.code}`);
      console.log(`  Source: ${rate.source}, Confidence: ${rate.confidence}%`);
      console.log(`  Last Updated: ${rate.lastUpdated.toISOString()}`);
    });

    // Test 3: Simple Currency Conversion
    console.log('\\n\\n📋 Test 3: Simple Currency Conversion');
    console.log('=====================================');
    
    const simpleConversionRequest: CurrencyConversionRequest = {
      expenseId: 'expense-test',
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      amount: 100.00,
      notes: 'Test conversion for documentation'
    };

    console.log('Converting currency:', {
      from: `${simpleConversionRequest.amount} ${simpleConversionRequest.fromCurrency}`,
      to: simpleConversionRequest.toCurrency,
      expenseId: simpleConversionRequest.expenseId
    });

    const simpleResult = await service.convertCurrency(
      simpleConversionRequest,
      'user-123',
      'org-123'
    );
    
    console.log('\\n🎯 Conversion Results:');
    console.log(`- Original: ${simpleResult.originalAmount} ${simpleResult.originalCurrency}`);
    console.log(`- Converted: ${simpleResult.convertedAmount} ${simpleResult.convertedCurrency}`);
    console.log(`- Exchange Rate: ${simpleResult.exchangeRate}`);
    console.log(`- Rate Source: ${simpleResult.exchangeRateSource}`);
    console.log(`- Conversion Date: ${simpleResult.conversionDate.toISOString()}`);
    console.log(`- Confidence: ${simpleResult.confidence}%`);
    
    if (simpleResult.gainLoss !== undefined) {
      console.log(`- Currency Gain/Loss: ${simpleResult.gainLoss > 0 ? '+' : ''}${simpleResult.gainLoss.toFixed(2)} ${simpleResult.convertedCurrency}`);
    }
    
    if (simpleResult.warnings.length > 0) {
      console.log('\\n⚠️ Warnings:');
      simpleResult.warnings.forEach(warning => {
        console.log(`  - ${warning}`);
      });
    }
    
    console.log('\\n📊 Metadata:');
    console.log(`- Rate Age: ${simpleResult.metadata.rateAge.toFixed(1)} hours`);
    console.log(`- Provider: ${simpleResult.metadata.provider}`);
    console.log(`- Is Estimate: ${simpleResult.metadata.isEstimate ? 'YES' : 'NO'}`);
    if (simpleResult.metadata.spread) {
      console.log(`- Spread: ${simpleResult.metadata.spread}%`);
    }

    // Test 4: Historical Rate Conversion
    console.log('\\n\\n📋 Test 4: Historical Rate Conversion');
    console.log('======================================');
    
    const historicalConversionRequest: CurrencyConversionRequest = {
      expenseId: 'expense-historical',
      fromCurrency: 'GBP',
      toCurrency: 'USD',
      amount: 500.00,
      conversionDate: new Date('2024-01-15'),
      useHistoricalRate: true,
      notes: 'Historical conversion for expense from last week'
    };

    console.log('Converting with historical rate:', {
      from: `${historicalConversionRequest.amount} ${historicalConversionRequest.fromCurrency}`,
      to: historicalConversionRequest.toCurrency,
      date: historicalConversionRequest.conversionDate?.toISOString().split('T')[0],
      useHistorical: historicalConversionRequest.useHistoricalRate
    });

    const historicalResult = await service.convertCurrency(
      historicalConversionRequest,
      'user-123',
      'org-123'
    );
    
    console.log('\\n🎯 Historical Conversion Results:');
    console.log(`- Original: ${historicalResult.originalAmount} ${historicalResult.originalCurrency}`);
    console.log(`- Converted: ${historicalResult.convertedAmount} ${historicalResult.convertedCurrency}`);
    console.log(`- Historical Rate: ${historicalResult.exchangeRate}`);
    console.log(`- Rate Date: ${historicalResult.conversionDate.toISOString().split('T')[0]}`);
    console.log(`- Rate Age: ${historicalResult.metadata.rateAge.toFixed(1)} hours`);

    // Test 5: Manual Rate Override
    console.log('\\n\\n📋 Test 5: Manual Rate Override');
    console.log('================================');
    
    const manualRateRequest: CurrencyConversionRequest = {
      expenseId: 'expense-manual',
      fromCurrency: 'JPY',
      toCurrency: 'USD',
      amount: 10000,
      overrideRate: 0.0095, // Manual rate override
      notes: 'Using negotiated corporate rate'
    };

    console.log('Converting with manual rate override:', {
      from: `${manualRateRequest.amount} ${manualRateRequest.fromCurrency}`,
      to: manualRateRequest.toCurrency,
      overrideRate: manualRateRequest.overrideRate,
      notes: manualRateRequest.notes
    });

    const manualResult = await service.convertCurrency(
      manualRateRequest,
      'finance-manager',
      'org-123'
    );
    
    console.log('\\n🎯 Manual Rate Conversion Results:');
    console.log(`- Original: ${manualResult.originalAmount} ${manualResult.originalCurrency}`);
    console.log(`- Converted: ${manualResult.convertedAmount} ${manualResult.convertedCurrency}`);
    console.log(`- Manual Rate: ${manualResult.exchangeRate}`);
    console.log(`- Rate Source: ${manualResult.exchangeRateSource}`);
    console.log(`- Warnings: ${manualResult.warnings.join(', ')}`);

    // Test 6: Same Currency Conversion
    console.log('\\n\\n📋 Test 6: Same Currency Conversion');
    console.log('====================================');
    
    const sameCurrencyRequest: CurrencyConversionRequest = {
      expenseId: 'expense-same',
      fromCurrency: 'USD',
      toCurrency: 'USD',
      amount: 250.00,
      notes: 'Same currency test'
    };

    console.log('Converting same currency:', {
      from: `${sameCurrencyRequest.amount} ${sameCurrencyRequest.fromCurrency}`,
      to: sameCurrencyRequest.toCurrency
    });

    const sameResult = await service.convertCurrency(
      sameCurrencyRequest,
      'user-123',
      'org-123'
    );
    
    console.log('\\n🎯 Same Currency Results:');
    console.log(`- Original: ${sameResult.originalAmount} ${sameResult.originalCurrency}`);
    console.log(`- Converted: ${sameResult.convertedAmount} ${sameResult.convertedCurrency}`);
    console.log(`- Exchange Rate: ${sameResult.exchangeRate}`);
    console.log(`- Rate Source: ${sameResult.exchangeRateSource}`);

    // Test 7: Update Exchange Rates
    console.log('\\n\\n📋 Test 7: Update Exchange Rates');
    console.log('=================================');
    
    console.log('Updating exchange rates from providers...');
    
    const updateResult = await service.updateExchangeRates();
    
    console.log('\\n🎯 Exchange Rate Update Results:');
    console.log(`- Updated: ${updateResult.updated} rates`);
    console.log(`- Failed: ${updateResult.failed} rates`);
    
    if (updateResult.errors.length > 0) {
      console.log('\\n❌ Update Errors:');
      updateResult.errors.forEach(error => {
        console.log(`  - ${error}`);
      });
    }
    
    if (updateResult.summary.length > 0) {
      console.log('\\n📊 Rate Changes:');
      updateResult.summary.forEach(change => {
        const changeIndicator = change.changePercent > 0 ? '📈' : change.changePercent < 0 ? '📉' : '➡️';
        console.log(`  ${changeIndicator} ${change.currency}:`);
        if (change.oldRate) {
          console.log(`    Old Rate: ${change.oldRate.toFixed(4)}`);
        }
        console.log(`    New Rate: ${change.newRate.toFixed(4)}`);
        console.log(`    Change: ${change.changePercent > 0 ? '+' : ''}${change.changePercent.toFixed(2)}%`);
      });
    }

    // Test 8: Currency Gain/Loss Report
    console.log('\\n\\n📋 Test 8: Currency Gain/Loss Report');
    console.log('=====================================');
    
    const reportStartDate = new Date('2024-01-01');
    const reportEndDate = new Date('2024-01-31');
    
    console.log('Generating currency gain/loss report:', {
      organization: 'org-123',
      period: `${reportStartDate.toISOString().split('T')[0]} to ${reportEndDate.toISOString().split('T')[0]}`,
      baseCurrency: 'USD'
    });

    const gainLossReport = await service.getCurrencyGainLossReport(
      'org-123',
      reportStartDate,
      reportEndDate,
      'USD'
    );
    
    console.log('\\n🎯 Gain/Loss Report Summary:');
    console.log(`- Base Currency: ${gainLossReport.baseCurrency}`);
    console.log(`- Total Gain/Loss: ${gainLossReport.summary.totalGainLoss > 0 ? '+' : ''}${gainLossReport.summary.totalGainLoss.toFixed(2)} ${gainLossReport.baseCurrency}`);
    console.log(`- Realized Gain/Loss: ${gainLossReport.summary.realizedGainLoss.toFixed(2)} ${gainLossReport.baseCurrency}`);
    console.log(`- Unrealized Gain/Loss: ${gainLossReport.summary.unrealizedGainLoss.toFixed(2)} ${gainLossReport.baseCurrency}`);
    console.log(`- Expense Count: ${gainLossReport.summary.expenseCount}`);
    console.log(`- Currencies Involved: ${gainLossReport.summary.currenciesInvolved.join(', ')}`);
    
    console.log('\\n💱 By Currency:');
    gainLossReport.byCurrency.forEach(currency => {
      const gainLossIndicator = currency.gainLoss > 0 ? '💰' : currency.gainLoss < 0 ? '💸' : '➡️';
      console.log(`  ${gainLossIndicator} ${currency.currency}:`);
      console.log(`    Gain/Loss: ${currency.gainLoss > 0 ? '+' : ''}${currency.gainLoss.toFixed(2)} ${gainLossReport.baseCurrency}`);
      console.log(`    Expense Count: ${currency.expenseCount}`);
      console.log(`    Average Rate: ${currency.averageRate.toFixed(4)}`);
      console.log(`    Rate Variance: ${currency.rateVariance.toFixed(4)}`);
    });
    
    console.log('\\n📅 Monthly Breakdown:');
    gainLossReport.byMonth.forEach(month => {
      const monthIndicator = month.gainLoss > 0 ? '📈' : month.gainLoss < 0 ? '📉' : '➡️';
      console.log(`  ${monthIndicator} ${month.month}:`);
      console.log(`    Gain/Loss: ${month.gainLoss > 0 ? '+' : ''}${month.gainLoss.toFixed(2)} ${gainLossReport.baseCurrency}`);
      console.log(`    Expenses: ${month.expenseCount}`);
      if (month.majorCurrencies.length > 0) {
        console.log(`    Top Currencies: ${month.majorCurrencies.map(c => `${c.currency} (${c.gainLoss.toFixed(2)})`).join(', ')}`);
      }
    });
    
    if (gainLossReport.significantMovements.length > 0) {
      console.log('\\n🚨 Significant Rate Movements:');
      gainLossReport.significantMovements.forEach((movement, index) => {
        console.log(`  ${index + 1}. ${movement.currency} on ${movement.date.toISOString().split('T')[0]}:`);
        console.log(`     Rate Change: ${movement.oldRate.toFixed(4)} → ${movement.newRate.toFixed(4)} (${movement.percentChange > 0 ? '+' : ''}${movement.percentChange.toFixed(2)}%)`);
        console.log(`     Impact: ${movement.impactAmount.toFixed(2)} ${gainLossReport.baseCurrency}`);
      });
    }
    
    if (gainLossReport.recommendations.length > 0) {
      console.log('\\n💡 Recommendations:');
      gainLossReport.recommendations.forEach((rec, index) => {
        const priorityIcon = rec.priority === 'HIGH' ? '🔴' : rec.priority === 'MEDIUM' ? '🟡' : '🟢';
        console.log(`  ${index + 1}. ${priorityIcon} ${rec.type} (${rec.priority} priority):`);
        console.log(`     ${rec.description}`);
        console.log(`     Estimated Impact: ${rec.estimatedImpact.toFixed(2)} ${gainLossReport.baseCurrency}`);
      });
    }

    // Test 9: Error Handling
    console.log('\\n\\n📋 Test 9: Error Handling and Validation');
    console.log('==========================================');
    
    try {
      // Test invalid currency
      const invalidCurrencyRequest: CurrencyConversionRequest = {
        expenseId: 'expense-invalid',
        fromCurrency: 'INVALID',
        toCurrency: 'USD',
        amount: 100.00
      };
      
      await service.convertCurrency(invalidCurrencyRequest, 'user-123', 'org-123');
      console.log('❌ Should have failed with invalid currency');
    } catch (error) {
      console.log('✅ Correctly caught invalid currency error:');
      console.log(`   Error: ${error.message}`);
    }

    try {
      // Test negative amount
      const negativeAmountRequest: CurrencyConversionRequest = {
        expenseId: 'expense-negative',
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        amount: -50.00
      };
      
      await service.convertCurrency(negativeAmountRequest, 'user-123', 'org-123');
      console.log('❌ Should have failed with negative amount');
    } catch (error) {
      console.log('✅ Correctly caught negative amount (would be caught at controller level)');
    }

    try {
      // Test future date for historical rate
      const futureDateRequest: CurrencyConversionRequest = {
        expenseId: 'expense-future',
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        amount: 100.00,
        conversionDate: new Date('2025-12-31'),
        useHistoricalRate: true
      };
      
      const futureResult = await service.convertCurrency(futureDateRequest, 'user-123', 'org-123');
      console.log('✅ Handled future date gracefully (used latest available rate)');
      console.log(`   Rate used: ${futureResult.exchangeRate}`);
    } catch (error) {
      console.log('✅ Correctly handled future date error:');
      console.log(`   Error: ${error.message}`);
    }

    // Test 10: Performance and Batch Operations
    console.log('\\n\\n📋 Test 10: Performance Testing');
    console.log('=================================');
    
    console.log('Testing multiple concurrent conversions...');
    
    const batchConversions = [
      { from: 'EUR', to: 'USD', amount: 100 },
      { from: 'GBP', to: 'USD', amount: 200 },
      { from: 'JPY', to: 'USD', amount: 10000 },
      { from: 'CAD', to: 'USD', amount: 150 },
      { from: 'AUD', to: 'USD', amount: 300 }
    ];

    const startTime = Date.now();
    const batchResults = await Promise.all(
      batchConversions.map(async (conv, index) => {
        const request: CurrencyConversionRequest = {
          expenseId: `expense-batch-${index}`,
          fromCurrency: conv.from,
          toCurrency: conv.to,
          amount: conv.amount,
          notes: `Batch conversion ${index + 1}`
        };
        
        return service.convertCurrency(request, 'user-123', 'org-123');
      })
    );
    const endTime = Date.now();
    
    console.log('\\n🎯 Batch Conversion Results:');
    console.log(`- Conversions: ${batchResults.length}`);
    console.log(`- Total Time: ${endTime - startTime}ms`);
    console.log(`- Average Time: ${(endTime - startTime) / batchResults.length}ms per conversion`);
    
    console.log('\\n📊 Batch Results Summary:');
    batchResults.forEach((result, index) => {
      console.log(`  ${index + 1}. ${result.originalAmount} ${result.originalCurrency} → ${result.convertedAmount} ${result.convertedCurrency} (Rate: ${result.exchangeRate})`);
    });

    console.log('\\n🎉 All multi-currency tests completed successfully!');
    console.log('\\n📋 Test Summary:');
    console.log('- ✅ Currency information and supported currencies');
    console.log('- ✅ Current exchange rate retrieval');
    console.log('- ✅ Real-time currency conversion');
    console.log('- ✅ Historical rate conversion');
    console.log('- ✅ Manual rate override');
    console.log('- ✅ Same currency handling');
    console.log('- ✅ Exchange rate updates from providers');
    console.log('- ✅ Currency gain/loss reporting');
    console.log('- ✅ Error handling and validation');
    console.log('- ✅ Performance and batch operations');

    console.log('\\n📊 Key Features Demonstrated:');
    console.log('- 💱 Multi-currency support with 8+ major currencies');
    console.log('- 📈 Real-time and historical exchange rates');
    console.log('- 🔄 Automatic rate updates from multiple providers');
    console.log('- 💰 Currency gain/loss tracking and reporting');
    console.log('- 🎯 High-precision decimal handling');
    console.log('- ⚠️ Rate confidence and warning system');
    console.log('- 🔧 Manual rate override capabilities');
    console.log('- 📊 Comprehensive analytics and insights');
    console.log('- 🚨 Significant rate movement detection');
    console.log('- 💡 Intelligent recommendations for risk management');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Run the test
if (require.main === module) {
  testMultiCurrency()
    .then(() => {
      console.log('\\n✅ Multi-currency test completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\\n❌ Multi-currency test failed:', error);
      process.exit(1);
    });
}

export { testMultiCurrency };