/**
 * @swagger
 * components:
 *   schemas:
 *     IncomeStatement:
 *       type: object
 *       properties:
 *         organizationId:
 *           type: string
 *           format: uuid
 *           description: Organization identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         periodStart:
 *           type: string
 *           format: date
 *           description: Start date of the reporting period
 *           example: "2024-01-01"
 *         periodEnd:
 *           type: string
 *           format: date
 *           description: End date of the reporting period
 *           example: "2024-01-31"
 *         revenue:
 *           type: object
 *           properties:
 *             accounts:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/ReportLineItem'
 *             total:
 *               type: number
 *               format: decimal
 *               description: Total revenue
 *               example: 50000.00
 *         expenses:
 *           type: object
 *           properties:
 *             accounts:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/ReportLineItem'
 *             total:
 *               type: number
 *               format: decimal
 *               description: Total expenses
 *               example: 35000.00
 *         netIncome:
 *           type: number
 *           format: decimal
 *           description: Net income (revenue - expenses)
 *           example: 15000.00
 *         generatedAt:
 *           type: string
 *           format: date-time
 *           description: When the report was generated
 *           example: "2024-01-15T10:30:00Z"
 *     
 *     BalanceSheet:
 *       type: object
 *       properties:
 *         organizationId:
 *           type: string
 *           format: uuid
 *           description: Organization identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         asOfDate:
 *           type: string
 *           format: date
 *           description: Date the balance sheet is as of
 *           example: "2024-01-31"
 *         assets:
 *           type: object
 *           properties:
 *             currentAssets:
 *               type: object
 *               properties:
 *                 accounts:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/ReportLineItem'
 *                 total:
 *                   type: number
 *                   format: decimal
 *                   example: 75000.00
 *             fixedAssets:
 *               type: object
 *               properties:
 *                 accounts:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/ReportLineItem'
 *                 total:
 *                   type: number
 *                   format: decimal
 *                   example: 25000.00
 *             total:
 *               type: number
 *               format: decimal
 *               description: Total assets
 *               example: 100000.00
 *         liabilities:
 *           type: object
 *           properties:
 *             currentLiabilities:
 *               type: object
 *               properties:
 *                 accounts:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/ReportLineItem'
 *                 total:
 *                   type: number
 *                   format: decimal
 *                   example: 15000.00
 *             longTermLiabilities:
 *               type: object
 *               properties:
 *                 accounts:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/ReportLineItem'
 *                 total:
 *                   type: number
 *                   format: decimal
 *                   example: 35000.00
 *             total:
 *               type: number
 *               format: decimal
 *               description: Total liabilities
 *               example: 50000.00
 *         equity:
 *           type: object
 *           properties:
 *             accounts:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/ReportLineItem'
 *             total:
 *               type: number
 *               format: decimal
 *               description: Total equity
 *               example: 50000.00
 *         generatedAt:
 *           type: string
 *           format: date-time
 *           description: When the report was generated
 *           example: "2024-01-15T10:30:00Z"
 *     
 *     CashFlowStatement:
 *       type: object
 *       properties:
 *         organizationId:
 *           type: string
 *           format: uuid
 *           description: Organization identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         periodStart:
 *           type: string
 *           format: date
 *           description: Start date of the reporting period
 *           example: "2024-01-01"
 *         periodEnd:
 *           type: string
 *           format: date
 *           description: End date of the reporting period
 *           example: "2024-01-31"
 *         operatingActivities:
 *           type: object
 *           properties:
 *             items:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/CashFlowLineItem'
 *             netCashFromOperating:
 *               type: number
 *               format: decimal
 *               description: Net cash from operating activities
 *               example: 12000.00
 *         investingActivities:
 *           type: object
 *           properties:
 *             items:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/CashFlowLineItem'
 *             netCashFromInvesting:
 *               type: number
 *               format: decimal
 *               description: Net cash from investing activities
 *               example: -5000.00
 *         financingActivities:
 *           type: object
 *           properties:
 *             items:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/CashFlowLineItem'
 *             netCashFromFinancing:
 *               type: number
 *               format: decimal
 *               description: Net cash from financing activities
 *               example: 2000.00
 *         netCashFlow:
 *           type: number
 *           format: decimal
 *           description: Net change in cash
 *           example: 9000.00
 *         beginningCash:
 *           type: number
 *           format: decimal
 *           description: Cash at beginning of period
 *           example: 25000.00
 *         endingCash:
 *           type: number
 *           format: decimal
 *           description: Cash at end of period
 *           example: 34000.00
 *         generatedAt:
 *           type: string
 *           format: date-time
 *           description: When the report was generated
 *           example: "2024-01-15T10:30:00Z"
 *     
 *     ReportLineItem:
 *       type: object
 *       properties:
 *         accountId:
 *           type: string
 *           format: uuid
 *           description: Account identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         accountName:
 *           type: string
 *           description: Account name
 *           example: Cash
 *         accountCode:
 *           type: string
 *           description: Account code
 *           example: "1000"
 *         amount:
 *           type: number
 *           format: decimal
 *           description: Account balance or activity amount
 *           example: 25000.00
 *         percentage:
 *           type: number
 *           format: decimal
 *           description: Percentage of total (for analysis)
 *           example: 0.25
 *     
 *     CashFlowLineItem:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           description: Description of the cash flow item
 *           example: Net income
 *         amount:
 *           type: number
 *           format: decimal
 *           description: Cash flow amount
 *           example: 15000.00
 *         accounts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ReportLineItem'
 *           description: Underlying accounts contributing to this line item
 *     
 *     ReportRequest:
 *       type: object
 *       properties:
 *         startDate:
 *           type: string
 *           format: date
 *           description: Start date for the report period
 *           example: "2024-01-01"
 *         endDate:
 *           type: string
 *           format: date
 *           description: End date for the report period
 *           example: "2024-01-31"
 *         asOfDate:
 *           type: string
 *           format: date
 *           description: As-of date for balance sheet reports
 *           example: "2024-01-31"
 *         includeInactive:
 *           type: boolean
 *           description: Whether to include inactive accounts
 *           example: false
 *         includeZeroBalances:
 *           type: boolean
 *           description: Whether to include accounts with zero balances
 *           example: false
 *         comparisonPeriod:
 *           type: object
 *           properties:
 *             startDate:
 *               type: string
 *               format: date
 *               description: Start date for comparison period
 *               example: "2023-01-01"
 *             endDate:
 *               type: string
 *               format: date
 *               description: End date for comparison period
 *               example: "2023-01-31"
 *           description: Optional comparison period for variance analysis
 *     
 *     ReportExportRequest:
 *       type: object
 *       properties:
 *         format:
 *           type: string
 *           enum: [pdf, excel, csv]
 *           description: Export format
 *           example: pdf
 *         includeDetails:
 *           type: boolean
 *           description: Whether to include detailed transaction data
 *           example: true
 *         emailTo:
 *           type: string
 *           format: email
 *           description: Email address to send the report to
 *           example: user@example.com
 */