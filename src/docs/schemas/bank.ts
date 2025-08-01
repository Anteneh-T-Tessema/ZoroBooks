/**
 * @swagger
 * components:
 *   schemas:
 *     BankConnection:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique bank connection identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         bankName:
 *           type: string
 *           description: Name of the bank
 *           example: Chase Bank
 *         accountName:
 *           type: string
 *           description: Name of the bank account
 *           example: Business Checking
 *         accountType:
 *           type: string
 *           description: Type of bank account
 *           example: checking
 *         lastSync:
 *           type: string
 *           format: date-time
 *           description: Last synchronization timestamp
 *           example: "2024-01-15T10:30:00Z"
 *         isActive:
 *           type: boolean
 *           description: Whether the connection is active
 *           example: true
 *         organization:
 *           $ref: '#/components/schemas/Organization'
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the connection was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the connection was last updated
 *     
 *     BankTransaction:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique transaction identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         plaidTransactionId:
 *           type: string
 *           description: Plaid transaction identifier
 *           example: plaid_tx_123456
 *         amount:
 *           type: number
 *           format: decimal
 *           description: Transaction amount
 *           example: -25.50
 *         description:
 *           type: string
 *           description: Transaction description
 *           example: STARBUCKS STORE #1234
 *         date:
 *           type: string
 *           format: date
 *           description: Transaction date
 *           example: "2024-01-15"
 *         category:
 *           type: string
 *           description: Transaction category
 *           example: Food and Drink
 *         categoryConfidence:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           maximum: 1
 *           description: AI categorization confidence score
 *           example: 0.95
 *         status:
 *           type: string
 *           enum: [PENDING, CATEGORIZED, POSTED, IGNORED]
 *           description: Transaction processing status
 *           example: CATEGORIZED
 *         bankConnection:
 *           $ref: '#/components/schemas/BankConnection'
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the transaction was imported
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the transaction was last updated
 *     
 *     ConnectBankRequest:
 *       type: object
 *       required:
 *         - publicToken
 *       properties:
 *         publicToken:
 *           type: string
 *           description: Plaid public token from Link
 *           example: public-sandbox-12345678-1234-1234-1234-123456789012
 *         accountIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Specific account IDs to connect (optional)
 *           example: ["account_123", "account_456"]
 *     
 *     SyncTransactionsRequest:
 *       type: object
 *       properties:
 *         startDate:
 *           type: string
 *           format: date
 *           description: Start date for transaction sync
 *           example: "2024-01-01"
 *         endDate:
 *           type: string
 *           format: date
 *           description: End date for transaction sync
 *           example: "2024-01-31"
 *         forceSync:
 *           type: boolean
 *           description: Force sync even if recently synced
 *           example: false
 *     
 *     BankConnectionResponse:
 *       type: object
 *       properties:
 *         connection:
 *           $ref: '#/components/schemas/BankConnection'
 *     
 *     BankConnectionsListResponse:
 *       type: object
 *       properties:
 *         connections:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/BankConnection'
 *         pagination:
 *           $ref: '#/components/schemas/PaginationMeta'
 *     
 *     BankTransactionsListResponse:
 *       type: object
 *       properties:
 *         transactions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/BankTransaction'
 *         pagination:
 *           $ref: '#/components/schemas/PaginationMeta'
 *     
 *     SyncResult:
 *       type: object
 *       properties:
 *         connectionId:
 *           type: string
 *           format: uuid
 *           description: Bank connection ID
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         transactionsImported:
 *           type: integer
 *           description: Number of new transactions imported
 *           example: 15
 *         duplicatesSkipped:
 *           type: integer
 *           description: Number of duplicate transactions skipped
 *           example: 3
 *         syncStartTime:
 *           type: string
 *           format: date-time
 *           description: When the sync started
 *           example: "2024-01-15T10:30:00Z"
 *         syncEndTime:
 *           type: string
 *           format: date-time
 *           description: When the sync completed
 *           example: "2024-01-15T10:32:15Z"
 *         status:
 *           type: string
 *           enum: [SUCCESS, PARTIAL, FAILED]
 *           description: Sync status
 *           example: SUCCESS
 *         errors:
 *           type: array
 *           items:
 *             type: string
 *           description: Any errors encountered during sync
 *           example: []
 */