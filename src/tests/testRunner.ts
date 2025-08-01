import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface TestSuite {
  name: string;
  pattern: string;
  timeout: number;
  parallel: boolean;
  description: string;
}

export interface TestResults {
  suite: string;
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  coverage?: {
    lines: number;
    functions: number;
    branches: number;
    statements: number;
  };
}

export class TestRunner {
  private testSuites: TestSuite[] = [
    {
      name: 'Unit Tests',
      pattern: 'src/tests/unit/**/*.test.ts',
      timeout: 30000,
      parallel: true,
      description: 'Unit tests for services, models, and utilities'
    },
    {
      name: 'Integration Tests',
      pattern: 'src/tests/integration/**/*.test.ts',
      timeout: 60000,
      parallel: false,
      description: 'Integration tests for API endpoints and database operations'
    },
    {
      name: 'End-to-End Tests',
      pattern: 'src/tests/e2e/**/*.test.ts',
      timeout: 120000,
      parallel: false,
      description: 'End-to-end tests for complete workflows'
    },
    {
      name: 'Performance Tests',
      pattern: 'src/tests/performance/**/*.test.ts',
      timeout: 300000,
      parallel: false,
      description: 'Performance and load tests for high-volume scenarios'
    }
  ];

  async runAllTests(): Promise<TestResults[]> {
    console.log('🧪 Starting Comprehensive Test Suite...\n');
    
    const results: TestResults[] = [];
    
    for (const suite of this.testSuites) {
      console.log(`📋 Running ${suite.name}...`);
      console.log(`   Description: ${suite.description}`);
      console.log(`   Pattern: ${suite.pattern}`);
      console.log(`   Timeout: ${suite.timeout}ms`);
      console.log(`   Parallel: ${suite.parallel ? 'Yes' : 'No'}\n`);
      
      try {
        const result = await this.runTestSuite(suite);
        results.push(result);
        
        if (result.failed > 0) {
          console.log(`❌ ${suite.name} completed with ${result.failed} failures\n`);
        } else {
          console.log(`✅ ${suite.name} completed successfully\n`);
        }
      } catch (error) {
        console.error(`💥 ${suite.name} failed to run:`, error);
        results.push({
          suite: suite.name,
          passed: 0,
          failed: 1,
          skipped: 0,
          duration: 0
        });
      }
    }
    
    this.printSummary(results);
    return results;
  }

  async runTestSuite(suite: TestSuite): Promise<TestResults> {
    const startTime = Date.now();
    
    try {
      // Build Jest command
      const jestConfig = this.buildJestConfig(suite);
      const command = `npx jest ${suite.pattern} --config='${JSON.stringify(jestConfig)}'`;
      
      console.log(`   Command: ${command}\n`);
      
      const output = execSync(command, {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: suite.timeout
      });
      
      const duration = Date.now() - startTime;
      const results = this.parseJestOutput(output);
      
      return {
        suite: suite.name,
        passed: results.passed,
        failed: results.failed,
        skipped: results.skipped,
        duration,
        coverage: results.coverage
      };
    } catch (error: any) {
      const duration = Date.now() - startTime;
      
      // Parse error output for test results
      const errorOutput = error.stdout || error.stderr || '';
      const results = this.parseJestOutput(errorOutput);
      
      return {
        suite: suite.name,
        passed: results.passed,
        failed: results.failed || 1,
        skipped: results.skipped,
        duration
      };
    }
  }

  private buildJestConfig(suite: TestSuite): any {
    return {
      preset: 'ts-jest',
      testEnvironment: 'node',
      roots: ['<rootDir>/src'],
      testMatch: [suite.pattern],
      transform: {
        '^.+\\.ts$': 'ts-jest'
      },
      collectCoverageFrom: [
        'src/**/*.ts',
        '!src/**/*.test.ts',
        '!src/**/*.spec.ts',
        '!src/tests/**/*',
        '!src/**/*.d.ts'
      ],
      coverageDirectory: 'coverage',
      coverageReporters: ['text', 'lcov', 'html'],
      setupFilesAfterEnv: ['<rootDir>/src/tests/setup/testSetup.ts'],
      testTimeout: suite.timeout,
      maxWorkers: suite.parallel ? '50%' : 1,
      verbose: true,
      detectOpenHandles: true,
      forceExit: true
    };
  }

