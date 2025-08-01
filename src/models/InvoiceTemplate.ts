import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Unique, Index } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { Organization } from './Organization';
import { Invoice } from './Invoice';

export interface TemplateColors {
  primary: string;
  secondary: string;
  text: string;
  background: string;
  accent: string;
}

export interface TemplateFonts {
  header: string;
  body: string;
  size: {
    header: number;
    body: number;
    small: number;
  };
}

export interface TemplateField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'currency' | 'image';
  required: boolean;
  position: { x: number; y: number };
  size: { width: number; height: number };
  style?: Record<string, any>;
}

export interface TemplateData {
  layout: 'standard' | 'modern' | 'minimal' | 'professional';
  logo?: {
    url: string;
    position: 'left' | 'center' | 'right';
    size: { width: number; height: number };
  };
  colors: TemplateColors;
  fonts: TemplateFonts;
  fields: TemplateField[];
  customCSS?: string;
  showPaymentInstructions: boolean;
  showTermsAndConditions: boolean;
  footerText?: string;
}

@Entity()
@Unique({ properties: ['organization', 'name'] })
export class InvoiceTemplate {
  @PrimaryKey()
  id: string = v4();

  @ManyToOne(() => Organization)
  @Index()
  organization!: Organization;

  @Property()
  name!: string;

  @Property({ default: false })
  isDefault: boolean = false;

  @Property({ type: 'json' })
  templateData!: TemplateData;

  @OneToMany(() => Invoice, invoice => invoice.template)
  invoices = new Collection<Invoice>(this);

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  // AI Agent Methods
  async generatePreview(sampleData?: any): Promise<string> {
    // This would generate an HTML preview of the template with sample data
    const data = sampleData || this.getSampleData();
    return this.renderTemplate(data);
  }

