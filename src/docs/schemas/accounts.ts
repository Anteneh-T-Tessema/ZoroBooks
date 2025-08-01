/**
 * @swagger
 * components:
 *   schemas:
 *     ChartOfAccount:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique account identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         accountName:
 *           type: string
 *           description: Name of the account
 *           example: Cash
 *         accountType:
 *           type: string
 *           enum: [ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE]
 *           description: Type of account
 *           example: ASSET
 *         accountCode:
 *           type: string
 *           description: Account code for identification
 *           example: "1000"
 *         accountNumber:
 *           type: string
 *           description: Account number for sorting
 *           example: "1000"
 *         parentAccount:
 *           $ref: '#/components/schemas/ChartOfAccount'
 *           description: Parent account for hierarchical structure
 *         normalBalance:
 *           type: string
 *           enum: [DEBIT, CREDIT]
 *           description: Normal balance type for the account
 *           example: DEBIT
 *         accountLevel:
 *           type: integer
 *           minimum: 1
 *           description: Level in account hierarchy
 *           example: 1
 *         isActive:
 *           type: boolean
 *           description: Whether the account is active
 *           example: true
 *         organization:
 *           $ref: '#/components/schemas/Organization'
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the account was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the account was last updated
 *     
 *     CreateAccountRequest:
 *       type: object
 *       required:
 *         - accountName
 *         - accountType
 *         - normalBalance
 *       properties:
 *         accountName:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *           description: Name of the account
 *           example: Cash
 *         accountType:
 *           type: string
 *           enum: [ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE]
 *           description: Type of account
 *           example: ASSET
 *         accountCode:
 *           type: string
 *           maxLength: 20
 *           description: Account code for identification
 *           example: "1000"
 *         accountNumber:
 *           type: string
 *           maxLength: 20
 *           description: Account number for sorting
 *           example: "1000"
 *         parentAccountId:
 *           type: string
 *           format: uuid
 *           description: Parent account ID for hierarchical structure
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         normalBalance:
 *           type: string
 *           enum: [DEBIT, CREDIT]
 *           description: Normal balance type for the account
 *           example: DEBIT
 *     
 *     UpdateAccountRequest:
 *       type: object
 *       properties:
 *         accountName:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *           description: Name of the account
 *           example: Cash and Cash Equivalents
 *         accountCode:
 *           type: string
 *           maxLength: 20
 *           description: Account code for identification
 *           example: "1000"
 *         accountNumber:
 *           type: string
 *           maxLength: 20
 *           description: Account number for sorting
 *           example: "1000"
 *         isActive:
 *           type: boolean
 *           description: Whether the account is active
 *           example: true
 *     
 *     AccountBalance:
 *       type: object
 *       properties:
 *         accountId:
 *           type: string
 *           format: uuid
 *           description: Account identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         accountName:
 *           type: string
 *           description: Name of the account
 *           example: Cash
 *         accountType:
 *           type: string
 *           enum: [ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE]
 *           description: Type of account
 *           example: ASSET
 *         debitBalance:
 *           type: number
 *           format: decimal
 *           description: Total debit balance
 *           example: 5000.00
 *         creditBalance:
 *           type: number
 *           format: decimal
 *           description: Total credit balance
 *           example: 0.00
 *         netBalance:
 *           type: number
 *           format: decimal
 *           description: Net balance (debit - credit for debit accounts, credit - debit for credit accounts)
 *           example: 5000.00
 *         asOfDate:
 *           type: string
 *           format: date
 *           description: Date the balance was calculated
 *           example: "2024-01-15"
 *     
 *     AccountsListResponse:
 *       type: object
 *       properties:
 *         accounts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ChartOfAccount'
 *         pagination:
 *           $ref: '#/components/schemas/PaginationMeta'
 *     
 *     AccountResponse:
 *       type: object
 *       properties:
 *         account:
 *           $ref: '#/components/schemas/ChartOfAccount'
 *     
 *     AccountBalanceResponse:
 *       type: object
 *       properties:
 *         balance:
 *           $ref: '#/components/schemas/AccountBalance'
 *     
 *     DefaultChartOfAccountsRequest:
 *       type: object
 *       required:
 *         - businessType
 *       properties:
 *         businessType:
 *           type: string
 *           enum: [service, retail, manufacturing, nonprofit, professional]
 *           description: Type of business for default account setup
 *           example: service
 *         includeSubAccounts:
 *           type: boolean
 *           description: Whether to include sub-accounts in the default setup
 *           example: true
 */