  private parseJestOutput(output: string): {
    passed: number;
    failed: number;
    skipped: number;
    coverage?: any;
  } {
    const results = {
      passed: 0,
      failed: 0,
      skipped: 0
    };

    // Parse test results
    const testResultMatch = output.match(/Tests:\s+(\d+)\s+failed,\s+(\d+)\s+passed/);
    if (testResultMatch) {
      results.failed = parseInt(testResultMatch[1]);
      results.passed = parseInt(testResultMatch[2]);
    } else {
      const passedMatch = output.match(/Tests:\s+(\d+)\s+passed/);
      if (passedMatch) {
        results.passed = parseInt(passedMatch[1]);
      }
    }

    // Parse skipped tests
    const skippedMatch = output.match(/(\d+)\s+skipped/);
    if (skippedMatch) {
      results.skipped = parseInt(skippedMatch[1]);
    }

    return results;
  }

  private printSummary(results: TestResults[]): void {
    console.log('\n' + '='.repeat(80));
    console.log('📊 TEST SUITE SUMMARY');
    console.log('='.repeat(80));

    let totalPassed = 0;
    let totalFailed = 0;
    let totalSkipped = 0;
    let totalDuration = 0;

    results.forEach(result => {
      const status = result.failed > 0 ? '❌' : '✅';
      const duration = (result.duration / 1000).toFixed(2);
      
      console.log(`${status} ${result.suite.padEnd(20)} | ` +
                  `Passed: ${result.passed.toString().padStart(3)} | ` +
                  `Failed: ${result.failed.toString().padStart(3)} | ` +
                  `Skipped: ${result.skipped.toString().padStart(3)} | ` +
                  `Duration: ${duration}s`);

      totalPassed += result.passed;
      totalFailed += result.failed;
      totalSkipped += result.skipped;
      totalDuration += result.duration;
    });

    console.log('-'.repeat(80));
    console.log(`📈 TOTALS`.padEnd(21) + '| ' +
                `Passed: ${totalPassed.toString().padStart(3)} | ` +
                `Failed: ${totalFailed.toString().padStart(3)} | ` +
                `Skipped: ${totalSkipped.toString().padStart(3)} | ` +
                `Duration: ${(totalDuration / 1000).toFixed(2)}s`);

    const successRate = totalPassed + totalFailed > 0 ? 
      ((totalPassed / (totalPassed + totalFailed)) * 100).toFixed(2) : '0.00';
    
    console.log(`\n🎯 Success Rate: ${successRate}%`);
    
    if (totalFailed === 0) {
      console.log('🎉 All tests passed! The invoicing system is ready for deployment.');
    } else {
      console.log(`⚠️  ${totalFailed} test(s) failed. Please review and fix before deployment.`);
    }

    console.log('='.repeat(80) + '\n');
  }

  async runSpecificSuite(suiteName: string): Promise<TestResults | null> {
    const suite = this.testSuites.find(s => s.name.toLowerCase() === suiteName.toLowerCase());
    
    if (!suite) {
      console.error(`❌ Test suite '${suiteName}' not found.`);
      console.log('Available test suites:');
      this.testSuites.forEach(s => console.log(`   - ${s.name}`));
      return null;
    }

    console.log(`🧪 Running ${suite.name}...\n`);
    return await this.runTestSuite(suite);
  }

  async generateTestReport(): Promise<void> {
    console.log('📄 Generating comprehensive test report...');
    
    const results = await this.runAllTests();
    const reportPath = path.join(__dirname, '../docs/generated/test-report.html');
    
    const html = this.generateHtmlReport(results);
    
    // Ensure directory exists
    const reportDir = path.dirname(reportPath);
    if (!fs.existsSync(reportDir)) {
      fs.mkdirSync(reportDir, { recursive: true });
    }
    
    fs.writeFileSync(reportPath, html);
    console.log(`✅ Test report generated: ${reportPath}`);
  }