  private getSampleData() {
    return {
      invoice: {
        number: 'INV-2024-001',
        date: new Date().toLocaleDateString(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(),
        total: 1250.00,
        subtotal: 1000.00,
        tax: 250.00
      },
      customer: {
        name: 'Sample Customer Inc.',
        address: '123 Business St\nSample City, ST 12345',
        email: 'customer@example.com'
      },
      company: {
        name: 'Your Company Name',
        address: '456 Company Ave\nYour City, ST 67890',
        phone: '(555) 123-4567',
        email: 'info@yourcompany.com'
      },
      lineItems: [
        { description: 'Professional Services', quantity: 10, rate: 75.00, amount: 750.00 },
        { description: 'Consulting Hours', quantity: 5, rate: 50.00, amount: 250.00 }
      ]
    };
  }

  private renderTemplate(data: any): string {
    const { colors, fonts, layout } = this.templateData;
    
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Invoice Preview</title>
        <style>
          body {
            font-family: ${fonts.body};
            color: ${colors.text};
            background-color: ${colors.background};
            margin: 0;
            padding: 20px;
          }
          .invoice-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 30px;
            border-bottom: 2px solid ${colors.primary};
            padding-bottom: 20px;
          }
          .company-info h1 {
            font-family: ${fonts.header};
            color: ${colors.primary};
            margin: 0;
          }
          .invoice-details {
            text-align: right;
          }
          .invoice-number {
            font-size: 24px;
            font-weight: bold;
            color: ${colors.primary};
          }
          .customer-info {
            margin: 30px 0;
          }
          .line-items table {
            width: 100%;
            border-collapse: collapse;
            margin: 30px 0;
          }
          .line-items th {
            background-color: ${colors.primary};
            color: white;
            padding: 12px;
            text-align: left;
          }
          .line-items td {
            padding: 10px 12px;
            border-bottom: 1px solid #eee;
          }
          .totals {
            text-align: right;
            margin-top: 20px;
          }
          .total-row {
            display: flex;
            justify-content: flex-end;
            margin: 5px 0;
          }
          .total-label {
            width: 150px;
            text-align: right;
            margin-right: 20px;
          }
          .total-amount {
            width: 100px;
            text-align: right;
            font-weight: bold;
          }
          .grand-total {
            font-size: 18px;
            color: ${colors.primary};
            border-top: 2px solid ${colors.primary};
            padding-top: 10px;
          }
          ${this.templateData.customCSS || ''}
        </style>
      </head>
      <body>
        <div class="invoice-header">
          <div class="company-info">
            <h1>${data.company.name}</h1>
            <div>${data.company.address.replace(/\n/g, '<br>')}</div>
            <div>${data.company.phone} | ${data.company.email}</div>
          </div>
          <div class="invoice-details">
            <div class="invoice-number">INVOICE</div>
            <div>${data.invoice.number}</div>
            <div>Date: ${data.invoice.date}</div>
            <div>Due: ${data.invoice.dueDate}</div>
          </div>
        </div>
        
        <div class="customer-info">
          <h3>Bill To:</h3>
          <div><strong>${data.customer.name}</strong></div>
          <div>${data.customer.address.replace(/\n/g, '<br>')}</div>
          <div>${data.customer.email}</div>
        </div>
        
        <div class="line-items">
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${data.lineItems.map((item: any) => `
                <tr>
                  <td>${item.description}</td>
                  <td>${item.quantity}</td>
                  <td>$${item.rate.toFixed(2)}</td>
                  <td>$${item.amount.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        
        <div class="totals">
          <div class="total-row">
            <div class="total-label">Subtotal:</div>
            <div class="total-amount">$${data.invoice.subtotal.toFixed(2)}</div>
          </div>
          <div class="total-row">
            <div class="total-label">Tax:</div>
            <div class="total-amount">$${data.invoice.tax.toFixed(2)}</div>
          </div>
          <div class="total-row grand-total">
            <div class="total-label">Total:</div>
            <div class="total-amount">$${data.invoice.total.toFixed(2)}</div>
          </div>
        </div>
        
        ${this.templateData.showPaymentInstructions ? `
          <div class="payment-instructions">
            <h3>Payment Instructions</h3>
            <p>Please pay by the due date. Late payments may incur additional fees.</p>
          </div>
        ` : ''}
        
        ${this.templateData.footerText ? `
          <div class="footer">
            <p>${this.templateData.footerText}</p>
          </div>
        ` : ''}
      </body>
      </html>
    `;
  }

  // AI-powered template optimization
  async optimizeForConversion(): Promise<{
    recommendations: string[];
    optimizedTemplate: Partial<TemplateData>;
    expectedImprovement: number;
  }> {
    const recommendations: string[] = [];
    const optimizedTemplate: Partial<TemplateData> = { ...this.templateData };

    // Analyze current template for conversion optimization
    if (!this.templateData.colors.primary || this.templateData.colors.primary === '#000000') {
      recommendations.push('Use a professional brand color for better visual appeal');
      optimizedTemplate.colors = {
        ...this.templateData.colors,
        primary: '#2563eb' // Professional blue
      };
    }

    if (!this.templateData.showPaymentInstructions) {
      recommendations.push('Add clear payment instructions to reduce payment delays');
      optimizedTemplate.showPaymentInstructions = true;
    }

    if (this.templateData.layout === 'minimal') {
      recommendations.push('Consider a more professional layout for better credibility');
      optimizedTemplate.layout = 'professional';
    }

    if (!this.templateData.logo) {
      recommendations.push('Add company logo to increase brand recognition and trust');
    }

    // Calculate expected improvement based on recommendations
    const expectedImprovement = recommendations.length * 5; // 5% per recommendation

    return {
      recommendations,
      optimizedTemplate,
      expectedImprovement
    };
  }

  // AI-powered accessibility analysis
  async analyzeAccessibility(): Promise<{
    score: number;
    issues: string[];
    fixes: string[];
  }> {
    const issues: string[] = [];
    const fixes: string[] = [];
    let score = 100;

    // Check color contrast
    const primaryColor = this.templateData.colors.primary;
    const textColor = this.templateData.colors.text;
    const backgroundColor = this.templateData.colors.background;

    // Simple contrast check (would use proper contrast ratio calculation in real implementation)
    if (primaryColor === textColor) {
      issues.push('Primary color and text color are the same');
      fixes.push('Use contrasting colors for better readability');
      score -= 20;
    }

    if (backgroundColor === textColor) {
      issues.push('Background and text colors are the same');
      fixes.push('Ensure sufficient contrast between background and text');
      score -= 30;
    }

    // Check font sizes
    if (this.templateData.fonts.size.body < 12) {
      issues.push('Body font size is too small');
      fixes.push('Use minimum 12px font size for body text');
      score -= 15;
    }

    // Check for alt text on images (logo)
    if (this.templateData.logo && !this.templateData.logo.url.includes('alt=')) {
      issues.push('Logo missing alt text');
      fixes.push('Add descriptive alt text to logo image');
      score -= 10;
    }

    return { score: Math.max(score, 0), issues, fixes };
  }

  // Generate template variations for A/B testing
  async generateVariations(): Promise<TemplateData[]> {
    const variations: TemplateData[] = [];
    const baseTemplate = this.templateData;

    // Color variations
    const colorSchemes = [
      { primary: '#2563eb', secondary: '#1e40af', accent: '#3b82f6' },
      { primary: '#059669', secondary: '#047857', accent: '#10b981' },
      { primary: '#dc2626', secondary: '#b91c1c', accent: '#ef4444' }
    ];

    colorSchemes.forEach(colors => {
      variations.push({
        ...baseTemplate,
        colors: { ...baseTemplate.colors, ...colors }
      });
    });

    // Layout variations
    const layouts: Array<'standard' | 'modern' | 'minimal' | 'professional'> = 
      ['standard', 'modern', 'minimal', 'professional'];

    layouts.forEach(layout => {
      if (layout !== baseTemplate.layout) {
        variations.push({
          ...baseTemplate,
          layout
        });
      }
    });

    return variations;
  }

  validate(): string[] {
    const errors: string[] = [];

    if (!this.name || this.name.trim().length === 0) {
      errors.push('Template name is required');
    }

    if (!this.templateData.colors.primary) {
      errors.push('Primary color is required');
    }

    if (!this.templateData.colors.text) {
      errors.push('Text color is required');
    }

    if (!this.templateData.fonts.header) {
      errors.push('Header font is required');
    }

    if (!this.templateData.fonts.body) {
      errors.push('Body font is required');
    }

    if (this.templateData.fields.length === 0) {
      errors.push('At least one template field is required');
    }

    return errors;
  }
}