  private generateHtmlReport(results: TestResults[]): string {
    const totalPassed = results.reduce((sum, r) => sum + r.passed, 0);
    const totalFailed = results.reduce((sum, r) => sum + r.failed, 0);
    const totalSkipped = results.reduce((sum, r) => sum + r.skipped, 0);
    const totalDuration = results.reduce((sum, r) => sum + r.duration, 0);
    const successRate = totalPassed + totalFailed > 0 ? 
      ((totalPassed / (totalPassed + totalFailed)) * 100).toFixed(2) : '0.00';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Aria Finance Invoicing System - Test Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; background-color: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .header { text-align: center; margin-bottom: 30px; }
        .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px; }
        .metric { background: #f8f9fa; padding: 20px; border-radius: 8px; text-align: center; }
        .metric h3 { margin: 0 0 10px 0; color: #333; }
        .metric .value { font-size: 2em; font-weight: bold; }
        .passed { color: #28a745; }
        .failed { color: #dc3545; }
        .skipped { color: #ffc107; }
        .duration { color: #17a2b8; }
        .success-rate { color: #6f42c1; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid #ddd; }
        th { background-color: #f8f9fa; font-weight: bold; }
        .status-pass { color: #28a745; font-weight: bold; }
        .status-fail { color: #dc3545; font-weight: bold; }
        .footer { margin-top: 30px; text-align: center; color: #666; font-size: 0.9em; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🧪 Aria Finance Invoicing System</h1>
            <h2>Comprehensive Test Report</h2>
            <p>Generated on ${new Date().toLocaleString()}</p>
        </div>

        <div class="summary">
            <div class="metric">
                <h3>Tests Passed</h3>
                <div class="value passed">${totalPassed}</div>
            </div>
            <div class="metric">
                <h3>Tests Failed</h3>
                <div class="value failed">${totalFailed}</div>
            </div>
            <div class="metric">
                <h3>Tests Skipped</h3>
                <div class="value skipped">${totalSkipped}</div>
            </div>
            <div class="metric">
                <h3>Total Duration</h3>
                <div class="value duration">${(totalDuration / 1000).toFixed(2)}s</div>
            </div>
            <div class="metric">
                <h3>Success Rate</h3>
                <div class="value success-rate">${successRate}%</div>
            </div>
        </div>

        <table>
            <thead>
                <tr>
                    <th>Test Suite</th>
                    <th>Status</th>
                    <th>Passed</th>
                    <th>Failed</th>
                    <th>Skipped</th>
                    <th>Duration</th>
                </tr>
            </thead>
            <tbody>
                ${results.map(result => `
                    <tr>
                        <td>${result.suite}</td>
                        <td class="${result.failed > 0 ? 'status-fail' : 'status-pass'}">
                            ${result.failed > 0 ? '❌ FAILED' : '✅ PASSED'}
                        </td>
                        <td>${result.passed}</td>
                        <td>${result.failed}</td>
                        <td>${result.skipped}</td>
                        <td>${(result.duration / 1000).toFixed(2)}s</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <div class="footer">
            <p>This report covers unit tests, integration tests, end-to-end tests, and performance tests for the Aria Finance Invoicing & Billing System.</p>
            <p>For detailed test results and coverage information, see the individual test suite reports.</p>
        </div>
    </div>
</body>
</html>
    `;
  }
}

// CLI interface
if (require.main === module) {
  const testRunner = new TestRunner();
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    testRunner.runAllTests().catch(console.error);
  } else if (args[0] === '--suite' && args[1]) {
    testRunner.runSpecificSuite(args[1]).catch(console.error);
  } else if (args[0] === '--report') {
    testRunner.generateTestReport().catch(console.error);
  } else {
    console.log('Usage:');
    console.log('  npm run test                    # Run all test suites');
    console.log('  npm run test -- --suite unit    # Run specific test suite');
    console.log('  npm run test -- --report        # Generate HTML test report');
  }
}

export { TestRunner };